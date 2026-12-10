// Procedural WebAudio sound effects (no audio files).
const SHOT = {
  ar:      { crack: 0.65, lp: 1500, dec: 0.17, thump: 0.6, tail: 0.32, f0: 130 },
  smg:     { crack: 0.55, lp: 1900, dec: 0.11, thump: 0.35, tail: 0.22, f0: 160 },
  pistol:  { crack: 0.5, lp: 1700, dec: 0.12, thump: 0.3, tail: 0.2, f0: 150 },
  shotgun: { crack: 0.75, lp: 900, dec: 0.32, thump: 1.0, tail: 0.5, f0: 90 },
  sniper:  { crack: 1.0, lp: 1100, dec: 0.38, thump: 1.1, tail: 0.75, f0: 80 },
  dmr:     { crack: 0.85, lp: 1200, dec: 0.28, thump: 0.9, tail: 0.6, f0: 95 },
  lmg:     { crack: 0.65, lp: 1250, dec: 0.2, thump: 0.75, tail: 0.35, f0: 110 },
  apc:     { crack: 0.9, lp: 800, dec: 0.25, thump: 1.2, tail: 0.6, f0: 70 },
  heli:    { crack: 0.6, lp: 1000, dec: 0.12, thump: 0.6, tail: 0.3, f0: 100 },
};

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.volume = 0.8;
    this.listener = { x: 0, y: 0, z: 0, rx: 1, rz: 0 };
    this.loops = {};
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.knee.value = 10; this.comp.ratio.value = 6;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.comp);
    this.comp.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    this.amb = ctx.createGain(); this.amb.gain.value = 0.5; this.amb.connect(this.master);
    // noise buffers
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    this.startAmbient();
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }

  setListener(pos, yaw) {
    const L = this.listener;
    L.x = pos.x; L.y = pos.y; L.z = pos.z;
    L.rx = Math.cos(yaw); L.rz = -Math.sin(yaw);
  }

  // distance attenuation + pan -> returns [gainNode, distance] chain endpoint
  _spatial(pos, ref = 12, maxD = 900) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    let d = 0;
    if (pos) {
      const L = this.listener;
      const dx = pos.x - L.x, dy = pos.y - L.y, dz = pos.z - L.z;
      d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const vol = d < ref ? 1 : ref / (ref + (d - ref) * 1.1);
      g.gain.value = d > maxD ? 0 : vol;
      if (p && d > 0.5) p.pan.value = Math.max(-0.85, Math.min(0.85, (dx * L.rx + dz * L.rz) / d));
    }
    if (p) { g.connect(p); p.connect(this.sfx); } else g.connect(this.sfx);
    return [g, d];
  }

  _noise(dest, t, dur, type, freq, q, gain, attack = 0.002, buf = null) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf || this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; if (q) f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t, Math.random() * 1.5, dur + 0.05);
    return f;
  }

  _tone(dest, t, dur, type, f0, f1, gain) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
  }

  shot(kind, pos = null, suppressed = false, vol = 1) {
    if (!this.ctx) return;
    const p = SHOT[kind] || SHOT.ar;
    const [g, d] = this._spatial(pos, 14);
    if (g.gain.value < 0.003) return;
    g.gain.value *= vol;
    const t = this.ctx.currentTime + Math.min(0.5, d / 340) * 0.5;
    const far = Math.min(1, d / 250);
    if (suppressed) {
      this._noise(g, t, 0.07, 'lowpass', 1100, 0.7, 0.35);
      this._noise(g, t, 0.03, 'highpass', 3000, 0.5, 0.15);
      this._tone(g, t, 0.06, 'sine', 160, 60, 0.15);
      return;
    }
    this._noise(g, t, 0.05 + p.dec * 0.25, 'highpass', 1800 - far * 1200, 0.6, p.crack * (1 - far * 0.85));
    this._noise(g, t, p.dec, 'lowpass', p.lp * (1 - far * 0.6), 0.8, 0.9);
    this._tone(g, t, 0.12 + p.thump * 0.08, 'sine', p.f0 * 1.4, p.f0 * 0.35, p.thump * 0.8);
    this._noise(g, t + 0.02, p.dec * 3 + p.tail * 1.3, 'lowpass', 420, 0.5, p.tail * 0.35 * (0.6 + far), 0.03, this.brown);
  }

  explosion(pos, big = 1) {
    if (!this.ctx) return;
    const [g, d] = this._spatial(pos, 30, 2000);
    const t = this.ctx.currentTime + Math.min(1.2, d / 340);
    const far = Math.min(1, d / 400);
    this._noise(g, t, 0.25, 'highpass', 900, 0.5, 0.9 * (1 - far) * big);
    this._noise(g, t, 1.6 * big, 'lowpass', 700 - far * 400, 0.7, 1.0 * big, 0.005, this.brown);
    this._noise(g, t, 2.6 * big, 'lowpass', 200, 0.5, 0.8 * big, 0.02, this.brown);
    this._tone(g, t, 0.6, 'sine', 90, 25, 1.2 * big);
    // debris patter
    for (let i = 0; i < 6; i++) this._noise(g, t + 0.3 + Math.random() * 1.2, 0.05, 'bandpass', 2000 + Math.random() * 2000, 2, 0.08 * (1 - far));
  }

  impact(surface, pos) {
    if (!this.ctx) return;
    const [g] = this._spatial(pos, 4, 60);
    if (g.gain.value < 0.01) return;
    const t = this.ctx.currentTime;
    if (surface === 'metal') { this._tone(g, t, 0.18, 'triangle', 2400 + Math.random() * 1500, 1800, 0.12); this._noise(g, t, 0.05, 'highpass', 4000, 0.5, 0.15); }
    else if (surface === 'flesh') this._noise(g, t, 0.08, 'lowpass', 600, 1, 0.4);
    else if (surface === 'water') this._noise(g, t, 0.15, 'bandpass', 1400, 1, 0.2);
    else this._noise(g, t, 0.07, 'bandpass', surface === 'wood' ? 1200 : 2200, 1.2, 0.18);
  }

  whiz(pos) {
    if (!this.ctx) return;
    const [g] = this._spatial(pos, 2, 30);
    const t = this.ctx.currentTime;
    const f = this._noise(g, t, 0.16, 'bandpass', 3500, 6, 0.35, 0.01);
    f.frequency.setValueAtTime(5000, t); f.frequency.exponentialRampToValueAtTime(1800, t + 0.15);
  }

  hitmarker(kill = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._tone(this.sfx, t, 0.05, 'square', kill ? 1500 : 2200, kill ? 1300 : 2100, 0.06);
    if (kill) this._tone(this.sfx, t + 0.05, 0.08, 'square', 900, 850, 0.05);
  }

  ui(kind = 'click') {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (kind === 'click') this._tone(this.sfx, t, 0.04, 'square', 1200, 1100, 0.04);
    else if (kind === 'obj') { this._tone(this.sfx, t, 0.15, 'sine', 660, 660, 0.12); this._tone(this.sfx, t + 0.12, 0.25, 'sine', 990, 990, 0.12); }
    else if (kind === 'fail') this._tone(this.sfx, t, 0.4, 'sawtooth', 200, 90, 0.1);
  }

  radio() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._noise(this.sfx, t, 0.12, 'bandpass', 2500, 2, 0.08);
    this._tone(this.sfx, t + 0.02, 0.06, 'sine', 1400, 1400, 0.05);
  }

  mech(kind) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const S = this.sfx;
    switch (kind) {
      case 'magout': this._noise(S, t, 0.06, 'bandpass', 1500, 3, 0.25); this._tone(S, t, 0.05, 'triangle', 800, 500, 0.06); break;
      case 'magin': this._noise(S, t, 0.05, 'bandpass', 2200, 3, 0.35); this._tone(S, t + 0.01, 0.04, 'square', 400, 300, 0.05); break;
      case 'bolt': this._noise(S, t, 0.05, 'bandpass', 3000, 2, 0.3); this._noise(S, t + 0.09, 0.06, 'bandpass', 2000, 2, 0.35); break;
      case 'shell': this._noise(S, t, 0.05, 'bandpass', 1300, 2, 0.3); break;
      case 'dry': this._tone(S, t, 0.03, 'square', 2000, 1800, 0.05); break;
      case 'swap': this._noise(S, t, 0.12, 'bandpass', 900, 1, 0.12); break;
      case 'pin': this._tone(S, t, 0.06, 'triangle', 3200, 2900, 0.06); this._noise(S, t + 0.05, 0.04, 'highpass', 5000, 1, 0.06); break;
      case 'knife': { const f = this._noise(S, t, 0.15, 'bandpass', 1500, 3, 0.3, 0.02); f.frequency.exponentialRampToValueAtTime(5000, t + 0.12); break; }
      case 'beep': this._tone(S, t, 0.08, 'square', 1800, 1800, 0.05); break;
      case 'pickup': this._noise(S, t, 0.08, 'bandpass', 1200, 2, 0.2); this._tone(S, t + 0.03, 0.06, 'triangle', 600, 900, 0.06); break;
      case 'plant': this._tone(S, t, 0.06, 'square', 1000, 1000, 0.05); this._tone(S, t + 0.1, 0.06, 'square', 1300, 1300, 0.05); break;
      default: break;
    }
  }

  bounce(pos) {
    if (!this.ctx) return;
    const [g] = this._spatial(pos, 4, 50);
    this._tone(g, this.ctx.currentTime, 0.1, 'triangle', 1200, 700, 0.12);
  }

  footstep(surface, vol = 0.3, pos = null) {
    if (!this.ctx) return;
    const [g] = pos ? this._spatial(pos, 3, 40) : [this.sfx];
    const t = this.ctx.currentTime;
    const f = surface === 'metal' ? 1400 : surface === 'wood' ? 700 : surface === 'water' ? 1100 : 420 + Math.random() * 200;
    this._noise(g, t, surface === 'water' ? 0.2 : 0.09, 'bandpass', f, 1.1, vol);
  }

  hurt() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._noise(this.sfx, t, 0.15, 'lowpass', 300, 1, 0.5);
    this._tone(this.sfx, t, 0.15, 'sine', 120, 50, 0.4);
  }

  heartbeat(rate) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._tone(this.sfx, t, 0.12, 'sine', 60, 40, 0.35 * rate);
    this._tone(this.sfx, t + 0.18, 0.12, 'sine', 55, 38, 0.25 * rate);
  }

  thunder() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.4 + Math.random() * 1.2;
    this._noise(this.amb, t, 3.5, 'lowpass', 300, 0.5, 0.9, 0.05, this.brown);
    this._noise(this.amb, t, 1.2, 'lowpass', 900, 0.5, 0.3, 0.01, this.brown);
  }

  // ---- loops ----
  _loop(name, build) {
    if (!this.ctx) return null;
    if (!this.loops[name]) this.loops[name] = build();
    return this.loops[name];
  }

  startAmbient() {
    const ctx = this.ctx;
    const wind = ctx.createBufferSource(); wind.buffer = this.brown; wind.loop = true;
    const wf = ctx.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 500;
    const wg = ctx.createGain(); wg.gain.value = 0.18;
    wind.connect(wf); wf.connect(wg); wg.connect(this.amb); wind.start();
    this.windGain = wg; this.windFilter = wf;
    const rain = ctx.createBufferSource(); rain.buffer = this.noise; rain.loop = true;
    const rf = ctx.createBiquadFilter(); rf.type = 'highpass'; rf.frequency.value = 1200;
    const rg = ctx.createGain(); rg.gain.value = 0;
    rain.connect(rf); rf.connect(rg); rg.connect(this.amb); rain.start();
    this.rainGain = rg;
    this.critterTimer = 0;
  }

  updateAmbient(dt, night, rain, indoor = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime((0.12 + rain * 0.2) * (indoor ? 0.4 : 1), t, 0.5);
    this.windFilter.frequency.setTargetAtTime(350 + Math.sin(t * 0.3) * 150 + rain * 300, t, 0.5);
    this.rainGain.gain.setTargetAtTime(rain * 0.12, t, 0.5);
    this.critterTimer -= dt;
    if (this.critterTimer < 0 && rain < 0.3) {
      this.critterTimer = night > 0.5 ? 0.25 + Math.random() * 0.4 : 1.5 + Math.random() * 5;
      if (night > 0.5) {
        const f = 4200 + Math.random() * 500;
        for (let i = 0; i < 3; i++) this._tone(this.amb, t + i * 0.05, 0.03, 'sine', f, f, 0.012);
      } else {
        const f = 2500 + Math.random() * 2000;
        const n = 2 + Math.floor(Math.random() * 4);
        for (let i = 0; i < n; i++) this._tone(this.amb, t + i * 0.11, 0.08, 'sine', f * (1 + Math.random() * 0.2), f * 0.8, 0.02);
      }
    }
  }

  // Continuous rotor / engine sounds, updated every frame.
  setRotor(id, pos, on) {
    if (!this.ctx) return;
    let l = this.loops[id];
    if (!l && on) {
      const ctx = this.ctx;
      const src = ctx.createBufferSource(); src.buffer = this.brown; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
      const am = ctx.createGain(); am.gain.value = 0.5;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 17;
      const lg = ctx.createGain(); lg.gain.value = 0.5;
      lfo.connect(lg); lg.connect(am.gain); lfo.start();
      const [g] = this._spatial(null);
      src.connect(f); f.connect(am); am.connect(g); src.start();
      l = this.loops[id] = { src, g, lfo, panner: g };
    }
    if (!l) return;
    if (!on) { l.src.stop(); l.lfo.stop(); l.g.disconnect(); delete this.loops[id]; return; }
    const L = this.listener;
    const dx = pos.x - L.x, dy = pos.y - L.y, dz = pos.z - L.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    l.g.gain.setTargetAtTime(Math.min(1.6, 60 / (d + 20)), this.ctx.currentTime, 0.1);
  }

  setEngine(on, rpm = 0) {
    if (!this.ctx) return;
    let l = this.loops.engine;
    if (!l && on) {
      const ctx = this.ctx;
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 40;
      const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 20;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400;
      const g = ctx.createGain(); g.gain.value = 0.0;
      o.connect(f); o2.connect(f); f.connect(g); g.connect(this.sfx);
      o.start(); o2.start();
      l = this.loops.engine = { o, o2, f, g };
    }
    if (!l) return;
    const t = this.ctx.currentTime;
    if (!on) { l.g.gain.setTargetAtTime(0, t, 0.1); return; }
    l.o.frequency.setTargetAtTime(38 + rpm * 70, t, 0.05);
    l.o2.frequency.setTargetAtTime(19 + rpm * 35, t, 0.05);
    l.f.frequency.setTargetAtTime(300 + rpm * 600, t, 0.05);
    l.g.gain.setTargetAtTime(0.09 + rpm * 0.06, t, 0.05);
  }
}
