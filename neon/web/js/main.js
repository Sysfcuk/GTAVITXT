// NEON OVERDRIVE: boot, game loop, input, HUD and menus.

import { Renderer, TOWER_COLOR } from './render.js';
import { Audio } from './audio.js';
import { TOWERS, ENEMY_NAMES, ENEMY_INTRO, COMBO_NAMES, SECTORS, PERKS, TARGETS } from './data.js';

const $ = (id) => document.getElementById(id);
const VERSION = '1';
const SAVE_KEY = 'neon_overdrive_v1';

// ---------------------------------------------------------------- save
const save = (() => {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'); } catch { s = {}; }
  s.shards ??= 0; s.perks ??= {}; s.best ??= {}; s.settings ??= {};
  s.settings = { music: 0.8, sfx: 0.9, quality: 'auto', shake: true, auto: false, ...s.settings };
  s.runs ??= 0; s.tutorial ??= false;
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
function startGame(map) {
  G.map = map;
  G.diff = save.settings.diff || 0;
  W.set_difficulty(DIFFS[G.diff].hp);
  W.set_perks(perkValue('credits') * 60, perkValue('lives') * 4, perkValue('interest') * 0.01, 1 + perkValue('od') * 0.15, 1 - perkValue('cost') * 0.04, 1 - perkValue('orbital') * 0.12);
  W.init(map, (Math.random() * 1e9) | 0);
  W.set_quality(R.quality.maxParts);
  loadMap();
  G.mode = 'play';
  G.paused = false;
  G.placeKind = -1; G.selCell = null; G.selTower = -1; G.orbitalArmed = false;
  G.speed = 1; W.set_speed(1); $('b-speed').textContent = '1×';
  G.runStats = { bosses: 0, start: performance.now() };
  G.hud = {};
  showScreen(null);
  $('hud').classList.remove('hidden');
  $('controls').classList.remove('hidden');
  closeSheet();
  buildTowerBar();
  A.menu = false; A.intensity = 0; A.boss = false;
  R.desat = 0;
  layoutSafe();
  announce(SECTORS[map].name, 'SECTOR ' + (map + 1) + (G.diff ? ' · ' + DIFFS[G.diff].name : ''), G.diff === 2 ? '#ff2050' : '#29e8ff');
  if (!save.tutorial) {
    setTimeout(() => toast('Tap an empty tile, then pick a tower'), 1800);
    setTimeout(() => toast('Tap ▶ to send the first wave'), 4200);
    save.tutorial = true; persist();
  }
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
    const hud = f32(W.hud_ptr(), 32);
    if (hud[13] === 0) { W.add_credits(500); W.next_wave(); }
  } else if (G.mode === 'play' && !G.paused) {
    W.step(dt);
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
  const hud = f32(W.hud_ptr(), 32);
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
  updateSelectionVisuals();
  R.frame(dt, S);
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
  if (G.orbitalArmed && G.hover) R.ghost = null;
}

// ---------------------------------------------------------------- events
function handleEvents(ev, quiet) {
  for (let i = 0; i < ev.length; i += 6) {
    const t = ev[i], a = ev[i + 1], b = ev[i + 2], c = ev[i + 3], d = ev[i + 4], e = ev[i + 5];
    switch (t) {
      case 1: if (!quiet || Math.random() < 0.3) A.shoot(a, d, e); break;
      case 3: if (!quiet) { A.kill(d, a); if (e >= 50) R.addNumber(b, c, '+¢' + Math.round(e), 9); } break;
      case 26: R.addNumber(a, b, c, d); break;
      case 4: A.explode(c, d === 2); R.addLight(a, 0.6, b, d === 1 ? [1, 0.2, 0.6] : [1, 0.5, 0.15], 2 + c * 2, 1.5 + c, 0.35); break;
      case 5: if (!quiet) onLeak(a, b); break;
      case 6: if (!quiet) onWave(a, b); break;
      case 7: if (!quiet) onClear(a, b, c, d); break;
      case 9: if (!quiet) onCombo(a); break;
      case 10: A.overdrive(); announce('OVERDRIVE', 'ALL TOWERS ×2 FIRE RATE', '#ff2a9a'); R.flash = 0.5; vibrate([30, 40, 60]); break;
      case 11: A.build(a); break;
      case 12: A.upgrade(Math.min(b, 7)); if (b === 6 && !quiet) { announce(upgradeName(a, b, e), 'ULTIMATE ONLINE', TOWERS[a].css); R.flash = 0.35; } else if (b > 6 && !quiet) toast(`${TOWERS[a].short} OVERCLOCK +${b - 6}`); break;
      case 13: A.sell(); break;
      case 14: onGameOver(false); break;
      case 15: onGameOver(true); break;
      case 16: A.orbital(); R.addLight(a, 2, b, [1, 0.3, 1], 8, 5, 0.6); R.flash = 0.25; vibrate(40); break;
      case 17: A.zap(c, d); R.addLight(a, 1.5, b, [0.6, 0.6, 1.4], 2, 2, 0.15); break;
      case 18: A.ampPulse(); break;
      case 19: A.freeze(); break;
      case 20: R.addShock(a, b, c, save.settings.shake); break;
      case 21: A.drop(); R.addLight(a, 1, b, [1, 0.6, 0.2], 6, 4, 0.4); break;
      case 22: A.execute(); break;
      case 23: A.blackout(); R.addLight(a, 1.5, b, [0.5, 0.6, 1.5], 6, 4, 0.5); break;
      case 24: if (!quiet) { A.levelUp(); toast(`${TOWERS[towerKindAt(a)]?.short || 'TOWER'} promoted ${'★'.repeat(b)}`); } break;
      case 25: if (!quiet) { G.runStats.bosses++; announce('BOSS DESTROYED', ENEMY_NAMES[c], '#ffc23a'); R.flash = 0.6; vibrate([50, 30, 80]); } break;
      default:
    }
  }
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

function onClear(w, bonus, interest, income) {
  A.clear();
  let s = `WAVE ${w} CLEAR  +¢${bonus}`;
  if (interest > 0) s += `  +¢${interest} interest`;
  if (income > 0) s += `  +¢${income} hype`;
  toast(s);
  if (save.settings.auto && G.mode === 'play') G.autoT = 3;
}

function onCombo(n) {
  A.combo(n);
  const name = COMBO_NAMES[n] || 'UNSTOPPABLE';
  announce(`×${n} ${name}`, 'COMBO', n >= 100 ? '#ffc23a' : '#29e8ff');
}

function onGameOver(victory) {
  if (G.mode !== 'play') return;
  const hud = f32(W.hud_ptr(), 32);
  const wave = hud[3];
  const prevBest = save.best[G.map] || 0;
  const reached = victory ? wave : Math.max(0, wave - 1);
  const shards = Math.floor((reached * (1 + G.map * 0.25) + G.runStats.bosses * 5 + (victory ? 40 : 0)) * DIFFS[G.diff].shards);
  save.shards += shards;
  save.runs++;
  const newBest = reached > prevBest;
  if (newBest) save.best[G.map] = reached;
  persist();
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
      <div class="st"><small>DATA SHARDS</small><b style="color:#29e8ff">+◆${shards}</b></div>`;
    $('o-continue').classList.toggle('hidden', !victory);
    showScreen('over');
    if (victory) G.paused = true;
  }, victory ? 1600 : 2200);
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
  if (save.settings.auto && !active && G.autoT > 0) {
    G.autoT -= dt;
    if (G.autoT <= 0) W.next_wave();
  }
  // tower bar affordability
  for (let k = 0; k < 6; k++) {
    const el = towerButtons[k];
    if (!el) continue;
    const poor = credits < W.build_cost(k);
    if (el._poor !== poor) { el._poor = poor; el.classList.toggle('poor', poor); }
  }
  if (G.selTower >= 0) {
    G.sheetT = (G.sheetT || 0) - dt;
    if (G.sheetT <= 0) { renderSheet(); G.sheetT = 0.25; }
  }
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
    b.addEventListener('click', () => onTowerButton(k));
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
  const credits = f32(W.hud_ptr(), 32)[0];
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
    const mk = (nm, desc, br, ult) => {
      const b = document.createElement('button');
      b.className = 'upbtn' + (credits < cost ? ' poor' : '');
      b.innerHTML = `${ult ? '<div class="ult">ULTIMATE</div>' : ''}<div class="un">${nm}</div><div class="ud">${desc}</div><div class="uc">¢${fmt(cost)}</div>`;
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
  $('s-target').textContent = 'TARGET: ' + TARGETS[info[28]];
  $('s-target').classList.toggle('hidden', kind === 4 || kind === 5 || (kind === 1 && info[17] > 0));
  $('s-sell').textContent = 'SELL ¢' + fmt(info[26]);
}

// ---------------------------------------------------------------- input
let down = null;
canvas.addEventListener('pointerdown', (e) => {
  A.init();
  down = { x: e.clientX, y: e.clientY, t: performance.now() };
});
canvas.addEventListener('pointermove', (e) => {
  if (G.mode !== 'play') return;
  if (e.pointerType === 'mouse') {
    const p = R.pick(e.clientX, e.clientY);
    G.hover = p && p.x >= 0 && p.z >= 0 && p.x < R.W && p.z < R.H ? [Math.floor(p.x), Math.floor(p.z)] : null;
  }
});
canvas.addEventListener('pointerup', (e) => {
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  down = null;
  if (moved > 14 || G.mode !== 'play' || G.paused) return;
  const p = R.pick(e.clientX, e.clientY);
  if (!p) return;
  onTap(p.x, p.z);
});

function onTap(x, z) {
  if (G.orbitalArmed) {
    if (W.orbital(x, z)) G.orbitalArmed = false;
    return;
  }
  const cx = Math.floor(x), cz = Math.floor(z);
  if (cx < 0 || cz < 0 || cx >= R.W || cz >= R.H) {
    G.selCell = null; G.placeKind = -1; closeSheet(); refreshTowerBar();
    return;
  }
  const t = W.tower_at(cx, cz);
  if (t >= 0) { A.tap(); openSheet(t); return; }
  closeSheet();
  const c = W.cell(cx, cz);
  if (c !== 0) { G.selCell = null; refreshTowerBar(); A.deny(); return; }
  if (G.placeKind >= 0) {
    const r = W.build(G.placeKind, cx, cz);
    if (r < 0) { A.deny(); toast('Not enough credits'); }
    else if (f32(W.hud_ptr(), 32)[0] < W.build_cost(G.placeKind)) G.placeKind = -1;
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
});

// ---------------------------------------------------------------- buttons
$('b-next').addEventListener('click', () => { A.init(); W.next_wave(); G.autoT = 0; });
$('b-od').addEventListener('click', () => { A.init(); if (!W.overdrive()) A.deny(); });
$('b-orbital').addEventListener('click', () => {
  A.init();
  const h = f32(W.hud_ptr(), 32);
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
  A.setPaused(G.paused);
  showScreen(G.paused ? 'pause' : null);
}
$('s-close').addEventListener('click', () => closeSheet());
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
  for (const s of ['title', 'sectors', 'perks', 'settings', 'pause', 'over', 'ios']) $(s).classList.toggle('hidden', s !== id);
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
$('p-resume').addEventListener('click', () => togglePause());
$('p-restart').addEventListener('click', () => { screenStack = []; G.paused = false; A.setPaused(false); startGame(G.map); });
$('p-settings').addEventListener('click', () => showScreen('settings'));
$('p-quit').addEventListener('click', () => quitToMenu());
$('o-retry').addEventListener('click', () => { screenStack = []; startGame(G.map); });
$('o-menu').addEventListener('click', () => quitToMenu());
$('o-continue').addEventListener('click', () => {
  screenStack = [];
  showScreen(null);
  G.paused = false;
  G.mode = 'play';
  W.next_wave();
  announce('ENDLESS', 'HOW FAR CAN YOU GO?', '#9a6bff');
});

function quitToMenu() {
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
}

// settings
const sm = $('set-music'), ss = $('set-sfx'), sq = $('set-quality'), sh = $('set-shake'), sa = $('set-auto');
sm.value = save.settings.music; ss.value = save.settings.sfx; sq.value = save.settings.quality; sh.checked = save.settings.shake; sa.checked = save.settings.auto;
const applySettings = () => {
  save.settings.music = +sm.value; save.settings.sfx = +ss.value; save.settings.shake = sh.checked; save.settings.auto = sa.checked;
  A.setVolumes(save.settings.music, save.settings.sfx);
  persist();
};
[sm, ss, sh, sa].forEach((el) => el.addEventListener('input', applySettings));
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
function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch { /* unsupported */ } }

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
    A = new Audio();
    A.beatListeners.push(() => { if (W && (G.mode === 'title' || (G.mode === 'play' && !G.paused))) W.beat(); });
    await loadWasm();
    pickQuality();
    startDemo();
    showScreen('title');
    updateTitle();
    resize(true);
    window.addEventListener('resize', () => resize());
    window.addEventListener('orientationchange', () => setTimeout(() => resize(), 200));
    document.addEventListener('visibilitychange', () => { if (document.hidden && G.mode === 'play' && !G.paused) togglePause(); });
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
