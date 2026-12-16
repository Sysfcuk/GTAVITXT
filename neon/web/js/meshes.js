// Flat-shaded primitive meshes with "edge barycentrics" so the shader can draw
// crisp neon outlines on polygon edges (but not on internal triangle edges).
// Vertex layout: pos(3) normal(3) bary(3) = 9 floats.

function pushPoly(out, pts, n) {
  // pts: array of [x,y,z] forming a convex polygon (CCW seen from outside)
  const c = pts.length;
  for (let i = 1; i < c - 1; i++) {
    const tri = [pts[0], pts[i], pts[i + 1]];
    // bary: edge opposite vertex k is a polygon edge only for certain k
    // tri edges: (v0,v1) opposite v2 -> real if i==1; (v1,v2) opposite v0 -> always real;
    // (v2,v0) opposite v1 -> real if i==c-2
    const hide = [false, i !== c - 2, i !== 1];
    for (let k = 0; k < 3; k++) {
      const b = [0, 0, 0];
      b[k] = 1;
      for (let e = 0; e < 3; e++) if (hide[e]) b[e] = 1;
      out.push(tri[k][0], tri[k][1], tri[k][2], n[0], n[1], n[2], b[0], b[1], b[2]);
    }
  }
}

function normalOf(a, b, c) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

function poly(out, pts) {
  pushPoly(out, pts, normalOf(pts[0], pts[1], pts[2]));
}

// Prism with n sides, centered at origin, y from 0..1, radius 1 (bottom) / rt (top)
export function prism(n, rt = 1, rot = 0) {
  const out = [];
  const bot = [], top = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    bot.push([Math.cos(a), 0, Math.sin(a)]);
    top.push([Math.cos(a) * rt, 1, Math.sin(a) * rt]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    poly(out, [bot[i], top[i], top[j], bot[j]]);
  }
  poly(out, top.slice().reverse());
  poly(out, bot);
  // fix winding: we want outward normals; check side face normal direction
  return new Float32Array(out);
}

export function box() {
  // unit cube centered x/z, y 0..1
  const out = [];
  const P = (x, y, z) => [x - 0.5, y, z - 0.5];
  const f = [
    [P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)],
    [P(1, 0, 0), P(0, 0, 0), P(0, 1, 0), P(1, 1, 0)],
    [P(1, 0, 1), P(1, 0, 0), P(1, 1, 0), P(1, 1, 1)],
    [P(0, 0, 0), P(0, 0, 1), P(0, 1, 1), P(0, 1, 0)],
    [P(0, 1, 1), P(1, 1, 1), P(1, 1, 0), P(0, 1, 0)],
    [P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1)],
  ];
  for (const q of f) poly(out, q);
  return new Float32Array(out);
}

export function octa() {
  // centered at origin, radius 1
  const out = [];
  const v = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const faces = [
    [2, 4, 0], [2, 0, 5], [2, 5, 1], [2, 1, 4],
    [3, 0, 4], [3, 5, 0], [3, 1, 5], [3, 4, 1],
  ];
  for (const f of faces) poly(out, f.map((i) => v[i]));
  return new Float32Array(out);
}

export function tetra() {
  const out = [];
  const v = [[0, 1, 0], [0.943, -0.333, 0], [-0.471, -0.333, 0.816], [-0.471, -0.333, -0.816]];
  const faces = [[0, 2, 1], [0, 3, 2], [0, 1, 3], [1, 2, 3]];
  for (const f of faces) poly(out, f.map((i) => v[i]));
  return new Float32Array(out);
}

export function ico() {
  const t = (1 + Math.sqrt(5)) / 2;
  let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  v = v.map((p) => { const l = Math.hypot(...p); return p.map((x) => x / l); });
  const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const out = [];
  for (const q of f) poly(out, q.map((i) => v[i]));
  return new Float32Array(out);
}

// thin torus-ish ring made of quads (flat band), radius 1, height 1 (scale y)
export function ring(n = 24) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    const o0 = [Math.cos(a0), 0, Math.sin(a0)], o1 = [Math.cos(a1), 0, Math.sin(a1)];
    const t0 = [o0[0], 1, o0[2]], t1 = [o1[0], 1, o1[2]];
    const i0 = [o0[0] * 0.8, 0, o0[2] * 0.8], i1 = [o1[0] * 0.8, 0, o1[2] * 0.8];
    const it0 = [i0[0], 1, i0[2]], it1 = [i1[0], 1, i1[2]];
    poly(out, [o0, t0, t1, o1]);
    poly(out, [i1, it1, it0, i0]);
    poly(out, [t0, it0, it1, t1]);
    poly(out, [o1, i1, i0, o0]);
  }
  return new Float32Array(out);
}

export const MESHES = {
  box: box(),
  hex: prism(6, 1, Math.PI / 6),
  oct8: prism(8, 1, Math.PI / 8),
  cyl: prism(14, 1),
  cone: prism(10, 0.02),
  pyr: prism(4, 0.02, Math.PI / 4),
  octa: octa(),
  tetra: tetra(),
  ico: ico(),
  ring: ring(28),
};

// Fix winding of prisms: the generated faces wind consistently, but the
// renderer draws meshes without back-face culling for robustness, so we only
// need correct normals for lighting. Normals for prism side faces computed by
// normalOf point inward or outward depending on order; make them outward.
for (const k of ['hex', 'oct8', 'cyl', 'cone', 'pyr', 'box', 'octa', 'tetra', 'ico', 'ring']) {
  const m = MESHES[k];
  for (let i = 0; i < m.length; i += 27) {
    const cx = (m[i] + m[i + 9] + m[i + 18]) / 3;
    const cy = (m[i + 1] + m[i + 10] + m[i + 19]) / 3 - (k === 'box' || k === 'hex' || k === 'oct8' || k === 'cyl' || k === 'cone' || k === 'pyr' || k === 'ring' ? 0.5 : 0);
    const cz = (m[i + 2] + m[i + 11] + m[i + 20]) / 3;
    const nx = m[i + 3], ny = m[i + 4], nz = m[i + 5];
    let ox = cx, oy = cy, oz = cz;
    if (k === 'ring') {
      // ring: outward = away from the band's center line (radius 0.9, y 0.5)
      const r = Math.hypot(cx, cz) || 1;
      ox = cx - (cx / r) * 0.9; oz = cz - (cz / r) * 0.9; oy = cy;
    }
    if (nx * ox + ny * oy + nz * oz < 0) {
      for (let v = 0; v < 3; v++) {
        m[i + v * 9 + 3] *= -1; m[i + v * 9 + 4] *= -1; m[i + v * 9 + 5] *= -1;
      }
    }
  }
}
