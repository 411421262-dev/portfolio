// Synthesised audio: engine, tires, wind, gravel, impacts, horn and UI blips (Web Audio, no samples).
import { clamp } from './noise.js';
import { SURF } from './roads.js';

const CYL = { kaze: 4, vesper: 4, titan: 8, atlas: 6, ridge: 5, falco: 6, strada: 12, lumina: 0 };

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.volume = 0.7;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);

    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = () => {
      const s = ctx.createBufferSource();
      s.buffer = this.noiseBuf;
      s.loop = true;
      s.start();
      return s;
    };

    // Engine: three detuned oscillators → soft clip → low-pass
    this.osc = [ctx.createOscillator(), ctx.createOscillator(), ctx.createOscillator()];
    this.osc[0].type = 'sawtooth';
    this.osc[1].type = 'square';
    this.osc[2].type = 'sawtooth';
    this.oscGain = [0.5, 0.32, 0.12].map((v) => { const g = ctx.createGain(); g.gain.value = v; return g; });
    const mix = ctx.createGain();
    this.osc.forEach((o, i) => { o.connect(this.oscGain[i]).connect(mix); o.start(); });
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * 2.2); }
    shaper.curve = curve;
    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.Q.value = 2.2;
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;
    mix.connect(shaper).connect(this.engFilter).connect(this.engGain).connect(this.master);
    // intake / exhaust noise
    this.intake = ctx.createBiquadFilter();
    this.intake.type = 'bandpass';
    this.intake.Q.value = 1.2;
    this.intakeGain = ctx.createGain();
    this.intakeGain.gain.value = 0;
    noise().connect(this.intake).connect(this.intakeGain).connect(this.master);

    // tire squeal
    const tf = ctx.createBiquadFilter();
    tf.type = 'bandpass';
    tf.frequency.value = 1150;
    tf.Q.value = 6;
    this.tireLfo = ctx.createOscillator();
    this.tireLfo.frequency.value = 9;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 140;
    this.tireLfo.connect(lfoGain).connect(tf.frequency);
    this.tireLfo.start();
    this.tireGain = ctx.createGain();
    this.tireGain.gain.value = 0;
    noise().connect(tf).connect(this.tireGain).connect(this.master);

    // gravel / grass rumble
    const gf = ctx.createBiquadFilter();
    gf.type = 'lowpass';
    gf.frequency.value = 520;
    this.gravelGain = ctx.createGain();
    this.gravelGain.gain.value = 0;
    noise().connect(gf).connect(this.gravelGain).connect(this.master);

    // wind
    const wf = ctx.createBiquadFilter();
    wf.type = 'bandpass';
    wf.frequency.value = 700;
    wf.Q.value = 0.5;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    noise().connect(wf).connect(this.windGain).connect(this.master);

    // horn
    this.hornOsc = [ctx.createOscillator(), ctx.createOscillator()];
    this.hornGain = ctx.createGain();
    this.hornGain.gain.value = 0;
    this.hornOsc[0].frequency.value = 415;
    this.hornOsc[1].frequency.value = 523;
    this.hornOsc.forEach((o) => { o.type = 'square'; o.connect(this.hornGain); o.start(); });
    const hf = ctx.createBiquadFilter();
    hf.type = 'lowpass';
    hf.frequency.value = 1800;
    this.hornGain.connect(hf).connect(this.master);

    this.rain = ctx.createGain();
    this.rain.gain.value = 0;
    const rf = ctx.createBiquadFilter();
    rf.type = 'highpass';
    rf.frequency.value = 1800;
    noise().connect(rf).connect(this.rain).connect(this.master);

    this.lastThrottle = 0;
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

  update(car, opts = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const s = car.spec;
    const cyl = CYL[s.id] ?? 6;
    const rpm = Math.max(car.rpm, s.idle || 0);
    const thr = opts.silent ? 0 : car.throttle;
    const rn = clamp(rpm / s.redline, 0, 1.05);
    let f;
    if (s.ev) {
      f = 90 + rn * 1300;
      this.osc[0].type = 'sine'; this.osc[1].type = 'triangle'; this.osc[2].type = 'sine';
      this.osc[0].frequency.setTargetAtTime(f, t, 0.03);
      this.osc[1].frequency.setTargetAtTime(f * 1.5, t, 0.03);
      this.osc[2].frequency.setTargetAtTime(f * 3.02, t, 0.03);
      this.engFilter.frequency.setTargetAtTime(2500 + thr * 3000, t, 0.05);
      this.engGain.gain.setTargetAtTime(opts.silent ? 0 : 0.03 + thr * 0.06 + rn * 0.05, t, 0.05);
      this.intakeGain.gain.setTargetAtTime(0, t, 0.1);
    } else {
      f = (rpm / 60) * (cyl / 2);
      if (this.osc[0].type !== 'sawtooth') { this.osc[0].type = 'sawtooth'; this.osc[1].type = 'square'; this.osc[2].type = 'sawtooth'; }
      this.osc[0].frequency.setTargetAtTime(f, t, 0.015);
      this.osc[1].frequency.setTargetAtTime(f * 0.5, t, 0.015);
      this.osc[2].frequency.setTargetAtTime(f * 2.01, t, 0.015);
      const cutoff = 280 + thr * 2400 + rn * 1600 + cyl * 60;
      this.engFilter.frequency.setTargetAtTime(cutoff, t, 0.03);
      const gain = opts.silent ? 0 : 0.1 + thr * 0.16 + rn * 0.1;
      this.engGain.gain.setTargetAtTime(car.limiter ? gain * 0.6 : gain, t, 0.02);
      this.intake.frequency.setTargetAtTime(f * 2, t, 0.03);
      this.intakeGain.gain.setTargetAtTime(opts.silent ? 0 : thr * 0.05 * rn, t, 0.05);
      if (this.lastThrottle > 0.7 && thr < 0.1 && rn > 0.6 && Math.random() < 0.7) this.pop();
    }
    this.lastThrottle = thr;

    let slip = 0, rough = 0;
    for (const w of car.wheels) {
      if (!w.contact) continue;
      if (w.surface === SURF.ASPHALT) slip = Math.max(slip, w.slip);
      else rough += 0.25;
    }
    const sp = car.speed;
    this.tireGain.gain.setTargetAtTime(opts.silent ? 0 : clamp(slip - 0.15, 0, 1) * 0.28, t, 0.05);
    this.gravelGain.gain.setTargetAtTime(opts.silent ? 0 : rough * clamp(sp / 25, 0, 1) * 0.35, t, 0.08);
    this.windGain.gain.setTargetAtTime(opts.silent ? 0 : clamp((sp / 90) ** 2, 0, 1) * 0.3, t, 0.1);
    this.rain.gain.setTargetAtTime((opts.rain || 0) * 0.08, t, 0.3);
  }

  horn(on) {
    if (!this.ctx) return;
    this.hornGain.gain.setTargetAtTime(on ? 0.12 : 0, this.ctx.currentTime, 0.01);
  }

  burst(gain, freq, dur, type = 'lowpass') {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  impact(strength) {
    this.burst(clamp(strength / 15, 0.1, 1) * 0.9, 380 + strength * 20, 0.35 + strength * 0.02);
  }

  smash() { this.burst(0.35, 1400, 0.18, 'bandpass'); }

  pop() { this.burst(0.25, 700, 0.07, 'bandpass'); }

  ping(freq = 880, dur = 0.12, type = 'sine', gain = 0.15) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  chime() { this.ping(880, 0.15); setTimeout(() => this.ping(1320, 0.22), 90); }
  countdown(go) { this.ping(go ? 1046 : 523, go ? 0.5 : 0.25, 'square', 0.12); }
}
