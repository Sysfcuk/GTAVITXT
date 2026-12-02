// Thin JS shim: forwards input to the Rust/wasm game and exposes a few canvas
// drawing primitives. All game logic, layout and text wrapping live in Rust.
(async () => {
  const canvas = document.getElementById('screen');
  const ctx = canvas.getContext('2d');
  const kbd = document.getElementById('kbd');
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
      // low synthwave sun glow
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

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const w = window.innerWidth, h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textBaseline = 'top';
    fontSize = Math.max(12, Math.min(18, Math.floor(w / 46)));
    ctx.font = `${fontSize}px ${FONT}`;
    const cellW = ctx.measureText('MMMMMMMMMM').width / 10;
    cellH = Math.round(fontSize * 1.45);
    textOffset = (cellH - fontSize) / 2;
    wasm.resize(w, h, cellW, cellH);
  }

  wasm.init((Math.random() * 0xffffffff) >>> 0);
  resize();
  window.addEventListener('resize', resize);

  const SPECIAL = { Enter: 1, Backspace: 2, ArrowUp: 3, ArrowDown: 4, PageUp: 5, PageDown: 6, Escape: 7 };
  kbd.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (SPECIAL[e.key]) {
      wasm.key_special(SPECIAL[e.key]);
      e.preventDefault();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      wasm.key_char(e.key.codePointAt(0));
      e.preventDefault();
    }
  });
  // Mobile virtual keyboards often send 'Unidentified' keydowns; read the text instead.
  kbd.addEventListener('input', () => {
    for (const ch of kbd.value) {
      if (ch === '\n') wasm.key_special(1);
      else wasm.key_char(ch.codePointAt(0));
    }
    kbd.value = '';
  });
  const focus = () => kbd.focus({ preventScroll: true });
  canvas.addEventListener('pointerup', focus);
  window.addEventListener('keydown', (e) => { if (document.activeElement !== kbd) focus(); });
  focus();

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    wasm.scroll(e.deltaY < 0 ? 3 : -3);
  }, { passive: false });
  let touchY = null;
  canvas.addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; }, { passive: true });
  canvas.addEventListener('touchmove', (e) => {
    const y = e.touches[0].clientY;
    const rows = Math.trunc((y - touchY) / cellH);
    if (rows !== 0) { wasm.scroll(rows); touchY += rows * cellH; }
  }, { passive: true });

  const loop = (t) => { wasm.frame(t); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
})();
