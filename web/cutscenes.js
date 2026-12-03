// Cutscenes for Grand Theft Simp VI: procedural vector art, drawn into the
// same 2D canvas as the terminal so the CRT shader runs over them too.
// The game queues scene specs like "mission|Wheels|+$50" (see `cutscene:`
// effects in content/); this file only knows how to draw them. Every scene is original art in a generic 80s-neon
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

  // ------------------------------------------------------------ backdrops
  function road(c, w, h, base, t, color = 'rgba(255,79,163,0.5)') {
    c.fillStyle = INK;
    c.fillRect(0, base, w, h - base);
    c.strokeStyle = color;
    c.setLineDash([24, 18]);
    c.lineDashOffset = -t * 300;
    c.lineWidth = 3;
    c.beginPath(); c.moveTo(0, base + (h - base) * 0.45); c.lineTo(w, base + (h - base) * 0.45); c.stroke();
    c.setLineDash([]);
  }

  function container(c, x, y, cw, ch, color, label) {
    c.fillStyle = color;
    c.fillRect(x, y, cw, ch);
    c.fillStyle = 'rgba(0,0,0,0.25)';
    for (let i = 1; i < 8; i++) c.fillRect(x + (cw / 8) * i, y + 3, 2, ch - 6);
    if (label) {
      c.font = `900 ${ch * 0.5}px ${TITLE_FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = WHITE;
      c.fillText(label, x + cw / 2, y + ch / 2);
    }
  }

  function crane(c, x, base, hgt, t) {
    c.strokeStyle = INK; c.lineWidth = 6;
    c.beginPath(); c.moveTo(x, base); c.lineTo(x, base - hgt); c.lineTo(x + hgt * 0.7, base - hgt); c.stroke();
    c.lineWidth = 2;
    const sw = Math.sin(t * 1.2) * 6;
    c.beginPath(); c.moveTo(x + hgt * 0.5, base - hgt); c.lineTo(x + hgt * 0.5 + sw, base - hgt * 0.45); c.stroke();
  }

  function grass(c, w, h, top, t, color = '#2f7d32', blade = '#7bd389') {
    c.fillStyle = color; c.fillRect(0, top, w, h - top);
    c.strokeStyle = blade; c.lineWidth = 2;
    for (let x = 0; x < w; x += 7) {
      c.beginPath(); c.moveTo(x, h); c.lineTo(x + Math.sin(t * 2 + x) * 6, top + ((x * 7) % 30) - 12); c.stroke();
    }
  }

  function towers(c, w, base, t) {
    const r = rng(77);
    for (let x = -10; x < w; ) {
      const tw = 40 + r() * 70, th = 120 + r() * 260;
      c.fillStyle = vgrad(c, 0, base - th, base, [[0, '#1d2b64'], [1, '#0a0f2a']]);
      c.fillRect(x, base - th, tw, th);
      c.fillStyle = 'rgba(110,231,255,0.35)';
      for (let wy = base - th + 10; wy < base - 10; wy += 14)
        for (let wx = x + 6; wx < x + tw - 8; wx += 12) if (r() > 0.5) c.fillRect(wx, wy, 6, 6);
      x += tw + 6;
    }
  }

  function mansion(c, w, h, base, t) {
    const mw = Math.min(w * 0.7, 520), mh = mw * 0.32, mx = w / 2 - mw / 2;
    c.fillStyle = '#f7ecff'; c.fillRect(mx, base - mh, mw, mh);
    c.fillStyle = '#e3d0f5'; c.fillRect(mx + mw * 0.3, base - mh * 1.45, mw * 0.4, mh * 0.45);
    for (let i = 0; i < 8; i++) {
      const on = Math.sin(t * 3 + i * 2) > -0.3;
      c.fillStyle = on ? 'rgba(255,214,112,0.9)' : 'rgba(255,79,163,0.7)';
      c.fillRect(mx + mw * (0.06 + i * 0.115), base - mh * 0.75, mw * 0.06, mh * 0.4);
    }
    for (let i = 0; i < 6; i++) { c.fillStyle = '#fff'; c.fillRect(mx + mw * (0.31 + i * 0.075), base - mh * 1.45, 4, mh * 0.45); }
  }

  /** A district's look, for location cards. */
  function backdrop(c, w, h, t, district) {
    const d = (district || '').toLowerCase();
    if (d.includes('beach')) {
      sunsetScene(c, w, h, t, { horizon: 0.58, city: false, sunR: 0.16, sky: [[0, '#5a189a'], [0.5, '#ff70a6'], [0.7, '#ffd670']] });
      const sand = h * 0.78;
      c.fillStyle = vgrad(c, 0, sand, h, [[0, '#f6bd8a'], [1, '#c77d55']]);
      c.beginPath(); c.moveTo(0, sand + 10);
      for (let x = 0; x <= w; x += 20) c.lineTo(x, sand + Math.sin(x * 0.02 + t) * 6);
      c.lineTo(w, h); c.lineTo(0, h); c.fill();
      palm(c, w * 0.9, h, h * 0.6, t, -0.2);
      palm(c, w * 0.12, h, h * 0.45, t + 1, 0.2);
    } else if (d.includes('port')) {
      sky(c, w, h, [[0, '#0b1a3a'], [0.6, '#5b2a86'], [0.8, '#ff7b54']]);
      const base = h * 0.72;
      crane(c, w * 0.15, base, h * 0.5, t);
      crane(c, w * 0.62, base, h * 0.42, t + 2);
      const cw = Math.min(110, w * 0.18), chh = cw * 0.36;
      const cols = ['#c0392b', '#2980b9', '#16a085', '#d35400', '#8e44ad'];
      for (let i = 0; i < 9; i++) container(c, w * 0.05 + (i % 5) * cw * 1.05, base - chh * (1 + Math.floor(i / 5)), cw, chh, cols[i % 5], i === 7 ? 'VI' : '');
      ocean(c, w, h, base, t, '#ff7b54');
    } else if (d.includes('glades')) {
      sky(c, w, h, [[0, '#ff9a5a'], [0.5, '#ffcf7a'], [0.7, '#c1e1a0']]);
      sun(c, w * 0.7, h * 0.48, Math.min(w, h) * 0.12, t, ['#fff6b0', '#ff8a5a']);
      grass(c, w, h, h * 0.62, t, '#476b2f', '#9bc26b');
      // airboat
      const bx = w * (0.1 + 0.6 * seq(t, 0.3, 4.5)), by = h * 0.75;
      c.fillStyle = '#e8e6f2'; c.fillRect(bx - 50, by, 100, 14);
      c.strokeStyle = INK; c.lineWidth = 3;
      c.beginPath(); c.arc(bx - 40, by - 18, 18, 0, 7); c.stroke();
      c.save(); c.translate(bx - 40, by - 18); c.rotate(t * 30); c.fillStyle = INK; c.fillRect(-16, -2, 32, 4); c.restore();
      figure(c, bx + 10, by, 50, INK, 'stand', t);
    } else if (d.includes('banker')) {
      sky(c, w, h, [[0, '#020617'], [0.7, '#1e1b4b'], [1, '#4c1d95']]);
      stars(c, w, h, t, 51, 40);
      towers(c, w, h * 0.78, t);
      road(c, w, h, h * 0.78, t, 'rgba(110,231,255,0.5)');
    } else if (d.includes('coral')) {
      sunsetScene(c, w, h, t, { horizon: 0.66, city: false, sunR: 0.13, sky: [[0, '#14062b'], [0.5, '#6d28d9'], [0.68, '#f472b6']] });
      mansion(c, w, h, h * 0.66, t);
      palm(c, w * 0.08, h, h * 0.55, t, 0.2);
      palm(c, w * 0.93, h, h * 0.5, t + 1, -0.2);
    } else {
      // Flamingo Heights: motel strip at night
      sky(c, w, h, [[0, '#05010c'], [0.6, '#2b0b4f'], [0.75, '#6a1b6e']]);
      stars(c, w, h, t, 21);
      const base = h * 0.7;
      skyline(c, w, base, 5, '#0d0320', 0.55, t);
      flamingo(c, w * 0.2, base - h * 0.25, Math.min(1.6, w / 400));
      neon(c, 'VACANCY', w * 0.72, base - h * 0.3, Math.min(30, w * 0.05), PINK, t);
      road(c, w, h, base, t);
      palm(c, w * 0.94, h, h * 0.5, t, -0.25);
    }
  }

  function bigText(c, w, h, t, text, y, color = PINK, at = 0.3) {
    title(c, text, w / 2, y, fitSize(c, text, w * 0.86, Math.min(80, h * 0.13)), color, INK, seq(t, at, at + 0.7));
  }

  const ART = {
    crown(c, w, h, t) {
      sunsetScene(c, w, h, t, { horizon: 0.7, seed: 31 });
      const s = Math.min(w, h) * 0.18, x = w / 2, y = h * 0.6;
      c.fillStyle = GOLD; c.shadowColor = GOLD; c.shadowBlur = 30;
      c.beginPath();
      c.moveTo(x - s, y); c.lineTo(x - s, y - s * 0.6); c.lineTo(x - s * 0.5, y - s * 0.25); c.lineTo(x, y - s * 0.8);
      c.lineTo(x + s * 0.5, y - s * 0.25); c.lineTo(x + s, y - s * 0.6); c.lineTo(x + s, y); c.fill();
      c.shadowBlur = 0;
      sparkles(c, w, h, t, 30, 5, GOLD);
    },
    sunset(c, w, h, t) {
      sunsetScene(c, w, h, t, { horizon: 0.68, seed: 33 });
      palm(c, w * 0.08, h, h * 0.5, t, 0.2);
      palm(c, w * 0.94, h, h * 0.45, t, -0.2);
      const bx = w * (0.2 + 0.6 * seq(t, 0, 6.5));
      c.fillStyle = PINK; c.beginPath(); c.moveTo(bx - 40, h * 0.74); c.lineTo(bx + 50, h * 0.74); c.lineTo(bx + 30, h * 0.77); c.lineTo(bx - 40, h * 0.77); c.fill();
    },
    heart(c, w, h, t) {
      sunsetScene(c, w, h, t, { horizon: 0.7, seed: 35 });
      heart(c, w / 2, h * 0.6, Math.min(w, h) * 0.12 * (1 + Math.sin(t * 4) * 0.06), PINK, 40);
      sparkles(c, w, h, t, 24, 8);
    },
    phone(c, w, h, t) {
      c.fillStyle = '#0b0316'; c.fillRect(0, 0, w, h);
      const pw = Math.min(w * 0.3, h * 0.28), ph = pw * 1.9, px = w / 2 - pw / 2, py = h * 0.42;
      c.fillStyle = '#222'; c.fillRect(px, py, pw, ph);
      c.fillStyle = '#e8e6f2'; c.fillRect(px + 8, py + 18, pw - 16, ph - 36);
      const msgs = ['Heist Squad + That Guy', 'Lucia: lol', 'Jason: 👍', 'You: hey'];
      c.font = `600 ${Math.max(10, pw * 0.07)}px ${MONO}`; c.textAlign = 'left';
      msgs.forEach((m, i) => { if (seq(t, 0.5 + i * 0.5, 0.8 + i * 0.5) > 0) { c.fillStyle = i ? '#3a0ca3' : PINK; c.fillText(m, px + 14, py + 40 + i * pw * 0.14); } });
    },
    door(c, w, h, t) {
      c.fillStyle = '#0b0316'; c.fillRect(0, 0, w, h);
      const red = Math.sin(t * 10) > 0;
      c.fillStyle = red ? 'rgba(255,0,60,0.18)' : 'rgba(0,120,255,0.18)'; c.fillRect(0, 0, w, h);
      neon(c, '500 FT', w / 2, h * 0.62, Math.min(70, w * 0.13), red ? HOT : TEAL, t, 'center', false);
      figure(c, w * 0.2, h * 0.86, Math.min(120, h * 0.2), '#05010a', 'stand', t);
      figure(c, w * 0.85, h * 0.86, Math.min(120, h * 0.2), '#05010a', 'stand', t, { hair: true });
    },
    cuffs(c, w, h, t) {
      c.fillStyle = '#05010a'; c.fillRect(0, 0, w, h);
      const red = Math.sin(t * 12) > 0;
      c.fillStyle = red ? 'rgba(255,0,60,0.3)' : 'rgba(0,120,255,0.3)'; c.fillRect(0, 0, w, h);
      const s = Math.min(w, h) * 0.08;
      c.strokeStyle = '#ccc'; c.lineWidth = s * 0.25;
      c.beginPath(); c.arc(w / 2 - s * 1.2, h * 0.62, s, 0, 7); c.stroke();
      c.beginPath(); c.arc(w / 2 + s * 1.2, h * 0.62, s, 0, 7); c.stroke();
      c.beginPath(); c.moveTo(w / 2 - s * 0.2, h * 0.62); c.lineTo(w / 2 + s * 0.2, h * 0.62); c.stroke();
    },
    grass(c, w, h, t) {
      sky(c, w, h, [[0, '#2b5876'], [0.6, '#7bd389'], [0.75, '#ffe29a']]);
      sun(c, w / 2, h * 0.6, Math.min(w, h) * 0.14, t, ['#fff6b0', '#ffb347']);
      grass(c, w, h, h * 0.66, t);
    },
    clock(c, w, h, t) {
      const cyc = t * 1.5;
      const dayK = 0.5 + 0.5 * Math.sin(cyc);
      sky(c, w, h, [[0, `rgb(${20 + dayK * 60},${10 + dayK * 80},${50 + dayK * 120})`], [1, `rgb(${120 + dayK * 120},${60 + dayK * 80},120)`]]);
      sun(c, w / 2 + Math.cos(cyc) * w * 0.35, h * 0.6 - Math.sin(cyc) * h * 0.35, Math.min(w, h) * 0.08, t);
      c.fillStyle = '#12051f'; c.fillRect(0, h * 0.7, w, h);
      const year = 2026 + Math.floor(seq(t, 0.3, 4.5) * 55);
      neon(c, String(year), w / 2, h * 0.82, Math.min(56, w * 0.12), GOLD, t, 'center', false);
    },
  };

  // ------------------------------------------------------------ scenes
  // Each scene is drawn from a spec "kind|arg|arg..." queued by the game
  // (see `cutscene:` effects in content/ and src/engine/mod.rs).
  const SCENES = {
    intro: { dur: 8, draw(c, w, h, t) {
      const pan = ease(seq(t, 0, 8));
      sunsetScene(c, w, h, t, { horizon: 0.64 - pan * 0.04 });
      const hz = h * (0.64 - pan * 0.04);
      const cx = -150 + (w + 300) * seq(t, 1.2, 5.6);
      car(c, cx, hz + h * 0.06, Math.min(1.4, w / 600), TEAL);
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
      caption(c, w, h, 'Step 1: become the biggest criminal in Vice City. Step 2: she notices.', seq(t, 4.2, 4.8));
    } },

    location: { dur: 5, draw(c, w, h, t, [name, card, district]) {
      backdrop(c, w, h, t, district);
      if (district) neon(c, district.toUpperCase(), w / 2, h * 0.16, Math.min(26, w * 0.045), TEAL, t);
      locationCard(c, w, h, t, name || '', card || '');
    } },

    mission: { dur: 4.5, draw(c, w, h, t, [name, reward]) {
      c.fillStyle = '#12051f'; c.fillRect(0, 0, w, h);
      rays(c, w, h, t, 'rgba(255,209,102,0.16)');
      bigText(c, w, h, t, 'JOB DONE!', h * 0.36, GOLD, 0.1);
      neon(c, (name || '').toUpperCase(), w / 2, h * 0.5, fitSize(c, (name || '').toUpperCase(), w * 0.8, 34), TEAL, t);
      if (reward) bonus(c, w, h, t, reward, 1.2, w / 2, h * 0.68);
      sparkles(c, w, h, t, 20, 4, GOLD);
    } },

    act: { dur: 5.5, draw(c, w, h, t, [act, name]) {
      sunsetScene(c, w, h, t, { horizon: 0.7, seed: 17 });
      c.fillStyle = 'rgba(10,2,20,0.45)'; c.fillRect(0, 0, w, h);
      neon(c, act || '', w / 2, h * 0.3, Math.min(40, w * 0.07), TEAL, t);
      bigText(c, w, h, t, name || '', h * 0.5, PINK, 0.8);
    } },

    news: { dur: 5.5, draw(c, w, h, t, [headline]) {
      c.fillStyle = '#0a1030'; c.fillRect(0, 0, w, h);
      towers(c, w, h * 0.7, t);
      // anchor desk
      c.fillStyle = '#1e3a8a'; c.fillRect(w * 0.1, h * 0.55, w * 0.8, h * 0.2);
      figure(c, w * 0.5, h * 0.58, Math.min(150, h * 0.25), '#05010a', 'stand', t);
      const bar = h * 0.72;
      c.fillStyle = '#c1121f'; c.fillRect(0, bar, w, h * 0.07);
      c.fillStyle = WHITE; c.fillRect(0, bar + h * 0.07, w, h * 0.06);
      c.font = `900 ${Math.min(22, w * 0.04)}px ${TITLE_FONT}`;
      c.textAlign = 'left'; c.textBaseline = 'middle';
      c.fillStyle = WHITE;
      c.fillText('BREAKING NEWS', w * 0.03, bar + h * 0.035);
      c.font = `700 ${Math.min(18, w * 0.034)}px ${MONO}`;
      c.fillStyle = '#0a0214';
      const text = (headline || '').toUpperCase() + '   ***   ';
      const tw = c.measureText(text).width;
      const x = w - ((t * 140) % (tw + w));
      c.fillText(text, x, bar + h * 0.1);
      c.fillText(text, x + tw, bar + h * 0.1);
      neon(c, 'LEONIDA NEWS 6', w * 0.5, h * 0.14, Math.min(30, w * 0.055), '#6ee7ff', t);
    } },

    car: { dur: 4.5, draw(c, w, h, t, [name, sub]) {
      c.fillStyle = '#0b0316'; c.fillRect(0, 0, w, h);
      rays(c, w, h, t);
      road(c, w, h, h * 0.7, t);
      const k = outBack(seq(t, 0.2, 1.2));
      car(c, w / 2, h * 0.68, Math.min(2.2, w / 360) * k, HOT);
      bigText(c, w, h, t, (name || 'NEW RIDE').toUpperCase(), h * 0.25, TEAL, 0.6);
      caption(c, w, h, sub || '', seq(t, 1.4, 2));
    } },

    robbery: { dur: 4.5, draw(c, w, h, t) {
      backdrop(c, w, h, t, 'flamingo');
      c.fillStyle = 'rgba(255,240,180,0.15)'; c.fillRect(0, 0, w, h);
      // banana held like a pistol
      const s = Math.min(w, h) / 300;
      c.save(); c.translate(w * 0.62, h * 0.5); c.rotate(-0.3 + Math.sin(t * 6) * 0.05); c.scale(s, s);
      c.fillStyle = '#ffe135'; c.strokeStyle = '#5a4500'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(-60, 10); c.quadraticCurveTo(0, -40, 70, 0); c.quadraticCurveTo(0, -10, -60, 10); c.fill(); c.stroke();
      c.restore();
      bigText(c, w, h, t, 'STICK UP!', h * 0.28, GOLD, 0.2);
      bonus(c, w, h, t, '+$150', 1.4, w * 0.3, h * 0.6);
      caption(c, w, h, "MARTY: 'Is that... a banana?'", seq(t, 1.8, 2.3), GOLD);
    } },

    busted: { dur: 4.5, draw(c, w, h, t) {
      ART.cuffs(c, w, h, t);
      bigText(c, w, h, t, 'BUSTED!', h * 0.32, WHITE, 0.2);
      caption(c, w, h, 'Five stars. They even sent the guy on the Segway.', seq(t, 1.2, 1.8));
    } },

    payday: { dur: 3.5, draw(c, w, h, t, [amount]) {
      c.fillStyle = '#062016'; c.fillRect(0, 0, w, h);
      const r = rng(9);
      for (let i = 0; i < 40; i++) {
        const x = r() * w, sp = 80 + r() * 120, y = ((t * sp + r() * h) % (h + 40)) - 20;
        c.save(); c.translate(x, y); c.rotate(Math.sin(t * 3 + i) * 0.6);
        c.fillStyle = '#7cffb2'; c.fillRect(-14, -7, 28, 14);
        c.fillStyle = '#0a5c36'; c.fillRect(-4, -4, 8, 8);
        c.restore();
      }
      bigText(c, w, h, t, 'PAYDAY', h * 0.4, '#7cffb2', 0.1);
      bonus(c, w, h, t, amount || '', 0.8, w / 2, h * 0.6);
    } },

    party: { dur: 5, draw(c, w, h, t) {
      backdrop(c, w, h, t, 'coral');
      const r = rng(3);
      for (let i = 0; i < 6; i++) {
        const k = seq(t, 0.3 + i * 0.5, 1.3 + i * 0.5);
        if (k <= 0 || k >= 1) continue;
        const x = w * (0.15 + r() * 0.7), y = h * (0.15 + r() * 0.25), rad = 60 * ease(k);
        c.strokeStyle = [PINK, TEAL, GOLD][i % 3]; c.globalAlpha = 1 - k; c.lineWidth = 3;
        for (let a = 0; a < 12; a++) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); c.stroke(); }
        c.globalAlpha = 1;
      }
      locationCard(c, w, h, t, "Pratt's Party", 'Dress: linen. Morals: optional.');
    } },

    door: { dur: 7, draw(c, w, h, t) {
      c.fillStyle = '#0b0316'; c.fillRect(0, 0, w, h);
      const R = Math.min(w, h) * 0.3, cx = w / 2, cy = h * 0.5;
      const open = ease(seq(t, 0.8, 2.6));
      const glow = c.createRadialGradient(cx, cy, 10, cx, cy, R * 2.4);
      glow.addColorStop(0, `rgba(255,79,163,${0.7 * open})`); glow.addColorStop(1, 'rgba(255,79,163,0)');
      c.fillStyle = glow; c.fillRect(0, 0, w, h);
      // the vault door swings aside
      c.save(); c.translate(cx - R * 1.6 * open, cy);
      c.fillStyle = '#3b3b4f'; c.beginPath(); c.arc(0, 0, R, 0, 7); c.fill();
      c.strokeStyle = '#8b8ba7'; c.lineWidth = 8; c.beginPath(); c.arc(0, 0, R * 0.8, 0, 7); c.stroke();
      c.rotate(t * 0.5); c.lineWidth = 6;
      for (let a = 0; a < 3; a++) { c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a * 2.1) * R * 0.6, Math.sin(a * 2.1) * R * 0.6); c.stroke(); }
      c.restore();
      if (open > 0.3) {
        const k = ease(seq(t, 2.4, 3.6));
        figure(c, cx + R * 0.35, h * 0.86, h * 0.42, `rgba(5,1,10,${k})`, 'stand', t);
        figure(c, cx - R * 0.15, h * 0.86, h * 0.36, `rgba(5,1,10,${k})`, 'stand', t, { hair: true });
      }
      if (t > 3.8) bigText(c, w, h, t, 'LUCIA', h * 0.16, HOT, 3.8);
      caption(c, w, h, "LUCIA: '...Who are you?'", seq(t, 5, 5.5), PINK);
    } },

    gift: { dur: 5, draw(c, w, h, t, [name, text]) {
      backdrop(c, w, h, t, 'beach');
      const bw = Math.min(w * 0.8, 600), bh = bw * 0.3, bx = w / 2 - bw / 2, by = h * 0.22;
      c.fillStyle = '#0a0214'; c.fillRect(bx, by, bw, bh);
      c.fillRect(w / 2 - 6, by + bh, 12, h * 0.3);
      c.strokeStyle = PINK; c.lineWidth = 4; c.shadowColor = PINK; c.shadowBlur = 20; c.strokeRect(bx, by, bw, bh); c.shadowBlur = 0;
      const msg = text || '';
      neon(c, msg, w / 2, by + bh / 2, fitSize(c, msg, bw * 0.9, bh * 0.3), PINK, t);
      bonus(c, w, h, t, name || '', 1.5, w / 2, h * 0.7);
      heart(c, w * 0.85, by - 10, 26, HOT, 20);
    } },

    style: { dur: 4, draw(c, w, h, t, [name, bonusText]) {
      c.fillStyle = '#0c0418'; c.fillRect(0, 0, w, h);
      rays(c, w, h, t, 'rgba(45,226,230,0.16)');
      figure(c, w / 2, h * 0.82, Math.min(220, h * 0.4), '#05010a', 'stand', t, { armOut: true });
      sparkles(c, w, h, t, 26, 12);
      bigText(c, w, h, t, (name || '').toUpperCase(), h * 0.2, TEAL, 0.2);
      bonus(c, w, h, t, bonusText || '', 1.2, w * 0.78, h * 0.5);
    } },

    deal: { dur: 4.5, draw(c, w, h, t, [name, income]) {
      backdrop(c, w, h, t, 'banker');
      c.fillStyle = 'rgba(10,2,20,0.4)'; c.fillRect(0, 0, w, h);
      neon(c, (name || '').toUpperCase(), w / 2, h * 0.3, fitSize(c, (name || '').toUpperCase(), w * 0.85, 40), TEAL, t);
      const k = outBack(seq(t, 0.8, 1.4));
      if (k > 0) {
        c.save(); c.translate(w / 2, h * 0.52); c.rotate(-0.15); c.scale(k, k);
        c.strokeStyle = HOT; c.lineWidth = 6; c.strokeRect(-110, -36, 220, 72);
        c.font = `900 50px ${TITLE_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = HOT; c.fillText('SOLD!', 0, 2);
        c.restore();
      }
      bonus(c, w, h, t, income || '', 1.6, w / 2, h * 0.75);
    } },

    // A drive between districts: the destination's skyline at dusk, your car
    // on the highway, and the radio's display on the dash.
    drive: { dur: 4, draw(c, w, h, t, [district, station, now]) {
      backdrop(c, w, h, t, (district || '').toLowerCase());
      c.fillStyle = 'rgba(10,2,20,0.35)'; c.fillRect(0, 0, w, h);
      road(c, w, h, h * 0.54, t);
      car(c, w * (0.15 + 0.55 * ease(seq(t, 0, 3.6))), h * 0.6, Math.min(1.6, w / 420), HOT);
      neon(c, (district || '').toUpperCase(), w / 2, h * 0.16, fitSize(c, (district || '').toUpperCase(), w * 0.8, 40), TEAL, t);
      // the dash: a radio display
      const dw = Math.min(w * 0.86, 520), dh = Math.min(84, h * 0.15), dx = (w - dw) / 2, dy = h * 0.7;
      const k = ease(seq(t, 0.4, 0.9));
      c.save();
      c.globalAlpha = k;
      c.fillStyle = 'rgba(5,1,10,0.88)'; c.strokeStyle = TEAL; c.lineWidth = 2;
      c.fillRect(dx, dy, dw, dh); c.strokeRect(dx, dy, dw, dh);
      // equalizer bars
      for (let i = 0; i < 10; i++) {
        const bh = dh * (0.2 + 0.6 * Math.abs(Math.sin(t * (4 + i) + i * 1.7)));
        c.fillStyle = i % 2 ? PINK : TEAL;
        c.fillRect(dx + 10 + i * 7, dy + dh - 8 - bh * 0.8, 5, bh * 0.8);
      }
      const fs = Math.max(12, Math.min(22, dw / 22));
      c.font = `900 ${fs}px ${MONO}`; c.textAlign = 'left'; c.textBaseline = 'middle';
      c.fillStyle = GOLD; c.shadowColor = GOLD; c.shadowBlur = 8;
      c.fillText((station || '').toUpperCase(), dx + 90, dy + dh * 0.32);
      c.shadowBlur = 0;
      // the now-playing line scrolls like a car stereo
      c.font = `600 ${fs * 0.75}px ${MONO}`; c.fillStyle = WHITE;
      const txt = (now || '') + '     ';
      const tw = c.measureText(txt).width, room = dw - 100;
      c.save(); c.beginPath(); c.rect(dx + 90, dy + dh * 0.5, room, dh * 0.45); c.clip();
      const off = tw > room ? (t * 60) % tw : 0;
      c.fillText(txt, dx + 90 - off, dy + dh * 0.72);
      if (tw > room) c.fillText(txt, dx + 90 - off + tw, dy + dh * 0.72);
      c.restore();
      c.restore();
    } },

    chase: { dur: 3.5, draw(c, w, h, t) {
      sky(c, w, h, [[0, '#05010a'], [1, '#1a0630']]);
      skyline(c, w, h * 0.62, 11, '#0d0420', 0.25, t);
      const red = Math.sin(t * 14) > 0;
      c.fillStyle = red ? 'rgba(255,0,60,0.16)' : 'rgba(0,120,255,0.16)'; c.fillRect(0, 0, w, h);
      road(c, w, h, h * 0.62, t * 2, 'rgba(255,255,255,0.4)');
      const s = Math.min(1.5, w / 450), bob = Math.sin(t * 20) * 2;
      car(c, w * 0.66 + Math.sin(t * 3) * 10, h * 0.72 + bob, s, HOT);
      // the cruiser: a dark car with a light bar
      const px = w * 0.2 + ease(seq(t, 0, 3)) * w * 0.12;
      car(c, px, h * 0.72 - bob, s, '#1b1b2f');
      c.fillStyle = red ? '#ff1f4b' : '#3b82ff';
      c.shadowColor = c.fillStyle; c.shadowBlur = 30;
      c.fillRect(px - 8 * s, h * 0.72 - 30 * s, 22 * s, 6 * s);
      c.shadowBlur = 0;
      bigText(c, w, h, t, 'WANTED', h * 0.24, red ? HOT : TEAL, 0.15);
      caption(c, w, h, 'Lose them: FLOOR IT, RUN, HIDE, or BRIBE.', seq(t, 1.2, 1.7), GOLD);
    } },

    escape: { dur: 3, draw(c, w, h, t) {
      sky(c, w, h, [[0, '#12051f'], [0.7, '#3a0ca3'], [1, '#ff4fa3']]);
      stars(c, w, h, t, 5, 50);
      skyline(c, w, h * 0.74, 3, INK, 0.4, t);
      // the sirens shrink into the distance
      const k = seq(t, 0, 2);
      const r = Math.max(0, 1 - k);
      if (r > 0) {
        c.fillStyle = Math.sin(t * 14) > 0 ? `rgba(255,31,75,${r})` : `rgba(59,130,255,${r})`;
        c.beginPath(); c.arc(w * 0.12 + k * w * 0.1, h * 0.7, 3 + 10 * r, 0, 7); c.fill();
      }
      bigText(c, w, h, t, 'LOST THEM', h * 0.36, TEAL, 0.2);
      caption(c, w, h, 'The sirens fade. Your heart does not.', seq(t, 1, 1.5));
    } },

    // The heist planning board: a blueprint with pins and string.
    heist: { dur: 4.5, draw(c, w, h, t, [approach, job]) {
      c.fillStyle = '#0b2545'; c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(110,231,255,0.15)'; c.lineWidth = 1;
      const g = Math.max(20, w / 24);
      for (let x = 0; x < w; x += g) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
      for (let y = 0; y < h; y += g) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
      // mansion floor plan, drawn line by line
      const k = ease(seq(t, 0.2, 1.6));
      const bx = w * 0.18, by = h * 0.34, bw = w * 0.64, bh = h * 0.36;
      c.strokeStyle = 'rgba(230,248,255,0.85)'; c.lineWidth = 2;
      c.setLineDash([bw * 2 + bh * 2]); c.lineDashOffset = (bw * 2 + bh * 2) * (1 - k);
      c.strokeRect(bx, by, bw, bh);
      c.setLineDash([]);
      if (k > 0.6) {
        c.beginPath(); c.moveTo(bx + bw * 0.4, by); c.lineTo(bx + bw * 0.4, by + bh * 0.6);
        c.moveTo(bx + bw * 0.4, by + bh * 0.6); c.lineTo(bx + bw, by + bh * 0.6); c.stroke();
        c.beginPath(); c.arc(bx + bw * 0.78, by + bh * 0.3, Math.min(bw, bh) * 0.14, 0, 7); c.stroke();
      }
      // pins and red string
      const pins = [[bx + bw * 0.1, by + bh * 0.8], [bx + bw * 0.5, by + bh * 0.85], [bx + bw * 0.78, by + bh * 0.3]];
      const ks = seq(t, 1.2, 2.4);
      c.strokeStyle = HOT; c.lineWidth = 2;
      c.beginPath();
      pins.forEach(([x, y], i) => {
        if (i === 0) c.moveTo(x, y);
        else if (ks * 2 >= i) c.lineTo(x, y);
      });
      c.stroke();
      pins.forEach(([x, y], i) => {
        if (ks * 2 + 0.01 < i) return;
        c.fillStyle = i === 2 ? GOLD : HOT;
        c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill();
      });
      const a = (approach || 'THE PLAN').toUpperCase();
      title(c, a, w / 2, h * 0.18, fitSize(c, a, w * 0.86, Math.min(64, h * 0.11)), GOLD, INK, seq(t, 0.3, 1));
      caption(c, w, h, (job || '').toUpperCase(), seq(t, 1.8, 2.3), TEAL);
    } },

    raid: { dur: 4, draw(c, w, h, t, [name, outcome]) {
      backdrop(c, w, h, t, 'glades');
      c.fillStyle = 'rgba(10,2,20,0.55)'; c.fillRect(0, 0, w, h);
      const saved = (outcome || '').toUpperCase() !== 'LOST';
      // two gangs of silhouettes, one of them running
      const run = ease(seq(t, 0.8, 2.4));
      for (let i = 0; i < 3; i++) {
        figure(c, w * (0.55 + i * 0.1) + run * w * 0.5, h * 0.86, Math.min(110, h * 0.2), '#0e3b1a', 'walk', t + i);
      }
      figure(c, w * 0.25, h * 0.86, Math.min(150, h * 0.27), '#05010a', 'stand', t, { armOut: true });
      neon(c, (name || '').toUpperCase(), w / 2, h * 0.16, fitSize(c, (name || '').toUpperCase(), w * 0.8, 34), TEAL, t);
      bigText(c, w, h, t, saved ? 'SAVED!' : 'LOST', h * 0.36, saved ? GOLD : HOT, 1.4);
      caption(c, w, h, saved ? 'The Swamp Kings run. Your business stays yours.' : 'The Swamp Kings take it.', seq(t, 2, 2.5));
    } },

    collect: { dur: 4.5, draw(c, w, h, t, [name, reward]) {
      c.fillStyle = NIGHT; c.fillRect(0, 0, w, h);
      rays(c, w, h, t, 'rgba(255,209,102,0.16)');
      sparkles(c, w, h, t, 40, 9, GOLD);
      const n = (name || '').toUpperCase();
      bigText(c, w, h, t, 'COLLECTION COMPLETE', h * 0.3, GOLD, 0.2);
      neon(c, n, w / 2, h * 0.5, fitSize(c, n, w * 0.8, 44), TEAL, t);
      bonus(c, w, h, t, reward || '', 1.4, w / 2, h * 0.68);
    } },

    tag: { dur: 2.5, draw(c, w, h, t) {
      c.fillStyle = '#1a1020'; c.fillRect(0, 0, w, h);
      // brick wall
      c.strokeStyle = 'rgba(255,255,255,0.06)'; c.lineWidth = 2;
      for (let y = 0, row = 0; y < h; y += 28, row++) {
        c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke();
        for (let x = (row % 2) * 30; x < w; x += 60) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 28); c.stroke(); }
      }
      const k = outBack(seq(t, 0.1, 0.7));
      c.save(); c.translate(w / 2, h * 0.48); c.rotate(-0.12); c.scale(k, k);
      title(c, 'VI', 0, 0, Math.min(160, h * 0.35), PINK, INK, 1);
      c.restore();
      caption(c, w, h, 'Somebody was here. Somebody from the future.', seq(t, 0.8, 1.2));
    } },

    ending: { dur: 7, draw(c, w, h, t, [name, sub, verdict, art]) {
      (ART[art] || ART.sunset)(c, w, h, t);
      letterbox(c, w, h, t, this.dur);
      const k = seq(t, 0.6, 1.3);
      const small = Math.min(22, w * 0.045);
      if (k > 0 && verdict) {
        c.save();
        c.globalAlpha = clamp(k * 2);
        c.font = `700 ${small}px ${MONO}`;
        c.textAlign = 'center';
        c.fillStyle = GOLD;
        c.shadowColor = '#000'; c.shadowBlur = 8;
        wrap(c, verdict, w * 0.86).forEach((ln, i) => c.fillText(ln, w / 2, h * 0.17 + i * small * 1.3));
        c.restore();
      }
      title(c, name || '', w / 2, h * 0.36, fitSize(c, name || '', w * 0.86, 84), PINK, INK, k);
      caption(c, w, h, sub || '', seq(t, 1.8, 2.4));
    } },
  };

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
    // spec: "kind|arg|arg..." (unknown kinds are ignored)
    enqueue(spec) {
      const [kind, ...args] = String(spec).split('|');
      if (SCENES[kind]) queue.push({ kind, args });
    },
    active() { return !!cur || queue.length > 0; },
    skip() { cur = null; },
    clear() { cur = null; queue.length = 0; },
    onStart(fn) { onStart = fn; },
    // Draws the current scene over whatever is on the canvas. Returns true
    // while a scene is showing.
    draw(target, now, w, h) {
      if (!cur && queue.length) {
        const next = queue.shift();
        cur = { kind: next.kind, args: next.args, scene: SCENES[next.kind] };
        start = now;
        if (onStart) onStart(next.kind);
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
      cur.scene.draw.call(cur.scene, c, w, h, t, cur.args);
      c.restore();
      if (cur.kind !== 'ending') letterbox(c, w, h, t, dur);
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
