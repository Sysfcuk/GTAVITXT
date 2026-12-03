// Soundtrack and sound effects for Grand Theft Simp VI. Everything is
// synthesized live with the Web Audio API: no audio files, and all of the
// music is original, generated from chord progressions and patterns below.
//
// The game tells us a mood ("beach", "club", "tension"...), the heat level
// and Lucia's notice (see `music` in content/ and Engine::music). A
// lookahead sequencer plays the mood's progression and reacts:
//   * heat 2+ doubles the hi-hats, 3+ adds a police-siren synth, 4+ pushes the tempo
//   * notice opens the pad's filter and, past 50%, adds sparkle bells
//   * mood changes land on the next bar
//   * in your car the radio station picks the mood; a police chase plays "chase"
// Stingers play over the music for cutscenes and game events.
const Audio80 = (() => {
  const KEY = 'gts-sound';
  let enabled = (() => { try { return localStorage.getItem(KEY) !== 'off'; } catch (_) { return true; } })();
  let ctx = null;
  let master, musicBus, pump, fxBus, revIn, delayIn, delay, noise;

  // ------------------------------------------------------------ music data
  const CHORDS = { M: [0, 4, 7], m: [0, 3, 7], M7: [0, 4, 7, 11], m7: [0, 3, 7, 10] };
  const DRUMS = {
    soft: { kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x...x.', vol: 0.6 },
    drive: { kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', vol: 0.85 },
    four: { kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', clap: true, vol: 0.9 },
    sparse: { kick: 'x.........x.....', snare: '............x...', hat: '', vol: 0.5 },
    heart: { kick: 'x..x............', snare: '', hat: '', vol: 0.7 },
    none: { kick: '', snare: '', hat: '', vol: 0 },
    latin: { kick: 'x.....x.x.......', snare: '...x..x....x..x.', hat: 'x.x.x.x.x.x.x.x.', clap: true, vol: 0.85 },
    rock: { kick: 'x.x.....x.x..x..', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', vol: 0.95 },
    chase: { kick: 'x..x..x.x..x..x.', snare: '....x.......x...', hat: 'xxxxxxxxxxxxxxxx', vol: 1 },
  };
  // key: MIDI root. prog: [quality, semitones from key]. bars: bars per chord.
  const MOODS = {
    motel: { bpm: 90, key: 57, prog: [['m', 0], ['M', -4], ['M', 3], ['M', -2]], drums: 'soft', bass: 'oct8', arp: 'up8', lead: 0.6, bright: 0.35 },
    beach: { bpm: 104, key: 56, prog: [['M7', 0], ['m7', -3], ['M7', 5], ['M', 7]], drums: 'drive', bass: 'oct8', arp: 'up16', lead: 1, bright: 0.6 },
    club: { bpm: 122, key: 50, prog: [['m7', 0], ['M7', -4], ['M', -2], ['m7', -5]], drums: 'four', bass: 'off', arp: 'up16', lead: 0.3, bright: 0.55 },
    port: { bpm: 96, key: 50, prog: [['m', 0], ['M', -4], ['m', -7], ['M', -5]], drums: 'drive', bass: 'pulse8', arp: 'down8', lead: 0.5, bright: 0.3 },
    swamp: { bpm: 80, key: 52, prog: [['m', 0], ['M', -4], ['M', -2], ['m', -5]], bars: 2, drums: 'sparse', bass: 'long', arp: '', lead: 0.5, bright: 0.25 },
    downtown: { bpm: 112, key: 48, prog: [['m', 0], ['M', -4], ['M', 3], ['M', -2]], drums: 'drive', bass: 'pulse16', arp: 'up16', lead: 0.8, bright: 0.45 },
    keys: { bpm: 98, key: 49, prog: [['M7', 0], ['m7', -1], ['m7', -3], ['M7', -5]], drums: 'soft', bass: 'oct8', arp: 'up8', lead: 1, bright: 0.7 },
    party: { bpm: 124, key: 49, prog: [['M7', 0], ['m7', -1], ['m7', -3], ['M7', -5]], drums: 'four', bass: 'off', arp: 'up16', lead: 0.6, bright: 0.75 },
    tension: { bpm: 84, key: 45, prog: [['m', 0], ['M', 1], ['m', 0], ['M', -5]], drums: 'heart', bass: 'long', arp: '', lead: 0, bright: 0.1 },
    // the car radio stations (content/radio/stations.toml) and the police chase
    wave: { bpm: 100, key: 52, prog: [['M7', 0], ['m7', 4], ['M7', 5], ['M', 7]], drums: 'drive', bass: 'oct8', arp: 'up16', lead: 1, bright: 0.7 },
    freestyle: { bpm: 118, key: 53, prog: [['m', 0], ['M', -4], ['M', -2], ['M', -5]], drums: 'latin', bass: 'off', arp: 'up16', lead: 0.9, bright: 0.65 },
    rock: { bpm: 132, key: 52, prog: [['M', 0], ['M', 5], ['M', 7], ['M', 5]], drums: 'rock', bass: 'pulse8', arp: '', lead: 1.2, bright: 0.5, power: true },
    talk: { bpm: 70, key: 48, prog: [['M7', 0], ['M7', 5]], bars: 2, drums: 'none', bass: 'long', arp: '', lead: 0, bright: 0.2 },
    chase: { bpm: 148, key: 45, prog: [['m', 0], ['m', 0], ['M', -4], ['M', -2]], drums: 'chase', bass: 'pulse16', arp: 'down8', lead: 0.7, bright: 0.45 },
    ending: { bpm: 76, key: 48, prog: [['M', 0], ['M', 7], ['m', 9], ['M', 5]], bars: 2, drums: 'none', bass: 'long', arp: 'up8', lead: 0.6, bright: 0.8 },
  };

  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const fold = (n, lo) => { while (n < lo) n += 12; while (n >= lo + 12) n -= 12; return n; };
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  }
  const hash = (str) => [...str].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

  // A two-bar lead motif per mood, from the key's pentatonic scale.
  function motif(name, m) {
    const r = rng(hash(name));
    const minor = m.prog[0][0][0] === 'm';
    const scale = minor ? [0, 3, 5, 7, 10, 12, 15] : [0, 2, 4, 7, 9, 12, 14];
    const notes = [];
    let idx = 2;
    for (let i = 0; i < 16; i++) {
      // 8th-note grid with rests; long notes on the downbeats
      if (r() < (i % 4 === 0 ? 0.85 : 0.45)) {
        idx = Math.max(0, Math.min(scale.length - 1, idx + Math.floor(r() * 5) - 2));
        notes.push({ step: i * 2, note: fold(m.key, 69) + scale[idx], len: i % 4 === 0 ? 3 : 1 });
      }
    }
    return notes;
  }

  // ------------------------------------------------------------ setup
  function impulse(seconds, decay) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  function init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
    comp.connect(ctx.destination);
    master = ctx.createGain(); master.gain.value = enabled ? 1 : 0; master.connect(comp);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.6; musicBus.connect(master);
    pump = ctx.createGain(); pump.connect(musicBus); // sidechain-style pumping for bass/pads
    fxBus = ctx.createGain(); fxBus.gain.value = 0.95; fxBus.connect(master);
    // big 80s reverb
    const rev = ctx.createConvolver(); rev.buffer = impulse(2.8, 2.5);
    const revOut = ctx.createGain(); revOut.gain.value = 0.32;
    revIn = ctx.createGain(); revIn.connect(rev); rev.connect(revOut); revOut.connect(master);
    // tempo delay
    delay = ctx.createDelay(2); delay.delayTime.value = 0.375;
    const fb = ctx.createGain(); fb.gain.value = 0.35;
    const dl = ctx.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 2600;
    const delOut = ctx.createGain(); delOut.gain.value = 0.25;
    delayIn = ctx.createGain(); delayIn.connect(delay); delay.connect(dl); dl.connect(fb); fb.connect(delay); dl.connect(delOut); delOut.connect(master);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    document.addEventListener('visibilitychange', () => {
      if (!ctx) return;
      if (document.hidden) ctx.suspend(); else if (enabled) ctx.resume();
    });
    return true;
  }

  // ------------------------------------------------------------ voices
  function sends(node, rev, del) {
    if (rev) { const g = ctx.createGain(); g.gain.value = rev; node.connect(g); g.connect(revIn); }
    if (del) { const g = ctx.createGain(); g.gain.value = del; node.connect(g); g.connect(delayIn); }
  }

  /** A synth note: oscillators -> filter -> envelope -> dest (+ sends). */
  function tone(t, freq, dur, o = {}) {
    const { type = 'sawtooth', gain = 0.15, attack = 0.005, release = 0.15, cutoff = 4000, q = 1, detune = [0],
      dest = pump, rev = 0, del = 0, glide = 0, glideTo = 0, fenv = 0 } = o;
    const env = ctx.createGain();
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = q;
    f.frequency.setValueAtTime(cutoff * (1 + fenv), t);
    if (fenv) f.frequency.exponentialRampToValueAtTime(cutoff, t + Math.min(dur, 0.3));
    const end = t + dur + release;
    for (const d of detune) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t + (glide || dur));
      osc.detune.value = d;
      osc.connect(f);
      osc.start(t); osc.stop(end + 0.05);
    }
    const g = gain / Math.sqrt(detune.length);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(g, t + attack);
    env.gain.setValueAtTime(g, t + Math.max(attack, dur));
    env.gain.exponentialRampToValueAtTime(0.0001, end);
    f.connect(env); env.connect(dest);
    sends(env, rev, del);
  }

  function noiseHit(t, dur, o = {}) {
    const { type = 'highpass', freq = 8000, q = 0.7, gain = 0.1, dest = musicBus, rev = 0, sweepTo = 0, attack = 0.001 } = o;
    const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(env); env.connect(dest);
    sends(env, rev, 0);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
  }

  function kick(t, vol = 1) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0.9 * vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + 0.45);
    // duck the bass and pads: the synthwave pump
    pump.gain.cancelScheduledValues(t);
    pump.gain.setValueAtTime(0.35, t);
    pump.gain.linearRampToValueAtTime(1, t + 0.22);
  }

  function snare(t, vol = 1) {
    noiseHit(t, 0.22, { type: 'bandpass', freq: 1800, q: 0.6, gain: 0.32 * vol, rev: 0.6 });
    tone(t, 190, 0.05, { type: 'triangle', gain: 0.18 * vol, release: 0.08, dest: musicBus, cutoff: 3000 });
  }

  function clap(t, vol = 1) {
    for (let i = 0; i < 3; i++) noiseHit(t + i * 0.012, 0.12, { type: 'bandpass', freq: 1300, q: 1.2, gain: 0.18 * vol, rev: 0.4 });
  }

  function hat(t, vol = 1, open = false) {
    noiseHit(t, open ? 0.22 : 0.045, { freq: 8500, gain: 0.07 * vol });
  }

  function bell(t, note, gain = 0.08, dest = fxBus) {
    tone(t, mtof(note), 0.02, { type: 'sine', gain, attack: 0.002, release: 1.2, dest, rev: 0.5, del: 0.4, cutoff: 9000 });
    tone(t, mtof(note) * 2.76, 0.01, { type: 'sine', gain: gain * 0.3, attack: 0.002, release: 0.5, dest, cutoff: 9000 });
  }

  // ------------------------------------------------------------ sequencer
  const state = { mood: 'beach', heat: 0, notice: 0 };
  let cur = 'beach', pending = null, step = 0, nextT = 0, timer = null, lead = motif('beach', MOODS.beach);

  function chordAt(m, bar) {
    const [q, off] = m.prog[Math.floor(bar / (m.bars || 1)) % m.prog.length];
    return { root: m.key + off, tones: CHORDS[q] };
  }

  function playStep(s, t) {
    const sixteenth = s % 16, bar = Math.floor(s / 16);
    if (sixteenth === 0 && pending) {
      cur = pending; pending = null; lead = motif(cur, MOODS[cur]);
      step = s = 0;
    }
    const m = MOODS[cur];
    const b = Math.floor(s / 16);
    const sp = secondsPerStep();
    const { root, tones } = chordAt(m, b);
    const heat = state.heat, notice = state.notice / 100;
    const dr = DRUMS[m.drums];
    const ix = s % 16;

    // drums
    if (dr.kick[ix] === 'x') kick(t, dr.vol);
    else if (heat >= 4 && m.drums !== 'none' && ix % 4 === 2 && ix !== 2) kick(t, dr.vol * 0.6);
    if (dr.snare[ix] === 'x') { snare(t, dr.vol); if (dr.clap) clap(t, dr.vol); }
    const hatPat = heat >= 2 && m.drums !== 'none' && m.drums !== 'heart' ? 'xxxxxxxxxxxxxxxx' : dr.hat;
    if (hatPat[ix] === 'x') hat(t, dr.vol * (ix % 2 ? 0.6 : 1), dr.clap && ix % 4 === 2);
    if (m.drums !== 'none' && ix === 0 && b % 8 === 0) noiseHit(t, 1.6, { freq: 5000, gain: 0.06, rev: 0.3 }); // crash

    // bass
    const bassRoot = fold(root, 33);
    const bf = 500 + m.bright * 600 + heat * 120;
    const bassNote = (n, len) => tone(t, mtof(n), len, { gain: 0.22, cutoff: bf, q: 6, fenv: 2, release: 0.06, detune: [-6, 6] });
    switch (m.bass) {
      case 'oct8': if (ix % 2 === 0) bassNote(bassRoot + ((ix / 2) % 2 ? 12 : 0), sp * 1.6); break;
      case 'pulse8': if (ix % 2 === 0) bassNote(bassRoot, sp * 1.6); break;
      case 'pulse16': bassNote(bassRoot, sp * 0.8); break;
      case 'off': if (ix % 4 === 2) bassNote(bassRoot + 12, sp * 1.8); break;
      case 'long': if (ix === 0 && b % (m.bars || 1) === 0) bassNote(bassRoot, sp * 16 * (m.bars || 1) * 0.95); break;
    }

    // pad: one detuned chord per chord change; notice opens the filter
    if (ix === 0 && b % (m.bars || 1) === 0) {
      const padRoot = fold(root, 52);
      const len = sp * 16 * (m.bars || 1);
      const cutoff = 500 + m.bright * 1500 + notice * 2800;
      for (const iv of tones) {
        tone(t, mtof(padRoot + iv), len * 0.9, { gain: 0.07, attack: len * 0.25, release: 0.8, cutoff, q: 2, detune: [-12, 0, 12], rev: 0.4 });
      }
      if (notice >= 0.5) bell(t + sp * 8, fold(root, 76) + tones[tones.length - 1], 0.04 + notice * 0.03, pump);
    }

    // rock: palm-muted power chords on the eighths
    if (m.power && ix % 2 === 0) {
      const pr = fold(root, 40);
      [0, 7, 12].forEach((iv) => tone(t, mtof(pr + iv), sp * (ix % 8 === 0 ? 1.8 : 0.7), { gain: 0.05, cutoff: 1400, q: 3, release: 0.05, detune: [-9, 9] }));
    }

    // arpeggio
    if (m.arp) {
      const every = m.arp.endsWith('16') ? 1 : 2;
      if (ix % every === 0) {
        const seq = [...tones, ...tones.map((x) => x + 12)];
        const k = (ix / every) % seq.length;
        const iv = m.arp.startsWith('down') ? seq[seq.length - 1 - k] : seq[k];
        tone(t, mtof(fold(root, 64) + iv), sp * every * 0.5, { type: 'square', gain: 0.045, cutoff: 1800 + m.bright * 2500, release: 0.08, del: 0.5, rev: 0.2 });
      }
    }

    // lead: plays in the second half of every 8-bar cycle
    if (m.lead > 0 && b % 8 >= 4) {
      const pos = s % 32;
      for (const n of lead) if (n.step === pos) {
        tone(t, mtof(n.note), sp * 2 * n.len, { gain: 0.06 * m.lead, attack: 0.02, release: 0.3, cutoff: 3200, detune: [-7, 7], rev: 0.5, del: 0.35 });
      }
    }

    // heat 3+: a police-siren synth wails in the distance
    if (heat >= 3 && ix === 0 && b % 2 === 0) {
      tone(t, 660, sp * 6, { type: 'square', gain: 0.025, glideTo: 880, glide: sp * 6, cutoff: 1500, release: 0.05, rev: 0.5 });
      tone(t + sp * 6, 880, sp * 6, { type: 'square', gain: 0.025, glideTo: 660, glide: sp * 6, cutoff: 1500, release: 0.2, rev: 0.5 });
    }
  }

  function secondsPerStep() {
    const m = MOODS[cur];
    return 60 / (m.bpm + (state.heat >= 4 ? 8 : 0)) / 4;
  }

  function tick() {
    while (nextT < ctx.currentTime + 0.15) {
      playStep(step, nextT);
      nextT += secondsPerStep();
      step++;
      delay.delayTime.setTargetAtTime(secondsPerStep() * 3, ctx.currentTime, 0.5); // dotted 8th
    }
  }

  function start() {
    if (!ctx && !init()) return;
    if (ctx.state !== 'running') ctx.resume();
    if (!timer) {
      nextT = ctx.currentTime + 0.1;
      step = 0;
      timer = setInterval(tick, 25);
    }
  }

  function duck(seconds, to = 0.35) {
    const t = ctx.currentTime;
    musicBus.gain.cancelScheduledValues(t);
    musicBus.gain.setTargetAtTime(0.6 * to, t, 0.05);
    musicBus.gain.setTargetAtTime(0.6, t + seconds, 0.4);
  }

  // ------------------------------------------------------------ stingers
  const STINGS = {
    mission(t) { // triumphant brass arpeggio
      duck(2.2);
      [60, 64, 67, 72].forEach((n, i) => tone(t + i * 0.11, mtof(n + 12), 0.1, { gain: 0.11, dest: fxBus, cutoff: 3500, detune: [-8, 8], rev: 0.4 }));
      [60, 64, 67, 72, 76].forEach((n) => tone(t + 0.5, mtof(n + 12), 1.1, { gain: 0.06, attack: 0.02, release: 0.9, dest: fxBus, cutoff: 4000, detune: [-10, 10], rev: 0.6 }));
      noiseHit(t + 0.5, 1.5, { freq: 5000, gain: 0.08, dest: fxBus, rev: 0.4 });
    },
    act(t) { // riser, then a huge chord and crash
      duck(4, 0.2);
      noiseHit(t, 1.4, { type: 'bandpass', freq: 400, sweepTo: 8000, q: 2, gain: 0.12, dest: fxBus, attack: 1.3 });
      [45, 57, 60, 64, 69].forEach((n) => tone(t + 1.4, mtof(n), 2, { gain: 0.07, release: 1.5, dest: fxBus, cutoff: 3000, detune: [-12, 0, 12], rev: 0.7 }));
      kick(t + 1.4, 1.2);
      noiseHit(t + 1.4, 2.5, { freq: 4000, gain: 0.12, dest: fxBus, rev: 0.5 });
    },
    busted(t) { // siren, then a sad trombone
      duck(3, 0.15);
      for (let i = 0; i < 3; i++) {
        tone(t + i * 0.5, 700, 0.25, { type: 'square', gain: 0.05, glideTo: 950, dest: fxBus, cutoff: 2500 });
        tone(t + i * 0.5 + 0.25, 950, 0.25, { type: 'square', gain: 0.05, glideTo: 700, dest: fxBus, cutoff: 2500 });
      }
      [58, 57, 56, 55].forEach((n, i) => tone(t + 1.6 + i * 0.3, mtof(n), i === 3 ? 0.8 : 0.25, { gain: 0.1, dest: fxBus, cutoff: 1200, glideTo: i === 3 ? mtof(n - 1) : 0, rev: 0.3 }));
    },
    payday(t) { // coins
      duck(1.5, 0.5);
      const notes = [84, 88, 91, 96, 91, 96, 100];
      notes.forEach((n, i) => bell(t + i * 0.07, n, 0.06));
    },
    news(t) { // news-desk jingle with a timpani hit
      duck(2, 0.4);
      [79, 76, 84].forEach((n, i) => tone(t + i * 0.15, mtof(n), 0.12, { type: 'square', gain: 0.06, dest: fxBus, cutoff: 3000, rev: 0.4 }));
      tone(t + 0.45, 65, 0.5, { type: 'sine', gain: 0.25, glideTo: 50, dest: fxBus, release: 0.4 });
      [60, 64, 67, 72].forEach((n) => tone(t + 0.45, mtof(n + 12), 0.6, { gain: 0.04, dest: fxBus, cutoff: 3000, detune: [-8, 8], rev: 0.5 }));
    },
    robbery(t) { // stabs
      duck(1.5);
      [0, 0.18, 0.36].forEach((d, i) => [57, 60, 64].forEach((n) => tone(t + d, mtof(n + (i === 2 ? 1 : 0)), 0.08, { gain: 0.06, dest: fxBus, cutoff: 2500, detune: [-10, 10], rev: 0.3 })));
      kick(t, 1);
    },
    car(t) { // engine rev and whoosh
      duck(1.5, 0.5);
      tone(t, 55, 1.1, { gain: 0.12, glideTo: 220, glide: 0.9, dest: fxBus, cutoff: 900, q: 4, release: 0.3 });
      noiseHit(t + 0.6, 0.8, { type: 'bandpass', freq: 600, sweepTo: 4000, gain: 0.08, dest: fxBus });
    },
    location(t) { // airy swoosh and a chime
      noiseHit(t, 0.9, { type: 'bandpass', freq: 300, sweepTo: 3000, q: 1, gain: 0.05, dest: fxBus, attack: 0.4 });
      bell(t + 0.5, 81, 0.05);
      bell(t + 0.65, 88, 0.04);
    },
    deal(t) { // ka-ching
      noiseHit(t, 0.08, { freq: 3000, gain: 0.15, dest: fxBus });
      bell(t + 0.08, 93, 0.08);
      bell(t + 0.16, 98, 0.08);
    },
    style(t) { // sparkle glissando
      for (let i = 0; i < 10; i++) bell(t + i * 0.04, 84 + i * 2, 0.035);
    },
    gift(t) { bell(t, 76, 0.06); bell(t + 0.2, 81, 0.06); bell(t + 0.4, 85, 0.07); },
    party(t) { // fireworks pops
      for (let i = 0; i < 5; i++) noiseHit(t + 0.4 + i * 0.45, 0.6, { type: 'lowpass', freq: 2500, gain: 0.12, dest: fxBus, rev: 0.6 });
    },
    door(t) { // heartbeat, then a swelling dissonance resolving into her chord
      duck(6, 0.1);
      for (let i = 0; i < 4; i++) { kick(t + i * 0.8, 0.8); kick(t + i * 0.8 + 0.22, 0.5); }
      [57, 58, 64].forEach((n) => tone(t + 0.5, mtof(n), 2.5, { gain: 0.05, attack: 2, release: 0.4, dest: fxBus, cutoff: 1500, detune: [-10, 10], rev: 0.6 }));
      [57, 64, 69, 72, 76].forEach((n) => tone(t + 3.5, mtof(n), 2, { gain: 0.05, attack: 0.3, release: 1.6, dest: fxBus, cutoff: 3500, detune: [-12, 12], rev: 0.8 }));
    },
    ending(t) { // big, warm final chord
      duck(5, 0.2);
      [48, 55, 60, 64, 67, 72].forEach((n) => tone(t, mtof(n), 3, { gain: 0.06, attack: 0.4, release: 2.5, dest: fxBus, cutoff: 3000, detune: [-12, 0, 12], rev: 0.8 }));
      noiseHit(t, 3, { freq: 4000, gain: 0.08, dest: fxBus, rev: 0.6 });
    },
    drive(t) { // ignition, then the radio tuning in
      duck(1.2, 0.5);
      tone(t, 50, 0.7, { gain: 0.1, glideTo: 150, glide: 0.6, dest: fxBus, cutoff: 700, q: 4, release: 0.2 });
      noiseHit(t + 0.5, 0.35, { type: 'bandpass', freq: 2500, q: 3, gain: 0.05, dest: fxBus });
      tone(t + 0.55, 1200, 0.25, { type: 'sine', gain: 0.02, glideTo: 600, dest: fxBus });
    },
    chase(t) { // siren whoop and alarm hits
      duck(2, 0.4);
      tone(t, 500, 0.6, { type: 'square', gain: 0.05, glideTo: 1100, glide: 0.6, dest: fxBus, cutoff: 2600, rev: 0.3 });
      tone(t + 0.6, 1100, 0.5, { type: 'square', gain: 0.05, glideTo: 500, glide: 0.5, dest: fxBus, cutoff: 2600, rev: 0.3 });
      [0, 0.15, 0.3].forEach((d) => { kick(t + 1.2 + d, 1); [45, 52, 57].forEach((n) => tone(t + 1.2 + d, mtof(n), 0.08, { gain: 0.06, dest: fxBus, cutoff: 2000, detune: [-10, 10] })); });
    },
    escape(t) { // relief: a rising major arpeggio
      duck(1.8, 0.5);
      [57, 61, 64, 69, 73].forEach((n, i) => tone(t + i * 0.09, mtof(n + 12), 0.15, { gain: 0.06, dest: fxBus, cutoff: 3500, detune: [-8, 8], rev: 0.5, del: 0.3 }));
      noiseHit(t, 0.8, { type: 'bandpass', freq: 3000, sweepTo: 300, gain: 0.05, dest: fxBus });
    },
    heist(t) { // pencil-on-blueprint plucks over a low drone
      duck(4, 0.3);
      tone(t, mtof(33), 3.5, { gain: 0.1, attack: 0.5, release: 1, dest: fxBus, cutoff: 600, detune: [-6, 6] });
      [69, 72, 76, 72, 69, 67, 69, 76].forEach((n, i) => tone(t + 0.4 + i * 0.25, mtof(n), 0.05, { type: 'triangle', gain: 0.07, dest: fxBus, release: 0.25, del: 0.4, rev: 0.3 }));
    },
    raid(t) { // brawl hits, then the job-done brass
      duck(2, 0.4);
      for (let i = 0; i < 5; i++) {
        noiseHit(t + i * 0.22, 0.12, { type: 'lowpass', freq: 1200, gain: 0.2, dest: fxBus });
        kick(t + i * 0.22, 0.6);
      }
      STINGS.mission(t + 1.4);
    },
    collect(t) { // full set: a long fanfare of bells
      duck(3, 0.3);
      [72, 76, 79, 84, 88, 91, 96].forEach((n, i) => bell(t + i * 0.09, n, 0.06));
      [60, 64, 67, 72].forEach((n) => tone(t + 0.7, mtof(n + 12), 1.4, { gain: 0.05, attack: 0.03, release: 1.2, dest: fxBus, cutoff: 4000, detune: [-10, 10], rev: 0.6 }));
    },
    tag(t) { // rattle and hiss of a spray can
      for (let i = 0; i < 4; i++) tone(t + i * 0.07, 2200, 0.02, { type: 'square', gain: 0.015, dest: fxBus, cutoff: 4000 });
      noiseHit(t + 0.35, 0.7, { freq: 6000, gain: 0.05, dest: fxBus });
    },
    intro(t) {
      [45, 57, 64, 69].forEach((n) => tone(t, mtof(n), 3, { gain: 0.05, attack: 1.5, release: 2, dest: fxBus, cutoff: 2000, detune: [-12, 0, 12], rev: 0.8 }));
    },
  };

  // ------------------------------------------------------------ API
  return {
    /** Call from a user gesture: browsers only allow audio after one. */
    unlock() { if (enabled) start(); },
    enabled() { return enabled; },
    toggle() {
      enabled = !enabled;
      try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch (_) { /* ignore */ }
      if (enabled) start();
      if (ctx) master.gain.setTargetAtTime(enabled ? 1 : 0, ctx.currentTime, 0.05);
      return enabled;
    },
    /** "mood|heat|notice" from the game. */
    set(spec) {
      const [mood, heat, notice] = String(spec).split('|');
      state.heat = +heat || 0;
      state.notice = +notice || 0;
      if (MOODS[mood] && mood !== state.mood) {
        state.mood = mood;
        if (mood !== cur) pending = mood;
      }
      if (!timer) { cur = state.mood; pending = null; lead = motif(cur, MOODS[cur]); }
    },
    /** A cutscene kind started. */
    sting(kind) {
      if (!ctx || !enabled || !STINGS[kind]) return;
      STINGS[kind](ctx.currentTime + 0.02);
    },
    /** Engine fx bits: 1 notice up, 2 moved, 4 ending, 8 love, 16 heat up,
     *  32 phone message, 64 collectible found, 128 radio. */
    fx(bits) {
      if (!ctx || !enabled || !bits) return;
      const t = ctx.currentTime + 0.01;
      if (bits & 1) [88, 92, 95, 100].forEach((n, i) => bell(t + i * 0.06, n, 0.04));
      if (bits & 8) { bell(t, 81, 0.05); bell(t + 0.15, 85, 0.05); bell(t + 0.3, 88, 0.05); }
      if (bits & 16) {
        tone(t, 80, 0.3, { type: 'sine', gain: 0.25, glideTo: 40, dest: fxBus });
        tone(t, 760, 0.15, { type: 'square', gain: 0.03, glideTo: 980, dest: fxBus, cutoff: 2500 });
      }
      if (bits & 32) { // phone buzz, then a text chime
        for (let i = 0; i < 2; i++) tone(t + i * 0.18, 140, 0.1, { type: 'square', gain: 0.03, dest: fxBus, cutoff: 400 });
        bell(t + 0.4, 88, 0.045); bell(t + 0.52, 93, 0.045);
      }
      if (bits & 64) [84, 88, 91, 96].forEach((n, i) => bell(t + i * 0.05, n, 0.05)); // found a collectible
      if (bits & 128) noiseHit(t, 0.4, { type: 'bandpass', freq: 2200, sweepTo: 900, q: 2, gain: 0.04, dest: fxBus }); // radio static
      if (bits & 2) noiseHit(t, 0.25, { type: 'bandpass', freq: 500, sweepTo: 1500, gain: 0.025, dest: fxBus, attack: 0.08 });
    },
    /** A soft key blip. */
    key() {
      if (!ctx || !enabled) return;
      tone(ctx.currentTime, 1800 + Math.random() * 600, 0.005, { type: 'square', gain: 0.012, release: 0.02, dest: fxBus, cutoff: 5000 });
    },
  };
})();
