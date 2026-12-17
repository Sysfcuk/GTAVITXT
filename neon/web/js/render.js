// WebGL2 renderer: HDR scene with planar wet-street reflections, instanced
// neon meshes, procedural city, rain, particles, beams; then a physically
// based bloom chain (Jimenez dual filter), anamorphic streaks, shockwave
// distortion, chromatic aberration and AgX tone mapping.

import { compile, m4, makeTex, makeTarget, freeTarget } from './glutil.js';
import * as S from './shaders.js';
import { MESHES } from './meshes.js';

const TOWER_COLOR = [
  [0.15, 0.95, 1.0], [1.0, 0.15, 0.55], [0.55, 0.45, 1.0], [1.0, 0.45, 0.08], [0.55, 1.0, 0.95], [1.0, 0.8, 0.2],
];
const ENEMY_SIZE = [0.30, 0.26, 0.42, 0.17, 0.34, 0.40, 0.30, 0.33, 0.75, 0.95, 1.2];
const ELITE_COLOR = [null, [1.0, 0.9, 0.2], [0.75, 0.8, 1.0], [0.3, 1.0, 0.4], [0.3, 0.7, 1.0]];
const ENEMY_COLOR = [
  [1.0, 0.2, 0.6], [1.0, 0.9, 0.2], [1.0, 0.35, 0.1], [0.9, 0.3, 1.0], [0.2, 0.6, 1.0], [0.4, 1.0, 0.3],
  [0.7, 0.7, 1.0], [0.3, 1.0, 0.5], [1.0, 0.1, 0.2], [1.0, 0.5, 0.1], [1.0, 0.1, 0.9],
];
export { TOWER_COLOR, ENEMY_COLOR };

const MESH_KEYS = Object.keys(MESHES);
const INST_F = 16;

class Batch {
  constructor() { this.data = new Float32Array(INST_F * 256); this.n = 0; }
  reset() { this.n = 0; }
  push(x, y, z, ry, sx, sy, sz, rx, r, g, b, e, body, flash, holo, alpha) {
    if ((this.n + 1) * INST_F > this.data.length) {
      const d = new Float32Array(this.data.length * 2); d.set(this.data); this.data = d;
    }
    const o = this.n * INST_F, d = this.data;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = ry;
    d[o + 4] = sx; d[o + 5] = sy; d[o + 6] = sz; d[o + 7] = rx;
    d[o + 8] = r; d[o + 9] = g; d[o + 10] = b; d[o + 11] = e;
    d[o + 12] = body; d[o + 13] = flash; d[o + 14] = holo; d[o + 15] = alpha;
    this.n++;
  }
}

class FloatList {
  constructor(stride, cap = 1024) { this.stride = stride; this.data = new Float32Array(stride * cap); this.n = 0; }
  reset() { this.n = 0; }
  ensure(extra) {
    const need = (this.n + extra) * this.stride;
    if (need > this.data.length) {
      let l = this.data.length; while (l < need) l *= 2;
      const d = new Float32Array(l); d.set(this.data.subarray(0, this.n * this.stride)); this.data = d;
    }
  }
  pushArr(src, count) {
    this.ensure(count);
    this.data.set(src.subarray(0, count * this.stride), this.n * this.stride);
    this.n += count;
  }
  push(...v) { this.ensure(1); this.data.set(v, this.n * this.stride); this.n++; }
}

function rngFrom(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 not supported');
    this.gl = gl;
    this.hdr = !!gl.getExtension('EXT_color_buffer_float');
    if (!this.hdr) this.hdr = !!gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');
    this.fmt = this.hdr ? gl.RGBA16F : gl.RGBA8;
    this.quality = { scale: 1, msaa: 0, refl: 0.5, rain: 1400, bloomLevels: 6, maxParts: 5000 };
    this.time = 0;
    this.beat = 0;
    this.shake = 0;
    this.shocks = [];
    this.tLights = [];
    this.flash = 0;
    this.safe = { top: 0.1, bottom: 0.2 };
    this.sel = [0, 0, 0, 0];
    this.hover = [0, 0, 0, 0];
    this.ghost = null;
    this.selTower = -1;
    this.coreCol = [0.2, 1.0, 0.9];
    this.danger = 0;
    this.od = 0;
    this.desat = 0;
    this.focus = { x: 4.5, z: 7, amt: 0 }; // cinematic punch-in target
    this.view = { zoom: 1, px: 0, pz: 0 }; // player pinch-zoom / pan
    this.dying = []; // glitch-dissolve ghosts of destroyed enemies
    this.builds = []; // construction holograms
    this.bolts = []; // storm lightning
    this.storm = 0; // 0..1, set while a boss is on the board
    this.stormT = 3;
    this.onBolt = null;
    this.mark = null; // focus-fire target {x, z}
    this.heat = null; // per-cell coverage while placing
    this.calm = false; // reduced flashing & motion
    this.enemyHeading = new Map();
    this.programs();
    this.buffers();
    this.buildCity(1337);
    this.signTexture();
    this.glyphTexture();
  }

  programs() {
    const gl = this.gl;
    this.P = {
      sky: compile(gl, S.FS_VS, S.SKY_FS, 'sky'),
      mesh: compile(gl, S.MESH_VS, S.MESH_FS, 'mesh'),
      city: compile(gl, S.CITY_VS, S.CITY_FS, 'city'),
      ground: compile(gl, S.GROUND_VS, S.GROUND_FS, 'ground'),
      beam: compile(gl, S.BEAM_VS, S.BEAM_FS, 'beam'),
      part: compile(gl, S.PART_VS, S.PART_FS, 'part'),
      ring: compile(gl, S.RING_VS, S.RING_FS, 'ring'),
      rain: compile(gl, S.RAIN_VS, S.RAIN_FS, 'rain'),
      bar: compile(gl, S.BAR_VS, S.BAR_FS, 'bar'),
      down: compile(gl, S.FS_VS, S.DOWN_FS, 'down'),
      up: compile(gl, S.FS_VS, S.UP_FS, 'up'),
      streak: compile(gl, S.FS_VS, S.STREAK_FS, 'streak'),
      comp: compile(gl, S.FS_VS, S.COMP_FS, 'comp'),
      sign: compile(gl, SIGN_VS, SIGN_FS, 'sign'),
      num: compile(gl, NUM_VS, NUM_FS, 'num'),
    };
  }

  buffers() {
    const gl = this.gl;
    this.emptyVAO = gl.createVertexArray();
    // meshes
    this.meshes = {};
    for (const k of MESH_KEYS) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, MESHES[k], gl.STATIC_DRAW);
      for (let i = 0; i < 3; i++) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12);
      }
      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, ibo);
      for (let i = 0; i < 4; i++) {
        gl.enableVertexAttribArray(3 + i);
        gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, INST_F * 4, i * 16);
        gl.vertexAttribDivisor(3 + i, 1);
      }
      const iboA = gl.createBuffer();
      const vaoA = gl.createVertexArray();
      gl.bindVertexArray(vaoA);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12); }
      gl.bindBuffer(gl.ARRAY_BUFFER, iboA);
      for (let i = 0; i < 4; i++) {
        gl.enableVertexAttribArray(3 + i);
        gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, INST_F * 4, i * 16);
        gl.vertexAttribDivisor(3 + i, 1);
      }
      this.meshes[k] = { vao, ibo, vaoA, iboA, count: MESHES[k].length / 9, op: new Batch(), add: new Batch() };
    }
    // city
    {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, MESHES.box, gl.STATIC_DRAW);
      for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12); }
      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, ibo);
      for (let i = 0; i < 2; i++) {
        gl.enableVertexAttribArray(3 + i);
        gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, 32, i * 16);
        gl.vertexAttribDivisor(3 + i, 1);
      }
      this.cityVAO = { vao, ibo, count: MESHES.box.length / 9, n: 0 };
    }
    // ground
    {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      const x0 = -60, x1 = 70, z0 = -120, z1 = 60;
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([x0, z0, x1, z0, x0, z1, x1, z0, x1, z1, x0, z1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      this.groundVAO = vao;
    }
    const instVAO = (layout, stride) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      let off = 0;
      layout.forEach((sz, i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, sz, gl.FLOAT, false, stride * 4, off * 4);
        gl.vertexAttribDivisor(i, 1);
        off += sz;
      });
      return { vao, buf };
    };
    this.beamV = instVAO([3, 3, 3, 4], 14);
    this.partV = instVAO([4, 4, 4], 12);
    this.ringV = instVAO([4, 4, 2], 10);
    this.barV = instVAO([4, 4], 8);
    this.signV = instVAO([4, 4, 4], 12);
    this.numV = instVAO([4, 4, 2], 10);
    this.nums = new FloatList(10, 256);
    this.numbers = [];
    gl.bindVertexArray(null);
    this.beams = new FloatList(14, 512);
    this.parts = new FloatList(12, 4096);
    this.rings = new FloatList(10, 256);
    this.bars = new FloatList(8, 256);
  }

  glyphTexture() {
    const gl = this.gl;
    const c = document.createElement('canvas');
    c.width = 2048; c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.font = 'italic 900 54px "Avenir Next", "Segoe UI", system-ui, sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    GLYPHS.split('').forEach((ch, i) => x.fillText(ch, (i % 32) * 64 + 32, Math.floor(i / 32) * 64 + 34));
    this.glyphTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.glyphTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  addNumber(x, z, value, style) {
    if (this.numbers.length > 50) this.numbers.shift();
    const cols = { 1: [2.2, 0.5, 1.4], 2: [2.0, 1.2, 2.4], 3: [2.4, 1.1, 0.3], 5: [2.4, 1.9, 0.5], 9: [2.6, 2.1, 0.6], 20: [1.4, 2.6, 2.8], 21: [1.8, 1.4, 3.0], 22: [0.6, 2.6, 2.8], 23: [3.0, 2.2, 0.6] };
    const text = typeof value === 'string' ? value : fmtNum(value);
    const big = typeof value === 'number' ? Math.min(1, Math.log10(Math.max(value, 10)) / 6) : 1;
    this.numbers.push({ x: x + (Math.random() - 0.5) * 0.3, y: 0.9, z, text, col: cols[style] || [2, 2, 2], t: 0, life: 0.9 + big * 0.5, size: 0.28 + big * 0.3 });
  }

  buildNumbers(dt) {
    this.nums.reset();
    for (const n of this.numbers) {
      n.t += dt;
      const f = n.t / n.life;
      const y = n.y + (1 - Math.pow(1 - Math.min(f, 1), 3)) * 1.2;
      const pop = f < 0.12 ? 1 + (0.12 - f) * 6 : 1;
      const a = f > 0.7 ? 1 - (f - 0.7) / 0.3 : 1;
      const L = n.text.length;
      for (let i = 0; i < L; i++) {
        const gi = GLYPHS.indexOf(n.text[i]);
        if (gi < 0) continue;
        this.nums.push(n.x, y, n.z, n.size * pop, gi, i - L / 2, n.col[0], n.col[1], n.col[2], a);
      }
    }
    this.numbers = this.numbers.filter((n) => n.t < n.life);
  }

  signTexture() {
    const gl = this.gl;
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512);
    const signs = [
      ['ネオン', '#ff2a9a', 'bold 92px sans-serif'],
      ['OVERDRIVE', '#29e8ff', 'bold 46px monospace'],
      ['強化', '#ffb02a', 'bold 110px sans-serif'],
      ['電脳', '#9a6bff', 'bold 110px sans-serif'],
    ];
    signs.forEach(([t, col, font], i) => {
      const ox = (i % 2) * 256, oy = Math.floor(i / 2) * 256;
      x.save();
      x.translate(ox + 128, oy + 128);
      x.strokeStyle = col; x.lineWidth = 6;
      x.shadowColor = col; x.shadowBlur = 18;
      x.strokeRect(-118, -118, 236, 236);
      x.fillStyle = col; x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(t, 0, 0);
      x.restore();
    });
    this.signTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.signTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  buildCity(seed) {
    const gl = this.gl;
    const R = rngFrom(seed);
    const out = [];
    const signs = [];
    for (let lx = -36; lx <= 45; lx += 3.2) {
      for (let lz = -90; lz <= 34; lz += 3.2) {
        const cx = lx + (R() - 0.5) * 0.8, cz = lz + (R() - 0.5) * 0.8;
        // keep the board and the camera's view corridor clear
        if (cx > -4.2 && cx < 13.2 && cz > -6 && cz < 40) continue;
        if (cx > -9 && cx < 18 && cz > 12) continue;
        const near = Math.max(0, Math.min(1, (Math.hypot(cx - 4.5, cz - 7) - 6) / 40));
        if (R() < 0.12) continue;
        const w = 1.6 + R() * 1.4, d = 1.6 + R() * 1.4;
        let h = 2 + R() * 6 + near * (10 + R() * 45);
        if (R() < 0.08) h *= 1.8;
        const hue = R(), neon = R() < 0.35 ? 0.5 + R() * 0.8 : 0.0;
        out.push(cx, cz, w, d, h, R() * 100, hue, neon);
        if (h > 14 && R() < 0.22 && cz < -6) {
          signs.push(cx + (R() - 0.5) * w * 0.3, h * (0.4 + R() * 0.4), cz + d / 2 + 0.05, 1.5 + R() * 2.5, Math.floor(R() * 4), 0, 0, 0, ...[[1, 0.2, 0.7], [0.2, 0.9, 1], [1, 0.6, 0.2], [0.6, 0.4, 1]][Math.floor(R() * 4)], R() * 10);
        }
      }
    }
    const arr = new Float32Array(out);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cityVAO.ibo);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    this.cityVAO.n = arr.length / 8;
    this.signData = new Float32Array(signs);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.signV.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.signData, gl.STATIC_DRAW);
    this.signN = this.signData.length / 12;
    // searchlights and flying spinners
    this.searchlights = [];
    for (let i = 0; i < 4; i++) this.searchlights.push({ x: -20 + R() * 50, z: -40 - R() * 30, ph: R() * 6, sp: 0.2 + R() * 0.3 });
    this.spinners = [];
    for (let i = 0; i < 14; i++) this.spinners.push({ y: 6 + R() * 16, z: -60 + R() * 70, x0: -50 + R() * 100, sp: (R() < 0.5 ? -1 : 1) * (3 + R() * 6), col: R() < 0.5 ? [2.5, 0.3, 0.4] : [2.2, 2.0, 2.4], ph: R() * 100 });
  }

  setMap(gridF32, W, H, paths) {
    const gl = this.gl;
    this.W = W; this.H = H;
    this.paths = paths;
    const GW = W + 2, GH = H + 4;
    const data = new Uint8Array(GW * GH * 4);
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const i = z * W + x;
      const o = ((z + 3) * GW + (x + 1)) * 4;
      const t = gridF32[i * 2];
      data[o] = (t === 3 ? 0 : t) * 60;
      data[o + 1] = Math.round(gridF32[i * 2 + 1] * 255);
      data[o + 2] = 128; data[o + 3] = 128;
    }
    // flow directions + off-board entry segments
    for (const pts of paths) {
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
        const dx = Math.sign(bx - ax), dz = Math.sign(bz - az);
        let x = Math.floor(ax), z = Math.floor(az);
        const ex = Math.floor(bx), ez = Math.floor(bz);
        for (let g = 0; g < 100; g++) {
          const gx = x + 1, gz = z + 3;
          if (gx >= 0 && gz >= 0 && gx < GW && gz < GH) {
            const o = (gz * GW + gx) * 4;
            if (z < 0) { data[o] = 60; data[o + 1] = 0; }
            if (data[o + 2] === 128 && data[o + 3] === 128) {
              data[o + 2] = Math.round((dx * 0.5 + 0.5) * 255);
              data[o + 3] = Math.round((dz * 0.5 + 0.5) * 255);
            }
          }
          if (x === ex && z === ez) break;
          x += dx; z += dz;
        }
      }
    }
    if (this.gridTex) gl.deleteTexture(this.gridTex);
    this.gridTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.gridTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, GW, GH, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.core = paths[0][paths[0].length - 1];
    // fx map: R = scorch (8 texels per cell, linear), G = placement coverage heat
    this.fxGW = GW; this.fxGH = GH;
    this.fxW = GW * 8; this.fxH = GH * 8;
    this.fxScorch = new Float32Array(this.fxW * this.fxH);
    this.fxData = new Uint8Array(this.fxW * this.fxH * 4);
    if (this.fxTex) gl.deleteTexture(this.fxTex);
    this.fxTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.fxTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.fxW, this.fxH, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.fxData);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.fxDirty = true; this.fxT = 0; this.heatKey = '';
  }

  // ------------------------------------------------------------ battle scars + coverage map
  addScorch(x, z, r, amt) {
    if (!this.fxScorch) return;
    const W = this.fxW, H = this.fxH;
    const cx = (x + 1) * 8, cz = (z + 3) * 8, R = Math.max(2, r * 8);
    const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(W - 1, Math.ceil(cx + R));
    const z0 = Math.max(0, Math.floor(cz - R)), z1 = Math.min(H - 1, Math.ceil(cz + R));
    for (let zz = z0; zz <= z1; zz++) for (let xx = x0; xx <= x1; xx++) {
      const d = Math.hypot(xx - cx, zz - cz) / R;
      if (d >= 1) continue;
      const n = 0.8 + 0.2 * Math.sin(xx * 0.9 + zz * 0.3) * Math.cos(zz * 1.1 - xx * 0.4);
      const i = zz * W + xx;
      this.fxScorch[i] = Math.min(1, this.fxScorch[i] + amt * (1 - d * d) * n);
    }
    this.fxDirty = true;
  }
  setHeat(cells) { // cells: Float32Array W*H (0..1) or null
    this.heat = cells;
    this.fxDirty = true;
  }
  updateFx(dt) {
    if (!this.fxTex) return;
    this.fxT += dt;
    if (this.fxT < 0.12) return;
    const step = this.fxT; this.fxT = 0;
    const decay = Math.pow(0.94, step); // scars fade over ~30 seconds
    const S = this.fxScorch, D = this.fxData, W = this.fxW;
    let any = false;
    for (let i = 0; i < S.length; i++) {
      if (S[i] > 0.004) { S[i] *= decay; any = true; } else S[i] = 0;
    }
    if (!any && !this.fxDirty) return;
    for (let i = 0; i < S.length; i++) D[i * 4] = S[i] * 255;
    const hw = this.W, hh = this.H, heat = this.heat;
    for (let zz = 0; zz < this.fxH; zz++) {
      const cz = Math.floor(zz / 8) - 3;
      for (let xx = 0; xx < W; xx++) {
        const cx = Math.floor(xx / 8) - 1;
        D[(zz * W + xx) * 4 + 1] = heat && cx >= 0 && cz >= 0 && cx < hw && cz < hh ? heat[cz * hw + cx] * 255 : 0;
      }
    }
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.fxTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, this.fxH, gl.RGBA, gl.UNSIGNED_BYTE, D);
    this.fxDirty = false;
  }

  updateStorm(dt) {
    this.stormT -= dt * (0.3 + this.storm * 1.2);
    if (this.storm > 0.05 && this.stormT <= 0) {
      this.stormT = 1.2 + Math.random() * 3.5;
      const side = Math.random() < 0.5 ? -1 : 1;
      const x = 4.5 + side * (9 + Math.random() * 18), z = -6 + Math.random() * 18;
      const pts = [[x + (Math.random() - 0.5) * 6, 45, z - 10]];
      for (let k = 1; k <= 5; k++) {
        const p = pts[k - 1];
        pts.push([p[0] + (Math.random() - 0.5) * 4 + (x - p[0]) * 0.3, 45 - k * 8.5, p[2] + (z - p[2]) * 0.35 + (Math.random() - 0.5) * 2]);
      }
      this.bolts.push({ pts, t: 0, life: 0.35 });
      this.addLight(x, 6, z, [0.6, 0.7, 1.4], 14, 26, 0.35);
      if (!this.calm) this.flash = Math.max(this.flash, 0.22);
      if (this.onBolt) this.onBolt();
    }
    for (const b of this.bolts) {
      b.t += dt;
      const f = 1 - b.t / b.life;
      const on = f > 0.66 || (f > 0.25 && f < 0.45) ? 1 : 0.35; // double strobe
      for (let k = 1; k < b.pts.length; k++) {
        const a = b.pts[k - 1], c = b.pts[k];
        this.beams.push(a[0], a[1], a[2], c[0], c[1], c[2], 2.2 * on, 2.4 * on, 3.5 * on, 0.35, Math.max(0, f), 1, k * 7.3, 0);
      }
    }
    this.bolts = this.bolts.filter((b) => b.t < b.life);
  }

  // holographic construction scan for builds and upgrades
  addBuild(x, z, kind, level) {
    if (this.builds.length > 12) this.builds.shift();
    this.builds.push({ x, z, kind, t: 0, life: level >= 6 ? 0.9 : 0.6, big: level >= 6 });
  }
  drawBuilds() {
    const M = this.meshes;
    for (const b of this.builds) {
      const f = b.t / b.life, c = TOWER_COLOR[b.kind] || [1, 1, 1];
      const e = 1 - f;
      const h = 0.05 + f * (b.big ? 2.2 : 1.5);
      const r = 0.48 + (b.big ? 0.2 : 0) * Math.sin(f * Math.PI);
      const k = 1.4 * e;
      // scan frame rising up the tower
      const P = [[b.x - r, b.z - r], [b.x + r, b.z - r], [b.x + r, b.z + r], [b.x - r, b.z + r]];
      for (let i = 0; i < 4; i++) {
        const [ax, az] = P[i], [bx, bz] = P[(i + 1) % 4];
        this.beams.push(ax, h, az, bx, h, bz, c[0] * k, c[1] * k, c[2] * k, 0.03, 1, 0, 0, 0);
        this.beams.push(ax, 0.02, az, ax, h, az, c[0] * k * 0.5, c[1] * k * 0.5, c[2] * k * 0.5, 0.015, 1, 0, 0, 0);
      }
      // translucent scan plane
      M.box.add.push(b.x, h, b.z, 0, r * 2, 0.01, r * 2, 0, ...c, 2, 1, 0, 1, 0.35 * e);
    }
  }

  addDying(kind, x, z) {
    if (this.dying.length > 40) this.dying.shift();
    const s = ENEMY_SIZE[kind] || 0.3;
    this.dying.push({ kind, x, z, y: 0.3 + s * 0.6, s, t: 0, life: kind >= 8 ? 0.9 : 0.42, rot: Math.random() * 6 });
  }

  setQuality(q) {
    Object.assign(this.quality, q);
    this.resize(this.cssW, this.cssH, this.dpr, true);
  }

  resize(cssW, cssH, dpr, force = false) {
    const gl = this.gl;
    const scale = this.quality.scale;
    const w = Math.max(64, Math.round(cssW * dpr * scale));
    const h = Math.max(64, Math.round(cssH * dpr * scale));
    this.cssW = cssW; this.cssH = cssH; this.dpr = dpr;
    if (!force && this.w === w && this.h === h) return;
    this.w = w; this.h = h;
    this.canvas.width = w; this.canvas.height = h;
    [this.scene, this.refl, this.streakA, this.streakB, ...(this.mips || [])].forEach((t) => freeTarget(gl, t));
    this.scene = makeTarget(gl, w, h, this.fmt, true);
    if (this.msaaFB) { gl.deleteFramebuffer(this.msaaFB); gl.deleteRenderbuffer(this.msaaC); gl.deleteRenderbuffer(this.msaaD); this.msaaFB = null; }
    if (this.quality.msaa > 0) {
      const samples = Math.min(this.quality.msaa, gl.getParameter(gl.MAX_SAMPLES));
      this.msaaFB = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.msaaFB);
      this.msaaC = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.msaaC);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, this.fmt, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.msaaC);
      this.msaaD = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.msaaD);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.msaaD);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        gl.deleteFramebuffer(this.msaaFB); this.msaaFB = null;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    const rs = this.quality.refl;
    this.refl = rs > 0 ? makeTarget(gl, Math.max(32, Math.round(w * rs)), Math.max(32, Math.round(h * rs)), this.fmt, true) : null;
    this.mips = [];
    let mw = Math.round(w / 2), mh = Math.round(h / 2);
    for (let i = 0; i < this.quality.bloomLevels && mw > 4 && mh > 4; i++) {
      this.mips.push(makeTarget(gl, mw, mh, this.fmt));
      mw = Math.round(mw / 2); mh = Math.round(mh / 2);
    }
    const sw = Math.max(8, Math.round(w / 4)), sh = Math.max(8, Math.round(h / 8));
    this.streakA = makeTarget(gl, sw, sh, this.fmt);
    this.streakB = makeTarget(gl, sw, sh, this.fmt);
    this.fitCamera();
  }

  setSafeArea(topFrac, bottomFrac) {
    this.safe = { top: topFrac, bottom: bottomFrac };
    this.fitCamera();
  }

  // ------------------------------------------------------------ camera
  camMatrices(eye, target, fov, aspect, shift) {
    const P = m4.persp(fov, aspect, 0.3, 260, shift);
    const V = m4.lookAt(eye, target, [0, 1, 0]);
    return { P, V, VP: m4.mul(P, V) };
  }

  fitCamera() {
    if (!this.W || !this.w) return;
    const aspect = this.w / this.h;
    const portrait = aspect < 1;
    const pitch = (portrait ? 54 : 50) * Math.PI / 180;
    const fov = (portrait ? 60 : 44) * Math.PI / 180;
    const tgt = [this.W / 2, 0, this.H / 2 + 0.3];
    const corners = [[-0.2, 0, -0.6], [this.W + 0.2, 0, -0.6], [-0.2, 0, this.H + 0.3], [this.W + 0.2, 0, this.H + 0.3], [-0.2, 1.4, -0.4], [this.W + 0.2, 1.4, -0.4]];
    const yTop = 1 - 2 * this.safe.top, yBot = -1 + 2 * this.safe.bottom;
    const measure = (d) => {
      const eye = [tgt[0], tgt[1] + Math.sin(pitch) * d, tgt[2] + Math.cos(pitch) * d];
      const { VP } = this.camMatrices(eye, tgt, fov, aspect, 0);
      let xmax = 0, ymin = 9, ymax = -9;
      for (const c of corners) {
        const p = m4.xform(VP, c[0], c[1], c[2]);
        xmax = Math.max(xmax, Math.abs(p[0]));
        ymin = Math.min(ymin, p[1]); ymax = Math.max(ymax, p[1]);
      }
      return { xmax, ymin, ymax, eye };
    };
    let lo = 4, hi = 120;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      const m = measure(mid);
      if (m.xmax <= 0.97 && m.ymax - m.ymin <= yTop - yBot) hi = mid; else lo = mid;
    }
    const m = measure(hi);
    this.cam = { pitch, fov, aspect, dist: hi, tgt, shift: (m.ymax + m.ymin) / 2 - (yTop + yBot) / 2 };
  }

  // player zoom / pan on top of the fitted camera
  zoomView(f) {
    const v = this.view;
    v.zoom = Math.max(1, Math.min(2.6, v.zoom * f));
    this.clampView();
  }
  panView(dx, dz) {
    this.view.px += dx; this.view.pz += dz;
    this.clampView();
  }
  clampView() {
    const v = this.view, k = 1 - 1 / v.zoom;
    const mx = (this.W || 0) * 0.5 * k + 0.5 * k, mz = (this.H || 0) * 0.5 * k + 0.5 * k;
    v.px = Math.max(-mx, Math.min(mx, v.px));
    v.pz = Math.max(-mz, Math.min(mz, v.pz));
  }
  settleView() { if (this.view.zoom < 1.06) this.resetView(); }
  resetView() { this.view.zoom = 1; this.view.px = 0; this.view.pz = 0; }

  updateCamera(dt) {
    const c = this.cam;
    const vw = this.view;
    const t = this.time;
    const sway = 0.25;
    const sh = this.shake;
    const jx = (Math.random() - 0.5) * sh * 0.35, jy = (Math.random() - 0.5) * sh * 0.35;
    const f = this.focus, fa = this.calm ? 0 : f.amt * f.amt * (3 - 2 * f.amt);
    const bx = c.tgt[0] + vw.px, bz = c.tgt[2] + vw.pz;
    const cx = bx + (f.x - bx) * fa * 0.7, cz = bz + (f.z - bz) * fa * 0.7;
    const dist = c.dist / vw.zoom * (1 - 0.38 * fa);
    const eye = [cx + Math.sin(t * 0.13) * sway + jx, c.tgt[1] + Math.sin(c.pitch) * dist + jy, cz + Math.cos(c.pitch) * dist];
    const tg = [cx + jx * 0.5, c.tgt[1] + jy * 0.5, cz];
    const M = this.camMatrices(eye, tg, c.fov, c.aspect, c.shift);
    this.eye = eye; this.V = M.V; this.VP = M.VP; this.invVP = m4.inv(M.VP);
    const V = M.V;
    this.right = [V[0], V[4], V[8]];
    this.up = [V[1], V[5], V[9]];
    // mirrored camera for reflections
    const Mi = new Float32Array([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    this.VPm = m4.mul(M.VP, Mi);
    this.shake = Math.max(0, this.shake - dt * 2.2);
  }

  project(x, y, z) {
    const p = m4.xform(this.VP, x, y, z);
    return [(p[0] + 1) / 2, (p[1] + 1) / 2, p[3]];
  }

  pick(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    const nx = ((clientX - r.left) / r.width) * 2 - 1;
    const ny = 1 - ((clientY - r.top) / r.height) * 2;
    const a = m4.xform(this.invVP, nx, ny, -1);
    const b = m4.xform(this.invVP, nx, ny, 1);
    const dy = b[1] - a[1];
    if (Math.abs(dy) < 1e-6) return null;
    const t = -a[1] / dy;
    return { x: a[0] + (b[0] - a[0]) * t, z: a[2] + (b[2] - a[2]) * t };
  }

  // ------------------------------------------------------------ fx hooks
  addShock(x, z, strength, shake = true) {
    this.shocks.push({ x, z, t: 0, s: strength });
    if (this.shocks.length > 8) this.shocks.shift();
    if (shake && !this.calm) this.shake = Math.min(1.6, this.shake + strength * 0.5);
  }
  addLight(x, y, z, c, intensity, radius, life) {
    this.tLights.push({ x, y, z, c, i: intensity, r: radius, life, max: life });
    if (this.tLights.length > 24) this.tLights.shift();
  }

  // ------------------------------------------------------------ scene building
  buildInstances(S) {
    for (const k of MESH_KEYS) { this.meshes[k].op.reset(); this.meshes[k].add.reset(); }
    const M = this.meshes;
    const t = this.time;
    const beat = this.beat;
    const lights = [];
    const T = S.towers, nt = S.towersN;
    this.rings.reset();
    this.beams.reset();
    // core
    if (this.core) {
      const [cx, cz] = this.core;
      const cc = this.coreCol;
      const pulse = 1 + beat * 0.15;
      M.octa.op.push(cx, 0.95 + Math.sin(t * 2) * 0.08, cz, t * 0.8, 0.3 * pulse, 0.42 * pulse, 0.3 * pulse, 0, ...cc, 1.6, 1.4, 0, 0.6, 1);
      M.ring.add.push(cx, 0.9, cz, t, 0.55, 0.04, 0.55, Math.sin(t * 0.7) * 0.5, ...cc, 1.5, 1, 0, 0, 0.8);
      M.ring.add.push(cx, 0.9, cz, -t * 1.3, 0.7, 0.03, 0.7, 1.2 + Math.sin(t) * 0.3, ...cc, 1.2, 1, 0, 0, 0.6);
      M.hex.op.push(cx, 0, cz, 0, 0.45, 0.12, 0.45, 0, ...cc, 1.2, 1, 0, 0, 1);
      lights.push({ x: cx, y: 1.2, z: cz, c: cc, i: 0.7 + beat * 0.5, r: 1.8 });
    }
    // spawn gates
    if (this.paths) for (const p of this.paths) {
      const [x, z] = p[0];
      const gz = Math.max(z, -0.2);
      M.ring.add.push(x, 0.55, 0.0, 0, 0.55, 0.06, 0.55, Math.PI / 2, 1, 0.2, 0.5, 2, 1, 0, 0.3, 0.9);
      M.box.op.push(x - 0.62, 0, 0, 0, 0.1, 1.2, 0.1, 0, 1, 0.2, 0.5, 1.2, 1, 0, 0, 1);
      M.box.op.push(x + 0.62, 0, 0, 0, 0.1, 1.2, 0.1, 0, 1, 0.2, 0.5, 1.2, 1, 0, 0, 1);
      void gz;
    }
    // towers
    for (let i = 0; i < nt; i++) {
      const o = i * 14;
      const x = T[o], z = T[o + 1], kind = T[o + 2], lvl = T[o + 3], br = T[o + 4], aim = T[o + 5], fl = T[o + 6];
      const stars = T[o + 7], buff = T[o + 8], od = T[o + 9], ramp = T[o + 10], reso = T[o + 11], range = T[o + 12], oc = T[o + 13];
      this.towerMesh(x, z, kind, lvl, br, aim, fl, stars, buff, od, ramp, i, oc);
      const c = TOWER_COLOR[kind];
      if (fl > 0.3 && kind !== 4) lights.push({ x, y: 1, z, c, i: fl * (1 + lvl * 0.3), r: 1.6 });
      if (kind === 4) this.rings.push(x, z, range, 0, c[0] * 0.6, c[1] * 0.6, c[2] * 0.6, br === 2 ? 0.8 : 1, 6, 0);
      if (kind === 5) this.rings.push(x, z, range, 0, c[0], c[1] * 0.7, c[2] * 0.3, 0.8, 7, 0);
      if (i === this.selTower) this.rings.push(x, z, range, 0, 0.6, 1.0, 1.0, 1, 5, 0);
      if (od >= 1.5) {
        // OVERCHARGE aura: a spinning crown, a beam into the sky and a shimmering range ring
        M.ring.add.push(x, 1.3 + 0.1 * Math.sin(t * 8), z, t * 6, 0.55, 0.05, 0.55, 0, c[0] * 1.4, c[1] * 1.4, c[2] * 1.4, 2.5, 1, 0, 0, 1);
        M.ring.add.push(x, 0.08, z, -t * 4, 0.8, 0.03, 0.8, 0, 2, 2, 2, 2, 1, 0, 0, 0.6);
        this.beams.push(x, 0.5, z, x, 9, z, c[0], c[1], c[2], 0.06 + 0.03 * Math.sin(t * 20), 1, 0, 0, 0);
        this.rings.push(x, z, range, 0, c[0] * 1.5, c[1] * 1.5, c[2] * 1.5, 0.6 + 0.4 * Math.sin(t * 12), 0, 0);
        lights.push({ x, y: 1.4, z, c, i: 2.2, r: 2.4 });
      }
      // resonance links to adjacent towers of other kinds
      for (let j = i + 1; j < nt; j++) {
        const q = j * 14;
        if (Math.abs(T[q] - x) < 1.1 && Math.abs(T[q + 1] - z) < 1.1 && T[q + 2] !== kind) {
          const c2 = TOWER_COLOR[T[q + 2]];
          const pulse = 0.5 + 0.5 * Math.sin(t * 3 + i + j);
          this.beams.push(x, 0.12, z, T[q], 0.12, T[q + 1], (c[0] + c2[0]) * 0.4 * pulse, (c[1] + c2[1]) * 0.4 * pulse, (c[2] + c2[2]) * 0.4 * pulse, 0.025, 1, 0, 0, 0);
        }
      }
      void reso;
    }
    // ghost tower preview
    if (this.ghost) {
      const g = this.ghost;
      const c = g.valid ? TOWER_COLOR[g.kind] : [1, 0.1, 0.2];
      M.hex.add.push(g.x, 0, g.z, 0, 0.44, 0.1, 0.44, 0, ...c, 1.5, 0.5, 1, 0, 0.6 + 0.3 * Math.sin(t * 8));
      M.oct8.add.push(g.x, 0.1, g.z, 0, 0.2, 0.6, 0.2, 0, ...c, 1.5, 0.5, 1, 0, 0.5);
      this.rings.push(g.x, g.z, g.range, 0, ...c, 1, 5, 0);
    }
    // enemies
    const E = S.enemies, ne = S.enemiesN;
    const seen = new Set();
    for (let i = 0; i < ne; i++) {
      const o = i * 12;
      const x = E[o], y = E[o + 1], z = E[o + 2], kind = E[o + 3], rot = E[o + 4];
      const hp = E[o + 5], sh = E[o + 6], hit = E[o + 7], sz = E[o + 8], flags = E[o + 9], uid = E[o + 11];
      seen.add(uid);
      let hd = this.enemyHeading.get(uid);
      if (!hd) { hd = { x, z, a: Math.PI / 2 }; this.enemyHeading.set(uid, hd); }
      const dx = x - hd.x, dz = z - hd.z;
      if (dx * dx + dz * dz > 1e-5) {
        const ta = Math.atan2(dz, dx);
        let da = ta - hd.a; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
        hd.a += da * 0.25;
      }
      hd.x = x; hd.z = z;
      this.enemyMesh(x, y, z, kind, rot, hp, sh, hit, sz, flags, hd.a, lights);
      if ((hp < 0.999 || sh > 0) && !(flags & 1)) {
        const boss = kind >= 8 ? 1 : 0;
        this.bars.push(x, y + sz * (boss ? 1.4 : 1.1) + 0.25, z, boss ? 1.3 : 0.5, hp, sh, 1, boss);
      }
    }
    if (this.enemyHeading.size > ne + 200) for (const k of this.enemyHeading.keys()) if (!seen.has(k)) this.enemyHeading.delete(k);
    // glitch dissolve: two chromatic copies slide apart, stretch and fade
    for (const d of this.dying) {
      const f = d.t / d.life;
      const jit = (Math.random() - 0.5) * 0.25 * f;
      const sc = d.s * (1 + f * 0.5);
      this.enemyMesh(d.x - 0.12 * f + jit, d.y + f * 0.4, d.z, d.kind, d.rot, 1, 0, 0, sc, 0, 0, lights, Math.min(0.99, f), [1.0, 0.15, 0.7]);
      this.enemyMesh(d.x + 0.12 * f - jit, d.y + f * 0.4, d.z, d.kind, d.rot + 0.3, 1, 0, 0, sc, 0, 0, lights, Math.min(0.99, f), [0.1, 0.9, 1.0]);
    }
    if (this.mark) {
      const m = this.mark;
      this.rings.push(m.x, m.z, 0.55 + 0.06 * Math.sin(t * 10), 0, 2.5, 0.25, 0.35, 1, 5, 0);
      this.rings.push(m.x, m.z, 0.3, 0.05, 2.0, 0.2, 0.3, 0.6 + 0.4 * Math.sin(t * 14), 0, 0);
    }
    this.drawBuilds();
    return lights;
  }

  towerMesh(x, z, kind, lvl, br, aim, fl, stars, buff, od, ramp, idx, oc = 0) {
    const M = this.meshesScaled(x, z, 1.22), t = this.time, beat = this.beat;
    const c = TOWER_COLOR[kind];
    let col = c;
    if (kind === 4 && br === 2) col = [0.3, 1.0, 0.45];
    if (kind === 4 && br === 1) col = [0.6, 0.85, 1.0];
    const ei = 1.0 + lvl * 0.18 + od * 0.8 + Math.min(oc, 10) * 0.08;
    const big = 1 + (lvl - 1) * 0.04;
    const flash = fl * 0.5;
    // pad
    M.hex.op.push(x, 0, z, 0, 0.44, 0.1, 0.44, 0, ...col, ei * 0.9, 1, 0, 0, 1);
    // level pips around the pad
    for (let i = 0; i < lvl; i++) {
      const a = -Math.PI / 2 + (i - (lvl - 1) / 2) * 0.32;
      M.box.op.push(x + Math.cos(a) * 0.36, 0.1, z - Math.sin(a) * 0.36 * -1, -a, 0.07, 0.03, 0.04, 0, ...(i >= 3 ? [1, 0.85, 0.3] : col), 2, 1, 0, 0, 1);
    }
    const ca = Math.cos(aim), sa = Math.sin(aim);
    if (kind === 0) {
      const h = 0.38 + lvl * 0.05;
      M.oct8.op.push(x, 0.1, z, 0, 0.15 * big, h, 0.15 * big, 0, ...col, ei, 1, 0, flash, 1);
      const ty = 0.1 + h;
      M.box.op.push(x, ty, z, aim, 0.32, 0.16, 0.24, 0, ...col, ei, 1, 0, flash, 1);
      if (br === 2) {
        const spin = t * (4 + ramp * 20);
        for (let k = 0; k < 3; k++) {
          const a = spin + k * 2.094;
          const py = Math.cos(a) * 0.05, pp = Math.sin(a) * 0.05;
          M.box.op.push(x + ca * 0.3 - sa * pp, ty + 0.06 + py, z + sa * 0.3 + ca * pp, aim, 0.38, 0.035, 0.035, 0, ...col, ei * 1.3, 1, 0, fl, 1);
        }
      } else {
        M.box.op.push(x + ca * 0.27, ty + 0.06, z + sa * 0.27, aim, 0.34, 0.05, 0.05, 0, ...col, ei * 1.2, 1, 0, fl, 1);
      }
      if (br === 1) {
        const n = lvl === 4 ? 2 : lvl === 5 ? 3 : 5;
        for (let k = 0; k < n; k++) {
          const a = t * 1.5 + (k / n) * Math.PI * 2;
          const hc = hsv(k / n + t * 0.1);
          M.octa.add.push(x + Math.cos(a) * 0.36, ty + 0.25 + Math.sin(t * 3 + k) * 0.05, z + Math.sin(a) * 0.36, t * 2, 0.05, 0.1, 0.05, 0, ...hc, 2.5, 1, 0, 0, 1);
        }
      }
    } else if (kind === 1) {
      const h = 0.3 + lvl * 0.05;
      M.box.op.push(x, 0.1, z, aim, 0.3, h, 0.3, 0, ...col, ei, 1, 0, flash, 1);
      const ty = 0.1 + h;
      if (br === 1) {
        // orbital uplink
        M.cone.op.push(x, ty, z, t * 0.5, 0.16, 0.6 + lvl * 0.1, 0.16, 0, ...col, ei * 1.2, 1, 0, flash, 1);
        M.ring.add.push(x, ty + 0.15, z, t, 0.34, 0.03, 0.34, 0.3 * Math.sin(t), ...col, 2, 1, 0, fl, 1);
        M.ico.add.push(x, ty + 0.75 + lvl * 0.1, z, t, 0.07, 0.07, 0.07, 0, ...col, 3, 1, 0, fl, 1);
      } else {
        const L = br === 2 ? 1.25 : 0.9;
        M.box.op.push(x + ca * L * 0.35, ty + 0.05, z + sa * L * 0.35, aim, L, 0.08, 0.08, 0, ...col, ei * 1.3, 1, 0, fl, 1);
        const nc = Math.min(lvl, 5);
        for (let k = 0; k < nc; k++) {
          const f = -0.05 + (k / Math.max(nc - 1, 1)) * L * 0.65;
          M.ring.op.push(x + ca * f, ty + 0.05, z + sa * f, aim - Math.PI / 2, 0.08, 0.04, 0.08, Math.PI / 2, ...col, ei * 1.4, 1, 0, fl, 1);
        }
        if (br === 2) {
          for (const s of [-1, 1]) M.box.op.push(x + ca * L * 0.35 - sa * 0.07 * s, ty + 0.05, z + sa * L * 0.35 + ca * 0.07 * s, aim, L * 0.9, 0.03, 0.02, 0, 1, 0.6, 1, 2.2, 1, 0, fl, 1);
        }
      }
    } else if (kind === 2) {
      M.cyl.op.push(x, 0.1, z, 0, 0.2, 0.18, 0.2, 0, ...col, ei, 1, 0, flash, 1);
      M.ring.op.push(x, 0.3, z, 0, 0.27, 0.05, 0.27, 0, ...col, ei * 1.2, 1, 0, flash, 1);
      M.cyl.op.push(x, 0.28, z, 0, 0.12, 0.3 + lvl * 0.04, 0.12, 0, ...col, ei, 1, 0, flash, 1);
      const ty = 0.6 + lvl * 0.04;
      M.ring.op.push(x, ty - 0.12, z, 0, 0.2, 0.04, 0.2, 0, ...col, ei * 1.2, 1, 0, flash, 1);
      const orb = 0.12 + (br === 1 ? 0.03 * (lvl - 3) : 0);
      M.ico.add.push(x, ty + 0.12, z, t * 2, orb, orb, orb, 0, 1.2, 1.1, 2.5, 3, 1, 0, fl, 1);
      if (br === 1) {
        M.ring.add.push(x, ty + 0.12, z, t * 2.5, 0.28, 0.02, 0.28, 1.1 + Math.sin(t) * 0.4, ...col, 2.5, 1, 0, fl, 1);
        if (lvl >= 5) M.ring.add.push(x, ty + 0.12, z, -t * 2, 0.34, 0.02, 0.34, -0.9, ...col, 2.5, 1, 0, fl, 1);
      } else if (br === 2) {
        for (let k = 0; k < lvl - 3; k++) M.ring.add.push(x, 0.25 + k * 0.08, z, 0, 0.45 + k * 0.05 + beat * 0.03, 0.015, 0.45 + k * 0.05 + beat * 0.03, 0, 0.6, 0.7, 1.4, 2, 1, 0, 0, 0.8);
      }
    } else if (kind === 3) {
      M.cyl.op.push(x, 0.1, z, 0, 0.3, 0.22, 0.3, 0, ...col, ei, 1, 0, flash, 1);
      M.ring.op.push(x, 0.3, z, 0, 0.31, 0.04, 0.31, 0, ...col, ei * 1.2, 1, 0, flash, 1);
      const n = br === 2 ? (lvl === 4 ? 2 : lvl === 5 ? 3 : 4) : 1;
      for (let k = 0; k < n; k++) {
        const off = (k - (n - 1) / 2) * 0.12;
        M.cyl.op.push(x - sa * off, 0.3, z + ca * off, aim - Math.PI / 2, 0.07, 0.42 + lvl * 0.03, 0.07, 0.65, ...col, ei * 1.2, 1, 0, fl, 1);
      }
      if (br === 1) {
        const s = 0.1 + (lvl - 3) * 0.04;
        M.ico.add.push(x, 0.42, z, t, s, s, s, 0, 1.5, 0.6, 0.15, 3, 1, 0, fl, 1);
      }
    } else if (kind === 4) {
      M.cyl.op.push(x, 0.1, z, 0, 0.12, 0.2, 0.12, 0, ...col, ei, 1, 0, 0, 1);
      const hy = 0.7 + Math.sin(t * 2 + idx) * 0.06;
      const s = 1 + (lvl - 1) * 0.08;
      M.octa.op.push(x, hy, z, t * 0.9, 0.13 * s, 0.32 * s, 0.13 * s, 0, ...col, ei * 1.3, 0.8, 0.6, flash, 1);
      const ns = 2 + lvl;
      for (let k = 0; k < ns; k++) {
        const a = t * 1.2 + (k / ns) * Math.PI * 2;
        M.tetra.add.push(x + Math.cos(a) * 0.32, hy + Math.sin(a * 2 + t) * 0.12, z + Math.sin(a) * 0.32, a * 2, 0.045, 0.045, 0.045, 0, ...col, 2.5, 1, 0, 0, 1);
      }
    } else {
      const s = 1 + (lvl - 1) * 0.04;
      M.box.op.push(x, 0.1, z, 0, 0.5 * s, 0.4 * s, 0.38 * s, 0, ...col, ei, 1, 0, flash, 1);
      const p = 1 + beat * 0.25;
      M.ring.add.push(x, 0.3 * s, z + 0.2 * s, 0, 0.13 * p, 0.03, 0.13 * p, Math.PI / 2, ...col, 2.5, 1, 0, fl, 1);
      M.ring.add.push(x, 0.3 * s, z + 0.2 * s, 0, 0.07 * p, 0.03, 0.07 * p, Math.PI / 2, 1, 0.3, 1, 2.5, 1, 0, fl, 1);
      if (br === 1) {
        M.box.op.push(x, 0.1 + 0.4 * s, z, 0, 0.42 * s, 0.3 * s, 0.32 * s, 0, ...col, ei, 1, 0, flash, 1);
        M.ring.add.push(x, 0.65 * s, z + 0.17 * s, 0, 0.1 * p, 0.03, 0.1 * p, Math.PI / 2, ...col, 2.5, 1, 0, fl, 1);
      } else if (br === 2) {
        M.pyr.add.push(x, 0.5 * s, z, t, 0.2, 0.35 + beat * 0.1, 0.2, 0, 1, 0.3, 1, 2.5, 1, 0.6, 0, 1);
      }
    }
    // overdrive aura / ultimate halo
    if (lvl >= 6) {
      M.ring.add.push(x, 1.25 + Math.sin(t * 2 + idx) * 0.05, z, t * 1.5, 0.22, 0.015, 0.22, 0.25 * Math.sin(t + idx), ...col, 1.1, 1, 0, 0, 0.8);
      M.ring.add.push(x, 1.25 + Math.sin(t * 2 + idx) * 0.05, z, -t * 2, 0.16, 0.015, 0.16, -0.3 * Math.sin(t + idx), ...col, 1.1, 1, 0, 0, 0.8);
      this.beams.push(x, 0.3, z, x, 3.5, z, col[0] * 0.6, col[1] * 0.6, col[2] * 0.6, 0.06, 1, 2, 0, 0);
    }
    for (let k = 0; k < Math.min(oc, 5); k++) {
      const a = t * (1.2 + k * 0.3) + k * 1.3;
      M.octa.add.push(x + Math.cos(a) * 0.5, 0.25 + k * 0.12, z + Math.sin(a) * 0.5, a, 0.035, 0.06, 0.035, 0, 1, 0.8, 0.25, 3, 1, 0, 0, 1);
    }
    if (buff > 0) M.ring.add.push(x, 0.12, z, -t, 0.48, 0.015, 0.48, 0, 1, 0.8, 0.2, 1.5 * Math.min(1, buff * 2), 1, 0, 0, 0.6);
    for (let k = 0; k < stars; k++) {
      M.octa.add.push(x - 0.16 + k * 0.16, 1.15 + lvl * 0.05, z, t * 2 + k, 0.04, 0.06, 0.04, 0, 1, 0.8, 0.2, 3, 1, 0, 0, 1);
    }
    if (od > 0) M.cyl.add.push(x, 0, z, 0, 0.46, 0.9 + this.beat * 0.3, 0.46, 0, ...col, 0.6, 0, 1, 0, 0.35);
  }

  // Returns mesh batches whose push() scales geometry about the anchor (ax, 0, az).
  meshesScaled(ax, az, k) {
    if (!this._scaled) {
      this._scaled = {};
      for (const key of MESH_KEYS) {
        const m = this.meshes[key];
        const wrap = (batch) => ({
          push: (x, y, z, ry, sx, sy, sz, rx, ...rest) => batch.push(this._ax + (x - this._ax) * this._k, y * this._k, this._az + (z - this._az) * this._k, ry, sx * this._k, sy * this._k, sz * this._k, rx, ...rest),
        });
        this._scaled[key] = { op: wrap(m.op), add: wrap(m.add) };
      }
    }
    this._ax = ax; this._az = az; this._k = k;
    return this._scaled;
  }

  enemyMesh(x, y, z, kind, rot, hp, sh, hit, s, flags, heading, lights, dis = 0, tint = null) {
    const M = this.meshes, t = this.time;
    s *= 1.25;
    let c = tint || ENEMY_COLOR[kind];
    const cloaked = flags & 1, slowed = flags & 2, stunned = flags & 4, amped = flags & 8;
    const elite = (flags >> 4) & 7;
    if (slowed) c = [c[0] * 0.5 + 0.3, c[1] * 0.5 + 0.5, c[2] * 0.5 + 0.6];
    let flash = hit * 0.8 + (stunned ? 0.3 + 0.3 * Math.sin(t * 40) : 0);
    let holo = amped ? 0.8 : 0;
    const ei = 2.4;
    let B = cloaked ? 'add' : 'op';
    let alpha = cloaked ? 0.22 + 0.1 * Math.sin(t * 10 + x) : 1;
    if (dis > 0) { B = 'add'; alpha = (1 - dis) * 0.85; holo = 1; flash = 1 - dis; }
    if (elite && !dis) {
      // elite crown: a spinning gold/trait-coloured halo and an aura light
      const ec = ELITE_COLOR[elite];
      M.ring.add.push(x, y + s * 0.95, z, t * 3, s * 0.6, 0.05, s * 0.6, 0, ...ec, 3, 1, 0, 0, 1);
      M.ring.add.push(x, 0.05, z, -t * 2, s * 1.1, 0.03, s * 1.1, 0, ...ec, 2, 1, 0, 0, 0.7);
      if (lights.length < 40) lights.push({ x, y: y + 0.4, z, c: ec, i: 1.2, r: 1.6 });
      s *= 1.12;
    }
    if ((flags & 256) && !dis) {
      // enraged boss: red-hot tint, double counter-spinning spike rings, a pulsing red light
      const p = 0.5 + 0.5 * Math.sin(t * 9);
      c = [Math.min(1.6, c[0] * 0.4 + 1.1), c[1] * 0.25, c[2] * 0.35 + 0.1];
      M.ring.add.push(x, y, z, t * 5, s * 1.3, 0.06, s * 1.3, 0, 1.6, 0.1, 0.25, 3, 1, 0, 0, 0.7 + 0.3 * p);
      M.ring.add.push(x, y + s * 0.4, z, -t * 4, s * 1.0, 0.05, s * 1.0, 0.4, 1.4, 0.35, 0.05, 3, 1, 0, 0, 0.6);
      if (lights.length < 40) lights.push({ x, y: y + 0.2, z, c: [1.5, 0.1, 0.25], i: 1.5 + p, r: 3 });
      flash += 0.15 * p;
    }
    if (cloaked) flash = 0;
    switch (kind) {
      case 0: M.octa[B].push(x, y, z, rot, s * 0.75, s, s * 0.75, 0, ...c, ei, 1, flash, holo, alpha); break;
      case 1: M.cone[B].push(x, y - s * 0.3, z, heading - Math.PI / 2, s * 0.55, s * 1.8, s * 0.55, Math.PI / 2, ...c, ei, 1, flash, holo, alpha); break;
      case 2:
        M.box[B].push(x, y - s * 0.7, z, rot * 0.3, s * 1.4, s * 1.4, s * 1.4, 0, ...c, ei, 1, flash, holo, alpha);
        M.box.add.push(x, y - s * 0.35, z, -rot * 0.5, s * 0.7, s * 0.7, s * 0.7, 0, ...c, 2.5, 1, 0, 0, 0.8);
        break;
      case 3: M.tetra[B].push(x, y, z, rot * 2, s, s, s, rot, ...c, ei, 1, flash, holo, alpha); break;
      case 4:
        M.ico[B].push(x, y, z, rot, s * 0.8, s * 0.8, s * 0.8, 0, ...c, ei, 1, flash, holo, alpha);
        if (sh > 0) M.ico.add.push(x, y, z, -rot, s * 1.35, s * 1.35, s * 1.35, 0.5, 0.3, 0.6, 1.4, 1.2, 0, 0, 0.6, 0.25 + sh * 0.35);
        break;
      case 5:
        for (let k = 0; k < 3; k++) {
          const a = rot + k * 2.094;
          M.octa[B].push(x + Math.cos(a) * s * 0.45, y, z + Math.sin(a) * s * 0.45, rot, s * 0.4, s * 0.55, s * 0.4, 0, ...c, ei, 1, flash, holo, alpha);
        }
        break;
      case 6: M.octa[B].push(x, y, z, rot, s * 0.6, s * 1.1, s * 0.6, 0, ...c, ei, 1, flash, 0.6, alpha); break;
      case 7:
        M.box[B].push(x, y - s * 0.6, z, rot, s * 0.4, s * 1.2, s * 0.4, 0, ...c, ei, 1, flash, holo, alpha);
        M.box[B].push(x, y - 0.0, z, rot, s * 1.2, s * 0.4, s * 0.4, 0, ...c, ei, 1, flash, holo, alpha);
        M.ico.add.push(x, y, z, 0, s * (0.9 + 0.2 * Math.sin(t * 5)), s * 0.2, s * (0.9 + 0.2 * Math.sin(t * 5)), 0, ...c, 1.5, 0, 0, 0, 0.3);
        break;
      case 8:
        M.box[B].push(x, y - s * 0.6, z, heading, s * 1.3, s * 1.1, s * 1.1, 0, ...c, ei, 1, flash, holo, 1);
        M.ring.add.push(x, y, z, rot, s * 0.95, 0.05, s * 0.95, Math.sin(rot) * 0.4, ...c, 2.5, 1, 0, 0, 1);
        M.ring.add.push(x, y, z, -rot, s * 1.15, 0.04, s * 1.15, 1.2, ...c, 2.5, 1, 0, 0, 1);
        lights.push({ x, y: y + 0.5, z, c, i: 2, r: 2.2 });
        break;
      case 9:
        M.ico[B].push(x, y, z, rot * 0.5, s * 0.8, s * 0.8, s * 0.8, 0, ...c, ei, 1, flash, holo, 1);
        for (let k = 0; k < 4; k++) {
          const a = rot * 1.5 + k * 1.571;
          M.box.op.push(x + Math.cos(a) * s * 1.2, y + Math.sin(a * 2) * 0.2, z + Math.sin(a) * s * 1.2, a, s * 0.3, s * 0.3, s * 0.3, a, ...c, 2, 1, flash, 0, 1);
        }
        if (sh > 0) M.ico.add.push(x, y, z, -rot, s * 1.5, s * 1.5, s * 1.5, 0.5, 0.3, 0.6, 1.4, 1.2, 0, 0, 0.6, 0.2 + sh * 0.3);
        lights.push({ x, y: y + 0.5, z, c, i: 2.5, r: 2.6 });
        break;
      default:
        M.octa[B].push(x, y + 0.2, z, rot * 0.4, s * 0.9, s * 1.3, s * 0.9, 0, ...c, ei, 1, flash, holo, 1);
        M.ico.add.push(x, y + 0.2, z, rot, s * 0.45, s * 0.45, s * 0.45, 0, 1, 1, 1, 3, 1, 0, 0, 1);
        for (let k = 0; k < 3; k++) M.ring.add.push(x, y + 0.2, z, rot * (k + 1) * 0.6, s * (1.2 + k * 0.25), 0.05, s * (1.2 + k * 0.25), 0.6 * k + Math.sin(t + k), ...c, 2.5, 1, 0, 0, 1);
        if (sh > 0) M.ico.add.push(x, y + 0.2, z, -rot, s * 1.8, s * 1.8, s * 1.8, 0.5, 0.8, 0.3, 1.4, 1.2, 0, 0, 0.6, 0.2 + sh * 0.3);
        lights.push({ x, y: y + 0.5, z, c, i: 3.5, r: 3.5 });
    }
  }

  // ------------------------------------------------------------ frame
  frame(dt, S) {
    const gl = this.gl;
    this.time += dt;
    this.updateCamera(dt);
    this.bars.reset();
    const lights = this.buildInstances(S);
    // fx arrays from wasm
    this.parts.reset();
    this.parts.pushArr(S.parts, S.partsN);
    this.beams.pushArr(S.beams, S.beamsN);
    for (const d of this.dying) d.t += dt;
    this.dying = this.dying.filter((d) => d.t < d.life);
    for (const b of this.builds) b.t += dt;
    this.builds = this.builds.filter((b) => b.t < b.life);
    this.updateStorm(dt);
    this.updateFx(dt);
    this.rings.pushArr(S.rings, S.ringsN);
    // ambient city life: spinners + searchlights
    for (const sp of this.spinners) {
      let x = sp.x0 + (this.time * sp.sp + sp.ph) % 120;
      if (x > 60) x -= 120;
      if (x < -60) x += 120;
      this.parts.push(x, sp.y, sp.z, 0.18, ...sp.col, 1, sp.sp, 0, 0, 1);
      this.parts.push(x - Math.sign(sp.sp) * 0.5, sp.y, sp.z, 0.08, 2.0, 0.4, 0.2, 0.8, 0, 0, 0, 0);
    }
    for (const s of this.searchlights) {
      const a = Math.sin(this.time * s.sp + s.ph) * 0.5;
      const dx = Math.sin(a) * 40, dz = 15;
      this.beams.push(s.x, 0, s.z, s.x + dx, 70, s.z + dz, 0.12, 0.15, 0.3, 2.2, 1, 2, 0, 0);
    }
    // transient lights
    for (const L of this.tLights) {
      L.life -= dt;
      const f = Math.max(0, L.life / L.max);
      lights.push({ x: L.x, y: L.y, z: L.z, c: L.c, i: L.i * f * f, r: L.r });
    }
    this.tLights = this.tLights.filter((l) => l.life > 0);
    lights.sort((a, b) => b.i - a.i);
    const LP = new Float32Array(64), LC = new Float32Array(64);
    const ln = Math.min(16, lights.length);
    for (let i = 0; i < ln; i++) {
      const l = lights[i];
      LP.set([l.x, l.y, l.z, l.r], i * 4);
      LC.set([l.c[0] * l.i, l.c[1] * l.i, l.c[2] * l.i, 0], i * 4);
    }
    this.L = { LP, LC, ln };

    // upload instances
    for (const k of MESH_KEYS) {
      const m = this.meshes[k];
      if (m.op.n) { gl.bindBuffer(gl.ARRAY_BUFFER, m.ibo); gl.bufferData(gl.ARRAY_BUFFER, m.op.data.subarray(0, m.op.n * INST_F), gl.DYNAMIC_DRAW); }
      if (m.add.n) { gl.bindBuffer(gl.ARRAY_BUFFER, m.iboA); gl.bufferData(gl.ARRAY_BUFFER, m.add.data.subarray(0, m.add.n * INST_F), gl.DYNAMIC_DRAW); }
    }
    const up = (v, list) => { gl.bindBuffer(gl.ARRAY_BUFFER, v.buf); gl.bufferData(gl.ARRAY_BUFFER, list.data.subarray(0, list.n * list.stride), gl.DYNAMIC_DRAW); };
    this.buildNumbers(dt);
    up(this.beamV, this.beams); up(this.partV, this.parts); up(this.ringV, this.rings); up(this.barV, this.bars); up(this.numV, this.nums);

    const fog = [0.06, 0.016, 0.1];
    this.fog = fog;
    // ---------------- reflection pass
    if (this.refl) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.refl.fb);
      gl.viewport(0, 0, this.refl.w, this.refl.h);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      this.drawWorld(true);
    }
    // ---------------- main pass
    if (this.msaaFB) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.msaaFB);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.scene.fb);
    }
    gl.viewport(0, 0, this.w, this.h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.drawWorld(false);
    if (this.msaaFB) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msaaFB);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.scene.fb);
      gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    this.post(dt);
  }

  common(p, mirror) {
    const gl = this.gl, u = p.u;
    gl.useProgram(p.p);
    if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, mirror ? this.VPm : this.VP);
    if (u.uCam) gl.uniform3f(u.uCam, this.eye[0], mirror ? -this.eye[1] : this.eye[1], this.eye[2]);
    if (u.uTime) gl.uniform1f(u.uTime, this.time);
    if (u.uBeat) gl.uniform1f(u.uBeat, this.beat);
    if (u.uMirror) gl.uniform1f(u.uMirror, mirror ? 1 : 0);
    if (u.uFog) gl.uniform3fv(u.uFog, this.fog);
    if (u.uFogD) gl.uniform1f(u.uFogD, 0.016);
    if (u.uFogStart) gl.uniform1f(u.uFogStart, (this.cam ? this.cam.dist : 20) + 6);
    if (u.uLP) { gl.uniform4fv(u.uLP, this.L.LP); gl.uniform4fv(u.uLC, this.L.LC); gl.uniform1i(u.uLN, this.L.ln); }
    if (u.uRight) {
      const r = this.right, up = this.up;
      gl.uniform3f(u.uRight, r[0], mirror ? -r[1] : r[1], r[2]);
      if (u.uUp) gl.uniform3f(u.uUp, up[0], mirror ? -up[1] : up[1], up[2]);
    }
  }

  drawWorld(mirror) {
    const gl = this.gl;
    gl.disable(gl.CULL_FACE);
    // sky
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    this.common(this.P.sky, mirror);
    gl.uniformMatrix4fv(this.P.sky.u.uInvVP, false, this.invVP);
    gl.bindVertexArray(this.emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // city
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    this.common(this.P.city, mirror);
    gl.bindVertexArray(this.cityVAO.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, this.cityVAO.count, this.cityVAO.n);
    // ground
    if (!mirror) {
      const p = this.P.ground;
      this.common(p, false);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.gridTex); gl.uniform1i(p.u.uGrid, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.refl ? this.refl.tex : this.gridTex); gl.uniform1i(p.u.uRefl, 1);
      if (p.u.uFx) { gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.fxTex || this.gridTex); gl.uniform1i(p.u.uFx, 2); gl.uniform2f(p.u.uFxSize, this.fxGW || 1, this.fxGH || 1); gl.activeTexture(gl.TEXTURE0); }
      gl.uniform1f(p.u.uReflOn, this.refl ? 1 : 0);
      gl.uniform2f(p.u.uRes, this.w, this.h);
      gl.uniform2f(p.u.uBoard, this.W, this.H);
      gl.uniform4fv(p.u.uSel, this.sel);
      gl.uniform4fv(p.u.uHover, this.hover);
      gl.uniform1f(p.u.uDanger, this.danger);
      gl.uniform1f(p.u.uOD, this.od);
      gl.uniform3fv(p.u.uCoreCol, this.coreCol);
      gl.bindVertexArray(this.groundVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    // opaque meshes
    const mp = this.P.mesh;
    this.common(mp, mirror);
    gl.uniform1f(mp.u.uAdditive, 0);
    for (const k of MESH_KEYS) {
      const m = this.meshes[k];
      if (!m.op.n) continue;
      gl.bindVertexArray(m.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, m.count, m.op.n);
    }
    // additive layer
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    if (!mirror && this.rings.n) {
      this.common(this.P.ring, false);
      gl.bindVertexArray(this.ringV.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.rings.n);
    }
    // holo signs
    if (this.signN) {
      const sp = this.P.sign;
      this.common(sp, mirror);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.signTex); gl.uniform1i(sp.u.uTex, 0);
      gl.bindVertexArray(this.signV.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.signN);
    }
    this.common(mp, mirror);
    gl.uniform1f(mp.u.uAdditive, 1);
    for (const k of MESH_KEYS) {
      const m = this.meshes[k];
      if (!m.add.n) continue;
      gl.bindVertexArray(m.vaoA);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, m.count, m.add.n);
    }
    if (this.beams.n) {
      this.common(this.P.beam, mirror);
      gl.bindVertexArray(this.beamV.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 34, this.beams.n);
    }
    if (this.parts.n) {
      this.common(this.P.part, mirror);
      gl.bindVertexArray(this.partV.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.parts.n);
    }
    if (!mirror && this.quality.rain > 0) {
      const rp = this.P.rain;
      this.common(rp, false);
      gl.uniform3f(rp.u.uCenter, this.W / 2, 0, this.H / 2 + 2);
      gl.bindVertexArray(this.emptyVAO);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.quality.rain);
    }
    if (!mirror && this.nums.n) {
      gl.disable(gl.DEPTH_TEST);
      const np = this.P.num;
      this.common(np, false);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.glyphTex); gl.uniform1i(np.u.uTex, 0);
      gl.bindVertexArray(this.numV.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.nums.n);
      gl.enable(gl.DEPTH_TEST);
    }
    if (!mirror && this.bars.n) {
      gl.disable(gl.DEPTH_TEST);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      this.common(this.P.bar, false);
      gl.bindVertexArray(this.barV.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.bars.n);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  post(dt) {
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.emptyVAO);
    const fs = (target) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
      gl.viewport(0, 0, target ? target.w : this.w, target ? target.h : this.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    // downsample chain
    const dp = this.P.down;
    gl.useProgram(dp.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(dp.u.uTex, 0);
    let src = this.scene;
    gl.disable(gl.BLEND);
    for (let i = 0; i < this.mips.length; i++) {
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform2f(dp.u.uTexel, 1 / src.w, 1 / src.h);
      gl.uniform1f(dp.u.uFirst, i === 0 ? 1 : 0);
      fs(this.mips[i]);
      src = this.mips[i];
    }
    // upsample + accumulate
    const upP = this.P.up;
    gl.useProgram(upP.p);
    gl.uniform1i(upP.u.uTex, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = this.mips.length - 1; i > 0; i--) {
      const s = this.mips[i];
      gl.bindTexture(gl.TEXTURE_2D, s.tex);
      gl.uniform2f(upP.u.uTexel, 1 / s.w, 1 / s.h);
      gl.uniform1f(upP.u.uScale, 0.8);
      fs(this.mips[i - 1]);
    }
    gl.disable(gl.BLEND);
    // anamorphic streak from mip 1
    const st = this.P.streak;
    gl.useProgram(st.p);
    gl.uniform1i(st.u.uTex, 0);
    const smip = this.mips[Math.min(1, this.mips.length - 1)];
    gl.bindTexture(gl.TEXTURE_2D, smip.tex);
    gl.uniform2f(st.u.uTexel, 1 / smip.w, 1 / smip.h);
    gl.uniform1f(st.u.uStep, 1.5);
    fs(this.streakA);
    gl.bindTexture(gl.TEXTURE_2D, this.streakA.tex);
    gl.uniform2f(st.u.uTexel, 1 / this.streakA.w, 1 / this.streakA.h);
    gl.uniform1f(st.u.uStep, 4.0);
    fs(this.streakB);
    gl.bindTexture(gl.TEXTURE_2D, this.streakB.tex);
    gl.uniform1f(st.u.uStep, 12.0);
    fs(this.streakA);
    // composite
    const cp = this.P.comp;
    gl.useProgram(cp.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.scene.tex); gl.uniform1i(cp.u.uScene, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.mips[0].tex); gl.uniform1i(cp.u.uBloom, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.streakA.tex); gl.uniform1i(cp.u.uStreak, 2);
    const sh = new Float32Array(32);
    let n = 0;
    for (const s of this.shocks) {
      s.t += dt;
      if (s.t > 1.2 || n >= 8) continue;
      const p = this.project(s.x, 0.3, s.z);
      sh.set([p[0], p[1], s.t * 0.9 * (0.6 + s.s * 0.3), s.s * (1 - s.t / 1.2)], n * 4);
      n++;
    }
    this.shocks = this.shocks.filter((s) => s.t <= 1.2);
    gl.uniform4fv(cp.u.uShock, sh);
    gl.uniform1i(cp.u.uShockN, n);
    gl.uniform1f(cp.u.uTime, this.time);
    gl.uniform1f(cp.u.uCA, this.calm ? 0.4 : 0.6 + this.shake * 5 + this.od * 2);
    gl.uniform1f(cp.u.uExposure, 1.0 + this.beat * 0.08);
    gl.uniform1f(cp.u.uDanger, this.danger);
    gl.uniform1f(cp.u.uOD, this.od);
    gl.uniform1f(cp.u.uBloomI, 0.7);
    gl.uniform1f(cp.u.uStreakI, 0.55);
    gl.uniform2f(cp.u.uRes, this.w, this.h);
    gl.uniform1f(cp.u.uFlash, this.calm ? Math.min(this.flash, 0.12) : this.flash);
    gl.uniform1f(cp.u.uDesat, this.desat);
    this.flash = Math.max(0, this.flash - dt * 3);
    fs(null);
    gl.activeTexture(gl.TEXTURE0);
  }
}

const GLYPHS = '0123456789.KMB+¢×!-ACDEFGHIJLNOPQRSTUVWXYZ';
function fmtNum(v) {
  if (v >= 1e9) return (v / 1e9).toFixed(v >= 1e10 ? 0 : 1) + 'B';
  if (v >= 1e6) return (v / 1e6).toFixed(v >= 1e7 ? 0 : 1) + 'M';
  if (v >= 1e4) return (v / 1e3).toFixed(0) + 'K';
  return String(Math.round(v));
}

const NUM_VS = `#version 300 es
precision highp float;
uniform mat4 uVP; uniform vec3 uRight; uniform vec3 uUp;
layout(location=0) in vec4 iA; // pos, size
layout(location=1) in vec4 iB; // glyph, offset, r, g
layout(location=2) in vec2 iC; // b, alpha
out vec2 vUv; out vec4 vC;
void main(){
  vec2 q = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1));
  float s = iA.w;
  vec3 p = iA.xyz + uRight * (iB.y + q.x) * s * 0.62 + uUp * (q.y - 0.5) * s + uRight * (q.y - 0.5) * s * 0.12;
  vUv = vec2((mod(iB.x, 32.0) + 0.08 + q.x * 0.84) / 32.0, (floor(iB.x / 32.0) + 1.0 - q.y) / 2.0);
  vC = vec4(iB.z, iB.w, iC.x, iC.y);
  gl_Position = uVP * vec4(p, 1.0);
}`;
const NUM_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
in vec2 vUv; in vec4 vC;
out vec4 o;
void main(){
  float a = texture(uTex, vUv).a;
  o = vec4(vC.rgb * a * vC.a, 1.0);
}`;

function hsv(h) {
  h = (h - Math.floor(h)) * 6;
  const f = (n) => { const k = (n + h) % 6; return 1 - Math.max(0, Math.min(1, Math.min(k, 4 - k))); };
  return [f(5) * 1.3 + 0.1, f(3) * 1.3 + 0.1, f(1) * 1.3 + 0.1];
}

const SIGN_VS = `#version 300 es
precision highp float;
uniform mat4 uVP; uniform float uTime;
layout(location=0) in vec4 iA; // center xyz, size
layout(location=1) in vec4 iB; // index, pad
layout(location=2) in vec4 iC; // tint rgb, seed
out vec2 vUv; out vec3 vT; out float vS; out vec3 vW;
void main(){
  vec2 q = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1));
  vec3 p = iA.xyz + vec3((q.x - 0.5) * iA.w, (q.y - 0.5) * iA.w, 0.0);
  float idx = iB.x;
  vUv = (vec2(mod(idx, 2.0), floor(idx / 2.0)) + vec2(q.x, 1.0 - q.y)) * 0.5;
  vT = iC.rgb; vS = iC.w; vW = p;
  gl_Position = uVP * vec4(p, 1.0);
}`;
const SIGN_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform float uTime; uniform vec3 uCam; uniform vec3 uFog; uniform float uFogD;
in vec2 vUv; in vec3 vT; in float vS; in vec3 vW;
out vec4 o;
void main(){
  vec3 t = texture(uTex, vUv).rgb;
  float flick = step(0.06, fract(sin(floor(uTime * 12.0 + vS) * 91.7) * 43758.5)) * 0.9 + 0.1;
  float scan = 0.75 + 0.25 * sin(vUv.y * 600.0 + uTime * 8.0);
  vec3 c = t * 2.2 * flick * scan;
  float d = length(vW - uCam);
  float f = 1.0 - exp(-max(d - 6.0, 0.0) * uFogD * 0.6);
  o = vec4(mix(c, vec3(0.0), f), 1.0);
}`;
