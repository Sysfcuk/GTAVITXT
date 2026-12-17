// Procedural, reactive synthwave: a step sequencer whose layers follow the
// battle's intensity, with every game sound pitched into the current chord
// and kill "dings" quantized onto the 16th-note grid so combat plays music.

const BPM = 104;
const SPB = 60 / BPM; // seconds per beat
const STEP = SPB / 4;

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// chord = [root midi, intervals]
const PROG_MAIN = [[45, [0, 3, 7, 10]], [41, [0, 4, 7, 11]], [48, [0, 4, 7, 9]], [43, [0, 4, 7, 10]]];
const PROG_BOSS = [[38, [0, 3, 7, 10]], [46, [0, 4, 7, 11]], [43, [0, 3, 7, 10]], [45, [0, 4, 7, 10]]];
const PROG_CALM = [[45, [0, 3, 7, 14]], [41, [0, 4, 7, 14]], [36, [0, 4, 7, 14]], [43, [0, 4, 7, 14]]];
const PENTA = [0, 3, 5, 7, 10]; // A minor pentatonic degrees (relative to A)

export class Audio {
  constructor() {
    this.ctx = null;
    this.intensity = 0; // 0..4 target
    this.level = 0;     // smoothed
    this.boss = false;
    this.od = false;
    this.menu = true;
    this.musicVol = 0.8;
    this.sfxVol = 0.9;
    this.step = 0;
    this.killQueue = [];
    this.lastSfx = {};
    this.beatListeners = [];
    this.danger = 0;
    this.muffle = 0;
    this.pan = 0;     // -1..1 stereo position of the next positional sfx
    this.layers = 0;  // bitmask of tower kinds on the board: each adds a music layer
  }

  // stereo bus for the current pan, bucketed so nodes are shared
  out() {
    if (!this.pans) return this.sfx;
    const i = Math.max(0, Math.min(6, Math.round((this.pan + 1) * 3)));
    return this.pans[i];
  }

  init() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.knee.value = 10; this.comp.ratio.value = 4;
    this.comp.attack.value = 0.004; this.comp.release.value = 0.2;
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    this.comp.connect(this.master).connect(ctx.destination);
    // music: duck (sidechain) -> filter -> comp
    this.musicFilter = ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass'; this.musicFilter.frequency.value = 900; this.musicFilter.Q.value = 0.7;
    this.duck = ctx.createGain();
    this.musicGain = ctx.createGain(); this.musicGain.gain.value = this.musicVol * 0.55;
    this.duck.connect(this.musicFilter).connect(this.musicGain).connect(this.comp);
    this.drums = ctx.createGain(); this.drums.gain.value = 1; this.drums.connect(this.musicGain);
    this.sfx = ctx.createGain(); this.sfx.gain.value = this.sfxVol * 0.6; this.sfx.connect(this.comp);
    if (ctx.createStereoPanner) {
      this.pans = [];
      for (let i = 0; i < 7; i++) { const p = ctx.createStereoPanner(); p.pan.value = (i / 3 - 1) * 0.85; p.connect(this.sfx); this.pans.push(p); }
    }
    // tower layers sit in the music bus
    this.layerBus = ctx.createGain(); this.layerBus.gain.value = 0.9; this.layerBus.connect(this.duck);
    // reverb
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(2.8, 2.5);
    this.revSend = ctx.createGain(); this.revSend.gain.value = 0.35;
    this.revSend.connect(this.reverb).connect(this.comp);
    // delay for arps
    this.delay = ctx.createDelay(1.0); this.delay.delayTime.value = STEP * 3;
    this.fb = ctx.createGain(); this.fb.gain.value = 0.38;
    const dl = ctx.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 2600;
    this.delay.connect(dl).connect(this.fb).connect(this.delay);
    this.delaySend = ctx.createGain(); this.delaySend.gain.value = 0.3;
    this.delaySend.connect(this.delay); dl.connect(this.duck);
    this.noiseBuf = this.makeNoise();
    this.t0 = ctx.currentTime + 0.1;
    this.nextStep = this.t0;
    this.step = 0;
    this.timer = setInterval(() => this.schedule(), 25);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) ctx.suspend(); else if (!this.paused) ctx.resume();
    });
  }

  impulse(sec, decay) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * sec);
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }

  makeNoise() {
    const ctx = this.ctx, len = ctx.sampleRate;
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  setVolumes(music, sfx) {
    this.musicVol = music; this.sfxVol = sfx;
    if (!this.ctx) return;
    this.musicGain.gain.setTargetAtTime(music * 0.55, this.ctx.currentTime, 0.1);
    this.sfx.gain.setTargetAtTime(sfx * 0.6, this.ctx.currentTime, 0.1);
  }

  setPaused(p) {
    this.paused = p;
    if (!this.ctx) return;
    this.muffle = p ? 1 : 0;
  }

  // 0..1 pulse that peaks on each beat (for visuals)
  beatPulse() {
    if (!this.ctx) return 0;
    const t = this.ctx.currentTime - this.t0 - this.outLatency();
    if (t < 0) return 0;
    const ph = (t / SPB) % 1;
    return Math.exp(-ph * 7);
  }
  outLatency() { return (this.ctx.outputLatency || 0) + (this.ctx.baseLatency || 0); }

  prog() { return this.boss ? PROG_BOSS : this.menu ? PROG_CALM : PROG_MAIN; }
  chordAt(step) { const p = this.prog(); return p[Math.floor(step / 16) % p.length]; }
  chord() { return this.chordAt(this.step); }

  // ------------------------------------------------------------ scheduler
  schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    // smooth intensity
    const target = this.od ? 4 : this.intensity;
    this.level += (target - this.level) * 0.05;
    const cut = this.muffle ? 500 : 700 + this.level * 1400 + (this.od ? 3000 : 0);
    this.musicFilter.frequency.setTargetAtTime(cut, ctx.currentTime, 0.25);
    while (this.nextStep < ctx.currentTime + 0.12) {
      this.playStep(this.step, this.nextStep);
      this.nextStep += STEP;
      this.step++;
    }
  }

  playStep(s, t) {
    const L = this.level;
    const st = s % 16;
    const [root, iv] = this.chordAt(s);
    const beat = st % 4 === 0;
    if (beat) {
      const delay = Math.max(0, (t - this.ctx.currentTime + this.outLatency()) * 1000);
      setTimeout(() => this.beatListeners.forEach((f) => f(Math.floor(s / 4))), delay);
    }
    // pads on chord change
    if (st === 0) this.pad(root, iv, t, SPB * 4, 0.05 + 0.02 * Math.min(L, 2));
    // drums
    if (L > 0.6 && beat) this.kick(t, 1);
    if (L > 0.6 && beat) this.sidechain(t);
    if (L > 1.6 && (st === 4 || st === 12)) this.snare(t);
    if (L > 0.3) {
      const hatOn = L > 1.6 ? true : st % 2 === 0;
      if (hatOn) this.hat(t, st % 4 === 2 ? 0.05 : 0.025, st % 8 === 6 && L > 2.5);
    }
    if (L > 3.2 && st === 0 && Math.floor(s / 16) % 2 === 0) this.crash(t);
    // bass: rolling 16ths in higher levels, 8ths otherwise
    if (L > 0.8) {
      const roll = L > 2 ? true : st % 2 === 0;
      if (roll) {
        const oct = (st % 4 === 2) ? 12 : 0;
        this.bass(root - 12 + oct, t, STEP * 0.9);
      }
    }
    // arp
    const arpOn = this.menu ? st % 2 === 0 : (L > 1.2 ? true : st % 2 === 0);
    if (arpOn) {
      const seq = [0, 1, 2, 3, 2, 1, 2, 3];
      const n = root + 12 + iv[seq[st % 8] % iv.length] + (st >= 8 && L > 2 ? 12 : 0);
      this.pluck(n, t, 0.035 + 0.01 * Math.min(L, 3), 'square', 0.18);
    }
    // lead melody in high intensity
    if (L > 2.8 && st % 4 === 0) {
      const motif = [7, 10, 12, 15, 12, 10, 7, 5];
      const m = 57 + motif[(Math.floor(s / 4) + (this.boss ? 3 : 0)) % motif.length];
      this.lead(m, t, SPB * 0.9);
    }
    if (this.layers && !this.menu && L > 0.3) this.towerLayers(s, t, st, root, iv, L);
    // quantized kill dings
    let k = 0;
    while (this.killQueue.length && k < 3) {
      const combo = this.killQueue.shift();
      const deg = combo % 15;
      const oct = Math.floor(deg / 5);
      const n = 69 + PENTA[deg % 5] + oct * 12;
      this.pluck(n, t + k * 0.012, 0.06, 'triangle', 0.25, true);
      k++;
    }
    if (this.killQueue.length > 6) this.killQueue.length = 6;
  }

  // Each tower kind on the board adds its own voice to the track.
  towerLayers(s, t, st, root, iv, L) {
    const has = (k) => this.layers & (1 << k);
    const ctx = this.ctx;
    const bar = Math.floor(s / 16);
    // PULSE: offbeat high chirps
    if (has(0) && st % 4 === 2) this.blip(root + 36 + iv[(st >> 2) % iv.length], t, 0.018, 'square', 0.05);
    // RAIL: a sub stab on the "and" of beat 3
    if (has(1) && st === 10) {
      const g = ctx.createGain(); g.connect(this.layerBus);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(120, t + 0.3); lp.connect(g);
      this.osc('sawtooth', mtof(root - 12), t, 0.35, lp);
      g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    }
    // TESLA: crackling ticks
    if (has(2) && (st % 4 === 3 || (L > 2 && st % 8 === 5))) {
      const g = ctx.createGain(); g.connect(this.layerBus);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 9; bp.frequency.value = 2500 + (s * 977 % 4000); bp.connect(g);
      this.noise(t, 0.04, bp);
      g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
    }
    // MORTAR: tom fill closing every second bar
    if (has(3) && bar % 2 === 1 && st >= 13) {
      const g = ctx.createGain(); g.connect(this.layerBus);
      const o = this.osc('sine', [180, 140, 105][st - 13], t, 0.25, g);
      o.frequency.exponentialRampToValueAtTime(60, t + 0.2);
      g.gain.setValueAtTime(0.28, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    }
    // CRYO: glassy bells with long reverb
    if (has(4) && (st === 0 || st === 6)) {
      const g = ctx.createGain(); g.connect(this.layerBus);
      const r = ctx.createGain(); r.gain.value = 0.9; g.connect(r).connect(this.revSend);
      const f = mtof(root + 36 + iv[st === 0 ? 2 : 3]);
      this.osc('sine', f, t, 1.2, g); this.osc('sine', f * 2.76, t, 0.5, g);
      g.gain.setValueAtTime(0.035, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
    }
    // AMP: pumping sub-octave swell on every beat
    if (has(5) && st % 4 === 0) {
      const g = ctx.createGain(); g.connect(this.layerBus);
      this.osc('triangle', mtof(root - 12 + iv[1]), t, SPB, g);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.06, t + SPB * 0.5); g.gain.exponentialRampToValueAtTime(0.001, t + SPB * 0.95);
    }
  }
  blip(m, t, v, type, delay) {
    const g = this.ctx.createGain(); g.connect(this.layerBus);
    this.osc(type, mtof(m), t, 0.08, g);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    const d = this.ctx.createGain(); d.gain.value = delay; g.connect(d).connect(this.delaySend);
  }

  // ------------------------------------------------------------ instruments
  env(g, t, a, peak, d, sus, r, end) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setTargetAtTime(sus, t + a, d);
    g.gain.setTargetAtTime(0.0001, end, r);
  }

  osc(type, f, t, dur, dest) {
    const o = this.ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f, t);
    o.connect(dest);
    o.start(t); o.stop(t + dur);
    return o;
  }

  noise(t, dur, dest) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    s.connect(dest);
    s.start(t, Math.random() * 0.5); s.stop(t + dur);
    return s;
  }

  sidechain(t) {
    const g = this.duck.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(0.35, t);
    g.linearRampToValueAtTime(1, t + SPB * 0.6);
  }

  kick(t, v) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.connect(this.drums);
    const o = this.osc('sine', 150, t, 0.4, g);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0.9 * v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
  }

  snare(t) {
    const ctx = this.ctx;
    const g = ctx.createGain(); g.connect(this.drums);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.8;
    bp.connect(g);
    this.noise(t, 0.25, bp);
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    const g2 = ctx.createGain(); g2.connect(this.drums);
    const o = this.osc('triangle', 200, t, 0.15, g2);
    o.frequency.exponentialRampToValueAtTime(120, t + 0.1);
    g2.gain.setValueAtTime(0.3, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    const s = ctx.createGain(); s.gain.value = 0.5; g.connect(s).connect(this.revSend);
  }

  hat(t, v, open) {
    const ctx = this.ctx;
    const g = ctx.createGain(); g.connect(this.drums);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7500;
    hp.connect(g);
    const d = open ? 0.25 : 0.05;
    this.noise(t, d + 0.02, hp);
    g.gain.setValueAtTime(v * 1.4, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + d);
  }

  crash(t) {
    const ctx = this.ctx;
    const g = ctx.createGain(); g.connect(this.drums);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 4000;
    hp.connect(g);
    this.noise(t, 1.6, hp);
    g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
    g.connect(this.revSend);
  }

  bass(m, t, dur) {
    const ctx = this.ctx;
    const f = mtof(m);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 6;
    const g = ctx.createGain();
    lp.connect(g).connect(this.duck);
    lp.frequency.setValueAtTime(300 + this.level * 300, t);
    lp.frequency.linearRampToValueAtTime(1200 + this.level * 500, t + 0.01);
    lp.frequency.exponentialRampToValueAtTime(220, t + dur);
    this.osc('sawtooth', f, t, dur + 0.05, lp);
    this.osc('square', f / 2, t, dur + 0.05, lp).detune.value = 5;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  }

  pad(root, iv, t, dur, v) {
    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900 + this.level * 300; lp.Q.value = 1;
    const g = ctx.createGain();
    lp.connect(g); g.connect(this.duck);
    const rs = ctx.createGain(); rs.gain.value = 0.7; g.connect(rs).connect(this.revSend);
    for (const i of iv.slice(0, 4)) {
      const f = mtof(root + 12 + i);
      for (const dt of [-9, 0, 8]) this.osc('sawtooth', f, t, dur + 1.2, lp).detune.value = dt;
    }
    // slow filter swell
    lp.frequency.setValueAtTime(500, t);
    lp.frequency.linearRampToValueAtTime(1300 + this.level * 400, t + dur * 0.5);
    lp.frequency.linearRampToValueAtTime(700, t + dur + 1);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + 0.6);
    g.gain.setValueAtTime(v, t + dur);
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 1.1);
  }

  pluck(m, t, v, type = 'square', delay = 0.2, sfx = false) {
    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 4;
    lp.frequency.setValueAtTime(4500, t); lp.frequency.exponentialRampToValueAtTime(600, t + 0.2);
    const g = ctx.createGain();
    lp.connect(g).connect(sfx ? this.out() : this.duck);
    this.osc(type, mtof(m), t, 0.35, lp);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    const d = ctx.createGain(); d.gain.value = delay; g.connect(d).connect(this.delaySend);
  }

  lead(m, t, dur) {
    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; lp.Q.value = 2;
    const g = ctx.createGain();
    lp.connect(g).connect(this.duck);
    const vib = ctx.createOscillator(); vib.frequency.value = 5.5;
    const vg = ctx.createGain(); vg.gain.value = 6; vib.connect(vg);
    for (const d of [-7, 7]) { const o = this.osc('sawtooth', mtof(m), t, dur + 0.3, lp); o.detune.value = d; vg.connect(o.detune); }
    vib.start(t); vib.stop(t + dur + 0.3);
    this.env(g, t, 0.02, 0.07, 0.2, 0.05, 0.08, t + dur);
    const s = ctx.createGain(); s.gain.value = 0.5; g.connect(s).connect(this.delaySend);
    const r = ctx.createGain(); r.gain.value = 0.4; g.connect(r).connect(this.revSend);
  }

  // ------------------------------------------------------------ game sfx
  ok(key, minGap) {
    if (!this.ctx || this.ctx.state !== 'running') return false;
    const now = this.ctx.currentTime;
    if (this.lastSfx[key] && now - this.lastSfx[key] < minGap) return false;
    this.lastSfx[key] = now;
    return true;
  }
  chordNote(octave, idx) {
    const [root, iv] = this.chord();
    return root + octave * 12 + iv[((idx % iv.length) + iv.length) % iv.length];
  }

  shoot(kind, level, branch) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime;
    switch (kind) {
      case 0: {
        if (!this.ok('pulse', branch === 2 ? 0.07 : 0.05)) return;
        const n = this.chordNote(3, Math.floor(Math.random() * 4));
        const g = ctx.createGain(); g.connect(this.out());
        const o = this.osc('square', mtof(n), t, 0.08, g);
        o.frequency.exponentialRampToValueAtTime(mtof(n - 12), t + 0.06);
        g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
        break;
      }
      case 1: {
        if (!this.ok('rail', 0.06)) return;
        const g = ctx.createGain(); g.connect(this.out());
        const o = this.osc('sawtooth', branch === 1 ? 1600 : 2400, t, 0.4, g);
        o.frequency.exponentialRampToValueAtTime(60, t + 0.35);
        g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
        const g2 = ctx.createGain(); g2.connect(this.sfx);
        const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2000; hp.connect(g2);
        this.noise(t, 0.2, hp);
        g2.gain.setValueAtTime(0.12, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        this.thump(t, 70, 0.3);
        const r = ctx.createGain(); r.gain.value = 0.6; g.connect(r).connect(this.revSend);
        break;
      }
      case 3: {
        if (!this.ok('mortar', 0.08)) return;
        this.thump(t, 140, 0.18);
        break;
      }
      default:
    }
  }

  thump(t, f, v) {
    const ctx = this.ctx;
    const g = ctx.createGain(); g.connect(this.out());
    const o = this.osc('sine', f, t, 0.3, g);
    o.frequency.exponentialRampToValueAtTime(f * 0.35, t + 0.2);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
  }

  zap(links, level) {
    if (!this.ok('zap', 0.07)) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const g = ctx.createGain(); g.connect(this.out());
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 6;
    bp.frequency.setValueAtTime(3000, t);
    for (let i = 0; i < 6; i++) bp.frequency.setValueAtTime(1200 + Math.random() * 4000, t + i * 0.02);
    bp.connect(g);
    this.noise(t, 0.16, bp);
    const o = this.osc('square', mtof(this.chordNote(2 + (links > 5 ? 1 : 0), 0)), t, 0.12, g);
    o.frequency.setValueAtTime(mtof(this.chordNote(3, 2)), t + 0.04);
    g.gain.setValueAtTime(0.12 + Math.min(links, 10) * 0.008, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
  }

  explode(size, cluster) {
    if (!this.ok(cluster ? 'bomblet' : 'boom', cluster ? 0.05 : 0.06)) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const g = ctx.createGain(); g.connect(this.out());
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2500 + size * 1000, t); lp.frequency.exponentialRampToValueAtTime(120, t + 0.4 + size * 0.2);
    lp.connect(g);
    this.noise(t, 0.7, lp);
    const v = Math.min(0.35, 0.12 + size * 0.08) * (cluster ? 0.5 : 1);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5 + size * 0.2);
    this.thump(t, 90, v * 1.4);
    if (size > 1.3) { const r = ctx.createGain(); r.gain.value = 0.5; g.connect(r).connect(this.revSend); }
  }

  kill(combo, kind) {
    if (!this.ctx) return;
    this.killQueue.push(Math.max(0, combo - 1));
    if (kind >= 8) this.bossDown();
  }

  chill(x) {
    if (!this.ok('cryo', 0.25)) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const g = ctx.createGain(); g.connect(this.out());
    this.osc('sine', mtof(this.chordNote(4, Math.floor(Math.random() * 4))), t, 0.25, g);
    g.gain.setValueAtTime(0.03, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    void x;
  }

  freeze() {
    if (!this.ok('freeze', 0.2)) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const g = ctx.createGain(); g.connect(this.out());
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 12;
    bp.frequency.setValueAtTime(6000, t); bp.frequency.exponentialRampToValueAtTime(900, t + 0.5);
    bp.connect(g);
    this.noise(t, 0.6, bp);
    g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    for (let i = 0; i < 4; i++) this.pluck(this.chordNote(5, i), t + i * 0.03, 0.03, 'sine', 0.4, true);
    const r = ctx.createGain(); r.gain.value = 0.8; g.connect(r).connect(this.revSend);
  }

  ampPulse() {
    if (!this.ok('amp', 0.1)) return;
    const t = this.ctx.currentTime;
    this.thump(t, 65, 0.22);
  }

  drop() {
    if (!this.ok('drop', 0.3)) return;
    const ctx = this.ctx, t = ctx.currentTime;
    this.thump(t, 55, 0.6);
    const g = ctx.createGain(); g.connect(this.out());
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300; lp.connect(g);
    const [root] = this.chord();
    this.osc('sawtooth', mtof(root - 12), t, 0.8, lp);
    this.osc('sawtooth', mtof(root - 12), t, 0.8, lp).detune.value = 12;
    g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.75);
  }

  execute() {
    if (!this.ok('exec', 0.08)) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const g = ctx.createGain(); g.connect(this.out());
    const o = this.osc('square', 200, t, 0.15, g);
    for (let i = 0; i < 6; i++) o.frequency.setValueAtTime(200 + Math.random() * 1800, t + i * 0.02);
    g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
  }

  blackout() {
    if (!this.ok('blackout', 0.3)) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const g = ctx.createGain(); g.connect(this.out());
    const o = this.osc('sawtooth', 1200, t, 0.7, g);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.6);
    g.gain.setValueAtTime(0.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
    this.thump(t, 80, 0.5);
  }

  build(kind) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.pluck(this.chordNote(3, 0), t, 0.08, 'triangle', 0.3, true);
    this.pluck(this.chordNote(3, 2), t + 0.07, 0.08, 'triangle', 0.3, true);
    this.thump(t, 120, 0.2);
    void kind;
  }

  upgrade(level) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const n = Math.min(level + 1, 7);
    for (let i = 0; i < n; i++) this.pluck(this.chordNote(3 + Math.floor(i / 4), i), t + i * 0.05, 0.07, 'square', 0.35, true);
    if (level >= 6) { this.riser(0.8); this.thump(t + 0.3, 60, 0.6); }
  }

  sell() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.pluck(this.chordNote(3, 2), t, 0.06, 'triangle', 0.2, true);
    this.pluck(this.chordNote(2, 0), t + 0.08, 0.06, 'triangle', 0.2, true);
  }

  tap() {
    if (!this.ok('tap', 0.03)) return;
    const t = this.ctx.currentTime;
    const g = this.ctx.createGain(); g.connect(this.out());
    this.osc('sine', 1800, t, 0.04, g);
    g.gain.setValueAtTime(0.03, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
  }

  deny() {
    if (!this.ok('deny', 0.1)) return;
    const t = this.ctx.currentTime;
    const g = this.ctx.createGain(); g.connect(this.out());
    this.osc('square', 140, t, 0.15, g);
    this.osc('square', 147, t, 0.15, g);
    g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
  }

  riser(dur) {
    const ctx = this.ctx, t = ctx.currentTime;
    const g = ctx.createGain(); g.connect(this.out());
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3;
    bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(7000, t + dur);
    bp.connect(g);
    this.noise(t, dur + 0.1, bp);
    g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.25, t + dur); g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.1);
  }

  waveStart(boss) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    this.riser(0.6);
    this.thump(t + 0.6, 50, 0.5);
    if (boss) {
      const g = ctx.createGain(); g.connect(this.out());
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 8;
      lp.frequency.setValueAtTime(150, t); lp.frequency.exponentialRampToValueAtTime(1600, t + 1.5); lp.frequency.exponentialRampToValueAtTime(200, t + 3);
      lp.connect(g);
      for (const m of [33, 40, 45]) for (const d of [-10, 10]) this.osc('sawtooth', mtof(m), t, 3.2, lp).detune.value = d;
      g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.25, t + 0.4); g.gain.exponentialRampToValueAtTime(0.001, t + 3.1);
      const r = ctx.createGain(); r.gain.value = 0.6; g.connect(r).connect(this.revSend);
    }
  }

  clear() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [0, 2, 4, 7].forEach((d, i) => this.pluck(69 + d + 12, t + i * 0.09, 0.07, 'triangle', 0.4, true));
  }

  combo(n) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const steps = Math.min(12, 4 + Math.floor(Math.log2(n)));
    for (let i = 0; i < steps; i++) this.pluck(69 + PENTA[i % 5] + Math.floor(i / 5) * 12, t + i * 0.035, 0.06, 'square', 0.4, true);
    if (n >= 100) this.riser(0.5);
  }

  leak() {
    if (!this.ok('leak', 0.25)) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const g = ctx.createGain(); g.connect(this.out());
    for (const f of [110, 116]) this.osc('square', f, t, 0.5, g);
    g.gain.setValueAtTime(0.12, t); g.gain.setValueAtTime(0.0, t + 0.12); g.gain.setValueAtTime(0.12, t + 0.2); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
  }

  overdrive() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.riser(0.4);
    this.thump(t + 0.35, 45, 0.7);
    this.crash(t + 0.35);
    const [root, iv] = this.chord();
    for (let i = 0; i < 8; i++) this.pluck(root + 24 + iv[i % 4] + Math.floor(i / 4) * 12, t + 0.35 + i * 0.03, 0.06, 'sawtooth', 0.5, true);
  }

  orbital() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const g = ctx.createGain(); g.connect(this.out());
    const o = this.osc('sine', 300, t, 0.35, g);
    o.frequency.exponentialRampToValueAtTime(2400, t + 0.15);
    g.gain.setValueAtTime(0.1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    this.explode(2.5, false);
    this.thump(t, 40, 0.8);
  }

  bossDown() {
    const ctx = this.ctx, t = ctx.currentTime;
    this.thump(t, 40, 0.9);
    this.crash(t);
    [0, 3, 7, 12, 15, 19, 24].forEach((d, i) => this.pluck(57 + d, t + i * 0.06, 0.08, 'sawtooth', 0.5, true));
  }

  levelUp() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.pluck(88, t, 0.05, 'sine', 0.5, true);
    this.pluck(93, t + 0.06, 0.05, 'sine', 0.5, true);
  }

  synergy(type) {
    if (!this.ok('syn' + type, 0.12)) return;
    const t = this.ctx.currentTime;
    const base = [this.chordNote(6, 0), this.chordNote(5, 2), this.chordNote(6, 1)][type] || 84;
    this.pluck(base, t, 0.045, type === 1 ? 'sawtooth' : 'triangle', 0.35, true);
    this.pluck(base + 7, t + 0.035, 0.03, 'sine', 0.35, true);
  }

  thunder() {
    if (!this.ok('thunder', 0.5)) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuf;
    n.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(1800, t);
    f.frequency.exponentialRampToValueAtTime(90, t + 2.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.15, t + 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    n.connect(f); f.connect(g); g.connect(this.out());
    n.start(t, Math.random() * 0.5, 2.7);
    this.thump(t + 0.05, 32, 0.5);
  }

  enrage() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    this.thump(t, 38, 0.9);
    const g = ctx.createGain(); g.connect(this.sfx);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 10;
    lp.frequency.setValueAtTime(2400, t); lp.frequency.exponentialRampToValueAtTime(140, t + 1.4); lp.connect(g);
    for (const m of [38, 39, 45]) for (const d of [-14, 14]) this.osc('sawtooth', mtof(m), t, 1.6, lp).detune.value = d;
    g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
    const r = ctx.createGain(); r.gain.value = 0.7; g.connect(r).connect(this.revSend);
    this.crash(t);
  }

  ult(kind) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.riser(0.25);
    const [root, iv] = this.chord();
    for (let i = 0; i < 6; i++) this.pluck(root + 24 + iv[i % 4] + Math.floor(i / 4) * 12 + (kind % 2) * 12, t + 0.2 + i * 0.025, 0.07, 'sawtooth', 0.5, true);
    this.thump(t + 0.22, 55, 0.6);
  }

  perfect(n) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.4;
    const k = Math.min(n, 10);
    for (let i = 0; i < 3 + Math.floor(k / 3); i++) this.pluck(81 + PENTA[i % 5] + Math.floor(i / 5) * 12, t + i * 0.05, 0.05, 'sine', 0.5, true);
  }

  achievement() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [72, 76, 79, 84, 88].forEach((m, i) => this.pluck(m, t + i * 0.07, 0.07, 'square', 0.45, true));
  }

  gameOver() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    [69, 65, 62, 57, 45].forEach((m, i) => this.pluck(m, t + i * 0.25, 0.1, 'sawtooth', 0.6, true));
    this.thump(t, 35, 0.9);
  }

  victory() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [57, 60, 64, 69, 72, 76, 81].forEach((m, i) => this.pluck(m, t + i * 0.08, 0.08, 'square', 0.5, true));
    this.crash(t + 0.6);
  }
}
