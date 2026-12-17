// GLSL ES 3.0 shaders. Everything renders in linear HDR; AgX tone mapping at the end.

const H = `#version 300 es
precision highp float;
precision highp int;
`;

export const COMMON = `
uniform mat4 uVP;
uniform vec3 uCam;
uniform float uTime;
uniform float uBeat;
uniform float uMirror;
uniform vec3 uFog;
uniform float uFogD;
uniform float uFogStart;
uniform vec4 uLP[16];
uniform vec4 uLC[16];
uniform int uLN;
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float hash1(float n){ return fract(sin(n)*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
vec3 applyFog(vec3 c, vec3 w){
  float d = length(w - uCam);
  float f = 1.0 - exp(-max(d - uFogStart, 0.0) * uFogD);
  // height fog: thicker near the ground far away
  float hf = exp(-max(w.y, 0.0) * 0.08);
  f = clamp(f * (0.6 + 0.4*hf), 0.0, 1.0);
  return mix(c, uFog, f);
}
vec3 pointLights(vec3 w, vec3 n, float spec, vec3 V){
  vec3 acc = vec3(0);
  for (int i = 0; i < 16; i++) {
    if (i >= uLN) break;
    vec3 L = uLP[i].xyz - w;
    float d2 = dot(L, L);
    float r = uLP[i].w;
    float att = r*r / (d2 + r*r*0.25) ;
    att *= smoothstep(r*r*9.0, 0.0, d2);
    vec3 l = L * inversesqrt(d2 + 1e-4);
    float nd = max(dot(n, l), 0.0);
    vec3 h = normalize(l + V);
    float sp = pow(max(dot(n, h), 0.0), 40.0) * spec;
    acc += uLC[i].rgb * att * (nd + sp);
  }
  return acc;
}
`;

// ------------------------------------------------------------ fullscreen
export const FS_VS = H + `
out vec2 vUv;
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p*2.0-1.0, 0.0, 1.0);
}`;

// ------------------------------------------------------------ sky
export const SKY_FS = H + COMMON + `
in vec2 vUv;
out vec4 o;
uniform mat4 uInvVP;
vec3 sky(vec3 d){
  float y = d.y;
  vec3 top = vec3(0.004,0.002,0.016);
  vec3 mid = vec3(0.07,0.012,0.12);
  vec3 hor = vec3(0.85,0.12,0.42);
  vec3 c = mix(hor, mid, smoothstep(-0.02, 0.16, y));
  c = mix(c, top, smoothstep(0.14, 0.7, y));
  // smog bands lit by the city
  float n = noise(vec2(atan(d.x, -d.z)*6.0 + uTime*0.01, y*18.0));
  c += vec3(0.25,0.05,0.3) * n * smoothstep(0.35, 0.0, y) * 0.5;
  // synthwave sun
  vec3 sd = normalize(vec3(0.0, 0.09, -1.0));
  float a = acos(clamp(dot(d, sd), -1.0, 1.0));
  float R = 0.2;
  float v = clamp((d.y - (sd.y - R)) / (2.0*R), 0.0, 1.0);
  float stripes = step(0.0, sin(v*v*60.0 - uTime*0.6)) ;
  float cut = mix(stripes, 1.0, smoothstep(0.45, 0.6, v));
  vec3 sun = mix(vec3(1.0,0.05,0.45), vec3(1.0,0.75,0.15), v) * 3.5;
  c = mix(c, sun, (1.0 - smoothstep(R-0.004, R, a)) * cut);
  c += vec3(1.0,0.15,0.45) * exp(-a*5.0) * 0.6;
  // stars
  vec2 sp = vec2(atan(d.x, -d.z), y) * 220.0;
  float st = step(0.996, hash(floor(sp))) * smoothstep(0.2, 0.6, y);
  c += vec3(0.8,0.8,1.0) * st * (0.5 + 0.5*sin(uTime*3.0 + hash(floor(sp))*40.0));
  // below horizon: haze (city beyond)
  c = mix(c, uFog*1.3, smoothstep(0.0, -0.08, y));
  return c;
}
void main(){
  vec4 p = uInvVP * vec4(vUv*2.0-1.0, 1.0, 1.0);
  vec3 d = normalize(p.xyz/p.w - uCam);
  if (uMirror > 0.5) d.y = -d.y;
  o = vec4(sky(d), 1.0);
}`;

// ------------------------------------------------------------ instanced neon meshes
export const MESH_VS = H + COMMON + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec3 aBary;
layout(location=3) in vec4 iA; // pos, rotY
layout(location=4) in vec4 iB; // scale, rotX
layout(location=5) in vec4 iC; // color, edge intensity
layout(location=6) in vec4 iD; // body, flash, holo, alpha
out vec3 vW; out vec3 vN; out vec3 vB; out vec4 vC; out vec4 vD; out float vLy;
void main(){
  vec3 p = aPos * iB.xyz;
  vec3 n = aNrm / max(iB.xyz, vec3(1e-3));
  float cx = cos(iB.w), sx = sin(iB.w);
  p = vec3(p.x, p.y*cx - p.z*sx, p.y*sx + p.z*cx);
  n = vec3(n.x, n.y*cx - n.z*sx, n.y*sx + n.z*cx);
  float cy = cos(iA.w), sy = sin(iA.w);
  p = vec3(p.x*cy - p.z*sy, p.y, p.x*sy + p.z*cy);
  n = vec3(n.x*cy - n.z*sy, n.y, n.x*sy + n.z*cy);
  vec3 w = p + iA.xyz;
  vW = w; vN = normalize(n); vB = aBary; vC = iC; vD = iD; vLy = aPos.y;
  gl_Position = uVP * vec4(w, 1.0);
}`;

export const MESH_FS = H + COMMON + `
in vec3 vW; in vec3 vN; in vec3 vB; in vec4 vC; in vec4 vD; in float vLy;
out vec4 o;
uniform float uAdditive;
void main(){
  float e = min(min(vB.x, vB.y), vB.z);
  float fw = max(fwidth(e), 1e-4);
  float line = 1.0 - smoothstep(fw*0.8, fw*2.2 + 0.012, e);
  float halo = exp(-e * 14.0);
  vec3 N = normalize(vN);
  vec3 V = normalize(uCam - vW);
  if (dot(N, V) < 0.0) N = -N;
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
  vec3 col = vC.rgb;
  float ei = vC.a;
  // dark glossy body lit by the city: magenta key from the left, cyan rim from the right
  vec3 key = vec3(0.9,0.15,0.6) * max(dot(N, normalize(vec3(-0.6,0.7,0.3))), 0.0);
  vec3 fill = vec3(0.1,0.6,0.9) * max(dot(N, normalize(vec3(0.7,0.4,0.4))), 0.0);
  vec3 body = vec3(0.025,0.02,0.04) * vD.x;
  vec3 c = body * (0.4 + key*0.6 + fill*0.5) + pointLights(vW, N, 1.0, V) * 0.08 * vD.x;
  c += col * vD.x * 0.06;
  c += col * (line * 2.4 + halo * 0.35) * ei;
  c += col * fres * 0.8 * ei;
  // holographic scan bands
  float holo = vD.z;
  if (holo > 0.0) {
    float band = smoothstep(0.7, 1.0, sin(vW.y*40.0 - uTime*6.0)) ;
    c += col * band * holo * 0.6 + col * holo * 0.15;
  }
  c += vec3(1.0) * vD.y * (0.6 + line);
  c = applyFog(c, vW);
  if (uAdditive > 0.5) {
    o = vec4(c * vD.w, 1.0);
  } else {
    o = vec4(c, 1.0);
  }
}`;

// ------------------------------------------------------------ city buildings
export const CITY_VS = H + COMMON + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec3 aBary;
layout(location=3) in vec4 iA; // x, z, w, d
layout(location=4) in vec4 iB; // h, seed, hue, neon
out vec3 vW; out vec3 vN; out vec3 vB; out vec4 vI; out vec3 vL;
void main(){
  vec3 s = vec3(iA.z, iB.x, iA.w);
  vec3 w = aPos * s + vec3(iA.x, 0.0, iA.y);
  vW = w; vN = aNrm; vB = aBary; vI = iB; vL = aPos * s;
  gl_Position = uVP * vec4(w, 1.0);
}`;

export const CITY_FS = H + COMMON + `
in vec3 vW; in vec3 vN; in vec3 vB; in vec4 vI; in vec3 vL;
out vec4 o;
vec3 pal(float h){
  if (h < 0.25) return vec3(1.0,0.2,0.7);
  if (h < 0.5) return vec3(0.2,0.8,1.0);
  if (h < 0.75) return vec3(1.0,0.55,0.15);
  return vec3(0.6,0.3,1.0);
}
void main(){
  vec3 N = normalize(vN);
  float seed = vI.y;
  vec3 c = vec3(0.012,0.01,0.025);
  // windows on vertical faces
  if (abs(N.y) < 0.5) {
    float u = (abs(N.x) > 0.5) ? vW.z : vW.x;
    vec2 g = vec2(u * 3.4, vW.y * 2.4);
    vec2 cell = floor(g);
    vec2 f = fract(g);
    float win = step(0.18, f.x) * step(f.x, 0.82) * step(0.2, f.y) * step(f.y, 0.75);
    float h = hash(cell + seed*13.1);
    float lit = step(0.62, h);
    // a few floors fully lit, flicker
    float floorLit = step(0.93, hash(vec2(cell.y, seed)));
    lit = max(lit, floorLit * step(0.3, h));
    float flick = 0.75 + 0.25*sin(uTime*(1.0 + h*3.0) + h*50.0);
    vec3 wc = mix(vec3(1.0,0.7,0.4), vec3(0.5,0.8,1.0), step(0.5, hash(cell.yx+seed)));
    wc = mix(wc, pal(hash(cell*1.7+seed)), step(0.85, hash(cell.yx*1.3+seed)));
    c += wc * win * lit * flick * 0.45;
  }
  // neon edge strips
  float e = min(min(vB.x, vB.y), vB.z);
  float fw = max(fwidth(e), 1e-4);
  float line = 1.0 - smoothstep(fw*0.8, fw*2.5, e);
  vec3 nc = pal(vI.z);
  c += nc * line * vI.w * 1.6;
  // rooftop beacon
  float top = step(0.999, vL.y / vI.x);
  float dot_ = top * (1.0 - smoothstep(0.08, 0.14, length(vL.xz)));
  c += vec3(1.0,0.05,0.1) * dot_ * step(0.5, fract(uTime*0.5 + seed)) * 6.0;
  c *= mix(1.0, 0.5, top);
  c = applyFog(c, vW);
  o = vec4(c, 1.0);
}`;

// ------------------------------------------------------------ ground
export const GROUND_VS = H + COMMON + `
layout(location=0) in vec2 aPos;
out vec3 vW;
void main(){
  vec3 w = vec3(aPos.x, 0.0, aPos.y);
  vW = w;
  gl_Position = uVP * vec4(w, 1.0);
}`;

export const GROUND_FS = H + COMMON + `
in vec3 vW;
out vec4 o;
uniform sampler2D uGrid;   // RGBA8: type, progress, dirx, dirz ; offset (1,3)
uniform sampler2D uRefl;
uniform vec2 uRes;
uniform vec2 uBoard;       // W, H
uniform vec4 uSel;         // cx, cz, valid(1)/invalid(-1)/0 none, range
uniform vec4 uHover;
uniform float uDanger;
uniform float uOD;
uniform float uReflOn;
uniform vec3 uCoreCol;
uniform sampler2D uFx;      // R scorch, G coverage heat; (W+2)x(H+4) cells, offset (1,3)
uniform vec2 uFxSize;

vec4 cellAt(vec2 c){
  ivec2 ic = ivec2(c) + ivec2(1, 3);
  ivec2 sz = textureSize(uGrid, 0);
  if (ic.x < 0 || ic.y < 0 || ic.x >= sz.x || ic.y >= sz.y) return vec4(0);
  return texelFetch(uGrid, ic, 0);
}
float isPath(vec2 c){ vec4 t = cellAt(c); return (t.r > 0.1 && t.r < 0.6) ? 1.0 : 0.0; }

vec2 ripple(vec2 p, float t){
  vec2 n = vec2(0);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 q = p * 2.5 + fi * 0.37;
    vec2 cell = floor(q);
    vec2 f = fract(q) - 0.5;
    float h = hash(cell + fi*7.0);
    vec2 off = vec2(hash(cell+3.1), hash(cell+7.7)) - 0.5;
    f -= off * 0.6;
    float ph = fract(t * 0.7 + h);
    float r = ph * 0.45;
    float d = length(f);
    float wv = sin((d - r) * 45.0) * exp(-abs(d - r) * 25.0) * (1.0 - ph);
    n += (f / max(d, 1e-3)) * wv;
  }
  return n;
}

void main(){
  vec2 p = vW.xz;
  vec3 V = normalize(uCam - vW);
  bool onBoard = p.x >= 0.0 && p.y >= 0.0 && p.x <= uBoard.x && p.y <= uBoard.y;
  vec2 cell = floor(p);
  vec2 lc = fract(p) - 0.5;
  vec4 t = cellAt(cell);
  float type = t.r * 255.0 / 60.0; // 0 free 1 path 2 core
  bool path = isPath(cell) > 0.5;

  // asphalt base + puddles
  float n1 = noise(p * 1.3), n2 = noise(p * 6.0);
  float puddle = smoothstep(0.45, 0.65, noise(p * 0.45 + 3.0));
  vec3 c = vec3(0.010, 0.008, 0.018) * (0.7 + 0.5*n2);
  float wet = mix(0.35, 0.95, puddle);

  // lighting from point lights (neon spill on the wet street)
  vec3 lights = pointLights(vW + vec3(0,0.0,0), vec3(0,1,0), 2.0 + 3.0*wet, V);
  c += lights * 0.12;

  vec3 em = vec3(0);
  if (onBoard) {
    vec2 d2 = abs(lc);
    float edge = max(d2.x, d2.y);
    if (type > 1.5 && type < 2.5) {
      // core pad
      float r = length(lc);
      em += uCoreCol * (smoothstep(0.03, 0.0, abs(r - 0.42)) * 2.0 + smoothstep(0.02, 0.0, abs(r - 0.3)) * (0.6 + uBeat) + exp(-r*4.0)*0.4);
    } else if (path) {
      // distance to the channel walls
      float d = 1.0;
      if (isPath(cell + vec2(1,0)) < 0.5) d = min(d, 0.5 - lc.x);
      if (isPath(cell - vec2(1,0)) < 0.5) d = min(d, 0.5 + lc.x);
      if (isPath(cell + vec2(0,1)) < 0.5) d = min(d, 0.5 - lc.y);
      if (isPath(cell - vec2(0,1)) < 0.5) d = min(d, 0.5 + lc.y);
      if (isPath(cell + vec2(1,1)) < 0.5) d = min(d, length(vec2(0.5) - lc));
      if (isPath(cell + vec2(-1,1)) < 0.5) d = min(d, length(vec2(-0.5,0.5) - lc));
      if (isPath(cell + vec2(1,-1)) < 0.5) d = min(d, length(vec2(0.5,-0.5) - lc));
      if (isPath(cell + vec2(-1,-1)) < 0.5) d = min(d, length(vec2(-0.5) - lc));
      float prog = t.g;
      vec3 pc = mix(vec3(0.1,0.8,1.0), vec3(1.0,0.1,0.6), prog);
      pc = mix(pc, vec3(1.0,0.1,0.15), uDanger*uDanger*0.6);
      float wall = smoothstep(0.06, 0.0, abs(d - 0.06));
      em += pc * (wall * 1.6 + exp(-d * 9.0) * 0.35);
      // chevrons flowing toward the core
      vec2 dir = t.ba * 2.0 - 1.0;
      float along = dot(lc, dir);
      float perp = abs(dot(lc, vec2(-dir.y, dir.x)));
      float chev = fract((along - perp*0.8) * 2.0 - uTime * 1.2);
      chev = smoothstep(0.0, 0.15, chev) * smoothstep(0.45, 0.2, chev);
      em += pc * chev * 0.22 * smoothstep(0.4, 0.15, perp) * (0.5 + 0.5*uBeat);
      c *= 0.6;
      wet = 0.9;
    } else {
      // buildable plate: panel seams + corner ticks
      float seam = smoothstep(0.47, 0.5, edge);
      float tick = step(0.38, d2.x) * step(0.38, d2.y) * step(edge, 0.47);
      vec3 gc = vec3(0.35, 0.1, 0.8);
      // beat pulse sweeping from the far edge toward the core
      float front = fract(uTime * 0.25) * (uBoard.y + 8.0) - 4.0;
      float sweep = exp(-abs(p.y - front) * 1.5);
      em += gc * (seam * (0.3 + 0.5*uBeat + sweep*0.8) + tick * 0.35);
      c += vec3(0.01,0.008,0.02) * (1.0 - edge);
      float heat = texture(uFx, (cell + 0.5 + vec2(1.0, 3.0)) / uFxSize).g;
      if (heat > 0.01) {
        vec3 hc = mix(vec3(0.15,0.25,1.0), vec3(0.2,1.0,0.45), heat);
        em += hc * (heat * 0.35 * (1.0 - edge * 1.2) + seam * heat * 1.2) * (0.8 + 0.2 * sin(uTime * 4.0));
      }
    }
    // selection / hover
    if (uSel.z != 0.0 && cell == uSel.xy) {
      vec3 sc = uSel.z > 0.0 ? vec3(0.2,1.0,0.8) : vec3(1.0,0.15,0.2);
      float b = smoothstep(0.42, 0.48, edge) * smoothstep(0.52, 0.48, edge);
      em += sc * (b * 3.0 + 0.15 + 0.1*sin(uTime*8.0));
    }
    if (uHover.z > 0.0 && cell == uHover.xy) {
      float b = smoothstep(0.43, 0.48, edge) * smoothstep(0.52, 0.48, edge);
      em += vec3(0.8,0.6,1.0) * (b * 1.2 + max(uHover.z - 1.0, 0.0) * 0.18) * min(uHover.z, 3.0);
    }
  } else {
    // street: city block grid fading away
    vec2 g = abs(fract(p / 3.0) - 0.5);
    float gl = smoothstep(0.485, 0.5, max(g.x, g.y));
    em += vec3(0.25, 0.05, 0.4) * gl * 0.25;
    // lane markings flowing
    float lane = step(0.49, abs(fract(p.x/3.0)-0.5)) * step(0.5, fract(p.y*0.5 - uTime*0.4));
    em += vec3(0.6, 0.3, 0.1) * lane * 0.03;
  }
  // board border
  vec2 bd = min(p, uBoard - p);
  float bdist = min(bd.x, bd.y);
  float border = smoothstep(0.05, 0.0, abs(bdist)) ;
  em += mix(vec3(0.5,0.1,1.0), vec3(1.0,0.1,0.5), 0.5 + 0.5*sin(p.y*0.3 + uTime)) * border * 1.2;
  em *= 1.0 + uOD * 0.6;

  // planar reflection with rain ripples
  vec3 refl = vec3(0);
  if (uReflOn > 0.5) {
    vec2 rn = ripple(p, uTime) * 0.018 + (vec2(n1, n2) - 0.5) * 0.012 * (1.0 - puddle);
    vec2 uv = gl_FragCoord.xy / uRes + rn;
    refl = texture(uRefl, uv).rgb * 0.55 + texture(uRefl, uv + vec2(0.003, 0.006)).rgb * 0.25 + texture(uRefl, uv - vec2(0.003, -0.008)).rgb * 0.2;
  }
  float fres = 0.25 + 0.75 * pow(1.0 - max(V.y, 0.0), 3.0);
  // scorch: blackened, dried asphalt with a cooling ember core
  float sc = texture(uFx, (p + vec2(1.0, 3.0)) / uFxSize).r;
  float burn = smoothstep(0.02, 0.6, sc);
  c *= 1.0 - 0.75 * burn;
  wet *= 1.0 - 0.8 * burn;
  float flick = 0.6 + 0.4 * noise(p * 7.0 + vec2(uTime * 1.7, -uTime));
  em *= 1.0 - 0.5 * burn;
  em += vec3(1.0, 0.28, 0.05) * pow(sc, 3.0) * flick * smoothstep(0.3, 0.7, noise(p * 3.0)) * 1.4 + vec3(0.6, 0.1, 0.4) * smoothstep(0.15, 0.0, abs(sc - 0.25)) * 0.12;
  c += refl * wet * fres * 0.9;
  c += em;
  c = applyFog(c, vW);
  o = vec4(c, 1.0);
}`;

// ------------------------------------------------------------ beams (lasers, lightning, orbital columns)
export const BEAM_VS = H + COMMON + `
layout(location=0) in vec3 iA;
layout(location=1) in vec3 iB;
layout(location=2) in vec3 iC;
layout(location=3) in vec4 iD; // width, life, kind, seed
out vec3 vC; out float vX; out float vF; out float vK; out float vT; out vec3 vW;
const float N = 16.0;
void main(){
  int id = gl_VertexID;
  float t = floor(float(id) / 2.0) / N;
  float side = float(id % 2) * 2.0 - 1.0;
  vec3 a = iA, b = iB;
  vec3 dir = b - a;
  float len = length(dir);
  dir /= max(len, 1e-4);
  vec3 p = mix(a, b, t);
  vec3 toCam = normalize(uCam - p);
  vec3 sd = normalize(cross(dir, toCam) + vec3(1e-5));
  float kind = iD.z;
  if (kind > 0.5 && kind < 1.5) {
    float fr = floor(uTime * 24.0);
    float j1 = hash1(iD.w + t * 17.0 + fr) - 0.5;
    float j2 = hash1(iD.w * 3.1 + t * 23.0 + fr) - 0.5;
    vec3 up = normalize(cross(dir, sd));
    float env = sin(3.14159 * t);
    p += (sd * j1 + up * j2) * min(len, 3.0) * 0.22 * env;
  }
  float w = iD.x * (0.4 + 0.6 * iD.y);
  if (kind > 1.5) w *= 1.0 + 0.3 * sin(uTime * 40.0 + t * 10.0);
  p += sd * side * w * (kind > 0.5 && kind < 1.5 ? 2.5 : 1.8);
  vW = p;
  vC = iC; vX = side; vF = iD.y; vK = kind; vT = t;
  gl_Position = uVP * vec4(p, 1.0);
}`;

export const BEAM_FS = H + COMMON + `
in vec3 vC; in float vX; in float vF; in float vK; in float vT; in vec3 vW;
out vec4 o;
void main(){
  float x = vX;
  float core = exp(-x*x*18.0);
  float glow = exp(-x*x*3.0) * 0.35;
  float f = vF;
  float a = (core * 1.5 + glow) * f;
  if (vK > 1.5) a *= smoothstep(1.0, 0.6, vT) * (0.6 + 0.4 * smoothstep(0.0, 0.05, vT));
  vec3 c = vC * a * 2.0 + vec3(1.0) * core * f * 0.4 * step(vK, 1.5);
  c = applyFog(c, vW) ;
  o = vec4(c, 1.0);
}`;

// ------------------------------------------------------------ particles
export const PART_VS = H + COMMON + `
layout(location=0) in vec4 iA; // pos, size
layout(location=1) in vec4 iB; // color, alpha
layout(location=2) in vec4 iC; // vel, kind
uniform vec3 uRight; uniform vec3 uUp;
out vec2 vUv; out vec4 vCol; out float vK; out vec3 vW;
void main(){
  vec2 q = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  vec3 p = iA.xyz;
  float s = iA.w;
  float kind = iC.w;
  vec3 R = uRight, U = uUp;
  if (kind > 0.5 && kind < 1.5) {
    vec3 v = iC.xyz;
    vec3 toCam = normalize(uCam - p);
    vec3 vp = v - dot(v, toCam) * toCam;
    float vl = length(vp);
    if (vl > 1e-3) {
      U = vp / vl;
      R = normalize(cross(U, toCam));
      float stretch = 1.0 + vl * 0.06 / max(s, 0.01);
      p += U * q.y * s * stretch;
      p += R * q.x * s * 0.6;
    } else { p += (R*q.x + U*q.y) * s; }
  } else if (kind > 2.5) {
    float a = iC.x * 3.0 + uTime * 4.0;
    vec2 r = vec2(cos(a)*q.x - sin(a)*q.y, sin(a)*q.x + cos(a)*q.y);
    p += (R*r.x + U*r.y) * s;
  } else {
    p += (R*q.x + U*q.y) * s * (kind > 1.5 ? 1.6 : 1.0);
  }
  vUv = q; vCol = iB; vK = kind; vW = p;
  gl_Position = uVP * vec4(p, 1.0);
}`;

export const PART_FS = H + COMMON + `
in vec2 vUv; in vec4 vCol; in float vK; in vec3 vW;
out vec4 o;
void main(){
  float r2 = dot(vUv, vUv);
  float a;
  if (vK > 2.5) {
    float d = abs(vUv.x) + abs(vUv.y);
    a = smoothstep(1.0, 0.7, d) * 0.8 + exp(-r2*6.0)*0.6;
  } else if (vK > 1.5) {
    a = exp(-r2 * 3.0) * 0.5;
  } else {
    a = exp(-r2 * 5.0) + exp(-r2 * 1.5) * 0.25;
  }
  vec3 c = vCol.rgb * a * vCol.a * 1.6;
  c = applyFog(c, vW);
  o = vec4(c, 1.0);
}`;

// ------------------------------------------------------------ ground rings / fields / decals
export const RING_VS = H + COMMON + `
layout(location=0) in vec4 iA; // x, z, r, w
layout(location=1) in vec4 iB; // rgb, a
layout(location=2) in vec2 iC; // kind, t
out vec2 vL; out vec4 vA; out vec4 vB; out vec2 vC; out vec3 vW;
void main(){
  vec2 q = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  float R = iA.z + iA.w * 3.0 + 0.25;
  vec3 w = vec3(iA.x + q.x * R, 0.015 + iC.x*0.001, iA.y + q.y * R);
  vL = q * R; vA = iA; vB = iB; vC = iC; vW = w;
  gl_Position = uVP * vec4(w, 1.0);
}`;

export const RING_FS = H + COMMON + `
in vec2 vL; in vec4 vA; in vec4 vB; in vec2 vC; in vec3 vW;
out vec4 o;
void main(){
  float d = length(vL);
  float r = vA.z, w = max(vA.w, 0.02);
  float k = vC.x;
  vec3 col = vB.rgb;
  float a = vB.a;
  float v = 0.0;
  if (k < 0.5) {
    float x = (d - r) / w;
    v = exp(-x*x*2.0) * 1.2 + exp(-abs(d-r)*6.0)*0.3*step(d, r);
  } else if (k < 1.5) {
    v = pow(max(1.0 - d / max(r, 0.01), 0.0), 1.5) * 1.5;
  } else if (k < 2.5) {
    // napalm
    float n = noise(vL * 4.0 + vec2(0.0, -uTime*2.0)) * noise(vL*9.0 + uTime);
    v = smoothstep(r, r*0.3, d) * (0.4 + n*2.0);
  } else if (k < 3.5) {
    // singularity
    float ang = atan(vL.y, vL.x);
    float sw = sin(ang * 3.0 + d * 10.0 - uTime * 12.0) * 0.5 + 0.5;
    v = smoothstep(r*1.2, r*0.2, d) * sw * 1.2 + exp(-abs(d - r*0.9)*12.0);
    col = mix(col, vec3(0.0), smoothstep(0.35*r, 0.0, d));
    v = max(v, 0.0);
  } else if (k < 4.5) {
    float n = noise(vL * 3.0 - uTime*1.5);
    v = smoothstep(r, 0.0, d) * (0.5 + n*1.5);
  } else if (k < 5.5) {
    // range indicator: dashed rotating ring + faint fill
    float ang = atan(vL.y, vL.x);
    float dash = step(0.5, fract(ang * 6.0 / 3.14159 + uTime * 0.3));
    v = smoothstep(0.04, 0.0, abs(d - r)) * (0.5 + dash) + smoothstep(r, r*0.95, d) * 0.06;
  } else if (k < 6.5) {
    // cryo field: hex-ish shimmer
    vec2 g = vL * 5.0;
    float hx = abs(fract(g.x + 0.5*floor(g.y)) - 0.5) + abs(fract(g.y) - 0.5);
    v = smoothstep(r, r*0.8, d) * (0.06 + 0.12 * smoothstep(0.45, 0.5, hx) * (0.5+0.5*sin(uTime*2.0 + d*4.0))) + smoothstep(0.05, 0.0, abs(d - r)) * 0.5;
  } else {
    // amp field: beat pulse rings
    float ph = fract(uTime * 1.8);
    v = smoothstep(0.04, 0.0, abs(d - r)) * 0.4 + smoothstep(r, 0.0, d) * uBeat * 0.15;
  }
  vec3 c = col * v * a;
  c = applyFog(c, vW);
  o = vec4(c, 1.0);
}`;

// ------------------------------------------------------------ rain (procedural)
export const RAIN_VS = H + COMMON + `
uniform vec3 uCenter;
uniform vec3 uRight;
out float vA; out float vY; out vec3 vW;
void main(){
  int inst = gl_InstanceID;
  float fi = float(inst);
  vec3 box = vec3(28.0, 18.0, 30.0);
  vec3 r = vec3(hash1(fi*1.37), hash1(fi*2.11+3.0), hash1(fi*0.71+7.0));
  float speed = 14.0 + r.y * 6.0;
  vec3 p = uCenter + (r - 0.5) * box;
  p.y = mod(r.y * box.y - uTime * speed, box.y);
  p.x += p.y * 0.12;
  float len = 0.35 + r.z * 0.25;
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  float end = float((gl_VertexID >> 1) & 1);
  vec3 q = p + vec3(0.12, 1.0, 0.0) * len * end + uRight * side * 0.012;
  vA = 0.12 + r.x * 0.15; vY = end; vW = q;
  gl_Position = uVP * vec4(q, 1.0);
}`;

export const RAIN_FS = H + COMMON + `
in float vA; in float vY; in vec3 vW;
out vec4 o;
void main(){
  vec3 c = vec3(0.55, 0.6, 1.0) * vA * (0.3 + vY);
  c = applyFog(c, vW);
  o = vec4(c, 1.0);
}`;

// ------------------------------------------------------------ health bars
export const BAR_VS = H + COMMON + `
layout(location=0) in vec4 iA; // pos, width
layout(location=1) in vec4 iB; // hp, shield, alpha, boss
uniform vec3 uRight; uniform vec3 uUp;
out vec2 vUv; out vec4 vB;
void main(){
  vec2 q = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1));
  float h = 0.045 + iB.w * 0.04;
  vec3 p = iA.xyz + uRight * (q.x - 0.5) * iA.w + uUp * (q.y - 0.5) * h;
  vUv = q; vB = iB;
  gl_Position = uVP * vec4(p, 1.0);
}`;

export const BAR_FS = H + `
in vec2 vUv; in vec4 vB;
out vec4 o;
void main(){
  float hp = vB.x, sh = vB.y;
  vec3 c = vec3(0.05, 0.02, 0.08);
  vec3 hc = mix(vec3(1.0,0.1,0.3), vec3(0.2,1.0,0.6), hp);
  if (vUv.x < hp) c = hc * 1.6;
  if (sh > 0.0 && vUv.y > 0.55 && vUv.x < sh) c = vec3(0.3, 0.7, 1.6);
  float border = step(vUv.y, 0.12) + step(0.88, vUv.y);
  c = mix(c, vec3(0.0), border*0.5);
  o = vec4(c, 0.85 * vB.z);
}`;

// ------------------------------------------------------------ bloom
export const DOWN_FS = H + `
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uFirst;
vec3 karis(vec3 c){ return c / (1.0 + max(max(c.r, c.g), c.b) * 0.25); }
void main(){
  vec2 t = uTexel;
  vec3 a = texture(uTex, vUv + t*vec2(-2, 2)).rgb, b = texture(uTex, vUv + t*vec2(0, 2)).rgb, c = texture(uTex, vUv + t*vec2(2, 2)).rgb;
  vec3 d = texture(uTex, vUv + t*vec2(-2, 0)).rgb, e = texture(uTex, vUv).rgb, f = texture(uTex, vUv + t*vec2(2, 0)).rgb;
  vec3 g = texture(uTex, vUv + t*vec2(-2, -2)).rgb, h = texture(uTex, vUv + t*vec2(0, -2)).rgb, i = texture(uTex, vUv + t*vec2(2, -2)).rgb;
  vec3 j = texture(uTex, vUv + t*vec2(-1, 1)).rgb, k = texture(uTex, vUv + t*vec2(1, 1)).rgb;
  vec3 l = texture(uTex, vUv + t*vec2(-1, -1)).rgb, m = texture(uTex, vUv + t*vec2(1, -1)).rgb;
  vec3 r;
  if (uFirst > 0.5) {
    r = karis((a+b+d+e)*0.25)*0.125 + karis((b+c+e+f)*0.25)*0.125 + karis((d+e+g+h)*0.25)*0.125 + karis((e+f+h+i)*0.25)*0.125 + karis((j+k+l+m)*0.25)*0.5;
    // soft threshold: keep the dark scene out of the bloom
    float br = max(max(r.r, r.g), r.b);
    r *= smoothstep(0.15, 0.9, br);
  } else {
    r = e*0.125 + (a+c+g+i)*0.03125 + (b+d+f+h)*0.0625 + (j+k+l+m)*0.125;
  }
  o = vec4(r, 1.0);
}`;

export const UP_FS = H + `
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uScale;
void main(){
  vec2 t = uTexel * 1.0;
  vec3 r = texture(uTex, vUv).rgb * 4.0;
  r += (texture(uTex, vUv + vec2(-t.x, 0)).rgb + texture(uTex, vUv + vec2(t.x, 0)).rgb + texture(uTex, vUv + vec2(0, t.y)).rgb + texture(uTex, vUv + vec2(0, -t.y)).rgb) * 2.0;
  r += texture(uTex, vUv + t).rgb + texture(uTex, vUv - t).rgb + texture(uTex, vUv + vec2(t.x, -t.y)).rgb + texture(uTex, vUv + vec2(-t.x, t.y)).rgb;
  o = vec4(r / 16.0 * uScale, 1.0);
}`;

export const STREAK_FS = H + `
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uStep;
void main(){
  vec3 r = vec3(0);
  float wsum = 0.0;
  for (int i = -7; i <= 7; i++) {
    float fi = float(i);
    float w = exp(-fi*fi / 18.0);
    r += texture(uTex, vUv + vec2(fi * uStep * uTexel.x, 0.0)).rgb * w;
    wsum += w;
  }
  o = vec4(r / wsum, 1.0);
}`;

// ------------------------------------------------------------ composite
export const COMP_FS = H + `
in vec2 vUv;
out vec4 o;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform sampler2D uStreak;
uniform vec4 uShock[8];
uniform int uShockN;
uniform float uTime;
uniform float uCA;
uniform float uExposure;
uniform float uDanger;
uniform float uOD;
uniform float uBloomI;
uniform float uStreakI;
uniform vec2 uRes;
uniform float uFlash;
uniform float uDesat;

vec3 agxContrast(vec3 x){ vec3 x2 = x*x; vec3 x4 = x2*x2;
  return 15.5*x4*x2 - 40.14*x4*x + 31.96*x4 - 6.868*x2*x + 0.4298*x2 + 0.1191*x - 0.00232; }
vec3 agx(vec3 v){
  const mat3 m = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051,
                      0.0784335999999992, 0.878468636469772, 0.0784336,
                      0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  const float mn = -12.47393, mx = 4.026069;
  v = m * v;
  v = clamp(log2(max(v, vec3(1e-10))), mn, mx);
  v = (v - mn) / (mx - mn);
  return agxContrast(v);
}
vec3 agxLook(vec3 v){
  float l = dot(v, vec3(0.2126, 0.7152, 0.0722));
  v = pow(max(v, vec3(0.0)), vec3(1.25));
  return l + 1.6 * (v - l);
}
vec3 agxEotf(vec3 v){
  const mat3 mi = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438,
                       -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
                       -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  return mi * v;
}
float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

void main(){
  vec2 uv = vUv;
  float aspect = uRes.x / uRes.y;
  // shockwave distortion
  vec2 off = vec2(0);
  float shockGlow = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= uShockN) break;
    vec4 s = uShock[i];
    vec2 d = uv - s.xy;
    d.x *= aspect;
    float r = length(d);
    float rad = s.z;
    float w = 0.06;
    float x = (r - rad) / w;
    float k = exp(-x*x) * s.w;
    off += (d / max(r, 1e-4)) * k * 0.03 * vec2(1.0/aspect, 1.0);
    shockGlow += k;
  }
  uv -= off;
  vec2 cc = uv - 0.5;
  float ca = uCA * (0.0002 + dot(cc, cc) * 0.003);
  vec3 col;
  col.r = texture(uScene, uv + cc * ca * 4.0).r;
  col.g = texture(uScene, uv).g;
  col.b = texture(uScene, uv - cc * ca * 4.0).b;
  vec3 bloom = texture(uBloom, uv).rgb;
  vec3 streak = texture(uStreak, uv).rgb;
  col += bloom * uBloomI;
  col += streak * vec3(0.35, 0.55, 1.4) * uStreakI;
  col += vec3(0.6, 0.4, 1.0) * shockGlow * 0.08;
  col *= uExposure;
  col += vec3(1.0) * uFlash;
  // danger: pulsing red at the screen edges
  float vig = dot(cc, cc);
  col += vec3(1.0, 0.0, 0.1) * uDanger * smoothstep(0.12, 0.5, vig) * (0.6 + 0.4*sin(uTime*6.0));
  // tone map
  vec3 m = pow(max(agxEotf(agxLook(agx(col))), vec3(0.0)), vec3(2.2));
  // overdrive: hue push toward magenta/cyan, desat on game over
  m = mix(m, m.brg * 0.3 + m * 0.85, uOD * 0.25);
  float l = dot(m, vec3(0.2126, 0.7152, 0.0722));
  m = mix(m, vec3(l), uDesat);
  // vignette, scanlines, grain
  m *= 1.0 - smoothstep(0.2, 0.9, vig) * 0.55;
  m *= 0.97 + 0.03 * sin(gl_FragCoord.y * 1.6);
  m += (h12(gl_FragCoord.xy + fract(uTime) * 100.0) - 0.5) * 0.018;
  o = vec4(pow(clamp(m, 0.0, 1.0), vec3(1.0/2.2)), 1.0);
}`;
