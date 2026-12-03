// Thin JS shim: forwards input to the Rust/wasm game and exposes a few canvas
// drawing primitives. All game logic, layout and text wrapping live in Rust.
// The tap buttons under the canvas are generated from the game's own
// context-sensitive suggestions.
const SAVE_KEY = 'gts-save-v2';

const main = async () => {
  const app = document.getElementById('app');
  const term = document.getElementById('term');
  const canvas = document.getElementById('screen');
  // Rust draws the terminal into an offscreen 2D canvas; a WebGL shader then
  // composites it over an animated synthwave scene with CRT effects. Without
  // WebGL we fall back to drawing straight onto the visible canvas.
  const fx = { flash: 0, shake: 0, love: 0, night: 0, siren: 0, gold: 0 };
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gl = new URLSearchParams(location.search).has('nogl') ? null : makeGL(canvas);
  const tc = gl ? document.createElement('canvas') : canvas;
  const ctx = tc.getContext('2d');
  if (gl) document.getElementById('crt').style.display = 'none';
  const kbd = document.getElementById('kbd');
  const actions = document.getElementById('actions');
  const kbBtn = document.getElementById('kb');
  const dirBtns = [...document.querySelectorAll('#nav button[data-dir]')];
  const FONT = 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';
  const dec = new TextDecoder();
  let wasm, fontSize = 16, cellH = 22, textOffset = 3, cssW = 1, cssH = 1;
  const scenesBtn = document.getElementById('scenes');
  let scenesOn = localStorage.getItem('gts-cutscenes') !== 'off';
  scenesBtn.classList.toggle('on', scenesOn);
  scenesBtn.addEventListener('click', () => {
    scenesOn = !scenesOn;
    localStorage.setItem('gts-cutscenes', scenesOn ? 'on' : 'off');
    scenesBtn.classList.toggle('on', scenesOn);
    if (!scenesOn) Cutscenes.clear();
  });
  Cutscenes.onStart((kind) => { fx.flash = Math.max(fx.flash, 0.6); Audio80.sting(kind); });

  // ---- sound: browsers only start audio after a tap or key press
  const soundBtn = document.getElementById('sound');
  const showSound = () => {
    soundBtn.classList.toggle('on', Audio80.enabled());
    soundBtn.innerHTML = Audio80.enabled() ? '&#128266;' : '&#128263;';
  };
  showSound();
  soundBtn.addEventListener('click', () => { Audio80.toggle(); showSound(); });
  const unlock = () => Audio80.unlock();
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);

  const css = (rgba) =>
    `rgba(${rgba >>> 24},${(rgba >>> 16) & 255},${(rgba >>> 8) & 255},${(rgba & 255) / 255})`;

  const env = {
    js_clear(w, h) {
      if (gl) { ctx.clearRect(0, 0, w, h); return; }
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#12051f');
      g.addColorStop(0.6, '#24093a');
      g.addColorStop(1, '#4a0f3f');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      const r = ctx.createRadialGradient(w / 2, h * 1.05, 0, w / 2, h * 1.05, Math.max(w, h) * 0.6);
      r.addColorStop(0, 'rgba(255,110,80,0.28)');
      r.addColorStop(0.5, 'rgba(255,79,163,0.10)');
      r.addColorStop(1, 'rgba(255,79,163,0)');
      ctx.fillStyle = r;
      ctx.fillRect(0, 0, w, h);
    },
    js_rect(x, y, w, h, rgba) {
      ctx.fillStyle = css(rgba);
      ctx.fillRect(x, y, w, h);
    },
    js_text(ptr, len, x, y, rgba, bold) {
      const s = dec.decode(new Uint8Array(wasm.memory.buffer, ptr, len));
      ctx.font = `${bold ? 'bold ' : ''}${fontSize}px ${FONT}`;
      ctx.fillStyle = css(rgba);
      if (rgba >>> 8 === 0xff4fa3 || rgba >>> 8 === 0xff6ec7) {
        ctx.shadowColor = 'rgba(255,79,163,0.8)';
        ctx.shadowBlur = 8;
      }
      ctx.fillText(s, x, y + textOffset);
      ctx.shadowBlur = 0;
    },
  };

  try {
    const url = 'grand_theft_simp.wasm';
    const res = WebAssembly.instantiateStreaming
      ? await WebAssembly.instantiateStreaming(fetch(url), { env }).catch(async () =>
          WebAssembly.instantiate(await (await fetch(url)).arrayBuffer(), { env }))
      : await WebAssembly.instantiate(await (await fetch(url)).arrayBuffer(), { env });
    wasm = res.instance.exports;
  } catch (e) {
    const err = document.getElementById('err');
    err.style.display = 'block';
    err.textContent = 'Could not load the game (' + e + '). Serve this folder over HTTP, e.g. `python3 -m http.server` in web/.';
    return;
  }

  // ---- sizing: follow the visual viewport so the on-screen keyboard
  // never covers the input line.
  function layout() {
    const vv = window.visualViewport;
    if (vv) {
      app.style.top = vv.offsetTop + 'px';
      app.style.height = vv.height + 'px';
    }
    const dpr = window.devicePixelRatio || 1;
    const w = term.clientWidth, h = term.clientHeight;
    cssW = w; cssH = h;
    const scale = gl ? Math.min(dpr, 2) : dpr;
    canvas.width = tc.width = Math.round(w * scale);
    canvas.height = tc.height = Math.round(h * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    if (gl) gl.resize(canvas.width, canvas.height, w, h);
    ctx.textBaseline = 'top';
    fontSize = Math.max(13, Math.min(18, Math.floor(w / 46)));
    ctx.font = `${fontSize}px ${FONT}`;
    const cellW = ctx.measureText('MMMMMMMMMM').width / 10;
    cellH = Math.round(fontSize * 1.45);
    textOffset = (cellH - fontSize) / 2;
    wasm.resize(w, h, cellW, cellH);
  }

  // ---- tap buttons
  function refreshButtons() {
    const entries = readOut(wasm.ui_state()).split('\n').filter(Boolean);
    persist();
    const exits = new Set(entries.filter((e) => e[0] === '@').map((e) => e.slice(1)));
    dirBtns.forEach((b) => { b.disabled = !exits.has(b.dataset.dir); });
    actions.replaceChildren(...entries.filter((e) => e[0] !== '@').map((cmd) => {
      const b = document.createElement('button');
      b.textContent = cmd;
      // the PHONE suggestion opens the phone itself
      b.addEventListener('click', () => (cmd === 'PHONE' ? openPhone(true) : send(cmd)));
      return b;
    }));
    actions.scrollLeft = 0;
    refreshHud();
  }

  // ---- the world around you: clock, radio, phone badge (Engine::hud_state)
  const hud = { time: '', night: '0', chase: '0', station: '', now: '', unread: '0', completion: '0', day: '1' };
  const toast = document.getElementById('toast');
  const badge = document.getElementById('badge');
  const phoneBtn = document.getElementById('phonebtn');
  let toastTimer = 0;
  function showToast(html) {
    toast.innerHTML = html;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 4500);
  }
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function refreshHud() {
    const before = { ...hud };
    for (const line of readOut(wasm.hud_state()).split('\n')) {
      const i = line.indexOf('=');
      if (i > 0) hud[line.slice(0, i)] = line.slice(i + 1);
    }
    if (hud.station && (hud.now !== before.now || hud.station !== before.station) && hud.now) {
      showToast(`&#128251; <b>${esc(hud.station)}</b> &nbsp;${esc(hud.now)}`);
    } else if (!hud.station && before.station) {
      toast.classList.remove('show');
    }
    badge.textContent = +hud.unread ? hud.unread : '';
    if (phone.classList.contains('open')) renderPhone();
  }
  // How dark the sky is (0 day, 1 night) from the clock "HH:MM".
  function darkness() {
    if (!hud.time) return 0;
    const [hh, mm] = hud.time.split(':').map(Number);
    const h = hh + mm / 60;
    if (h >= 21 || h < 5) return 1;
    if (h >= 18) return (h - 18) / 3;      // dusk
    if (h < 8) return 1 - (h - 5) / 3;     // dawn
    return 0;
  }

  // ---- the phone: contacts (tap to call), text threads, the Vibez feed
  const phone = document.getElementById('phone');
  const phList = document.getElementById('ph-list');
  const phCallbar = document.getElementById('ph-callbar');
  const phCall = document.getElementById('ph-call');
  const tabs = [...phone.querySelectorAll('nav button')];
  let tab = 'contacts', thread = null;
  const COLORS = ['#ff4fa3', '#2de2e6', '#ffd166', '#7cffb2', '#b8a6ff', '#ffb86b'];
  const avatar = (name) => {
    const c = COLORS[[...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % COLORS.length];
    return `<span class="av" style="background:${c}">${esc(name.replace(/^(the|dj|officer|big|abuela)\s+/i, '')[0] || '?')}</span>`;
  };
  function phoneData() {
    const contacts = [], msgs = [];
    for (const line of readOut(wasm.phone()).split('\n')) {
      const f = line.split('\t');
      if (f[0] === 'C') contacts.push({ name: f[1], word: f[2] });
      else if (f[0] === 'T' || f[0] === 'P') msgs.push({ kind: f[0], from: f[1], unread: f[2] === '1', body: f.slice(3).join('\t') });
    }
    return { contacts, msgs };
  }
  function renderPhone() {
    const { contacts, msgs } = phoneData();
    document.getElementById('ph-time').textContent = hud.time ? `DAY ${hud.day}  ${hud.time}` : '';
    document.getElementById('ph-pct').textContent = `${hud.completion}% COMPLETE`;
    document.getElementById('ph-tbadge').textContent = msgs.filter((m) => m.kind === 'T' && m.unread).length || '';
    document.getElementById('ph-pbadge').textContent = msgs.filter((m) => m.kind === 'P' && m.unread).length || '';
    tabs.forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    const callable = (name) => contacts.find((c) => c.name === name);
    let html = '';
    phCallbar.hidden = true;
    if (tab === 'contacts') {
      html = contacts.map((c) => `<div class="row" data-call="${esc(c.word)}">${avatar(c.name)}<div class="who"><b>${esc(c.name)}</b></div><button tabindex="-1">CALL</button></div>`).join('')
        || '<div class="empty">No contacts yet.<br>You are, technically, a nobody.</div>';
    } else if (tab === 'texts' && thread) {
      html = `<button class="back" data-back="1">&#9664; ALL TEXTS</button><div class="row" style="cursor:default">${avatar(thread)}<div class="who"><b>${esc(thread)}</b></div></div>`
        + msgs.filter((m) => m.kind === 'T' && m.from === thread).map((m) => `<div class="bubble">${esc(m.body)}</div>`).join('');
      const c = callable(thread);
      if (c) { phCallbar.hidden = false; phCall.textContent = `CALL ${thread.toUpperCase()}`; phCall.dataset.call = c.word; }
    } else if (tab === 'texts') {
      const threads = new Map();
      msgs.filter((m) => m.kind === 'T').forEach((m) => {
        const t = threads.get(m.from) || { last: '', unread: false };
        threads.delete(m.from); // newest thread first
        threads.set(m.from, { last: m.body, unread: t.unread || m.unread });
      });
      html = [...threads].reverse().map(([from, t]) => `<div class="row${t.unread ? ' new' : ''}" data-thread="${esc(from)}">${avatar(from)}<div class="who"><b>${esc(from)}</b><span>${esc(t.last)}</span></div></div>`).join('')
        || '<div class="empty">No texts. Nobody texts a nobody.</div>';
    } else {
      html = msgs.filter((m) => m.kind === 'P').reverse().map((m, i, all) => {
        const n = all.length - i;
        const likes = (n * 7919 + m.body.length * 31) % 900 + (/pinkneon/i.test(m.from) ? 48000 : 12);
        return `<div class="post"><b>${esc(m.from)}</b>${m.unread ? ' <span style="color:#ff2a6d">&#9679;</span>' : ''}<div>${esc(m.body)}</div><div class="meta">&#9829; ${likes.toLocaleString()} &nbsp; &#8635; ${Math.floor(likes / 9)}</div></div>`;
      }).join('') || '<div class="empty">Your feed is empty. Do something worth posting about.</div>';
    }
    phList.innerHTML = html;
  }
  function openPhone(open = !phone.classList.contains('open')) {
    phone.classList.toggle('open', open);
    if (open) {
      thread = null;
      const { msgs } = phoneData();
      // open where the news is
      const ut = msgs.some((m) => m.kind === 'T' && m.unread), up = msgs.some((m) => m.kind === 'P' && m.unread);
      tab = ut ? 'texts' : up ? 'vibez' : tab;
      renderPhone();
      wasm.phone_read();
      refreshButtons(); // saves, and drops the PHONE button and badge
      Audio80.key();
    }
  }
  phoneBtn.addEventListener('click', () => openPhone());
  document.getElementById('ph-close').addEventListener('click', () => openPhone(false));
  tabs.forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; thread = null; renderPhone(); phList.scrollTop = 0; }));
  const call = (word) => { openPhone(false); send(`call ${word}`); };
  phCall.addEventListener('click', () => call(phCall.dataset.call));
  phList.addEventListener('click', (e) => {
    const row = e.target.closest('[data-call],[data-thread],[data-back]');
    if (!row) return;
    if (row.dataset.call) call(row.dataset.call);
    else if (row.dataset.thread) { thread = row.dataset.thread; renderPhone(); }
    else { thread = null; renderPhone(); }
  });

  // Strings from Rust: a pointer, with the length from out_len().
  function readOut(ptr) {
    return ptr ? dec.decode(new Uint8Array(wasm.memory.buffer, ptr, wasm.out_len())) : '';
  }

  // Autosave after every command; resume where you left off.
  let lastSave = '';
  function persist() {
    const s = readOut(wasm.save());
    if (s && s !== lastSave) {
      lastSave = s;
      try { localStorage.setItem(SAVE_KEY, s); } catch (_) { /* private mode */ }
    }
  }
  function restore() {
    let s = null;
    try { s = localStorage.getItem(SAVE_KEY); } catch (_) { /* ignore */ }
    if (!s) return false;
    const bytes = new TextEncoder().encode(s);
    new Uint8Array(wasm.memory.buffer, wasm.inbox(bytes.length), bytes.length).set(bytes);
    return wasm.load() === 1;
  }

  function send(cmd) {
    wasm.key_special(7); // clear any half-typed input
    for (const ch of cmd) wasm.key_char(ch.codePointAt(0));
    wasm.key_special(1);
    refreshButtons();
  }

  dirBtns.forEach((b) => b.addEventListener('click', () => send(b.dataset.dir)));
  // Keep focus (and the phone keyboard) where it is when tapping buttons.
  document.getElementById('bar').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (Cutscenes.active() && e.target !== scenesBtn && e.target !== soundBtn) Cutscenes.skip();
  });

  wasm.init((Math.random() * 0xffffffff) >>> 0);
  if (restore()) while (wasm.take_cutscene()); // no intro replay on resume
  layout();
  refreshButtons();
  window.addEventListener('resize', layout);
  if (window.visualViewport) {
    visualViewport.addEventListener('resize', layout);
    visualViewport.addEventListener('scroll', layout);
  }

  // ---- keyboard
  const SPECIAL = { Enter: 1, Backspace: 2, ArrowUp: 3, ArrowDown: 4, PageUp: 5, PageDown: 6, Escape: 7 };
  kbd.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (Cutscenes.active() && !e.metaKey && !e.ctrlKey) {
      Cutscenes.skip();
      e.preventDefault();
      return;
    }
    if (e.key === 'Escape' && phone.classList.contains('open')) {
      openPhone(false);
      e.preventDefault();
      return;
    }
    if (SPECIAL[e.key]) {
      wasm.key_special(SPECIAL[e.key]);
      if (e.key === 'Enter') refreshButtons();
      e.preventDefault();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      wasm.key_char(e.key.codePointAt(0));
      Audio80.key();
      e.preventDefault();
    }
  });
  // Mobile virtual keyboards often send 'Unidentified' keydowns; read the text instead.
  kbd.addEventListener('input', () => {
    if (Cutscenes.active()) { Cutscenes.skip(); kbd.value = ''; return; }
    for (const ch of kbd.value) {
      if (ch === '\n') { wasm.key_special(1); refreshButtons(); }
      else wasm.key_char(ch.codePointAt(0));
    }
    kbd.value = '';
  });
  const touchy = matchMedia('(pointer: coarse)').matches;
  const focus = () => kbd.focus({ preventScroll: true });
  kbd.addEventListener('focus', () => kbBtn.classList.add('on'));
  kbd.addEventListener('blur', () => kbBtn.classList.remove('on'));
  kbBtn.addEventListener('click', () => {
    if (document.activeElement === kbd) kbd.blur(); else focus();
  });
  window.addEventListener('keydown', () => { if (document.activeElement !== kbd) focus(); });
  // On desktop, keep the input focused. On phones, wait for the player to ask
  // for the keyboard so it doesn't cover half the story on load.
  if (!touchy) focus();

  // ---- scrolling: wheel, or drag on the canvas. A tap (no drag) skips the
  // typewriter effect and, on desktop, focuses the input.
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    wasm.scroll(e.deltaY < 0 ? 3 : -3);
  }, { passive: false });
  let dragY = null, dragged = false;
  canvas.addEventListener('pointerdown', (e) => { dragY = e.clientY; dragged = false; });
  canvas.addEventListener('pointermove', (e) => {
    if (dragY === null || e.pointerType === 'mouse') return;
    const rows = Math.trunc((e.clientY - dragY) / cellH);
    if (rows !== 0) { wasm.scroll(rows); dragY += rows * cellH; dragged = true; }
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!dragged && Cutscenes.active()) {
      Cutscenes.skip();
    } else if (!dragged) {
      const r = canvas.getBoundingClientRect();
      let x = e.clientX - r.left, y = e.clientY - r.top;
      if (gl) [x, y] = gl.warpPoint(x, y, r.width, r.height);
      if (wasm.click(x, y)) refreshButtons();
      else {
        wasm.skip();
        if (!touchy) focus();
      }
    }
    dragY = null;
  });
  canvas.addEventListener('pointercancel', () => { dragY = null; });

  let lastT = 0, musicTick = 0;
  Audio80.set(readOut(wasm.music()));
  const loop = (t) => {
    const dt = Math.min(0.1, (t - (lastT || t)) / 1000);
    lastT = t;
    wasm.frame(t);
    for (let p; (p = wasm.take_cutscene());) {
      const spec = readOut(p);
      if (scenesOn) Cutscenes.enqueue(spec);
    }
    Cutscenes.draw(ctx, t / 1000, cssW, cssH);
    const ev = wasm.take_fx();
    Audio80.fx(ev);
    if ((musicTick = (musicTick + 1) % 15) === 0) Audio80.set(readOut(wasm.music()));
    if (ev & 1) { fx.flash = Math.max(fx.flash, 0.9); fx.love = Math.max(fx.love, 0.5); } // Lucia's notice up
    if (ev & 2) { fx.flash = Math.max(fx.flash, 0.25); }                // moved rooms
    if (ev & 8) { fx.love = 1; fx.flash = 1; }                          // a big Lucia moment
    if (ev & 16) { fx.shake = 1; fx.flash = Math.max(fx.flash, 0.5); }  // crime!
    if (ev & 4) { fx.love = 1.5; fx.flash = 1; fx.shake = 1.5; }        // an ending
    if (ev & 32) {                                                      // a text or post
      phoneBtn.classList.remove('buzz'); void phoneBtn.offsetWidth; phoneBtn.classList.add('buzz');
      if (navigator.vibrate && !reduceMotion) navigator.vibrate([60, 80, 60]);
    }
    if (ev & 64) { fx.gold = 1; fx.flash = Math.max(fx.flash, 0.4); }   // found a collectible
    if (ev) refreshHud();
    // ease the sky toward the clock, and the sirens toward the chase
    fx.night += (darkness() - fx.night) * Math.min(1, dt * 1.5);
    fx.siren += ((hud.chase === '1' ? 1 : 0) - fx.siren) * Math.min(1, dt * 3);
    fx.gold = Math.max(0, fx.gold - dt * 0.8);
    fx.flash = Math.max(0, fx.flash - dt * 2.2);
    fx.shake = Math.max(0, fx.shake - dt * 3.5);
    fx.love = Math.max(0, fx.love - dt * 0.35);
    if (gl) gl.draw(tc, t / 1000, fx, reduceMotion);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
};

// ---------------------------------------------------------------- WebGL

const VERT = `
attribute vec2 p;
varying vec2 vUv;
void main() { vUv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tex;
uniform vec2 res;        // CSS pixels
uniform float time, flash, shake, love, curve;
uniform float night;     // 0 day .. 1 night (from the game clock)
uniform float siren;     // police chase: red/blue at the edges
uniform float gold;      // found a collectible

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

vec2 warp(vec2 u) {
  vec2 c = u * 2.0 - 1.0;
  c *= 1.0 + curve * dot(c, c);
  return c * 0.5 + 0.5;
}

vec3 scene(vec2 s) {
  float aspect = res.x / res.y;
  float hz = 0.34;
  vec3 col;
  if (s.y > hz) {
    float t = (s.y - hz) / (1.0 - hz);
    // day: a hot pink sunset sky; night: indigo, with more stars and a moon
    vec3 dayCol = mix(vec3(1.0, 0.36, 0.45), vec3(0.16, 0.10, 0.36), pow(t, 0.6));
    vec3 nightCol = mix(vec3(0.30, 0.06, 0.32), vec3(0.01, 0.0, 0.05), pow(t, 0.35));
    col = mix(dayCol, nightCol, night);
    vec2 cell = floor(s * res / 3.0);
    float star = step(0.996 - night * 0.003, hash(cell)) * smoothstep(0.2, 0.8, t) * (0.35 + 0.65 * night);
    col += star * (0.55 + 0.45 * sin(time * 2.5 + hash(cell + 7.0) * 40.0));
    vec2 sc = vec2(0.5, hz + 0.17);
    float R = mix(0.19, 0.1, night); // the moon is smaller than the sun
    vec2 d = (s - sc) * vec2(aspect, 1.0);
    float r = length(d);
    float yy = (sc.y - s.y) / R;
    float gap = step(0.0, yy) * step(fract(yy * 5.0 + time * 0.35), yy * 0.55) * (1.0 - night);
    float disc = (1.0 - smoothstep(R - 0.004, R, r)) * (1.0 - gap);
    vec3 sun = mix(vec3(1.0, 0.92, 0.35), vec3(1.0, 0.18, 0.62), clamp((sc.y + R - s.y) / (2.0 * R), 0.0, 1.0));
    vec3 moon = vec3(0.55, 0.6, 0.8) * (0.7 + 0.25 * smoothstep(0.0, R, length(d - vec2(R * 0.35, R * 0.2))));
    col = mix(col, mix(sun, moon, night), disc);
    col += mix(vec3(1.0, 0.35, 0.6) * 0.35, vec3(0.5, 0.6, 1.0) * 0.18, night) * exp(-r * 5.0);
  } else {
    float depth = 0.10 / max(hz - s.y, 0.0015);
    float x = (s.x - 0.5) * aspect * depth * 2.2;
    vec2 gp = vec2(x, depth * 1.2 + time * 0.8);
    vec2 f = abs(fract(gp) - 0.5);
    float wdt = clamp(0.012 * depth, 0.012, 0.25);
    float lines = max(smoothstep(0.5 - wdt, 0.5, f.x), smoothstep(0.5 - wdt, 0.5, f.y));
    float fade = exp(-depth * 0.09);
    vec3 lc = mix(vec3(1.0, 0.25, 0.7), vec3(0.18, 0.9, 0.95), clamp(smoothstep(0.0, hz, hz - s.y) + night * 0.4, 0.0, 1.0));
    col = vec3(0.05, 0.0, 0.11) + lines * lc * fade * 1.2;
    col += vec3(1.0, 0.3, 0.6) * 0.5 * exp(-(hz - s.y) * 22.0);
  }
  return col;
}

vec4 texAt(vec2 u) { return texture2D(tex, u); }

void main() {
  vec2 jitter = shake * 0.006 * vec2(sin(time * 91.0), cos(time * 73.0));
  vec2 u = warp(vUv) + jitter;
  if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) {
    vec2 c = clamp(u, 0.0, 1.0);
    float edge = exp(-length(u - c) * 60.0);
    gl_FragColor = vec4(vec3(1.0, 0.3, 0.65) * 0.25 * edge, 1.0);
    return;
  }

  // chromatic aberration grows toward the edges and while shaking
  vec2 ca = (u - 0.5) * (0.0025 + shake * 0.006);
  vec4 t = texAt(u);
  float r = texAt(u + ca).r;
  float b = texAt(u - ca).b;
  vec3 text = vec3(r, t.g, b);

  // neon glow: blurred text, premultiplied
  vec2 px = 1.0 / res;
  vec3 glow = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7854;
    vec2 o = vec2(cos(a), sin(a));
    glow += texAt(u + o * px * 2.5).rgb + texAt(u + o * px * 6.0).rgb * 0.6;
  }
  glow /= 12.8;

  vec3 bg = scene(u) * 0.32;
  vec3 col = bg * (1.0 - t.a) + text + glow * 0.55;

  col += vec3(1.0, 0.25, 0.6) * flash * 0.22;
  col += vec3(1.0, 0.8, 0.3) * gold * 0.15;
  // the cops are on you: red and blue sweep the edges of the screen
  float edgeD = smoothstep(0.5, 1.0, length(u - 0.5) * 1.5);
  float wail = step(0.0, sin(time * 9.0));
  col += siren * edgeD * mix(vec3(1.0, 0.05, 0.15), vec3(0.1, 0.3, 1.0), wail) * 0.5;
  col += vec3(1.0, 0.2, 0.55) * love * 0.18 * (0.5 + 0.5 * sin(time * 6.0)) * smoothstep(0.2, 0.9, length(u - 0.5) * 1.6);

  float scan = 0.93 + 0.07 * sin(gl_FragCoord.y * 2.1);
  col *= scan;
  col *= 0.97 + 0.03 * sin(time * 60.0);
  vec2 v = u * (1.0 - u.yx);
  col *= pow(v.x * v.y * 18.0, 0.18);
  col += (hash(u * res + fract(time) * 100.0) - 0.5) * 0.035;
  gl_FragColor = vec4(col, 1.0);
}`;

function makeGL(canvas) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false });
  if (!gl) return null;
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
    return s;
  };
  const vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(prog)); return null; }
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const U = {};
  for (const n of ['res', 'time', 'flash', 'shake', 'love', 'curve', 'night', 'siren', 'gold']) U[n] = gl.getUniformLocation(prog, n);
  const CURVE = 0.028;
  let cssW = 1, cssH = 1, curveNow = CURVE;
  return {
    resize(pw, ph, w, h) { gl.viewport(0, 0, pw, ph); cssW = w; cssH = h; },
    draw(source, time, fx, still) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.uniform2f(U.res, cssW, cssH);
      gl.uniform1f(U.time, still ? 0 : time);
      gl.uniform1f(U.flash, fx.flash);
      gl.uniform1f(U.shake, still ? 0 : fx.shake);
      gl.uniform1f(U.love, fx.love);
      gl.uniform1f(U.night, fx.night);
      gl.uniform1f(U.siren, still ? fx.siren * 0.5 : fx.siren);
      gl.uniform1f(U.gold, fx.gold);
      curveNow = still ? 0 : CURVE;
      gl.uniform1f(U.curve, curveNow);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    // Map a point on screen to where that content sits in the unwarped texture.
    warpPoint(x, y, w, h) {
      const cx = (x / w) * 2 - 1, cy = (1 - y / h) * 2 - 1;
      const k = 1 + curveNow * (cx * cx + cy * cy);
      return [((cx * k + 1) / 2) * w, (1 - (cy * k + 1) / 2) * h];
    },
  };
}

main();
