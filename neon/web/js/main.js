// NEON OVERDRIVE: boot, game loop, input, HUD and menus.

import { Renderer, TOWER_COLOR } from './render.js';
import { Audio } from './audio.js';
import { TOWERS, ENEMY_NAMES, ENEMY_INTRO, COMBO_NAMES, SECTORS, PERKS, TARGETS, ENEMY_CSS, SYNERGIES, SYNERGY_HINT, ACHIEVEMENTS, DAILY_MODS, AUGMENTS, ENEMY_DESC, ELITE_DESC } from './data.js';

const $ = (id) => document.getElementById(id);
const VERSION = '1';
const SAVE_KEY = 'neon_overdrive_v1';

// ---------------------------------------------------------------- save
const save = (() => {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'); } catch { s = {}; }
  s.shards ??= 0; s.perks ??= {}; s.best ??= {}; s.settings ??= {};
  s.settings = { music: 0.8, sfx: 0.9, quality: 'auto', shake: true, auto: false, calm: false, haptics: true, ...s.settings };
  s.runs ??= 0; s.tutorial ??= false;
  s.ach ??= {}; s.synSeen ??= [false, false, false]; s.run ??= null; s.seen ??= []; s.tips ??= {};
  s.daily = { day: -1, best: 0, streak: 0, played: -1, ...(s.daily || {}) };
  s.stats = { runs: 0, time: 0, kills: 0, bosses: 0, waves: 0, built: 0, ults: 0, bestWave: 0, bestCombo: 0, bestStreak: 0, shards: 0, ...(s.stats || {}) };
  return s;
})();
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } };

// ---------------------------------------------------------------- wasm
let W = null; // wasm exports
let mem = null;
const f32 = (ptr, len) => new Float32Array(mem.buffer, ptr, len);

async function loadWasm() {
  const url = 'neon_overdrive.wasm';
  let inst;
  try {
    inst = await WebAssembly.instantiateStreaming(fetch(url), {});
  } catch {
    const buf = await (await fetch(url)).arrayBuffer();
    inst = await WebAssembly.instantiate(buf, {});
  }
  W = inst.instance.exports;
  mem = W.memory;
}

// ---------------------------------------------------------------- state
const G = {
  evSeen: {},
  mode: 'title', // title | play | over
  paused: false,
  map: 0,
  placeKind: -1,
  selCell: null,
  selTower: -1,
  orbitalArmed: false,
  hover: null,
  speed: 1,
  hud: {},
  lastCredits: -1,
  runStats: null,
  demoT: 0,
  autoT: 0,
};

let R, A;
const canvas = $('gl');

// ---------------------------------------------------------------- quality
const PRESETS = {
  ultra: { dprCap: 2, scale: 1, msaa: 4, refl: 0.5, rain: 1800, bloomLevels: 6, maxParts: 6000 },
  high: { dprCap: 1.6, scale: 1, msaa: 0, refl: 0.5, rain: 1200, bloomLevels: 6, maxParts: 4000 },
  low: { dprCap: 1, scale: 1, msaa: 0, refl: 0.35, rain: 500, bloomLevels: 5, maxParts: 2000 },
};
const coarse = matchMedia('(pointer: coarse)').matches;
let qualityName = 'high';
function applyQuality(name) {
  qualityName = name;
  const p = PRESETS[name];
  R.quality = { ...R.quality, ...p };
  W && W.set_quality(p.maxParts);
  resize(true);
}
function pickQuality() {
  const q = save.settings.quality;
  applyQuality(q === 'auto' ? (coarse ? 'high' : 'ultra') : q);
}
const perf = { t: 0, frames: 0, slow: 0 };
function autoQuality(dt) {
  if (save.settings.quality !== 'auto') return;
  perf.t += dt; perf.frames++;
  if (perf.t >= 2) {
    const avg = perf.t / perf.frames;
    if (avg > 0.026) perf.slow++; else perf.slow = 0;
    if (perf.slow >= 2) {
      if (qualityName === 'ultra') applyQuality('high');
      else if (qualityName === 'high') applyQuality('low');
      else if (R.quality.scale > 0.6) { R.quality.scale -= 0.15; resize(true); }
      perf.slow = 0;
    }
    perf.t = 0; perf.frames = 0;
  }
}

function resize(force = false) {
  const dpr = Math.min(window.devicePixelRatio || 1, R.quality.dprCap || 2);
  const w = window.innerWidth, h = window.innerHeight;
  R.resize(w, h, dpr, force);
  layoutSafe();
}

function layoutSafe() {
  const h = window.innerHeight;
  let top = 0.05, bottom = 0.05;
  if (G.mode === 'play') {
    const hud = $('hud').getBoundingClientRect();
    const ctl = $('controls').getBoundingClientRect();
    top = (hud.bottom + 4) / h;
    bottom = (h - ctl.top + 4) / h;
    if ($('controls').classList.contains('hidden')) bottom = 0.05;
  } else {
    top = 0.3; bottom = 0.25;
  }
  R.setSafeArea(Math.min(top, 0.3), Math.min(bottom, 0.4));
}

// ---------------------------------------------------------------- game setup
function perkValue(id) { return save.perks[id] || 0; }

const DIFFS = [
  { name: 'NORMAL', hp: 1, shards: 1 },
  { name: 'HARD', hp: 1.6, shards: 1.5 },
  { name: 'NIGHTMARE', hp: 2.6, shards: 2.5 },
];
function dayNumber() { return Math.floor(Date.now() / 864e5); }

// The daily run: same sector, seed and two modifiers for everyone on a given UTC day.
function dailyConfig(day) {
  let r = ((day * 2654435761) >>> 0) || 1;
  const rnd = () => { r ^= r << 13; r >>>= 0; r ^= r >>> 17; r ^= r << 5; r >>>= 0; return r / 4294967296; };
  const map = day % SECTORS.length;
  const pool = DAILY_MODS.map((_, i) => i);
  const mods = [];
  while (mods.length < 2) mods.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  let towers = null;
  if (mods.some((i) => DAILY_MODS[i].towers)) {
    const k = [0, 1, 2, 3, 4, 5];
    towers = [];
    while (towers.length < 3) towers.push(k.splice(Math.floor(rnd() * k.length), 1)[0]);
    towers.sort();
  }
  return { day, map, mods, towers, seed: (day * 7919) % 1000000007 };
}

function startGame(map, opts = {}) {
  const daily = opts.daily || null;
  const resume = opts.resume || null;
  G.map = map;
  G.daily = daily;
  G.diff = daily ? 0 : resume ? resume.diff : save.settings.diff || 0;
  let hp = DIFFS[G.diff].hp, speed = 1, reward = 1, credits = 0, lives = 0, interest = 0, cost = 1;
  if (daily) {
    for (const i of daily.mods) {
      const m = DAILY_MODS[i];
      hp *= m.hp || 1; speed *= m.speed || 1; reward *= m.reward || 1;
      credits += m.credits || 0; lives += m.lives || 0; interest += m.interest || 0; cost *= m.cost || 1;
    }
    W.set_perks(credits, lives, interest, 1, cost, 1);
  } else {
    W.set_perks(perkValue('credits') * 60, perkValue('lives') * 4, perkValue('interest') * 0.01, 1 + perkValue('od') * 0.15, 1 - perkValue('cost') * 0.04, 1 - perkValue('orbital') * 0.12);
  }
  W.set_difficulty(hp);
  W.set_mods(speed, reward);
  W.init(map, daily ? daily.seed : (Math.random() * 1e9) | 0);
  let resumed = false;
  if (resume) {
    const n = resume.snap.length;
    const p = W.restore_buf(n);
    new Float32Array(mem.buffer, p, n).set(resume.snap);
    resumed = !!W.restore();
  }
  if (!resumed) { save.run = null; persist(); }
  W.set_quality(R.quality.maxParts);
  loadMap();
  G.mode = 'play';
  G.paused = false;
  G.cine = 0;
  G.placeKind = -1; G.selCell = null; G.selTower = -1; G.orbitalArmed = false;
  G.speed = 1; W.set_speed(1); $('b-speed').textContent = '1×';
  G.runStats = { bosses: resumed ? resume.bosses || 0 : 0, overlord: false, start: performance.now() };
  G.allowed = daily && daily.towers ? daily.towers : null;
  G.hud = {};
  G.intelKey = '';
  showScreen(null);
  $('hud').classList.remove('hidden');
  $('controls').classList.remove('hidden');
  closeSheet();
  buildTowerBar();
  A.menu = false; A.intensity = 0; A.boss = false;
  R.desat = 0;
  layoutSafe();
  if (daily && daily.custom) {
    announce('CUSTOM RUN', daily.mods.map((i) => DAILY_MODS[i].name).join(' · ') || 'NO MUTATORS', '#9a6bff');
  } else if (daily) {
    announce('DAILY RUN', daily.mods.map((i) => DAILY_MODS[i].name).join(' · '), '#ffc23a');
    setTimeout(() => daily.mods.forEach((i, k) => setTimeout(() => toast(DAILY_MODS[i].name + ': ' + DAILY_MODS[i].desc), k * 900)), 1500);
  } else if (resumed) {
    announce('RUN RESTORED', SECTORS[map].name + ' · WAVE ' + (f32(W.hud_ptr(), 40)[3] | 0), '#29e8ff');
  } else {
    announce(SECTORS[map].name, 'SECTOR ' + (map + 1) + (G.diff ? ' · ' + DIFFS[G.diff].name : ''), G.diff === 2 ? '#ff2050' : '#29e8ff');
  }
  G.augOpen = null;
  $('aug').classList.add('hidden');
  R.dying.length = 0; R.bolts.length = 0;
  if (resumed && resume.augOffer) setTimeout(() => offerAugments(resume.augOffer), 1200);
  G.coach = !save.tutorial && !resumed && !daily ? { step: 0, t: 0, cell: null } : null;
  R.resetView();
  if (!resumed) life('runs');
  $('coach').classList.add('hidden');
}

// ---------------------------------------------------------------- run save / resume
function saveRun() {
  if (G.mode !== 'play' || !W) return false;
  const len = W.snapshot();
  if (!len) return false;
  const hud = f32(W.hud_ptr(), 40);
  save.run = { map: G.map, diff: G.diff, daily: G.daily, snap: Array.from(f32(W.snap_ptr(), len)), bosses: G.runStats.bosses, wave: hud[3] | 0, t: Date.now(), augOffer: G.augOpen || null };
  persist();
  return true;
}

function loadMap() {
  const gw = W.grid_w(), gh = W.grid_h();
  const grid = new Float32Array(f32(W.grid_ptr(), gw * gh * 2));
  const paths = [];
  const n = W.path_count();
  for (let i = 0; i < n; i++) {
    const ptr = W.path_ptr(i);
    const len = W.path_len();
    const a = f32(ptr, len);
    const pts = [];
    for (let k = 0; k < len; k += 2) pts.push([a[k], a[k + 1]]);
    paths.push(pts);
  }
  R.setMap(grid, gw, gh, paths);
}

// attract mode behind the title screen: a pre-built defense fights endlessly
function startDemo() {
  W.set_difficulty(1);
  W.set_mods(1, 1);
  W.set_perks(0, 1000, 0, 1, 1, 1);
  W.init(0, 7);
  W.set_quality(R.quality.maxParts);
  loadMap();
  W.add_credits(60000);
  const plan = [[0, 3, 3], [3, 4, 4], [2, 2, 4], [4, 5, 3], [1, 0, 6], [5, 3, 6], [0, 6, 7], [3, 4, 9], [2, 2, 7], [0, 5, 10], [1, 8, 9], [4, 3, 10]];
  plan.forEach(([k, x, z], i) => {
    const t = W.build(k, x, z);
    if (t >= 0) for (let l = 0; l < 2 + (i % 4); l++) W.upgrade(t, 1 + (i % 2));
  });
  W.set_wave(6);
  W.next_wave();
  W.set_speed(0.8);
  G.mode = 'title';
  A.menu = true;
}

// ---------------------------------------------------------------- frame
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!W) return;
  if (G.mode === 'title') {
    G.demoT += dt;
    W.step(dt);
    const hud = f32(W.hud_ptr(), 40);
    if (hud[13] === 0) { W.add_credits(500); W.next_wave(); }
  } else if (G.mode === 'play' && !G.paused && !G.augOpen) {
    W.step(G.cine > 0 ? dt * 0.28 : dt);
  } else if (G.mode === 'over') {
    W.step(dt * 0.3);
  }
  W.render();
  const S = {
    towers: f32(W.towers_ptr(), W.towers_len()), towersN: W.towers_len() / 14,
    enemies: f32(W.enemies_ptr(), W.enemies_len()), enemiesN: W.enemies_len() / 12,
    beams: f32(W.beams_ptr(), W.beams_len()), beamsN: W.beams_len() / 14,
    parts: f32(W.parts_ptr(), W.parts_len()), partsN: W.parts_len() / 12,
    rings: f32(W.rings_ptr(), W.rings_len()), ringsN: W.rings_len() / 10,
  };
  let layers = 0;
  if (G.mode === 'play') for (let i = 0; i < S.towersN; i++) layers |= 1 << S.towers[i * 14 + 2];
  A.layers = layers;
  const hud = f32(W.hud_ptr(), 40);
  const ev = f32(W.events_ptr(), W.events_len());
  handleEvents(ev, G.mode !== 'play');
  if (G.mode === 'play') updateHud(hud, dt);
  // renderer state
  R.beat = A.beatPulse();
  const lives = hud[1], maxL = hud[2];
  const lf = Math.max(0, Math.min(1, lives / maxL));
  R.coreCol = [0.2 + (1 - lf) * 0.9, 1.0 * lf + 0.1, 0.9 * lf + 0.15];
  const danger = G.mode === 'play' ? Math.max(0, (hud[17] - 0.75) * 4) * (hud[13] ? 1 : 0) : 0;
  R.danger += (Math.min(1, danger) * 0.6 - R.danger) * 0.1;
  R.od += ((hud[9] > 0 ? 1 : 0) - R.od) * 0.08;
  if (G.mode === 'over') R.desat += (0.6 - R.desat) * 0.02;
  // audio intensity
  if (G.mode === 'play') {
    const alive = hud[12];
    A.intensity = hud[13] ? 1 + (alive > 12 ? 1 : 0) + (hud[17] > 0.6 || alive > 60 ? 1 : 0) : 0;
    if (hud[18] > 0) A.intensity = 3;
    A.boss = hud[18] > 0;
    A.od = hud[9] > 0;
  } else {
    A.intensity = G.mode === 'title' ? 0 : 0;
    A.od = false;
  }
  // boss-kill cinematic: slow motion and a camera punch-in
  if (G.cine > 0) G.cine -= dt;
  R.storm += ((G.mode === 'play' && hud[18] > 0 ? 1 : 0) - R.storm) * Math.min(1, dt * 0.6);
  R.mark = G.mode === 'play' && hud[32] > 0 ? { x: hud[33], z: hud[34] } : null;
  updateHeat();
  R.focus.amt += ((G.cine > 0.35 ? 1 : 0) - R.focus.amt) * Math.min(1, dt * 5);
  updateSelectionVisuals();
  if (G.mode === 'play') { coachUpdate(hud, dt); if (!G.paused) save.stats.time += dt; }
  R.frame(dt, S);
  if (G.wantShot) { G.wantShot = false; captureShot(); }
  autoQuality(dt);
}

function updateSelectionVisuals() {
  R.selTower = G.selTower;
  R.ghost = null;
  R.sel = [0, 0, 0, 0];
  R.hover = [0, 0, 0, 0];
  if (G.mode !== 'play') return;
  const cellFree = (c) => c && W.cell(c[0], c[1]) === 0;
  if (G.selCell) R.sel = [G.selCell[0], G.selCell[1], cellFree(G.selCell) ? 1 : -1, 0];
  const at = G.selCell || G.hover;
  if (G.placeKind >= 0 && at) {
    const valid = cellFree(at);
    W.preview(G.placeKind, 1, 0);
    const range = f32(W.preview(G.placeKind, 1, 0), 32)[2];
    R.ghost = { kind: G.placeKind, x: at[0] + 0.5, z: at[1] + 0.5, valid, range };
  }
  if (G.hover && !G.selCell) R.hover = [G.hover[0], G.hover[1], 1, 0];
  const cc = G.coach && (G.coach.step === 0 || G.coach.step === 4) && G.coach.cell;
  if (cc && !G.selCell) R.hover = [cc[0], cc[1], 2.2 + Math.sin(performance.now() / 160) * 0.8, 0];
  if (G.orbitalArmed && G.hover) R.ghost = null;
}

// ---------------------------------------------------------------- events
const PAN_A = new Set([4, 16, 17, 18, 19, 21, 22, 23]);
const PAN_B = new Set([1, 11, 29]);
function handleEvents(ev, quiet) {
  for (let i = 0; i < ev.length; i += 6) {
    const t = ev[i], a = ev[i + 1], b = ev[i + 2], c = ev[i + 3], d = ev[i + 4], e = ev[i + 5];
    // place positional sounds in the stereo field by where they are on screen
    const px = PAN_A.has(t) ? [a, b] : PAN_B.has(t) ? [b, c] : null;
    A.pan = px && R.VP ? Math.max(-1, Math.min(1, R.project(px[0], 0, px[1])[0] * 2 - 1)) : 0;
    if (t >= 28) G.evSeen[t] = (G.evSeen[t] || 0) + 1;
    switch (t) {
      case 1: if (!quiet || Math.random() < 0.3) A.shoot(a, d, e); break;
      case 3: R.addDying(a, b, c); if (!quiet) { life('kills'); A.kill(d, a); if (e >= 50) R.addNumber(b, c, '+¢' + Math.round(e), 9); if (!save.seen[a]) { save.seen[a] = 1; persist(); } } break;
      case 26: R.addNumber(a, b, c, d); break;
      case 27: onSynergy(a, b, c, quiet); break;
      case 28: if (!quiet) onEnrage(a, b, c); break;
      case 29: onUlt(a, b, c, d, quiet); break;
      case 4: R.addScorch(a, b, c * 0.8 + 0.25, 0.25 + 0.12 * c); A.explode(c, d === 2); R.addLight(a, 0.6, b, d === 1 ? [1, 0.2, 0.6] : [1, 0.5, 0.15], 2 + c * 2, 1.5 + c, 0.35); break;
      case 5: if (!quiet) onLeak(a, b); break;
      case 6: if (!quiet) onWave(a, b); break;
      case 7: if (!quiet) onClear(a, b, c, d, e); break;
      case 9: if (!quiet) onCombo(a); break;
      case 10: A.overdrive(); announce('OVERDRIVE', 'ALL TOWERS ×2 FIRE RATE', '#ff2a9a'); R.flash = 0.5; vibrate([30, 40, 60]); break;
      case 11: A.build(a, b); R.addBuild(b, c, a, 0); if (!quiet) life('built'); break;
      case 12: A.upgrade(Math.min(b, 7)); R.addBuild(c, d, a, b); if (b === 6 && !quiet) { announce(upgradeName(a, b, e), 'ULTIMATE ONLINE', TOWERS[a].css); R.flash = 0.35; } else if (b > 6 && !quiet) toast(`${TOWERS[a].short} OVERCLOCK +${b - 6}`); break;
      case 13: A.sell(); break;
      case 14: onGameOver(false); break;
      case 15: onGameOver(true); break;
      case 16: R.addScorch(a, b, 1.8, 0.9); A.orbital(); R.addLight(a, 2, b, [1, 0.3, 1], 8, 5, 0.6); R.flash = 0.25; vibrate(40); break;
      case 17: A.zap(c, d); R.addLight(a, 1.5, b, [0.6, 0.6, 1.4], 2, 2, 0.15); break;
      case 18: A.ampPulse(); break;
      case 19: A.freeze(); break;
      case 20: R.addShock(a, b, c, save.settings.shake); break;
      case 21: A.drop(); R.addLight(a, 1, b, [1, 0.6, 0.2], 6, 4, 0.4); break;
      case 22: A.execute(); break;
      case 23: A.blackout(); R.addLight(a, 1.5, b, [0.5, 0.6, 1.5], 6, 4, 0.5); break;
      case 24: if (!quiet) { A.levelUp(); toast(`${TOWERS[towerKindAt(a)]?.short || 'TOWER'} promoted ${'★'.repeat(b)}`); } break;
      case 25: if (!quiet) onBossDown(a, b, c); break;
      default:
    }
  }
}

function onSynergy(x, z, type, quiet) {
  const sy = SYNERGIES[type];
  if (!sy) return;
  if (type === 3) { R.addNumber(x, z, 'CRIT!', 23); if (!quiet) A.synergy(2); return; }
  R.addNumber(x, z, sy.name + '!', 20 + type);
  if (quiet) return;
  A.synergy(type);
  if (!save.synSeen[type]) {
    save.synSeen[type] = true;
    persist();
    announce('SYNERGY: ' + sy.name, 'ELEMENTAL COMBO DISCOVERED', sy.css);
    setTimeout(() => toast(sy.desc), 700);
  }
}

function onEnrage(x, z, kind) {
  announce(ENEMY_NAMES[kind], 'PHASE 2 · ENRAGED', '#ff2050');
  A.enrage();
  R.flash = 0.3;
  R.addScorch(x, z, 1.6, 0.7);
  R.addNumber(x, z, 'ENRAGED!', 23);
  R.addLight(x, 1.5, z, [1.5, 0.1, 0.3], 8, 6, 0.8);
  vibrate([40, 30, 40, 30, 90]);
  if (!save.tips.enrage) { save.tips.enrage = 1; persist(); setTimeout(() => toast('Bosses enrage at half health: faster, more escorts'), 900); }
}

function onUlt(ti, x, z, kind, quiet) {
  A.ult(kind, x);
  R.addNumber(x, z, 'OVERCHARGE!', 22);
  R.addLight(x, 1.2, z, [1.4, 1.2, 1.6], 6, 4, 0.6);
  R.flash = Math.max(R.flash, 0.15);
  if (quiet) return;
  life('ults');
  vibrate([20, 20, 40]);
  if (ti === G.selTower) renderSheet();
}

function onBossDown(x, z, kind) {
  G.runStats.bosses++;
  life('bosses');
  if (kind === 10) G.runStats.overlord = true;
  announce('BOSS DESTROYED', ENEMY_NAMES[kind], '#ffc23a');
  A.bossDown();
  R.flash = 0.6;
  vibrate([50, 30, 80]);
  G.cine = 1.7;
  R.addScorch(x, z, 2.6, 1);
  R.focus.x = x; R.focus.z = z;
  R.addNumber(x, z, 'DESTROYED!', 23);
}

function towerKindAt(i) {
  const T = f32(W.towers_ptr(), W.towers_len());
  return T[i * 14 + 2];
}

function upgradeName(kind, level, branch) {
  const t = TOWERS[kind];
  if (level <= 3) return t.base[level - 2]?.[0] || t.name;
  const br = branch === 1 ? t.A : t.B;
  return br.lv[level - 4][0];
}

function onLeak(lost, left) {
  A.leak();
  const el = document.querySelector('.lives');
  el.classList.remove('hurt'); void el.offsetWidth; el.classList.add('hurt');
  R.flash = 0.15;
  vibrate(60);
  if (left > 0 && left <= 5) toast(`⚠ CORE INTEGRITY ${left}`);
}

function onWave(w, boss) {
  A.waveStart(boss >= 0);
  if (boss >= 0) {
    announce('⚠ ' + ENEMY_NAMES[boss], 'BOSS INCOMING', '#ff2050');
    vibrate([80, 60, 80]);
  } else if (ENEMY_INTRO[w]) {
    announce('WAVE ' + w, 'NEW: ' + ENEMY_INTRO[w][0], '#ff2a9a');
    setTimeout(() => toast(ENEMY_INTRO[w][0] + ': ' + ENEMY_INTRO[w][1]), 900);
  } else if (w % 5 === 0) {
    announce('WAVE ' + w, 'RUSH', '#ff2a9a');
  } else {
    announce('WAVE ' + w, '', '#ff2a9a');
  }
}

function onClear(w, bonus, interest, income, streak) {
  A.clear();
  life('waves');
  if (streak >= 2) { A.perfect(streak); R.addNumber(4.5, 6, `PERFECT ×${streak}`, 21); }
  save.stats.bestStreak = Math.max(save.stats.bestStreak, streak);
  let s = `WAVE ${w} CLEAR  +¢${bonus}${streak >= 2 ? ` (PERFECT ×${streak})` : ''}`;
  if (interest > 0) s += `  +¢${interest} interest`;
  if (income > 0) s += `  +¢${income} hype`;
  toast(s);
  if (save.settings.auto && G.mode === 'play') G.autoT = 3;
  if (w > 40 && w % 10 === 0 && G.mode === 'play') {
    const bonusShards = 10 * (w / 10 - 3);
    save.shards += bonusShards;
    persist();
    setTimeout(() => { announce('MILESTONE · WAVE ' + w, `+◆${bonusShards} DATA SHARDS`, '#ffc23a'); A.achievement(); R.flash = 0.4; vibrate([30, 30, 30, 30, 60]); }, 400);
  }
  if (G.mode === 'play' && w % 5 === 0) setTimeout(() => offerAugments(), 900);
  else setTimeout(() => saveRun(), 0);
}

// ---------------------------------------------------------------- run augments
function offerAugments(offer) {
  if (G.mode !== 'play') return;
  if (!offer) {
    const pool = AUGMENTS.map((_, i) => i);
    offer = [];
    while (offer.length < 3) offer.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }
  G.augOpen = offer;
  saveRun();
  A.achievement();
  const box = $('aug-cards');
  box.innerHTML = '';
  offer.forEach((id, k) => {
    const a = AUGMENTS[id];
    const n = W.aug_count(id);
    const b = document.createElement('button');
    b.className = 'augc';
    b.style.setProperty('--c', a.css);
    b.style.animationDelay = (k * 0.08) + 's';
    b.innerHTML = `<div class="ai">${a.icon}</div><div class="an">${a.name}</div><div class="ad">${a.desc}</div>${n ? `<div class="as">OWNED ×${n}</div>` : ''}`;
    b.addEventListener('click', () => pickAugment(id));
    box.appendChild(b);
  });
  $('aug').classList.remove('hidden');
}
function pickAugment(id) {
  if (!G.augOpen) return;
  W.augment(id);
  G.augOpen = null;
  $('aug').classList.add('hidden');
  A.upgrade(6);
  announce(AUGMENTS[id].name, 'AUGMENT INSTALLED', AUGMENTS[id].css);
  R.flash = 0.3;
  vibrate(30);
  saveRun();
}
function augChips() {
  const out = [];
  AUGMENTS.forEach((a, i) => { const n = W.aug_count(i); if (n) out.push(`<span class="achip" style="--c:${a.css}">${a.icon} ${a.name}${n > 1 ? ' ×' + n : ''}</span>`); });
  return out.join('');
}

function onCombo(n) {
  A.combo(n);
  save.stats.bestCombo = Math.max(save.stats.bestCombo, n);
  const name = COMBO_NAMES[n] || 'UNSTOPPABLE';
  announce(`×${n} ${name}`, 'COMBO', n >= 100 ? '#ffc23a' : '#29e8ff');
}

function onGameOver(victory) {
  if (G.mode !== 'play') return;
  const hud = f32(W.hud_ptr(), 40);
  const wave = hud[3];
  const prevBest = save.best[G.map] || 0;
  const reached = victory ? wave : Math.max(0, wave - 1);
  let shards = Math.floor((reached * (1 + G.map * 0.25) + G.runStats.bosses * 5 + (victory ? 40 : 0)) * DIFFS[G.diff].shards);
  let dailyLine = '';
  if (G.daily && G.daily.custom) {
    shards = Math.floor(shards * customMult(G.daily.mods));
    dailyLine = `<div class="st"><small>MUTATORS</small><b>◆×${customMult(G.daily.mods).toFixed(2)}</b></div>`;
  } else if (G.daily) {
    shards = Math.floor(shards * 1.5);
    const d = save.daily;
    const newDailyBest = d.day !== G.daily.day || reached > d.best;
    if (d.day !== G.daily.day) d.best = 0;
    d.day = G.daily.day;
    d.best = Math.max(d.best, reached);
    dailyLine = `<div class="st"><small>DAILY BEST</small><b>${d.best}${newDailyBest ? ' ★' : ''}</b></div>`;
  }
  save.shards += shards;
  save.runs++;
  save.stats.shards += shards;
  save.stats.bestWave = Math.max(save.stats.bestWave, reached);
  const newBest = !G.daily && reached > prevBest;
  if (newBest) save.best[G.map] = reached;
  if (!victory) save.run = null;
  persist();
  checkAchievements(true);
  const report = runReport();
  G.wantShot = true;
  if (victory) {
    A.victory();
    announce('SECTOR SECURED', 'WAVE 40 CLEARED', '#ffc23a');
  } else {
    A.gameOver();
    G.mode = 'over';
    vibrate([100, 50, 200]);
  }
  setTimeout(() => {
    $('o-title').textContent = victory ? 'SECTOR SECURED' : 'CORE BREACHED';
    $('o-stats').innerHTML = `
      ${newBest ? '<div class="newbest">NEW BEST</div>' : ''}
      <div class="st"><small>WAVES CLEARED</small><b>${reached}</b></div>
      <div class="st"><small>KILLS</small><b>${hud[15] | 0}</b></div>
      <div class="st"><small>BEST COMBO</small><b>×${hud[16] | 0}</b></div>
      <div class="st"><small>CREDITS EARNED</small><b>¢${fmt(hud[21])}</b></div>
      <div class="st"><small>BOSSES</small><b>${G.runStats.bosses}</b></div>
      <div class="st"><small>SYNERGY HITS</small><b>${fmt(hud[28] + hud[29] + hud[30])}</b></div>
      ${dailyLine}
      <div class="st"><small>DATA SHARDS</small><b style="color:#29e8ff">+◆${shards}</b></div>`;
    $('o-report').innerHTML = report;
    $('o-continue').classList.toggle('hidden', !victory);
    showScreen('over');
    if (victory) G.paused = true;
  }, victory ? 1600 : 2200);
}

// After-action report: damage share by tower type and the MVP tower.
function runReport() {
  const n = f32(W.hud_ptr(), 40)[22] | 0;
  const byKind = [0, 0, 0, 0, 0, 0];
  let mvp = null;
  for (let i = 0; i < n; i++) {
    const info = Float32Array.from(f32(W.tower_info(i), 40));
    const k = info[18];
    byKind[k] += info[25];
    if (!mvp || info[25] > mvp.dealt) mvp = { kind: k, level: info[19], branch: info[20], kills: info[24], dealt: info[25], oc: info[32], stars: info[29] };
  }
  const total = byKind.reduce((a, b) => a + b, 0);
  if (!total) return '';
  const rows = byKind.map((v, k) => [v, k]).filter(([v]) => v > 0).sort((a, b) => b[0] - a[0]).map(([v, k]) => {
    const pct = (v / total) * 100;
    return `<div class="rrow"><span style="color:${TOWERS[k].css}">${TOWERS[k].short}</span><div class="rbar"><i style="width:${pct.toFixed(1)}%;background:${TOWERS[k].css}"></i></div><b>${pct.toFixed(0)}%</b></div>`;
  }).join('');
  let mvpHtml = '';
  if (mvp) {
    const T = TOWERS[mvp.kind];
    const nm = mvp.branch ? (mvp.branch === 1 ? T.A : T.B).lv[Math.max(0, mvp.level - 4)][0] : T.name;
    mvpHtml = `<div class="mvp" style="--c:${T.css}"><small>MVP</small><b>${nm}${mvp.oc ? ' +' + mvp.oc : ''} ${'★'.repeat(mvp.stars)}</b><span>${fmt(mvp.kills)} kills · ${fmt(mvp.dealt)} damage</span></div>`;
  }
  return `<div class="rtitle">DAMAGE REPORT</div>${rows}${mvpHtml}`;
}

// ---------------------------------------------------------------- achievements
function runState() {
  const h = f32(W.hud_ptr(), 40);
  const n = h[22] | 0;
  const kinds = new Set();
  let maxLevel = 0, maxOc = 0, stars = 0;
  for (let i = 0; i < n; i++) {
    const info = f32(W.tower_info(i), 40);
    kinds.add(info[18]);
    maxLevel = Math.max(maxLevel, info[19]);
    maxOc = Math.max(maxOc, info[32]);
    stars = Math.max(stars, info[29]);
  }
  const active = h[13] > 0;
  const cleared = Math.max(0, (h[3] | 0) - (active ? 1 : 0));
  return {
    cleared, leaked: h[24] | 0, combo: h[16] | 0, maxLevel, maxOc, kinds: kinds.size, stars,
    bosses: G.runStats.bosses, overlord: G.runStats.overlord, syn: [h[28], h[29], h[30]], credits: h[0],
    diff: G.diff, daily: !!G.daily && !G.daily.custom, streak: save.daily.streak, perfect: h[37] | 0,
    augs: AUGMENTS.reduce((n, _, i) => n + W.aug_count(i), 0),
  };
}
function checkAchievements(final) {
  if (!W || (G.mode !== 'play' && !final)) return;
  const st = runState();
  for (const a of ACHIEVEMENTS) {
    if (save.ach[a.id] || !a.test(st)) continue;
    save.ach[a.id] = Date.now();
    save.shards += a.shards;
    persist();
    A.achievement();
    toast(`🏆 ${a.name}  +◆${a.shards}`);
  }
}

// ---------------------------------------------------------------- HUD
function fmt(n) {
  n = Math.floor(n);
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e4) return (n / 1e3).toFixed(1) + 'K';
  return String(n);
}
function setText(id, v) { if (G.hud[id] !== v) { G.hud[id] = v; $(id).textContent = v; } }

function updateHud(h, dt) {
  const credits = Math.floor(h[0]);
  setText('h-credits', fmt(credits));
  if (G.lastCredits >= 0 && credits > G.lastCredits + 40) {
    const el = document.querySelector('.credits');
    el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
  }
  G.lastCredits = credits;
  setText('h-lives', String(h[1] | 0));
  setText('h-wave', String(h[3] | 0));
  setText('h-wavemax', h[20] ? '∞' : '/' + (h[4] | 0));
  // boss bar
  const boss = h[27] >= 0;
  $('bossbar').classList.toggle('hidden', !boss);
  if (boss) { setText('boss-name', ENEMY_NAMES[h[27]]); $('boss-fill').style.width = (h[26] * 100).toFixed(1) + '%'; }
  // combo
  const combo = h[6] | 0;
  $('combo').classList.toggle('hidden', combo < 5);
  if (combo >= 5) {
    if (G.hud.combo !== combo) {
      setText('combo-n', '×' + combo);
      const el = $('combo'); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
      G.hud.combo = combo;
    }
    $('combo-fill').style.width = Math.max(0, h[7] / 1.6 * 100) + '%';
  }
  // abilities
  const od = h[8], odActive = h[9] > 0;
  $('od-ring').style.strokeDashoffset = String(107 * (1 - (odActive ? h[9] : od)));
  $('b-od').classList.toggle('ready', od >= 1 && !odActive);
  const orb = h[10];
  $('orb-ring').style.strokeDashoffset = String(107 * orb);
  $('b-orbital').classList.toggle('ready', orb <= 0 && !G.orbitalArmed);
  $('b-orbital').classList.toggle('armed', G.orbitalArmed);
  // next wave button
  const active = h[13] > 0;
  const w = h[3] | 0;
  let label;
  if (h[5] === 3) label = 'ENDLESS ▸';
  else if (!active) label = w === 0 ? 'START WAVE 1' : 'NEXT WAVE ' + (w + 1);
  else label = `CALL EARLY +¢${h[14] | 0}`;
  setText('next-label', label);
  $('b-next').classList.toggle('early', active);
  $('b-next').classList.toggle('go', !active);
  // auto-start
  if (save.settings.auto && !active && G.autoT > 0 && !G.augOpen) {
    G.autoT -= dt;
    if (G.autoT <= 0) W.next_wave();
  }
  // tower bar affordability
  for (let k = 0; k < 6; k++) {
    const el = towerButtons[k];
    if (!el) continue;
    const poor = credits < W.build_cost(k) || (G.allowed && !G.allowed.includes(k));
    if (el._poor !== poor) { el._poor = poor; el.classList.toggle('poor', poor); }
  }
  G.achT = (G.achT || 0) - dt;
  if (G.achT <= 0) { G.achT = 0.5; checkAchievements(false); }
  updateIntel(h);
  if (G.selTower >= 0) {
    G.sheetT = (G.sheetT || 0) - dt;
    if (G.sheetT <= 0) { renderSheet(); G.sheetT = 0.25; }
  }
}

// next-wave intel: what is coming, so you can build for it
function updateIntel(h) {
  const w = h[3] | 0;
  const active = h[13] > 0;
  const key = w + ':' + active;
  if (key === G.intelKey) return;
  G.intelKey = key;
  const p = f32(W.wave_preview(w + 1), 16);
  const parts = [];
  for (let k = 0; k < 11; k++) {
    if (p[k] <= 0) continue;
    const boss = k >= 8;
    parts.push(`<span class="ic${boss ? ' boss' : ''}" style="--c:${ENEMY_CSS[k]}"><i></i>${boss ? '⚠ ' : p[k] + '× '}${ENEMY_NAMES[k]}</span>`);
  }
  const tag = ENEMY_INTRO[w + 1] ? '<span class="ic new">NEW</span>' : (w + 1) % 5 === 0 && (w + 1) % 10 ? '<span class="ic new">RUSH</span>' : '';
  const elite = w + 1 >= 15 ? '<span class="ic new" style="--c:#ffe633">♛ ELITES</span>' : '';
  $('intel').innerHTML = `<small>${active ? 'AFTER THIS' : 'NEXT'} · W${w + 1}</small>${tag}${elite}${parts.join('')}`;
}

// ---------------------------------------------------------------- tutorial
function coachCell() {
  let best = null, bs = -1e9;
  const gw = W.grid_w(), gh = W.grid_h();
  for (let z = 0; z < gh; z++) for (let x = 0; x < gw; x++) {
    if (W.cell(x, z) !== 0) continue;
    let n = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (W.cell(x + dx, z + dz) === 1) n++;
    const sc = n * 10 - Math.abs(z - gh * 0.3) - Math.abs(x - gw / 2) * 0.5;
    if (sc > bs) { bs = sc; best = [x, z]; }
  }
  return best;
}
const COACH = [
  'Tap the glowing tile beside the road.',
  'Now pick PULSE LASER from the bar below.',
  'Towers fire on their own. Tap ▶ to send the first wave.',
  'Kills pay credits. Keep building while the wave runs.',
  'Wave cleared! Tap your tower to upgrade it.',
  'Upgrades stack to level 6. Mix tower types: neighbours resonate and elements combo. Good luck.',
];
function coachUpdate(h, dt) {
  const c = G.coach;
  if (!c) return;
  c.t += dt;
  const towers = h[22] | 0, wave = h[3] | 0, active = h[13] > 0;
  const prev = c.step;
  if (c.step === 0 && (G.selCell || towers > 0)) c.step = towers > 0 ? 2 : 1;
  else if (c.step === 1 && towers > 0) c.step = 2;
  else if (c.step === 2 && wave >= 1) c.step = 3;
  else if (c.step === 3 && wave >= 1 && !active) c.step = 4;
  else if (c.step === 4 && G.selTower >= 0) c.step = 5;
  else if (c.step === 5 && c.t > 7) { endCoach(); return; }
  if (c.step === 1 && !G.selCell && towers === 0) c.step = 0;
  if (prev !== c.step || !c.shown) {
    c.shown = true;
    c.t = 0;
    const box = $('coach');
    box.classList.remove('hidden');
    box.style.bottom = (innerHeight - $('controls').getBoundingClientRect().top + 10) + 'px';
    box.querySelector('p').textContent = COACH[c.step];
    box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop');
    towerButtons.forEach((b, k) => b.classList.toggle('coach', c.step === 1 && k === 0));
    $('b-next').classList.toggle('coach', c.step === 2);
    if (c.step === 0) c.cell = coachCell();
    if (c.step === 4) {
      const T = f32(W.towers_ptr(), W.towers_len());
      c.cell = T.length >= 14 ? [Math.floor(T[0]), Math.floor(T[1])] : null;
    }
  }
}
function endCoach() {
  G.coach = null;
  save.tutorial = true;
  persist();
  $('coach').classList.add('hidden');
  towerButtons.forEach((b) => b.classList.remove('coach'));
  $('b-next').classList.remove('coach');
}

// coverage heatmap: while placing, every free tile glows by how much road it would cover
function updateHeat() {
  const kind = G.mode === 'play' && !G.paused ? (G.placeKind >= 0 ? G.placeKind : -1) : -1;
  const key = kind < 0 ? '' : kind + ':' + (f32(W.hud_ptr(), 40)[22] | 0);
  if (key === G.heatKey) return;
  G.heatKey = key;
  if (kind < 0) { R.setHeat(null); return; }
  const gw = W.grid_w(), gh = W.grid_h();
  const range = f32(W.preview(kind, 1, 0), 32)[2];
  const road = [];
  for (let z = -2; z < gh; z++) for (let x = 0; x < gw; x++) if (W.cell(x, z) === 1) road.push([x + 0.5, z + 0.5]);
  const heat = new Float32Array(gw * gh);
  let max = 1;
  for (let z = 0; z < gh; z++) for (let x = 0; x < gw; x++) {
    if (W.cell(x, z) !== 0) continue;
    let n = 0;
    for (const [rx, rz] of road) if (Math.hypot(rx - x - 0.5, rz - z - 0.5) <= range + 0.2) n++;
    heat[z * gw + x] = n;
    if (n > max) max = n;
  }
  for (let i = 0; i < heat.length; i++) heat[i] = heat[i] / max;
  R.setHeat(heat);
}

// ---------------------------------------------------------------- share card
function shareCard() {
  const h = f32(W.hud_ptr(), 40);
  const c = document.createElement('canvas');
  c.width = 1080; c.height = 1350;
  const x = c.getContext('2d');
  // the last rendered frame as the backdrop
  if (G.shot) {
    // cover-crop the captured frame to 4:5
    const sw = G.shot.width, sh0 = G.shot.height;
    let cw = sw, ch = sw * 1350 / 1080;
    if (ch > sh0) { ch = sh0; cw = ch * 1080 / 1350; }
    x.drawImage(G.shot, (sw - cw) / 2, (sh0 - ch) / 2, cw, ch, 0, 0, 1080, 1350);
  }
  const g = x.createLinearGradient(0, 0, 0, 1350);
  g.addColorStop(0, 'rgba(10,2,18,0.35)'); g.addColorStop(0.55, 'rgba(10,2,18,0.65)'); g.addColorStop(1, 'rgba(10,2,18,0.95)');
  x.fillStyle = g; x.fillRect(0, 0, 1080, 1350);
  x.textAlign = 'center';
  x.shadowColor = '#ff2a9a'; x.shadowBlur = 40;
  x.font = 'italic 900 150px "Avenir Next", system-ui, sans-serif';
  const tg = x.createLinearGradient(0, 120, 0, 270);
  tg.addColorStop(0, '#ffffff'); tg.addColorStop(0.5, '#29e8ff'); tg.addColorStop(0.52, '#2a1070'); tg.addColorStop(1, '#ff2a9a');
  x.fillStyle = tg; x.fillText('NEON', 540, 250);
  x.font = 'italic 100px "Brush Script MT", "Segoe Script", cursive'; x.fillStyle = '#ff5ab9'; x.fillText('Overdrive', 540, 340);
  x.shadowBlur = 0;
  const title = $('o-title').textContent;
  x.font = 'italic 900 64px system-ui, sans-serif'; x.fillStyle = '#fff'; x.shadowColor = '#ff2a9a'; x.shadowBlur = 24;
  x.fillText(title, 540, 560);
  x.shadowBlur = 0;
  x.font = '600 34px "SF Mono", Menlo, monospace'; x.fillStyle = '#b9a6ff';
  x.fillText((G.daily ? (G.daily.custom ? 'CUSTOM RUN · ' : 'DAILY RUN · ') : '') + SECTORS[G.map].name + (G.diff ? ' · ' + DIFFS[G.diff].name : ''), 540, 620);
  const cells = [['WAVE', String(h[3] | 0)], ['KILLS', fmt(h[15])], ['BEST COMBO', '×' + (h[16] | 0)], ['SYNERGY HITS', fmt(h[28] + h[29] + h[30])]];
  cells.forEach(([l, v], i) => {
    const cx = 290 + (i % 2) * 500, cy = 760 + Math.floor(i / 2) * 210;
    x.fillStyle = 'rgba(20,6,40,0.75)'; x.strokeStyle = 'rgba(154,107,255,0.6)'; x.lineWidth = 3;
    x.beginPath(); if (x.roundRect) x.roundRect(cx - 220, cy - 90, 440, 170, 24); else x.rect(cx - 220, cy - 90, 440, 170); x.fill(); x.stroke();
    x.fillStyle = '#b9a6ff'; x.font = '600 28px "SF Mono", Menlo, monospace'; x.fillText(l, cx, cy - 30);
    x.fillStyle = '#ffffff'; x.font = '800 78px "SF Mono", Menlo, monospace'; x.fillText(v, cx, cy + 50);
  });
  const mvp = document.querySelector('#o-report .mvp b');
  if (mvp) { x.fillStyle = '#ffc23a'; x.font = 'italic 800 40px system-ui, sans-serif'; x.fillText('MVP · ' + mvp.textContent, 540, 1200); }
  x.fillStyle = '#29e8ff'; x.font = '600 26px "SF Mono", Menlo, monospace'; x.fillText('HOLD THE LINE · CAN YOU BEAT WAVE ' + (h[3] | 0) + '?', 540, 1290);
  c.toBlob(async (blob) => {
    if (!blob) return;
    const file = new File([blob], 'neon-overdrive-run.png', { type: 'image/png' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'NEON OVERDRIVE', text: `I reached wave ${h[3] | 0} in NEON OVERDRIVE.` });
        return;
      }
    } catch { /* cancelled */ }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'neon-overdrive-run.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Run card saved');
  }, 'image/png');
}
function captureShot() {
  // copy the WebGL frame right after it is drawn (no preserveDrawingBuffer needed)
  const c = document.createElement('canvas');
  const w = 540, hh = Math.round(540 * canvas.height / canvas.width);
  c.width = w; c.height = hh;
  try { c.getContext('2d').drawImage(canvas, 0, 0, w, hh); G.shot = c; } catch { G.shot = null; }
}

// ---------------------------------------------------------------- codex
function renderCodex(tab = G.codexTab || 'towers') {
  G.codexTab = tab;
  document.querySelectorAll('#codex .tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  let html = '';
  if (tab === 'towers') {
    html = TOWERS.map((t, k) => `<div class="cx" style="--c:${t.css}"><b>${t.name}</b><small>${t.desc}</small>
      <div class="cxb"><span>${t.A.name}</span> ${t.A.lv.map((l) => l[0]).join(' › ')}</div>
      <div class="cxb"><span>${t.B.name}</span> ${t.B.lv.map((l) => l[0]).join(' › ')}</div>
      <div class="cxh">${SYNERGY_HINT[k]}</div></div>`).join('');
  } else if (tab === 'machines') {
    html = ENEMY_NAMES.map((n, k) => save.seen[k]
      ? `<div class="cx" style="--c:${ENEMY_CSS[k]}"><b>${n}</b><small>${ENEMY_DESC[k]}</small></div>`
      : `<div class="cx unk"><b>??? </b><small>Not yet encountered.</small></div>`).join('') +
      `<div class="cx" style="--c:#ffe633"><b>♛ ELITES</b><small>${ELITE_DESC}</small></div>`;
  } else if (tab === 'combos') {
    html = SYNERGIES.map((sy, k) => `<div class="cx${k < 3 && !save.synSeen[k] ? ' unk' : ''}" style="--c:${sy.css}"><b>${k < 3 && !save.synSeen[k] ? '??? ' : sy.name}</b><small>${sy.desc}</small></div>`).join('') +
      '<div class="cx" style="--c:#9a6bff"><b>RESONANCE</b><small>Each different tower type next to a tower gives it +6% damage.</small></div>' +
      '<div class="cx" style="--c:#29e8ff"><b>FOCUS FIRE</b><small>Tap a machine during a wave: towers that can reach it shoot it first. Tap again to clear.</small></div>';
  } else {
    html = AUGMENTS.map((a) => `<div class="cx" style="--c:${a.css}"><b>${a.icon} ${a.name}</b><small>${a.desc}</small></div>`).join('') +
      '<div class="cx"><small>After every 5th wave, pick one of three augments. They stack and last for the run.</small></div>';
  }
  $('codex-list').innerHTML = html;
}

// ---------------------------------------------------------------- tower bar
const towerButtons = [];
function towerIcon(k) {
  const c = document.createElement('canvas');
  c.width = 92; c.height = 80;
  const x = c.getContext('2d');
  const col = TOWERS[k].css;
  x.strokeStyle = col; x.fillStyle = col; x.lineWidth = 3.5; x.shadowColor = col; x.shadowBlur = 10;
  x.translate(46, 44);
  const hex = (r, y) => { x.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6; x.lineTo(Math.cos(a) * r, y + Math.sin(a) * r * 0.45); } x.closePath(); x.stroke(); };
  hex(26, 18);
  x.beginPath();
  switch (k) {
    case 0: x.rect(-7, -10, 14, 26); x.moveTo(-14, -14); x.lineTo(16, -14); x.lineTo(16, -6); x.lineTo(-14, -6); x.closePath(); x.moveTo(16, -10); x.lineTo(32, -10); break;
    case 1: x.rect(-10, -4, 20, 20); x.moveTo(-8, -10); x.lineTo(36, -24); x.moveTo(-8, -4); x.lineTo(36, -18); break;
    case 2: x.rect(-8, -6, 16, 22); x.ellipse(0, -2, 13, 4, 0, 0, Math.PI * 2); x.moveTo(8, -18); x.arc(0, -18, 8, 0, Math.PI * 2); break;
    case 3: x.ellipse(0, 6, 16, 10, 0, 0, Math.PI * 2); x.moveTo(4, 0); x.lineTo(18, -24); x.lineTo(26, -20); x.lineTo(12, 2); break;
    case 4: x.moveTo(0, -30); x.lineTo(9, -10); x.lineTo(0, 10); x.lineTo(-9, -10); x.closePath(); x.moveTo(-20, -18); x.lineTo(-16, -22); x.moveTo(20, -4); x.lineTo(24, -8); break;
    default: x.rect(-16, -14, 32, 30); x.moveTo(8, 1); x.arc(0, 1, 8, 0, Math.PI * 2); x.moveTo(4, -8); x.arc(0, -8, 4, 0, Math.PI * 2);
  }
  x.stroke();
  return c;
}

function buildTowerBar() {
  const bar = $('towerbar');
  bar.innerHTML = '';
  towerButtons.length = 0;
  TOWERS.forEach((t, k) => {
    const b = document.createElement('button');
    b.className = 'tbtn';
    b.style.setProperty('--c', t.css);
    b.appendChild(towerIcon(k));
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = t.short;
    const cost = document.createElement('span'); cost.className = 'cost'; cost.textContent = '¢' + W.build_cost(k);
    b.append(nm, cost);
    if (G.allowed && !G.allowed.includes(k)) { b.classList.add('locked'); cost.textContent = 'LOCKED'; }
    b.addEventListener('click', () => { if (performance.now() - (G.suppressBarClick || 0) < 400) return; onTowerButton(k); });
    b.addEventListener('pointerdown', (e) => startBarDrag(k, e));
    bar.appendChild(b);
    towerButtons.push(b);
  });
}

function refreshTowerBar() {
  towerButtons.forEach((b, k) => {
    b.classList.toggle('sel', G.placeKind === k);
    b.classList.toggle('hint', !!G.selCell && G.placeKind < 0);
  });
}

function onTowerButton(k) {
  A.init();
  if (G.allowed && !G.allowed.includes(k)) { A.deny(); toast('Not in today\'s arsenal'); return; }
  G.orbitalArmed = false;
  if (G.selCell && W.cell(G.selCell[0], G.selCell[1]) === 0) {
    const r = W.build(k, G.selCell[0], G.selCell[1]);
    if (r < 0) { A.deny(); toast('Not enough credits'); }
    else { G.selCell = null; G.placeKind = -1; }
  } else {
    G.placeKind = G.placeKind === k ? -1 : k;
    G.selCell = null;
    if (G.placeKind >= 0) { A.tap(); toast(`${TOWERS[k].name}: ${TOWERS[k].desc}`); }
  }
  closeSheet();
  refreshTowerBar();
}

// ---------------------------------------------------------------- sheet
function openSheet(i) {
  G.selTower = i;
  G.placeKind = -1; G.selCell = null;
  refreshTowerBar();
  $('sheet').classList.remove('hidden');
  $('controls').classList.add('hidden');
  renderSheet();
}
function closeSheet() {
  G.selTower = -1;
  $('sheet').classList.add('hidden');
  if (G.mode === 'play') $('controls').classList.remove('hidden');
}

function statCells(kind, s, dm, rm, range) {
  const cells = [];
  const add = (label, v) => cells.push([label, v]);
  if (kind === 5) {
    add('PULSE', fmt(s[0] * dm));
    add('RATE+', Math.round(s[11] * 100) + '%');
    if (s[12] > 0) add('DMG+', Math.round(s[12] * 100) + '%');
    if (s[13] > 0) add('RANGE+', '+' + s[13].toFixed(1));
    if (s[15] > 0) add('INCOME', '¢' + s[15]);
    if (s[14] > 0) add('KNOCK', s[14].toFixed(2));
  } else if (kind === 4) {
    add('SLOW', Math.round(s[6] * 100) + '%');
    add('DPS', fmt(s[0] * s[1] * dm * Math.min(rm, 2)));
    if (s[7] > 0) add('VULN', '+' + Math.round(s[7] * 100) + '%');
    if (s[16] > 0) add(s[7] > 0 ? 'EXECUTE' : 'FREEZE', s[7] > 0 ? '<' + Math.round(s[16] * 100) + '%' : s[16] + 's');
  } else {
    add('DMG', fmt(s[0] * dm));
    add('RATE', (s[1] * rm).toFixed(1) + '/s');
    if (s[4] > 0) add('CHAIN', s[4] | 0);
    if (s[5] > 0) add('SPLASH', s[5].toFixed(1));
    if (s[10] > 1) add(kind === 3 ? 'BOMBLETS' : 'BOLTS', s[10] | 0);
    if (kind === 1 && s[3] < 100 && !s[17]) add('PIERCE', s[3] | 0);
  }
  add('RANGE', s[17] ? '∞' : range.toFixed(1));
  return cells;
}

function renderSheet() {
  const i = G.selTower;
  if (i < 0) return;
  const info = Float32Array.from(f32(W.tower_info(i), 40));
  const kind = info[18], level = info[19], branch = info[20];
  const T = TOWERS[kind];
  const credits = f32(W.hud_ptr(), 40)[0];
  $('sheet').style.setProperty('--c', T.css);
  let title = T.name;
  if (branch) title = (branch === 1 ? T.A : T.B).lv[Math.max(0, level - 4)][0];
  const oc = info[32] | 0;
  if (oc > 0) title += ' +' + oc;
  $('s-name').textContent = title;
  const stars = '★'.repeat(info[29]);
  $('s-sub').textContent = `LEVEL ${level}${branch ? ' · ' + (branch === 1 ? T.A.name : T.B.name) : ''} ${stars}  · ${fmt(info[24])} KILLS · ${fmt(info[25])} DMG`;
  const cells = statCells(kind, info, info[21], info[22], info[23]);
  let extra = '';
  if (info[30] > 0) extra += `<div class="st"><small>RESONANCE</small><b>+${Math.round(info[30] * 6)}%</b></div>`;
  if (info[31] > 0) extra += `<div class="st"><small>AMP BUFF</small><b style="color:#ffc23a">ON</b></div>`;
  $('s-stats').innerHTML = cells.map(([l, v]) => `<div class="st"><small>${l}</small><b>${v}</b></div>`).join('') + extra;
  // upgrades
  const cost = info[27];
  const ups = $('s-ups');
  const key = `${i}:${level}:${branch}:${info[32]}:${credits >= cost}`;
  if (ups._key !== key) {
    ups._key = key;
    ups.innerHTML = '';
    const curCells = statCells(kind, info, info[21], info[22], info[23]);
    const deltas = (br) => {
      let next, dm = info[21], rm = info[22];
      if (level >= 6) {
        next = info;
        dm = dm * (1 + 0.3 * (oc + 1)) / (1 + 0.3 * oc);
        rm = rm * (1 + 0.05 * (oc + 1)) / (1 + 0.05 * oc);
      } else {
        next = Float32Array.from(f32(W.preview(kind, level + 1, level === 3 ? br : branch), 32));
      }
      const range = next[2] + (info[23] - info[2]);
      const nc = statCells(kind, next, dm, rm, range);
      const cur = Object.fromEntries(curCells);
      return nc.filter(([l, v]) => cur[l] !== v).slice(0, 3)
        .map(([l, v]) => `<span>${l} ${cur[l] !== undefined ? cur[l] + '→' : '+'}<b>${v}</b></span>`).join('');
    };
    const mk = (nm, desc, br, ult) => {
      const b = document.createElement('button');
      b.className = 'upbtn' + (credits < cost ? ' poor' : '');
      b.innerHTML = `${ult ? '<div class="ult">ULTIMATE</div>' : ''}<div class="un">${nm}</div><div class="ud">${desc}</div><div class="udelta">${deltas(br)}</div><div class="uc">¢${fmt(cost)}</div>`;
      b.addEventListener('click', () => {
        if (W.upgrade(i, br)) { renderSheet(); }
        else { A.deny(); toast('Not enough credits'); }
      });
      ups.appendChild(b);
    };
    if (level >= 6) {
      mk(`OVERCLOCK +${oc + 1}`, '+30% damage and +5% fire rate. Stacks forever.', branch, false);
      ups.lastChild.classList.add('max');
    } else if (level < 3) {
      const [nm, desc] = T.base[level - 1];
      mk(nm, desc, 0, false);
    } else if (level === 3) {
      mk(T.A.name + ': ' + T.A.lv[0][0], T.A.lv[0][1], 1, false);
      mk(T.B.name + ': ' + T.B.lv[0][0], T.B.lv[0][1], 2, false);
    } else {
      const br = branch === 1 ? T.A : T.B;
      const [nm, desc] = br.lv[level - 3];
      mk(nm, desc, branch, level === 5);
    }
  }
  const ub = $('s-ult');
  ub.classList.toggle('hidden', level < 6);
  if (level >= 6) {
    const ut = info[33], cd = info[34];
    ub.classList.toggle('live', ut > 0);
    ub.classList.toggle('ready', ut <= 0 && cd <= 0);
    ub.textContent = ut > 0 ? `⚡ OVERCHARGED · ${ut.toFixed(1)}s` : cd > 0 ? `⚡ OVERCHARGE · ${Math.ceil(cd)}s` : '⚡ OVERCHARGE · READY';
    ub.style.setProperty('--p', ut > 0 ? (ut / 6 * 100).toFixed(0) + '%' : cd > 0 ? ((1 - cd / 40) * 100).toFixed(0) + '%' : '100%');
  }
  $('s-hint').textContent = SYNERGY_HINT[kind];
  $('s-target').textContent = 'TARGET: ' + TARGETS[info[28]];
  $('s-target').classList.toggle('hidden', kind === 4 || kind === 5 || (kind === 1 && info[17] > 0));
  $('s-sell').textContent = 'SELL ¢' + fmt(info[26]) + (W.tower_fresh(i) ? ' · FULL REFUND' : '');
}

// ---------------------------------------------------------------- input
let down = null;
const ptrs = new Map();
let pinch = null;
function pinchState() {
  const [a, b] = [...ptrs.values()];
  return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
}
function panBy(x0, y0, x1, y1) {
  const p0 = R.pick(x0, y0), p1 = R.pick(x1, y1);
  if (p0 && p1) R.panView(p0.x - p1.x, p0.z - p1.z);
}
canvas.addEventListener('pointerdown', (e) => {
  A.init();
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 2) { pinch = { ...pinchState(), zoom: R.view.zoom }; down = null; return; }
  down = { x: e.clientX, y: e.clientY, t: performance.now(), lx: e.clientX, ly: e.clientY, pan: false };
});
canvas.addEventListener('pointermove', (e) => {
  const pp = ptrs.get(e.pointerId);
  if (pp) { pp.x = e.clientX; pp.y = e.clientY; }
  if (G.mode !== 'play') return;
  if (pinch && ptrs.size >= 2) {
    const st = pinchState();
    R.zoomView(pinch.zoom * st.d / Math.max(20, pinch.d) / R.view.zoom);
    panBy(pinch.mx, pinch.my, st.mx, st.my);
    pinch.mx = st.mx; pinch.my = st.my;
    return;
  }
  if (down && R.view.zoom > 1.02 && (down.pan || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 14)) {
    down.pan = true;
    panBy(down.lx, down.ly, e.clientX, e.clientY);
    down.lx = e.clientX; down.ly = e.clientY;
  }
  if (e.pointerType === 'mouse') {
    const p = R.pick(e.clientX, e.clientY);
    G.hover = p && p.x >= 0 && p.z >= 0 && p.x < R.W && p.z < R.H ? [Math.floor(p.x), Math.floor(p.z)] : null;
  }
});
const endPtr = (e) => {
  ptrs.delete(e.pointerId);
  if (pinch) { if (ptrs.size < 2) { pinch = null; R.settleView(); } down = null; return; }
};
canvas.addEventListener('pointercancel', endPtr);
canvas.addEventListener('pointerup', (e) => {
  const wasPinch = !!pinch;
  endPtr(e);
  if (wasPinch || !down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  const pan = down.pan;
  down = null;
  if (pan || moved > 14 || G.mode !== 'play' || G.paused) return;
  const p = R.pick(e.clientX, e.clientY);
  if (!p) return;
  onTap(p.x, p.z);
});
canvas.addEventListener('wheel', (e) => {
  if (G.mode !== 'play') return;
  e.preventDefault();
  const before = R.pick(e.clientX, e.clientY);
  R.zoomView(Math.exp(-e.deltaY * 0.0015));
  R.updateCamera(0);
  const after = R.pick(e.clientX, e.clientY);
  if (before && after) R.panView(before.x - after.x, before.z - after.z);
  R.settleView();
}, { passive: false });
canvas.addEventListener('dblclick', () => { if (G.mode === 'play') R.resetView(); });

// drag a tower from the bar straight onto the board
let dragT = null;
function startBarDrag(k, e) {
  if (G.mode !== 'play' || (G.allowed && !G.allowed.includes(k))) return;
  dragT = { k, x: e.clientX, y: e.clientY, on: false };
}
window.addEventListener('pointermove', (e) => {
  if (!dragT) return;
  if (!dragT.on && dragT.y - e.clientY > 24) {
    dragT.on = true;
    dragT.prevKind = G.placeKind;
    G.placeKind = dragT.k; G.selCell = null; closeSheet(); refreshTowerBar();
    A.tap(); vibrate(10);
  }
  if (!dragT.on) return;
  // lift the ghost above the finger so it stays visible
  const lift = e.pointerType === 'mouse' ? 0 : 56;
  const p = R.pick(e.clientX, e.clientY - lift);
  const ok = p && p.x >= 0 && p.z >= 0 && p.x < R.W && p.z < R.H;
  G.hover = ok ? [Math.floor(p.x), Math.floor(p.z)] : null;
});
window.addEventListener('pointerup', () => {
  if (!dragT) return;
  const d = dragT;
  dragT = null;
  if (!d.on) return;
  G.suppressBarClick = performance.now();
  const at = G.hover;
  G.hover = null;
  if (at && W.cell(at[0], at[1]) === 0) {
    const r = W.build(d.k, at[0], at[1]);
    if (r < 0) { A.deny(); toast('Not enough credits'); }
    if (!save.tips.drag) { save.tips.drag = 1; persist(); }
  } else A.deny();
  G.placeKind = -1;
  refreshTowerBar();
});
window.addEventListener('pointercancel', () => { if (dragT?.on) { G.placeKind = -1; G.hover = null; refreshTowerBar(); } dragT = null; });

function onTap(x, z) {
  if (G.orbitalArmed) {
    if (W.orbital(x, z)) G.orbitalArmed = false;
    return;
  }
  const cx = Math.floor(x), cz = Math.floor(z);
  if ((cx < 0 || cz < 0 || cx >= R.W || cz >= R.H) && G.placeKind < 0 && W.mark_at(x, z)) { A.tap(); return; }
  if (cx < 0 || cz < 0 || cx >= R.W || cz >= R.H) {
    G.selCell = null; G.placeKind = -1; closeSheet(); refreshTowerBar();
    return;
  }
  const t = W.tower_at(cx, cz);
  if (t >= 0) { A.tap(); openSheet(t); return; }
  if (G.placeKind < 0 && W.mark_at(x, z)) {
    A.tap(); vibrate(15); closeSheet(); G.selCell = null; refreshTowerBar();
    if (!save.tips.focus) { save.tips.focus = 1; persist(); toast('FOCUS FIRE: towers in range shoot the marked machine first'); }
    return;
  }
  closeSheet();
  const c = W.cell(cx, cz);
  if (c !== 0) { G.selCell = null; refreshTowerBar(); A.deny(); return; }
  if (G.placeKind >= 0) {
    const r = W.build(G.placeKind, cx, cz);
    if (r < 0) { A.deny(); toast('Not enough credits'); }
    else if (f32(W.hud_ptr(), 40)[0] < W.build_cost(G.placeKind)) G.placeKind = -1;
    G.selCell = null;
  } else {
    A.tap();
    G.selCell = G.selCell && G.selCell[0] === cx && G.selCell[1] === cz ? null : [cx, cz];
  }
  refreshTowerBar();
}

window.addEventListener('keydown', (e) => {
  if (G.mode !== 'play') return;
  if (e.key >= '1' && e.key <= '6') onTowerButton(+e.key - 1);
  else if (e.key === ' ') { e.preventDefault(); $('b-next').click(); }
  else if (e.key === 'q' || e.key === 'Q') $('b-od').click();
  else if (e.key === 'e' || e.key === 'E') $('b-orbital').click();
  else if (e.key === 'Escape') { if (G.selTower >= 0 || G.placeKind >= 0 || G.selCell) { closeSheet(); G.placeKind = -1; G.selCell = null; G.orbitalArmed = false; refreshTowerBar(); } else togglePause(); }
  else if (e.key === 'f' || e.key === 'F') $('b-speed').click();
  else if (G.selTower >= 0 && (e.key === 'u' || e.key === 'U')) document.querySelector('.upbtn')?.click();
  else if (G.selTower >= 0 && (e.key === 'o' || e.key === 'O')) $('s-ult').click();
  else if (e.key === '0') R.resetView();
});

// ---------------------------------------------------------------- buttons
$('b-next').addEventListener('click', () => { A.init(); if (G.augOpen) return; W.next_wave(); G.autoT = 0; });
$('b-od').addEventListener('click', () => { A.init(); if (!W.overdrive()) A.deny(); });
$('b-orbital').addEventListener('click', () => {
  A.init();
  const h = f32(W.hud_ptr(), 40);
  if (h[10] > 0) { A.deny(); return; }
  G.orbitalArmed = !G.orbitalArmed;
  if (G.orbitalArmed) { A.tap(); toast('Tap the map to strike'); G.placeKind = -1; G.selCell = null; closeSheet(); refreshTowerBar(); }
});
$('b-speed').addEventListener('click', () => {
  G.speed = G.speed >= 3 ? 1 : G.speed + 1;
  W.set_speed(G.speed);
  $('b-speed').textContent = G.speed + '×';
  A.tap();
});
$('b-pause').addEventListener('click', () => togglePause());
function togglePause() {
  if (G.mode !== 'play') return;
  G.paused = !G.paused;
  $('p-augs').innerHTML = G.paused ? augChips() : '';
  A.setPaused(G.paused);
  showScreen(G.paused ? 'pause' : null);
}
$('s-close').addEventListener('click', () => closeSheet());
$('s-ult').addEventListener('click', () => {
  if (G.selTower < 0) return;
  if (!W.ultimate(G.selTower)) { A.deny(); return; }
  renderSheet();
});
$('s-sell').addEventListener('click', () => { if (G.selTower >= 0) { W.sell(G.selTower); closeSheet(); } });
$('s-target').addEventListener('click', () => {
  if (G.selTower < 0) return;
  const info = f32(W.tower_info(G.selTower), 32);
  W.set_priority(G.selTower, (info[28] + 1) % 4);
  A.tap();
  renderSheet();
});

// menus
let screenStack = [];
function showScreen(id) {
  for (const s of ['title', 'sectors', 'perks', 'settings', 'pause', 'over', 'ios', 'achv', 'codex', 'custom']) $(s).classList.toggle('hidden', s !== id);
  if (id) screenStack.push(id);
}
document.querySelectorAll('.back').forEach((b) => b.addEventListener('click', () => {
  A.tap();
  screenStack.pop();
  const prev = screenStack.pop() || (G.mode === 'play' ? (G.paused ? 'pause' : null) : 'title');
  showScreen(prev);
}));
$('m-play').addEventListener('click', () => { A.init(); A.tap(); renderSectors(); showScreen('sectors'); });
$('m-perks').addEventListener('click', () => { A.init(); A.tap(); renderPerks(); showScreen('perks'); });
$('m-settings').addEventListener('click', () => { A.init(); A.tap(); showScreen('settings'); });
$('m-achv').addEventListener('click', () => { A.init(); A.tap(); renderAchievements(); renderLifeStats(); showScreen('achv'); });
$('m-codex').addEventListener('click', () => { A.init(); A.tap(); renderCodex(); showScreen('codex'); });
document.querySelectorAll('#codex .tabs button').forEach((b) => b.addEventListener('click', () => { A.tap(); renderCodex(b.dataset.tab); }));
$('o-share').addEventListener('click', () => { A.tap(); shareCard(); });
$('m-continue').addEventListener('click', () => {
  A.init(); A.tap();
  const r = save.run;
  if (!r) return;
  screenStack = [];
  startGame(r.map, { resume: r, daily: r.daily });
});
$('coach').querySelector('small').addEventListener('click', () => { A.tap(); endCoach(); toast('Tutorial skipped'); });
$('p-resume').addEventListener('click', () => togglePause());
const restartRun = () => { screenStack = []; G.paused = false; A.setPaused(false); if (G.daily && G.daily.custom) startGame(G.daily.map, { daily: { ...G.daily, seed: (Math.random() * 1e9) | 0 } }); else if (G.daily) startGame(G.daily.map, { daily: dailyConfig(G.daily.day) }); else startGame(G.map); };
$('p-restart').addEventListener('click', restartRun);
$('p-settings').addEventListener('click', () => showScreen('settings'));
$('p-quit').addEventListener('click', () => quitToMenu());
$('o-retry').addEventListener('click', restartRun);
$('o-menu').addEventListener('click', () => { if (G.mode !== 'play') save.run = null; persist(); quitToMenu(); });
$('o-continue').addEventListener('click', () => {
  screenStack = [];
  showScreen(null);
  G.paused = false;
  G.mode = 'play';
  W.next_wave();
  announce('ENDLESS', 'HOW FAR CAN YOU GO?', '#9a6bff');
});

function quitToMenu() {
  $('aug').classList.add('hidden');
  if (G.mode === 'play' && saveRun()) toast('Run saved at wave ' + save.run.wave);
  screenStack = [];
  G.mode = 'title';
  G.paused = false;
  A.setPaused(false);
  $('hud').classList.add('hidden');
  $('controls').classList.add('hidden');
  closeSheet();
  startDemo();
  showScreen('title');
  updateTitle();
  layoutSafe();
}

function renderSectors() {
  const list = $('sector-list');
  list.innerHTML = '';
  const diff = document.createElement('div');
  diff.className = 'diff';
  DIFFS.forEach((d, i) => {
    const b = document.createElement('button');
    b.textContent = d.name + (d.shards > 1 ? ` ◆×${d.shards}` : '');
    b.classList.toggle('on', (save.settings.diff || 0) === i);
    b.addEventListener('click', () => { save.settings.diff = i; persist(); A.tap(); renderSectors(); });
    diff.appendChild(b);
  });
  list.appendChild(diff);
  const cfg = dailyConfig(dayNumber());
  const d = save.daily;
  const db = document.createElement('button');
  db.className = 'sector daily';
  const best = d.day === cfg.day ? d.best : 0;
  db.innerHTML = `<div class="sn">★ DAILY RUN · ${SECTORS[cfg.map].name}</div>
    <div class="sd">${cfg.mods.map((i) => `<b>${DAILY_MODS[i].name}</b> ${DAILY_MODS[i].desc}`).join('<br>')}${cfg.towers ? `<br>Arsenal: ${cfg.towers.map((k) => TOWERS[k].short).join(' · ')}` : ''}</div>
    <div class="sb">${best ? 'TODAY: WAVE ' + best + ' · ' : ''}◆×1.5 · STREAK ${d.played >= cfg.day - 1 ? d.streak : 0}</div>`;
  db.addEventListener('click', () => startDaily());
  list.appendChild(db);
  const cb = document.createElement('button');
  cb.className = 'sector custom';
  cb.innerHTML = `<div class="sn">⚙ CUSTOM RUN</div><div class="sd">Pick a sector and stack mutators for a bigger shard payout.</div>`;
  cb.addEventListener('click', () => { A.tap(); renderCustom(); showScreen('custom'); });
  list.appendChild(cb);
  SECTORS.forEach((s, i) => {
    const locked = s.unlock && (save.best[s.unlock[0]] || 0) < s.unlock[1];
    const b = document.createElement('button');
    b.className = 'sector' + (locked ? ' locked' : '');
    const best = save.best[i] || 0;
    b.innerHTML = `<div class="sn">${i + 1} · ${s.name}</div><div class="sd">${locked ? `🔒 Reach wave ${s.unlock[1]} in ${SECTORS[s.unlock[0]].name}` : s.desc}</div>${best ? `<div class="sb">BEST: WAVE ${best}${best >= 40 ? ' ✓ SECURED' : ''}</div>` : ''}`;
    b.addEventListener('click', () => {
      if (locked) { A.deny(); return; }
      screenStack = [];
      startGame(i);
    });
    list.appendChild(b);
  });
}

// ---------------------------------------------------------------- custom runs
const custom = { map: 0, mods: [] };
function customMult(mods) { return 1 + mods.reduce((a, i) => a + (DAILY_MODS[i].bonus || 0), 0); }
function renderCustom() {
  const secs = $('cu-sectors');
  secs.innerHTML = '';
  SECTORS.forEach((s, i) => {
    const locked = s.unlock && (save.best[s.unlock[0]] || 0) < s.unlock[1];
    if (locked && custom.map === i) custom.map = 0;
    const b = document.createElement('button');
    b.textContent = locked ? '🔒' : s.name;
    b.disabled = locked;
    b.classList.toggle('on', custom.map === i);
    b.addEventListener('click', () => { custom.map = i; A.tap(); renderCustom(); });
    secs.appendChild(b);
  });
  const box = $('cu-mods');
  box.innerHTML = '';
  DAILY_MODS.forEach((m, i) => {
    const on = custom.mods.includes(i);
    const b = document.createElement('button');
    b.className = 'mutator' + (on ? ' on' : '');
    b.innerHTML = `<div><b>${m.name}</b><small>${m.desc}</small></div><span>+${Math.round(m.bonus * 100)}%</span>`;
    b.addEventListener('click', () => {
      A.tap();
      custom.mods = on ? custom.mods.filter((k) => k !== i) : [...custom.mods, i].sort();
      renderCustom();
    });
    box.appendChild(b);
  });
  $('cu-go').textContent = `LAUNCH · ◆×${customMult(custom.mods).toFixed(2)}`;
}
$('cu-go').addEventListener('click', () => {
  A.init(); A.tap();
  let towers = null;
  if (custom.mods.some((i) => DAILY_MODS[i].towers)) {
    const k = [0, 1, 2, 3, 4, 5];
    towers = [];
    while (towers.length < 3) towers.push(k.splice(Math.floor(Math.random() * k.length), 1)[0]);
    towers.sort();
  }
  screenStack = [];
  startGame(custom.map, { daily: { custom: true, day: -1, map: custom.map, mods: custom.mods.slice(), towers, seed: (Math.random() * 1e9) | 0 } });
});

// ---------------------------------------------------------------- lifetime stats
function life(k, n = 1) { save.stats[k] = (save.stats[k] || 0) + n; }
function renderLifeStats() {
  const st = save.stats;
  const hrs = st.time / 3600;
  const cells = [
    ['RUNS', fmt(st.runs)], ['PLAY TIME', hrs >= 1 ? hrs.toFixed(1) + 'h' : Math.round(st.time / 60) + 'm'],
    ['MACHINES DOWN', fmt(st.kills)], ['BOSSES', fmt(st.bosses)], ['WAVES CLEARED', fmt(st.waves)],
    ['TOWERS BUILT', fmt(st.built)], ['OVERCHARGES', fmt(st.ults)], ['BEST WAVE', st.bestWave],
    ['BEST COMBO', '×' + st.bestCombo], ['BEST PERFECT', '×' + st.bestStreak], ['SHARDS EARNED', '◆' + fmt(st.shards)],
  ];
  $('lifestats').innerHTML = `<div class="rtitle">LIFETIME</div><div class="lgrid">${cells.map(([l, v]) => `<div class="st"><small>${l}</small><b>${v}</b></div>`).join('')}</div>`;
}

function renderPerks() {
  $('p-shards').textContent = save.shards;
  const list = $('perk-list');
  list.innerHTML = '';
  PERKS.forEach((p) => {
    const lv = save.perks[p.id] || 0;
    const cost = p.cost * (lv + 1);
    const d = document.createElement('div');
    d.className = 'perk';
    d.innerHTML = `<div class="pi"><div class="pn">${p.name}</div><div class="pd">${p.desc}</div><div class="pl">${'◆'.repeat(lv)}${'◇'.repeat(p.max - lv)}</div></div>`;
    const b = document.createElement('button');
    b.textContent = lv >= p.max ? 'MAX' : '◆' + cost;
    b.disabled = lv >= p.max || save.shards < cost;
    b.addEventListener('click', () => {
      if (save.shards < cost || lv >= p.max) return;
      save.shards -= cost;
      save.perks[p.id] = lv + 1;
      persist();
      A.upgrade(lv + 2);
      renderPerks();
      updateTitle();
    });
    d.appendChild(b);
    list.appendChild(d);
  });
}

function updateTitle() {
  $('m-shards').textContent = save.shards ? '◆' + save.shards : '';
  const r = save.run;
  $('m-continue').classList.toggle('hidden', !r);
  if (r) $('m-continue').innerHTML = `CONTINUE <small>${r.daily ? (r.daily.custom ? 'CUSTOM' : 'DAILY') : SECTORS[r.map].name} · WAVE ${r.wave + 1}</small>`;
  const got = ACHIEVEMENTS.filter((a) => save.ach[a.id]).length;
  $('m-achv-n').textContent = `${got}/${ACHIEVEMENTS.length}`;
}

function renderAchievements() {
  const got = ACHIEVEMENTS.filter((a) => save.ach[a.id]).length;
  $('achv-sum').textContent = `${got} / ${ACHIEVEMENTS.length} UNLOCKED`;
  $('achv-list').innerHTML = ACHIEVEMENTS.map((a) => `<div class="achv${save.ach[a.id] ? ' got' : ''}"><div><b>${save.ach[a.id] ? '🏆 ' : ''}${a.name}</b><small>${a.desc}</small></div><span>◆${a.shards}</span></div>`).join('');
}

function startDaily() {
  const cfg = dailyConfig(dayNumber());
  const d = save.daily;
  if (d.played !== cfg.day) {
    d.streak = d.played === cfg.day - 1 ? d.streak + 1 : 1;
    d.played = cfg.day;
    persist();
  }
  screenStack = [];
  startGame(cfg.map, { daily: cfg });
}

// settings
const sm = $('set-music'), ss = $('set-sfx'), sq = $('set-quality'), sh = $('set-shake'), sa = $('set-auto'), sc = $('set-calm'), sv = $('set-haptics');
sm.value = save.settings.music; ss.value = save.settings.sfx; sq.value = save.settings.quality; sh.checked = save.settings.shake; sa.checked = save.settings.auto; sc.checked = save.settings.calm; sv.checked = save.settings.haptics;
const applySettings = () => {
  save.settings.music = +sm.value; save.settings.sfx = +ss.value; save.settings.shake = sh.checked; save.settings.auto = sa.checked;
  save.settings.calm = sc.checked; save.settings.haptics = sv.checked;
  if (R) R.calm = sc.checked;
  A.setVolumes(save.settings.music, save.settings.sfx);
  persist();
};
[sm, ss, sh, sa, sc, sv].forEach((el) => el.addEventListener('input', applySettings));
$('set-tutorial').addEventListener('click', () => { save.tutorial = false; persist(); A.tap(); toast('Tutorial will run next game'); });
sq.addEventListener('change', () => { save.settings.quality = sq.value; persist(); pickQuality(); });

// ---------------------------------------------------------------- feedback helpers
function announce(text, sub, color) {
  const box = $('announce');
  const d = document.createElement('div');
  d.className = 'ann';
  d.style.setProperty('--c', color || '#ff2a9a');
  d.innerHTML = `${text}${sub ? `<small>${sub}</small>` : ''}`;
  box.innerHTML = '';
  box.appendChild(d);
}
function toast(text) {
  const box = $('toasts');
  const d = document.createElement('div');
  d.className = 'toast';
  d.textContent = text;
  box.appendChild(d);
  while (box.children.length > 3) box.removeChild(box.firstChild);
  setTimeout(() => d.remove(), 2700);
}
function vibrate(p) { if (!save.settings.haptics) return; try { if (navigator.vibrate) navigator.vibrate(p); } catch { /* unsupported */ } }

// ---------------------------------------------------------------- PWA install
let deferredPrompt = null;
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function showInstall(show) { ['m-install', 'set-install'].forEach((id) => $(id).classList.toggle('hidden', !show)); }
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; showInstall(true); });
window.addEventListener('appinstalled', () => { deferredPrompt = null; showInstall(false); toast('Installed. See you on the home screen.'); });
if (!standalone && isIOS) showInstall(true);
const doInstall = async () => {
  A.init();
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const r = await deferredPrompt.userChoice;
    if (r.outcome === 'accepted') showInstall(false);
    deferredPrompt = null;
  } else if (isIOS) {
    showScreen('ios');
  }
};
$('m-install').addEventListener('click', doInstall);
$('set-install').addEventListener('click', doInstall);
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

// ---------------------------------------------------------------- boot
async function boot() {
  try {
    R = new Renderer(canvas);
    R.calm = !!save.settings.calm;
    A = new Audio();
    R.onBolt = () => { if (G.mode === 'play') A.thunder(); };
    A.beatListeners.push(() => { if (W && (G.mode === 'title' || (G.mode === 'play' && !G.paused))) W.beat(); });
    await loadWasm();
    pickQuality();
    startDemo();
    showScreen('title');
    updateTitle();
    resize(true);
    window.addEventListener('resize', () => resize());
    window.addEventListener('orientationchange', () => setTimeout(() => resize(), 200));
    document.addEventListener('visibilitychange', () => { if (document.hidden && G.mode === 'play') { saveRun(); if (!G.paused) togglePause(); } });
    A.setVolumes(save.settings.music, save.settings.sfx);
    requestAnimationFrame(frame);
    setTimeout(() => $('boot').classList.add('gone'), 300);
    window.__neon = { W: () => W, G, R, A, startGame, f32 };
  } catch (err) {
    console.error(err);
    $('err').classList.remove('hidden');
    $('err').textContent = 'NEON OVERDRIVE could not start.\n\n' + (err && err.message ? err.message : err) + '\n\nThis game needs a browser with WebGL2 and WebAssembly.';
  }
}
boot();
void VERSION;
