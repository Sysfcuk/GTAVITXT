// Cutscenes for Grand Theft Simp VI: procedural vector art, drawn into the
// same 2D canvas as the terminal so the CRT shader runs over them too.
// The Rust game queues scene IDs (see `cut` in src/game.rs); this file only
// knows how to draw them. Every scene is original art in a generic 80s-neon
// Miami style.
const Cutscenes = (() => {
  // ------------------------------------------------------------ palette
  const PINK = '#ff4fa3', HOT = '#ff2a6d', TEAL = '#2de2e6', GOLD = '#ffd166',
    PURPLE = '#3a0ca3', NIGHT = '#12051f', INK = '#0a0214', WHITE = '#fff4fb';
  const TITLE_FONT = '"Arial Black", Impact, "Helvetica Neue", sans-serif';
  const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

  // ------------------------------------------------------------ utilities
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
  const outBack = (x) => { x = clamp(x); const c = 1.7; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
  const seq = (t, a, b) => clamp((t - a) / (b - a));
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  }

  function vgrad(c, x, y0, y1, stops) {
    const g = c.createLinearGradient(x, y0, x, y1);
    stops.forEach(([o, col]) => g.addColorStop(o, col));
    return g;
  }

  function sky(c, w, h, stops) {
    c.fillStyle = vgrad(c, 0, 0, h, stops);
    c.fillRect(0, 0, w, h);
  }

  function stars(c, w, h, t, seed = 7, n = 70) {
    const r = rng(seed);
    for (let i = 0; i < n; i++) {
      const x = r() * w, y = r() * h * 0.55, tw = 0.5 + 0.5 * Math.sin(t * 3 + r() * 20);
      c.fillStyle = `rgba(255,240,255,${0.25 + 0.6 * tw})`;
      c.fillRect(x, y, 1.6, 1.6);
    }
  }

  // Striped synthwave sun, drawn on its own canvas so the stripes cut
  // through to whatever is behind it rather than to transparency.
  const sunCanvas = document.createElement('canvas');
  function sun(c, x, y, r, t, colors = [GOLD, HOT]) {
    const pad = Math.ceil(r * 0.7), size = Math.ceil(r * 2 + pad * 2);
    const scale = c.getTransform().a || 1;
    const px = Math.ceil(size * scale);
    if (sunCanvas.width !== px) { sunCanvas.width = px; sunCanvas.height = px; }
    const s = sunCanvas.getContext('2d');
    s.setTransform(scale, 0, 0, scale, 0, 0);
    s.clearRect(0, 0, size, size);
    const cx = size / 2, cy = size / 2;
    s.globalCompositeOperation = 'source-over';
    s.shadowColor = colors[1];
    s.shadowBlur = r * 0.5;
    s.fillStyle = vgrad(s, cx, cy - r, cy + r, [[0, colors[0]], [1, colors[1]]]);
    s.beginPath();
    s.arc(cx, cy, r, 0, Math.PI * 2);
    s.fill();
    s.shadowBlur = 0;
    s.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 7; i++) {
      const k = (i + (t * 0.25) % 1) / 7;
      s.fillRect(0, cy + r * 0.05 + k * r, size, Math.max(1, r * 0.035 * (1 + k * 2.4)));
    }
    s.globalCompositeOperation = 'source-over';
    c.drawImage(sunCanvas, 0, 0, px, px, x - size / 2, y - size / 2, size, size);
  }

  function ocean(c, w, h, top, t, tint = '#ff6fb5') {
    c.fillStyle = vgrad(c, 0, top, h, [[0, '#2a0a4a'], [1, '#07010f']]);
    c.fillRect(0, top, w, h - top);
    c.strokeStyle = tint;
    for (let i = 0; i < 14; i++) {
      const k = i / 14, y = top + (h - top) * k * k + 2;
      c.globalAlpha = 0.5 * (1 - k * 0.6);
      c.lineWidth = 1 + k * 2;
      c.beginPath();
      const len = w * (0.12 + k * 0.5), off = Math.sin(t * 1.3 + i) * w * 0.04;
      c.moveTo(w / 2 - len / 2 + off, y);
      c.lineTo(w / 2 + len / 2 + off, y);
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  function skyline(c, w, base, seed, color = INK, windows = 0.35, t = 0) {
    const r = rng(seed);
    let x = -10;
    while (x < w + 10) {
      const bw = 18 + r() * 46, bh = 40 + r() * 130 * (0.6 + 0.4 * Math.sin(x / w * 3));
      c.fillStyle = color;
      c.fillRect(x, base - bh, bw, bh);
      if (r() < 0.25) c.fillRect(x + bw / 2 - 1, base - bh - 18, 2, 18);
      for (let wy = base - bh + 6; wy < base - 6; wy += 9) {
        for (let wx = x + 4; wx < x + bw - 5; wx += 7) {
          const lit = r() < windows;
          if (lit) {
            const flick = 0.6 + 0.4 * Math.sin(t * 2 + wx * 0.3 + wy);
            c.fillStyle = r() < 0.5 ? `rgba(255,209,102,${0.55 * flick})` : `rgba(45,226,230,${0.45 * flick})`;
            c.fillRect(wx, wy, 3, 4);
          }
        }
      }
      x += bw + 2;
    }
  }

  function palm(c, x, base, height, t, lean = 0.15, color = INK) {
    const sway = Math.sin(t * 1.2 + x) * height * 0.03;
    const topX = x + height * lean + sway, topY = base - height;
    c.strokeStyle = color;
    c.lineCap = 'round';
    c.lineWidth = Math.max(3, height * 0.05);
    c.beginPath();
    c.moveTo(x, base);
    c.quadraticCurveTo(x + height * lean * 0.2, base - height * 0.5, topX, topY);
    c.stroke();
    c.fillStyle = color;
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI + (i / 6) * Math.PI + Math.sin(t * 1.5 + i) * 0.06;
      const len = height * (0.42 + (i % 2) * 0.12);
      const ex = topX + Math.cos(a) * len, ey = topY + Math.sin(a) * len * 0.55 + len * 0.35;
      const mx = topX + Math.cos(a) * len * 0.5, my = topY + Math.sin(a) * len * 0.5 - len * 0.12;
      c.beginPath();
      c.moveTo(topX, topY);
      c.quadraticCurveTo(mx, my - len * 0.08, ex, ey);
      c.quadraticCurveTo(mx, my + len * 0.1, topX, topY + 3);
      c.fill();
    }
  }

  function neon(c, text, x, y, size, color, t = 0, align = 'center', flicker = true) {
    const on = !flicker || Math.sin(t * 37) > -0.92 || Math.sin(t * 5.3) > 0;
    c.save();
    c.font = `italic 900 ${size}px ${TITLE_FONT}`;
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.lineWidth = Math.max(2, size * 0.07);
    c.strokeStyle = on ? color : 'rgba(80,40,80,0.6)';
    c.shadowColor = color;
    c.shadowBlur = on ? size * 0.5 : 0;
    c.strokeText(text, x, y);
    if (on) {
      c.fillStyle = 'rgba(255,255,255,0.85)';
      c.shadowBlur = size * 0.2;
      c.fillText(text, x, y);
    }
    c.restore();
  }

  // Chunky outlined title, like a movie poster.
  function title(c, text, x, y, size, fill = PINK, stroke = INK, k = 1) {
    c.save();
    c.translate(x, y);
    const s = 0.6 + 0.4 * outBack(k);
    c.scale(s, s);
    c.globalAlpha = clamp(k * 2);
    c.font = `italic 900 ${size}px ${TITLE_FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineWidth = size * 0.22;
    c.strokeStyle = stroke;
    c.strokeText(text, 0, 0);
    c.fillStyle = typeof fill === 'string'
      ? vgrad(c, 0, -size / 2, size / 2, [[0, WHITE], [0.45, fill], [1, fill]])
      : fill;
    c.shadowColor = typeof fill === 'string' ? fill : PINK;
    c.shadowBlur = size * 0.35;
    c.fillText(text, 0, 0);
    c.restore();
  }

  function fitSize(c, text, maxW, size) {
    c.font = `italic 900 ${size}px ${TITLE_FONT}`;
    const m = c.measureText(text).width;
    return m > maxW ? size * maxW / m : size;
  }

  // Location card, bottom-left, like a film's place caption.
  function locationCard(c, w, h, t, name, sub) {
    const k = ease(seq(t, 0.6, 1.4));
    const size = fitSize(c, name, w * 0.8, Math.min(64, w * 0.09));
    c.save();
    c.globalAlpha = k;
    c.translate(-30 * (1 - k), 0);
    const x = w * 0.07, y = h * 0.74;
    c.font = `italic 900 ${size}px ${TITLE_FONT}`;
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    c.lineWidth = size * 0.18;
    c.lineJoin = 'round';
    c.strokeStyle = INK;
    c.strokeText(name, x, y);
    c.fillStyle = vgrad(c, 0, y - size, y, [[0, WHITE], [1, PINK]]);
    c.shadowColor = PINK;
    c.shadowBlur = 18;
    c.fillText(name, x, y);
    const subSize = Math.max(12, size * 0.32);
    c.font = `600 ${subSize}px ${MONO}`;
    c.shadowBlur = 0;
    c.fillStyle = 'rgba(10,2,20,0.7)';
    c.fillRect(x - 2, y + size * 0.55 - subSize, c.measureText(sub).width + 12, subSize * 1.4);
    c.fillStyle = TEAL;
    c.fillText(sub, x + 4, y + size * 0.55);
    c.restore();
  }

  function letterbox(c, w, h, t, dur) {
    const k = ease(seq(t, 0, 0.5)) * (1 - ease(seq(t, dur - 0.4, dur)));
    const bh = h * 0.09 * k;
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, bh);
    c.fillRect(0, h - bh, w, bh);
    return bh;
  }

  function caption(c, w, h, text, k = 1, color = WHITE) {
    if (k <= 0) return;
    const size = Math.max(13, Math.min(20, w / 34));
    c.save();
    c.globalAlpha = clamp(k);
    c.font = `600 ${size}px ${MONO}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = color;
    c.shadowColor = '#000';
    c.shadowBlur = 6;
    wrap(c, text, w * 0.86).forEach((line, i, all) =>
      c.fillText(line, w / 2, h * 0.865 - (all.length - 1 - i) * size * 1.3));
    c.restore();
  }

  function wrap(c, text, maxW) {
    const words = text.split(' ');
    const lines = [];
    let cur = '';
    for (const wd of words) {
      const next = cur ? cur + ' ' + wd : wd;
      if (c.measureText(next).width > maxW && cur) { lines.push(cur); cur = wd; } else cur = next;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function heart(c, x, y, s, color = PINK, glow = 20) {
    c.save();
    c.translate(x, y);
    c.scale(s / 32, s / 32);
    c.beginPath();
    c.moveTo(0, 10);
    c.bezierCurveTo(-32, -10, -14, -34, 0, -16);
    c.bezierCurveTo(14, -34, 32, -10, 0, 10);
    c.fillStyle = color;
    c.shadowColor = color;
    c.shadowBlur = glow;
    c.fill();
    c.restore();
  }

  function sparkles(c, w, h, t, n = 24, seed = 3, color = WHITE) {
    const r = rng(seed);
    for (let i = 0; i < n; i++) {
      const x = r() * w, y = r() * h, ph = r() * 6.28, sp = 2 + r() * 3;
      const a = Math.max(0, Math.sin(t * sp + ph));
      const s = 2 + a * 6;
      c.fillStyle = color;
      c.globalAlpha = a;
      c.fillRect(x - s / 2, y - 0.75, s, 1.5);
      c.fillRect(x - 0.75, y - s / 2, 1.5, s);
    }
    c.globalAlpha = 1;
  }

  // Convertible silhouette with a neon underglow and tail-light streak.
  function car(c, x, y, s, body = PINK, dir = 1) {
    c.save();
    c.translate(x, y);
    c.scale(s * dir, s);
    c.fillStyle = 'rgba(255,79,163,0.35)';
    c.shadowColor = body;
    c.shadowBlur = 25;
    c.fillRect(-60, 8, 120, 4);
    c.shadowBlur = 0;
    const g = c.createLinearGradient(-120, 0, -60, 0);
    g.addColorStop(0, 'rgba(255,42,109,0)');
    g.addColorStop(1, 'rgba(255,42,109,0.8)');
    c.fillStyle = g;
    c.fillRect(-140, -8, 80, 4);
    c.fillStyle = body;
    c.beginPath();
    c.moveTo(-62, 4);
    c.lineTo(-60, -10);
    c.lineTo(-20, -12);
    c.lineTo(-6, -24);
    c.lineTo(8, -24);
    c.lineTo(14, -13);
    c.lineTo(56, -9);
    c.lineTo(64, 0);
    c.lineTo(62, 6);
    c.closePath();
    c.fill();
    c.fillStyle = INK;
    c.fillRect(-4, -22, 10, 9);
    [[-38, 6], [40, 6]].forEach(([wx, wy]) => {
      c.beginPath();
      c.arc(wx, wy, 9, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#888';
      c.beginPath();
      c.arc(wx, wy, 3.5, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = INK;
    });
    c.fillStyle = GOLD;
    c.fillRect(58, -6, 6, 3);
    c.restore();
  }

  // Simple figure silhouette. pose: 'stand' | 'sit' | 'lift' | 'walk'
  function figure(c, x, y, s, color = INK, pose = 'stand', t = 0, opts = {}) {
    c.save();
    c.translate(x, y);
    c.scale(s / 100, s / 100);
    c.fillStyle = color;
    c.strokeStyle = color;
    c.lineCap = 'round';
    c.lineWidth = 9;
    const legSwing = pose === 'walk' ? Math.sin(t * 6) * 14 : 0;
    if (pose === 'sit') {
      c.beginPath(); c.moveTo(-6, -38); c.lineTo(22, -38); c.lineTo(26, -6); c.stroke();
    } else {
      c.beginPath(); c.moveTo(-5, -40); c.lineTo(-8 + legSwing, 0); c.stroke();
      c.beginPath(); c.moveTo(5, -40); c.lineTo(8 - legSwing, 0); c.stroke();
    }
    c.beginPath();
    c.moveTo(-14, -78); c.lineTo(14, -78); c.lineTo(10, -38); c.lineTo(-10, -38);
    c.closePath(); c.fill();
    if (opts.hair) {
      c.beginPath();
      c.ellipse(0, -84, 13, 22, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.beginPath(); c.arc(0, -92, 11, 0, Math.PI * 2); c.fill();
    if (pose === 'lift') {
      const up = (Math.sin(t * 5) + 1) / 2;
      const hy = -70 - up * 38;
      c.beginPath(); c.moveTo(-12, -74); c.lineTo(-30, hy); c.stroke();
      c.beginPath(); c.moveTo(12, -74); c.lineTo(30, hy); c.stroke();
      c.lineWidth = 6;
      c.beginPath(); c.moveTo(-52, hy); c.lineTo(52, hy); c.stroke();
      c.fillRect(-60, hy - 12, 10, 24);
      c.fillRect(50, hy - 12, 10, 24);
    } else if (opts.armOut) {
      c.beginPath(); c.moveTo(12, -72); c.lineTo(40, -64); c.stroke();
      c.beginPath(); c.moveTo(-12, -72); c.lineTo(-18, -44); c.stroke();
    } else {
      c.beginPath(); c.moveTo(-12, -74); c.lineTo(-18, -44); c.stroke();
      c.beginPath(); c.moveTo(12, -74); c.lineTo(18, -44); c.stroke();
    }
    c.restore();
  }

  function rose(c, x, y, s, t = 0) {
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    c.strokeStyle = '#2f9e5b';
    c.lineWidth = 3;
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(4, 40, 0, 80); c.stroke();
    c.fillStyle = '#2f9e5b';
    c.beginPath(); c.ellipse(8, 40, 10, 4, -0.5, 0, Math.PI * 2); c.fill();
    c.fillStyle = HOT;
    c.shadowColor = HOT;
    c.shadowBlur = 12;
    c.beginPath(); c.arc(0, -6, 14, 0, Math.PI * 2); c.fill();
    c.shadowBlur = 0;
    c.strokeStyle = '#a3003b';
    c.lineWidth = 2;
    c.beginPath();
    for (let a = 0; a < 12; a += 0.3) c.lineTo(Math.cos(a + t) * a * 0.9, -6 + Math.sin(a + t) * a * 0.9);
    c.stroke();
    c.restore();
  }

  function flamingo(c, x, y, s, color = PINK) {
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    c.strokeStyle = color;
    c.fillStyle = color;
    c.shadowColor = color;
    c.shadowBlur = 14;
    c.lineWidth = 3;
    c.lineCap = 'round';
    c.beginPath(); c.ellipse(0, 0, 18, 11, -0.2, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(12, -6); c.bezierCurveTo(30, -20, 6, -36, 18, -48); c.stroke();
    c.beginPath(); c.moveTo(18, -48); c.lineTo(28, -44); c.stroke();
    c.beginPath(); c.moveTo(-2, 10); c.lineTo(-2, 42); c.moveTo(-2, 26); c.lineTo(8, 32); c.stroke();
    c.restore();
  }

  function rays(c, w, h, t, color = 'rgba(255,79,163,0.18)') {
    c.save();
    c.translate(w / 2, h / 2);
    c.rotate(t * 0.25);
    c.fillStyle = color;
    const R = Math.hypot(w, h);
    for (let i = 0; i < 16; i++) {
      c.rotate(Math.PI / 8);
      c.beginPath(); c.moveTo(0, 0); c.lineTo(R, -R * 0.12); c.lineTo(R, R * 0.12); c.fill();
    }
    c.restore();
  }

  function bonus(c, w, h, t, text, at = 1.6, x = w / 2, y = h * 0.76) {
    const k = seq(t, at, at + 0.5);
    if (k <= 0) return;
    const size = Math.min(34, w * 0.06);
    c.save();
    c.globalAlpha = clamp(k * 2);
    c.font = `italic 900 ${size}px ${TITLE_FONT}`;
    c.textAlign = 'center';
    c.fillStyle = '#7cffb2';
    c.shadowColor = '#7cffb2';
    c.shadowBlur = 16;
    c.fillText(text, x, y - 20 * ease(k));
    c.restore();
  }

  function sunsetScene(c, w, h, t, opts = {}) {
    sky(c, w, h, opts.sky || [[0, '#1b0638'], [0.45, '#7a1fa2'], [0.62, '#ff5e8a'], [0.7, '#ffb36b']]);
    stars(c, w, h, t);
    const hz = h * (opts.horizon || 0.66);
    const sr = Math.min(w, h) * (opts.sunR || 0.2);
    sun(c, w / 2, hz - sr * 0.55, sr, t);
    if (opts.city !== false) skyline(c, w, hz, opts.seed || 11, 'rgba(10,2,20,0.92)', 0.3, t);
    ocean(c, w, h, hz, t);
  }

  // ------------------------------------------------------------ scenes
  const ENDINGS = [
    ['FRIEND-ZONED', 'She gave your roses to Jason.', 'OPERATION FAILED'],
    ['WENT VIRAL', '40 million views. One skull emoji from HER.', 'OPERATION... SUCCESS?'],
    ['LUICA', 'Permanent. Like your mistakes.', 'OPERATION FAILED'],
    ['500 FEET', 'Restraining order: framed, treasured.', 'OPERATION FAILED'],
    ['HEALED', 'You walked away. Respect.', 'OPERATION ABANDONED (good for you)'],
    ['GRASS TOUCHER', 'The simp has left your body.', 'OPERATION ABANDONED (good for you)'],
    ['STILL WAITING', 'Age 81. She never knew.', 'OPERATION FAILED'],
  ];

  const SCENES = {
    // Opening titles: sunset skyline, palms, a cruising convertible.
    1: { dur: 7.5, draw(c, w, h, t) {
      const pan = ease(seq(t, 0, 7.5));
      sunsetScene(c, w, h, t, { horizon: 0.64 - pan * 0.04 });
      const hz = h * (0.64 - pan * 0.04);
      const cx = -150 + (w + 300) * seq(t, 1.2, 5.6);
      car(c, cx, hz + h * 0.06, Math.min(1.4, w / 600));
      palm(c, w * 0.08, h, h * 0.55, t, 0.2);
      palm(c, w * 0.92, h, h * 0.5, t, -0.25);
      palm(c, w * 0.2, h, h * 0.35, t + 2, 0.1);
      neon(c, 'VICE CITY, LEONIDA', w / 2, h * 0.17, Math.min(28, w * 0.05), TEAL, t);
      const k = seq(t, 2.6, 3.4);
      if (k > 0) {
        const s1 = fitSize(c, 'GRAND THEFT', w * 0.8, Math.min(70, w * 0.1));
        title(c, 'GRAND THEFT', w / 2, h * 0.36, s1, PINK, INK, k);
        title(c, 'SIMP VI', w / 2, h * 0.36 + s1 * 1.05, s1 * 1.25, TEAL, INK, seq(t, 3.0, 3.8));
      }
      caption(c, w, h, 'Everyone in Vice City has a plan. Yours is called OPERATION: NOTICE ME.', seq(t, 4.2, 4.8));
    } },

    2: { dur: 5, draw(c, w, h, t) {
      sky(c, w, h, [[0, '#05010c'], [0.6, '#2b0b4f'], [0.75, '#6a1b6e']]);
      stars(c, w, h, t, 21);
      const base = h * 0.7;
      skyline(c, w, base, 5, '#0d0320', 0.55, t);
      neon(c, 'BAR', w * 0.18, base - h * 0.28, Math.min(30, w * 0.05), TEAL, t);
      neon(c, 'OPEN 24/7', w * 0.78, base - h * 0.34, Math.min(24, w * 0.04), PINK, t + 1);
      heart(c, w * 0.55, base - h * 0.3, Math.min(40, w * 0.06), HOT, 30);
      c.fillStyle = '#0a0214';
      c.fillRect(0, base, w, h - base);
      c.strokeStyle = 'rgba(255,79,163,0.5)';
      c.setLineDash([24, 18]);
      c.lineDashOffset = -t * 300;
      c.lineWidth = 3;
      c.beginPath(); c.moveTo(0, base + (h - base) * 0.45); c.lineTo(w, base + (h - base) * 0.45); c.stroke();
      c.setLineDash([]);
      const cx = -150 + (w + 300) * seq(t, 0.3, 3.2);
      car(c, cx, base + (h - base) * 0.38, Math.min(1.3, w / 600), TEAL);
      // Florida Man vs. alligator
      const fx = w * 0.62, fy = base + (h - base) * 0.75, bob = Math.sin(t * 9) * 4;
      c.fillStyle = '#1d4d2b';
      c.beginPath(); c.ellipse(fx, fy + bob, 46, 10, 0.1 * Math.sin(t * 7), 0, Math.PI * 2); c.fill();
      c.beginPath(); c.moveTo(fx + 40, fy + bob); c.lineTo(fx + 80, fy - 6 + bob); c.lineTo(fx + 44, fy + 8 + bob); c.fill();
      figure(c, fx - 30, fy + 8, Math.min(70, h * 0.12), '#05010a', 'stand', t, { armOut: true });
      palm(c, w * 0.06, h, h * 0.5, t, 0.25);
      locationCard(c, w, h, t, 'The Vice Strip', 'Everyone here is plotting a heist.');
    } },

    3: { dur: 5, draw(c, w, h, t) {
      sunsetScene(c, w, h, t, { horizon: 0.55, city: false, sunR: 0.16,
        sky: [[0, '#5a189a'], [0.5, '#ff70a6'], [0.7, '#ffd670']] });
      const sand = h * 0.78;
      c.fillStyle = vgrad(c, 0, sand, h, [[0, '#f6bd8a'], [1, '#c77d55']]);
      c.beginPath(); c.moveTo(0, sand + 10);
      for (let x = 0; x <= w; x += 20) c.lineTo(x, sand + Math.sin(x * 0.02 + t) * 6);
      c.lineTo(w, h); c.lineTo(0, h); c.fill();
      for (let i = 0; i < 5; i++) {
        const x = w * (0.3 + i * 0.12);
        figure(c, x, sand + 18, Math.min(60, h * 0.1), '#2a0a3a', 'stand', t, { armOut: true, hair: i % 2 === 0 });
        if (Math.sin(t * 4 + i * 1.7) > 0.93) { c.fillStyle = '#fff'; c.beginPath(); c.arc(x + 26, sand - 36, 8, 0, 7); c.fill(); }
      }
      palm(c, w * 0.9, h, h * 0.6, t, -0.2);
      locationCard(c, w, h, t, 'Vice Beach', 'Four hundred influencers. One sunset.');
    } },

    4: { dur: 4, draw(c, w, h, t) {
      c.fillStyle = NIGHT; c.fillRect(0, 0, w, h);
      rays(c, w, h, t);
      const s = Math.min(w, h) / 260;
      for (let i = -2; i <= 2; i++) rose(c, w / 2 + i * 22 * s, h * 0.5 - Math.abs(i) * 8 * s, s * 1.1, t * 0.3 + i);
      c.fillStyle = 'rgba(255,255,255,0.08)';
      c.beginPath(); c.moveTo(w / 2 - 60 * s, h * 0.55); c.lineTo(w / 2 + 60 * s, h * 0.55);
      c.lineTo(w / 2 + 20 * s, h * 0.8); c.lineTo(w / 2 - 20 * s, h * 0.8); c.fill();
      sparkles(c, w, h, t, 30, 9);
      title(c, 'ROSES ACQUIRED', w / 2, h * 0.19, fitSize(c, 'ROSES ACQUIRED', w * 0.85, 56), PINK, INK, seq(t, 0.3, 1));
      bonus(c, w, h, t, '+10% SIMP', 1.2, w * 0.8, h * 0.46);
      caption(c, w, h, '$15. Slightly wilted. Smells faintly of gasoline. Perfect.', seq(t, 1.4, 2));
    } },

    5: { dur: 4.5, draw(c, w, h, t) {
      c.fillStyle = '#140a14'; c.fillRect(0, 0, w, h);
      const ax = w * 0.1, ay = h * 0.38, aw = w * 0.8, ah = h * 0.26;
      c.fillStyle = vgrad(c, 0, ay, ay + ah, [[0, '#e0a37f'], [1, '#b8775a']]);
      c.beginPath();
      if (c.roundRect) c.roundRect(ax, ay, aw, ah, ah / 2); else c.rect(ax, ay, aw, ah);
      c.fill();
      const letters = ['L', 'U', '?', '?', 'A'];
      const size = Math.min(ah * 0.7, aw / 6);
      c.font = `italic 900 ${size}px ${TITLE_FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      letters.forEach((ch, i) => {
        const k = seq(t, 0.4 + i * 0.45, 0.8 + i * 0.45);
        if (k <= 0) return;
        const jx = Math.sin(t * 50 + i) * 4, jy = Math.cos(t * 43 + i) * 4;
        const x = ax + aw * (0.18 + i * 0.16) + jx, y = ay + ah / 2 + jy;
        c.globalAlpha = k;
        if (ch === '?') {
          c.strokeStyle = '#1a1030'; c.lineWidth = 5;
          c.beginPath();
          for (let q = 0; q < 8; q++) c.lineTo(x - size * 0.35 + q * size * 0.1, y + Math.sin(q * 2 + t * 30) * size * 0.3);
          c.stroke();
        } else {
          c.fillStyle = '#1a1030';
          c.fillText(ch, x, y);
        }
      });
      c.globalAlpha = 1;
      const ni = Math.min(4, Math.floor(seq(t, 0.4, 2.8) * 5));
      const nx = ax + aw * (0.18 + ni * 0.16) + Math.sin(t * 80) * 6;
      c.strokeStyle = '#ccc'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(nx, ay - 4); c.lineTo(nx + 40, ay - 120); c.stroke();
      neon(c, 'BZZZZZ', w * 0.7, h * 0.2, Math.min(40, w * 0.07), TEAL, t * 3, 'center', false);
      bonus(c, w, h, t, '+20% SIMP', 2.8);
      caption(c, w, h, "Shaky Dale's hand will not stop trembling. You're SURE it says LUCIA.", seq(t, 1, 1.6));
    } },

    6: { dur: 6, draw(c, w, h, t) {
      sunsetScene(c, w, h, t, { horizon: 0.6, city: false, sunR: 0.14 });
      const py = h * 0.66;
      c.fillStyle = '#1a0612';
      c.fillRect(w * 0.35, py, w * 0.65, h * 0.03);
      for (let x = w * 0.38; x < w; x += w * 0.09) c.fillRect(x, py, 6, h - py);
      figure(c, w * 0.62, py, Math.min(90, h * 0.15), '#1a0612', 'sit', t);
      figure(c, w * 0.82, py, Math.min(90, h * 0.15), '#1a0612', 'sit', t);
      c.strokeStyle = '#1a0612'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(w * 0.86, py - h * 0.07); c.lineTo(w * 0.97, py - h * 0.2); c.lineTo(w * 0.99, py + h * 0.12); c.stroke();
      const gx = w * seq(t, 0, 6) * 1.2 - 40, gy = h * 0.25 + Math.sin(t * 2) * 10, fl = Math.sin(t * 8) * 8;
      c.strokeStyle = '#1a0612'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(gx - 16, gy - fl); c.quadraticCurveTo(gx - 6, gy - 6, gx, gy); c.quadraticCurveTo(gx + 6, gy - 6, gx + 16, gy - fl); c.stroke();
      const lines = ['Lucia, Lucia, my heart is a ruin-a,', "I'd wait a hundred years for you-a.",
        'You posted once, my heart did stop,', 'Lucia, Lucia, Lucia, Lucia. (Lucia.)'];
      const size = Math.max(13, Math.min(22, w / 30));
      c.font = `italic 600 ${size}px Georgia, serif`;
      c.textAlign = 'left';
      lines.forEach((ln, i) => {
        const k = seq(t, 0.6 + i * 1.1, 1.6 + i * 1.1);
        const n = Math.floor(ln.length * k);
        c.fillStyle = WHITE; c.shadowColor = PINK; c.shadowBlur = 10;
        c.fillText(ln.slice(0, n), w * 0.08, h * 0.16 + i * size * 1.6);
      });
      c.shadowBlur = 0;
      bonus(c, w, h, t, '+15% SIMP', 5);
    } },

    7: { dur: 4.5, draw(c, w, h, t) {
      c.fillStyle = '#0c0418'; c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(45,226,230,0.25)'; c.lineWidth = 2;
      for (let y = h * 0.2; y < h * 0.7; y += 26) { c.beginPath(); c.moveTo(w * 0.15, y); c.lineTo(w * 0.85, y); c.stroke(); }
      neon(c, 'IRON FLAMINGO', w / 2, h * 0.17, Math.min(32, w * 0.06), PINK, t);
      c.fillStyle = '#1b0b33'; c.fillRect(0, h * 0.78, w, h * 0.22);
      figure(c, w / 2, h * 0.78, Math.min(200, h * 0.38), '#05010a', 'lift', t);
      const rep = Math.floor(t * 5 / (Math.PI * 2) * 2 + 0.25);
      const word = rep % 2 === 0 ? 'LU-' : '-CIA';
      title(c, word, rep % 2 === 0 ? w * 0.22 : w * 0.78, h * 0.42, Math.min(64, w * 0.11), rep % 2 ? TEAL : PINK, INK, 1);
      bonus(c, w, h, t, '+10% SIMP', 2.5);
      caption(c, w, h, "GYM BRO: 'That's the most beautiful set I've ever seen, bro.'", seq(t, 1, 1.6));
    } },

    8: { dur: 4.5, draw(c, w, h, t) {
      c.fillStyle = '#07020d'; c.fillRect(0, 0, w, h);
      const fw = Math.min(w * 0.36, h * 0.28), fh = fw * 1.3, fx = w / 2 - fw / 2, fy = h * 0.27;
      const hue = (t * 120) % 360;
      c.strokeStyle = `hsl(${hue},100%,60%)`; c.shadowColor = c.strokeStyle; c.shadowBlur = 30; c.lineWidth = 6;
      c.strokeRect(fx - 14, fy - 14, fw + 28, fh + 28);
      c.shadowBlur = 0;
      c.fillStyle = vgrad(c, 0, fy, fy + fh, [[0, '#ff9ecf'], [1, '#7b2cbf']]);
      c.fillRect(fx, fy, fw, fh);
      figure(c, w / 2, fy + fh * 0.98, fh * 0.75, 'rgba(20,0,30,0.85)', 'stand', t, { hair: true });
      heart(c, w / 2, fy + fh * 0.2, fw * 0.2, '#fff', 25);
      for (let i = 0; i < 6; i++) {
        const cx = w / 2 + (i - 2.5) * fw * 0.32, cy = fy + fh + 30;
        c.fillStyle = '#f2e8cf'; c.fillRect(cx - 6, cy, 12, 34);
        const fl = 1 + Math.sin(t * 15 + i * 2) * 0.2;
        c.fillStyle = GOLD; c.shadowColor = '#ff9500'; c.shadowBlur = 20;
        c.beginPath(); c.ellipse(cx, cy - 8 * fl, 5, 10 * fl, 0, 0, Math.PI * 2); c.fill();
        c.shadowBlur = 0;
      }
      title(c, 'SHRINE COMPLETE', w / 2, h * 0.17, fitSize(c, 'SHRINE COMPLETE', w * 0.85, 48), GOLD, INK, seq(t, 0.4, 1.1));
      bonus(c, w, h, t, '+15% SIMP', 2.2, w * 0.82, h * 0.48);
      caption(c, w, h, "MOM (from upstairs): 'WHY DO I SMELL CANDLES?'", seq(t, 1.6, 2.2));
    } },

    9: { dur: 4.5, draw(c, w, h, t) {
      c.fillStyle = '#1a0030'; c.fillRect(0, 0, w, h);
      rays(c, w, h, t, 'rgba(45,226,230,0.16)');
      const s1 = fitSize(c, 'SIMP LEVEL', w * 0.8, 60);
      title(c, 'SIMP LEVEL', w / 2, h * 0.3, s1, TEAL, INK, seq(t, 0.1, 0.7));
      title(c, 'PROFESSIONAL', w / 2, h * 0.3 + s1 * 1.1, fitSize(c, 'PROFESSIONAL', w * 0.9, 70), PINK, INK, seq(t, 0.5, 1.1));
      for (let i = 0; i < 5; i++) {
        const k = seq(t, 1.2 + i * 0.25, 1.5 + i * 0.25);
        const x = w / 2 + (i - 2) * Math.min(70, w * 0.15), y = h * 0.62;
        heart(c, x, y, Math.min(44, w * 0.09), 'rgba(255,255,255,0.15)', 0);
        if (k > 0) heart(c, x, y, Math.min(44, w * 0.09) * outBack(k), PINK, 30);
      }
      caption(c, w, h, 'NEW OBJECTIVE: Knock on Room 6, Motel Flamingo.', seq(t, 2.6, 3.1), GOLD);
    } },

    10: { dur: 7, draw(c, w, h, t) {
      c.fillStyle = '#0b0316'; c.fillRect(0, 0, w, h);
      const dw = Math.min(w * 0.36, h * 0.3), dh = dw * 1.9, dx = w / 2 - dw / 2, dy = h * 0.8 - dh;
      const open = ease(seq(t, 2.6, 3.8));
      const glow = c.createRadialGradient(w / 2, dy + dh * 0.6, 10, w / 2, dy + dh * 0.6, dw * 2.2);
      glow.addColorStop(0, `rgba(255,200,150,${0.9 * open})`);
      glow.addColorStop(1, 'rgba(255,120,150,0)');
      c.fillStyle = glow; c.fillRect(0, 0, w, h);
      c.fillStyle = `rgba(255,214,170,${open})`; c.fillRect(dx, dy, dw, dh);
      if (open > 0.2) {
        figure(c, w / 2 + dw * 0.25, dy + dh, dh * 0.45, `rgba(30,10,30,${open})`, 'stand', t);
        c.globalAlpha = open;
        c.fillStyle = '#ddd'; c.beginPath(); c.ellipse(w / 2 + dw * 0.25, dy + dh * 0.58, 16, 6, 0, 0, Math.PI * 2); c.fill();
        c.globalAlpha = 1;
        const lk = ease(seq(t, 3.2, 4.2));
        figure(c, w / 2 - dw * 0.08, dy + dh, dh * 0.72 * (0.9 + 0.1 * lk), `rgba(15,0,20,${lk})`, 'stand', t, { hair: true });
      }
      const doorW = dw * (1 - open);
      c.fillStyle = '#5b2a86'; c.fillRect(dx, dy, doorW, dh);
      c.fillStyle = GOLD; if (doorW > 20) c.fillRect(dx + doorW - 16, dy + dh * 0.52, 7, 7);
      c.strokeStyle = PINK; c.lineWidth = 4; c.shadowColor = PINK; c.shadowBlur = 16;
      c.strokeRect(dx - 6, dy - 6, dw + 12, dh + 12); c.shadowBlur = 0;
      if (open < 0.5) neon(c, '6', dx + doorW / 2, dy + dh * 0.18, Math.min(44, dw * 0.3), PINK, t);
      ['KNOCK', 'KNOCK', 'KNOCK'].forEach((k, i) => {
        const kk = seq(t, 0.3 + i * 0.6, 0.6 + i * 0.6) * (1 - seq(t, 2.4, 2.7));
        if (kk > 0) title(c, k, w * (0.2 + i * 0.3), h * (0.18 + (i % 2) * 0.08), Math.min(40, w * 0.08), GOLD, INK, kk);
      });
      if (t > 4.4) title(c, 'LUCIA', w / 2, h * 0.16, fitSize(c, 'LUCIA', w * 0.7, Math.min(70, h * 0.11)), HOT, INK, seq(t, 4.4, 5.2));
      caption(c, w, h, "LUCIA: '...Can I help you?'", seq(t, 5.4, 5.9), PINK);
    } },

    11: { dur: 4.5, draw(c, w, h, t) {
      sky(c, w, h, [[0, '#04010a'], [1, '#1e0838']]);
      stars(c, w, h, t, 33);
      const gy = h * 0.4;
      c.fillStyle = 'rgba(220,255,250,0.10)'; c.fillRect(w * 0.15, gy, w * 0.7, h * 0.35);
      c.fillStyle = '#1a1028'; c.fillRect(w * 0.12, gy - 20, w * 0.76, 22);
      c.fillStyle = vgrad(c, 0, gy, gy + h * 0.35, [[0, 'rgba(200,255,255,0.35)'], [1, 'rgba(200,255,255,0.05)']]);
      c.fillRect(w * 0.2, gy + 20, w * 0.25, h * 0.28);
      c.fillRect(w * 0.55, gy + 20, w * 0.25, h * 0.28);
      for (let i = 0; i < 5; i++) rose(c, w * 0.6 + i * 14, gy + h * 0.2, 0.5, t + i);
      neon(c, "GAS 'N' GULP", w / 2, gy - h * 0.12, fitSize(c, "GAS 'N' GULP", w * 0.8, 52), TEAL, t);
      c.fillStyle = '#0a0612'; c.fillRect(0, gy + h * 0.35, w, h);
      locationCard(c, w, h, t, "Gas 'n' Gulp", 'Roses $15. Dignity not sold here.');
    } },

    12: { dur: 5.5, draw(c, w, h, t) {
      sky(c, w, h, [[0, '#06010e'], [0.7, '#2c0b4a'], [1, '#541c5c']]);
      stars(c, w, h, t, 41);
      const by = h * 0.42, bh = h * 0.3;
      c.fillStyle = '#1b0b2e'; c.fillRect(w * 0.05, by, w * 0.9, bh);
      const doors = 7, dwid = (w * 0.9) / doors;
      for (let i = 0; i < doors; i++) {
        const x = w * 0.05 + i * dwid + dwid * 0.2;
        const six = i === 5;
        const pulse = six ? 0.7 + 0.3 * Math.sin(t * 5) : 0;
        c.fillStyle = six ? `rgba(255,190,140,${pulse})` : '#2d1747';
        c.fillRect(x, by + bh * 0.25, dwid * 0.6, bh * 0.75);
        c.font = `700 ${Math.min(16, dwid * 0.25)}px ${MONO}`;
        c.textAlign = 'center';
        c.fillStyle = six ? PINK : '#7a6a9a';
        c.fillText(String(i + 1), x + dwid * 0.3, by + bh * 0.18);
        if (six) heart(c, x + dwid * 0.3, by + bh * 0.05 - 10 - Math.abs(Math.sin(t * 3)) * 10, 18, HOT, 20);
      }
      flamingo(c, w * 0.2, by - h * 0.13, Math.min(1.6, w / 400));
      neon(c, 'MOTEL FLAMINGO', w * 0.58, by - h * 0.12, fitSize(c, 'MOTEL FLAMINGO', w * 0.6, 44), PINK, t);
      c.fillStyle = '#0a0612'; c.fillRect(0, by + bh, w, h);
      palm(c, w * 0.95, h, h * 0.55, t, -0.25);
      locationCard(c, w, h, t, 'Motel Flamingo', 'Room 6. VI. Destiny.');
    } },
  };

  // Endings share a template with a per-ending prop.
  ENDINGS.forEach(([name, sub, verdict], i) => {
    SCENES[20 + i] = { dur: 6.5, draw(c, w, h, t) {
      if (i === 5) {
        sky(c, w, h, [[0, '#2b5876'], [0.6, '#7bd389'], [0.75, '#ffe29a']]);
        sun(c, w / 2, h * 0.6, Math.min(w, h) * 0.14, t, ['#fff6b0', '#ffb347']);
        c.fillStyle = '#2f7d32'; c.fillRect(0, h * 0.66, w, h);
        c.strokeStyle = '#7bd389'; c.lineWidth = 2;
        for (let x = 0; x < w; x += 9) {
          c.beginPath(); c.moveTo(x, h); c.lineTo(x + Math.sin(t * 2 + x) * 6, h * 0.66 + (x * 7) % 30); c.stroke();
        }
      } else if (i === 6) {
        const cyc = t * 1.5;
        const dayK = 0.5 + 0.5 * Math.sin(cyc);
        sky(c, w, h, [[0, `rgb(${20 + dayK * 60},${10 + dayK * 80},${50 + dayK * 120})`], [1, `rgb(${120 + dayK * 120},${60 + dayK * 80},${120})`]]);
        sun(c, w / 2 + Math.cos(cyc) * w * 0.35, h * 0.6 - Math.sin(cyc) * h * 0.35, Math.min(w, h) * 0.08, t);
        c.fillStyle = '#12051f'; c.fillRect(0, h * 0.7, w, h);
        const year = 2026 + Math.floor(seq(t, 0.3, 4.5) * 55);
        neon(c, String(year), w / 2, h * 0.82, Math.min(56, w * 0.12), GOLD, t, 'center', false);
      } else {
        sunsetScene(c, w, h, t, { horizon: 0.68, seed: 30 + i });
        palm(c, w * 0.08, h, h * 0.5, t, 0.2);
        palm(c, w * 0.94, h, h * 0.45, t, -0.2);
        const walkX = w * (0.55 + 0.2 * seq(t, 0, 6.5));
        figure(c, walkX, h * 0.86, Math.min(130, h * 0.2), '#05010a', 'walk', t);
        if (i === 0) { for (let k = 0; k < 3; k++) rose(c, w * 0.25 + k * 12, h * 0.72, 0.8, t + k); }
        if (i === 1) {
          const views = Math.floor(seq(t, 0.5, 4) * 40000000).toLocaleString();
          neon(c, views + ' views', w / 2, h * 0.58, fitSize(c, views + ' views', w * 0.8, 40), TEAL, t, 'center', false);
        }
        if (i === 2) neon(c, 'LUICA', w * 0.28, h * 0.7, Math.min(60, w * 0.12), HOT, t);
        if (i === 3) {
          const red = Math.sin(t * 12) > 0;
          c.fillStyle = red ? 'rgba(255,0,60,0.25)' : 'rgba(0,120,255,0.25)';
          c.fillRect(0, 0, w, h);
          neon(c, '500 FT', w * 0.3, h * 0.7, Math.min(56, w * 0.11), red ? HOT : TEAL, t, 'center', false);
        }
        if (i === 4) heart(c, w * 0.3, h * 0.72, Math.min(50, w * 0.1), 'rgba(255,79,163,0.7)', 20);
      }
      letterbox(c, w, h, t, this.dur);
      const k = seq(t, 0.6, 1.3);
      const small = Math.min(22, w * 0.045);
      if (k > 0) {
        c.save();
        c.globalAlpha = clamp(k * 2);
        c.font = `700 ${small}px ${MONO}`;
        c.textAlign = 'center';
        c.fillStyle = i >= 4 ? '#7cffb2' : i === 1 ? GOLD : '#ff8fa3';
        c.shadowColor = '#000'; c.shadowBlur = 8;
        c.fillText(verdict, w / 2, h * 0.2);
        c.restore();
      }
      title(c, name, w / 2, h * 0.33, fitSize(c, name, w * 0.86, 84), i >= 4 ? '#7cffb2' : PINK, INK, k);
      caption(c, w, h, sub, seq(t, 1.8, 2.4));
    } };
  });

  // ------------------------------------------------------------ player
  const queue = [];
  let cur = null, start = 0, onStart = null;
  const sc = document.createElement('canvas');
  const sctx = sc.getContext('2d');

  function skipHint(c, w, h, t) {
    if (t < 0.8) return;
    c.save();
    c.font = `600 ${Math.max(11, Math.min(14, w / 50))}px ${MONO}`;
    c.textAlign = 'right';
    c.fillStyle = `rgba(255,255,255,${0.35 + 0.2 * Math.sin(t * 3)})`;
    c.fillText('tap / any key to skip', w - 12, h - 10);
    c.restore();
  }

  return {
    enqueue(id) { if (SCENES[id]) queue.push(id); },
    active() { return !!cur || queue.length > 0; },
    skip() { cur = null; },
    clear() { cur = null; queue.length = 0; },
    onStart(fn) { onStart = fn; },
    // Draws the current scene over whatever is on the canvas. Returns true
    // while a scene is showing.
    draw(target, now, w, h) {
      if (!cur && queue.length) {
        const id = queue.shift();
        cur = { id, scene: SCENES[id] };
        start = now;
        if (onStart) onStart(id);
      }
      if (!cur) return false;
      const t = now - start, dur = cur.scene.dur;
      if (t >= dur) { cur = null; return this.draw(target, now, w, h); }
      // Draw the scene offscreen, then cross-fade it over the game.
      const pw = target.canvas.width, ph = target.canvas.height;
      if (sc.width !== pw || sc.height !== ph) { sc.width = pw; sc.height = ph; }
      const c = sctx;
      c.setTransform(pw / w, 0, 0, ph / h, 0, 0);
      c.globalAlpha = 1;
      c.fillStyle = '#000';
      c.fillRect(0, 0, w, h);
      c.save();
      cur.scene.draw.call(cur.scene, c, w, h, t);
      c.restore();
      if (cur.id < 20) letterbox(c, w, h, t, dur);
      skipHint(c, w, h, t);
      const fade = clamp(Math.min(t / 0.35, (dur - t) / 0.45));
      target.save();
      target.setTransform(1, 0, 0, 1, 0, 0);
      target.globalAlpha = fade;
      target.drawImage(sc, 0, 0);
      target.restore();
      return true;
    },
  };
})();
