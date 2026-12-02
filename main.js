// Thin JS shim: forwards input to the Rust/wasm game and exposes a few canvas
// drawing primitives. All game logic, layout and text wrapping live in Rust.
// The tap buttons under the canvas are generated from the game's own
// context-sensitive suggestions.
(async () => {
  const app = document.getElementById('app');
  const term = document.getElementById('term');
  const canvas = document.getElementById('screen');
  const ctx = canvas.getContext('2d');
  const kbd = document.getElementById('kbd');
  const actions = document.getElementById('actions');
  const kbBtn = document.getElementById('kb');
  const dirBtns = [...document.querySelectorAll('#nav button[data-dir]')];
  const FONT = 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';
  const dec = new TextDecoder();
  let wasm, fontSize = 16, cellH = 22, textOffset = 3;

  const css = (rgba) =>
    `rgba(${rgba >>> 24},${(rgba >>> 16) & 255},${(rgba >>> 8) & 255},${(rgba & 255) / 255})`;

  const env = {
    js_clear(w, h) {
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
    const url = 'grand_theft_simp.wasm?v=73e64b1784';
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
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
    const ptr = wasm.ui_state();
    const len = wasm.ui_state_len();
    const entries = dec.decode(new Uint8Array(wasm.memory.buffer, ptr, len)).split('\n').filter(Boolean);
    const exits = new Set(entries.filter((e) => e[0] === '@').map((e) => e.slice(1)));
    dirBtns.forEach((b) => { b.disabled = !exits.has(b.dataset.dir); });
    actions.replaceChildren(...entries.filter((e) => e[0] !== '@').map((cmd) => {
      const b = document.createElement('button');
      b.textContent = cmd;
      b.addEventListener('click', () => send(cmd));
      return b;
    }));
    actions.scrollLeft = 0;
  }

  function send(cmd) {
    wasm.key_special(7); // clear any half-typed input
    for (const ch of cmd) wasm.key_char(ch.codePointAt(0));
    wasm.key_special(1);
    refreshButtons();
  }

  dirBtns.forEach((b) => b.addEventListener('click', () => send(b.dataset.dir)));
  // Keep focus (and the phone keyboard) where it is when tapping buttons.
  document.getElementById('bar').addEventListener('pointerdown', (e) => e.preventDefault());

  wasm.init((Math.random() * 0xffffffff) >>> 0);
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
    if (SPECIAL[e.key]) {
      wasm.key_special(SPECIAL[e.key]);
      if (e.key === 'Enter') refreshButtons();
      e.preventDefault();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      wasm.key_char(e.key.codePointAt(0));
      e.preventDefault();
    }
  });
  // Mobile virtual keyboards often send 'Unidentified' keydowns; read the text instead.
  kbd.addEventListener('input', () => {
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
  canvas.addEventListener('pointerup', () => {
    if (!dragged) {
      wasm.skip();
      if (!touchy) focus();
    }
    dragY = null;
  });
  canvas.addEventListener('pointercancel', () => { dragY = null; });

  const loop = (t) => { wasm.frame(t); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
})();
