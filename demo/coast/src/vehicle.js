// Raycast-vehicle physics: rigid body + 4 suspended wheels, Pacejka-style tires, engine and gearbox.
import * as THREE from 'three';
import { carDims, torqueFactor } from './cars.js';
import { SURF } from './roads.js';
import { Colliders } from './colliders.js';
import { clamp, lerp } from './noise.js';

const G = 9.81;
// grip multiplier per surface [asphalt, dirt, grass, sand, snow, water] for each tire type
const SURFACE_GRIP = {
  road: [1.0, 0.7, 0.64, 0.58, 0.46, 0.35],
  rally: [0.96, 0.92, 0.8, 0.76, 0.66, 0.4],
  offroad: [0.9, 0.95, 0.88, 0.86, 0.76, 0.45],
};
const ROLL_DRAG = [6, 16, 24, 48, 22, 220];

const _m = new THREE.Matrix4();
const _right = new THREE.Vector3(), _up = new THREE.Vector3(), _back = new THREE.Vector3(), _fwd = new THREE.Vector3();
const _F = new THREE.Vector3(), _T = new THREE.Vector3();
const _mount = new THREE.Vector3(), _cp = new THREE.Vector3(), _r = new THREE.Vector3(), _vc = new THREE.Vector3();
const _n = new THREE.Vector3(), _wf = new THREE.Vector3(), _ws = new THREE.Vector3(), _tf = new THREE.Vector3(), _tmp = new THREE.Vector3();
const _hit = { nx: 0, nz: 0, depth: 0 };

export class Vehicle {
  constructor(spec, ground) {
    this.ground = ground;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.quat = new THREE.Quaternion();
    this.angVel = new THREE.Vector3();
    this.fwd = new THREE.Vector3(0, 0, -1);
    this.up = new THREE.Vector3(0, 1, 0);
    this.right = new THREE.Vector3(1, 0, 0);
    this.gs = { h: 0, surface: 0, road: null, ramp: null };
    this.setSpec(spec);
  }

  setSpec(spec) {
    this.spec = spec;
    this.dims = carDims(spec);
    const d = this.dims, m = spec.mass;
    this.mass = m;
    const L = d.L, W = d.W, H = 1.3;
    this.invI = new THREE.Vector3(12 / (m * (H * H + L * L)), 12 / (m * (W * W + L * L) * 1.35), 12 / (m * (W * W + H * H) * 1.6));
    this.k = d.k;
    this.c = 2 * spec.zeta * Math.sqrt(d.k * m / 4);
    this.maxLen = spec.rest + d.wheelR;
    const drive = spec.drive;
    const fs = drive === 'AWD' ? spec.frontSplit : drive === 'FWD' ? 1 : 0;
    this.wheels = [
      { lx: -d.track / 2, lz: -d.a, front: true, left: true },
      { lx: d.track / 2, lz: -d.a, front: true, left: false },
      { lx: -d.track / 2, lz: d.rearDist, front: false, left: true },
      { lx: d.track / 2, lz: d.rearDist, front: false, left: false },
    ].map((w) => ({
      ...w, share: (w.front ? fs : 1 - fs) / 2, comp: 0, prevComp: 0, contact: false, load: 0, len: this.maxLen,
      surface: 0, slip: 0, spinning: false, locked: false, angle: 0, omega: 0, vLong: 0, cp: new THREE.Vector3(), ramp: null, water: 0,
    }));
    this.gear = 1;
    this.rpm = spec.idle || 0;
    this.shiftTimer = 0;
    this.throttle = 0;
    this.brakeIn = 0;
    this.handbrake = 0;
    this.steerAngle = 0;
    this.revTimer = 0;
    this.speed = 0;
    this.vF = 0;
    this.slipAngle = 0;
    this.airTime = 0;
    this.grounded = false;
    this.wheelsOnGround = 0;
    this.impact = 0;
    this.bodyScrape = 0;
    this.limiter = false;
    this.inWater = 0;
  }

  reset(x, y, z, heading) {
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.angVel.set(0, 0, 0);
    this.quat.setFromAxisAngle(_tmp.set(0, 1, 0), heading);
    this.gear = 1;
    this.rpm = this.spec.idle;
    for (const w of this.wheels) { w.comp = w.prevComp = this.spec.sag; w.contact = false; }
    this.airTime = 0;
    this.updateBasis();
  }

  get heading() { return Math.atan2(-this.fwd.x, -this.fwd.z); }

  updateBasis() {
    _m.makeRotationFromQuaternion(this.quat);
    this.right.setFromMatrixColumn(_m, 0);
    this.up.setFromMatrixColumn(_m, 1);
    this.fwd.setFromMatrixColumn(_m, 2).negate();
  }

  shiftUp() {
    if (this.spec.ev) return;
    if (this.gear === -1) this.gear = 1;
    else if (this.gear < this.spec.gears.length) { this.gear++; this.shiftTimer = this.spec.shiftTime; }
  }

  shiftDown() {
    if (this.spec.ev) { if (Math.abs(this.vF) < 2) this.gear = this.gear === 1 ? -1 : 1; return; }
    if (this.gear > 1) { this.gear--; this.shiftTimer = this.spec.shiftTime * 0.7; } else if (this.gear === 1 && Math.abs(this.vF) < 2) this.gear = -1;
  }

  controls(dt, inp, opts) {
    const s = this.spec;
    const fw = inp.throttle, bk = inp.brake;
    if (opts.manual) {
      this.throttle = fw;
      this.brakeIn = bk;
    } else if (this.gear === -1) {
      this.throttle = bk;
      this.brakeIn = fw;
      if (fw > 0.1 && this.vF > -1.2) this.gear = 1;
    } else {
      this.throttle = fw;
      this.brakeIn = bk;
      if (bk > 0.1 && fw < 0.1 && this.vF < 0.8) this.revTimer += dt; else this.revTimer = 0;
      if (this.revTimer > 0.3) { this.gear = -1; this.revTimer = 0; }
    }
    this.handbrake = inp.handbrake;
    // Drift window: a handbrake flick (or holding a slide on throttle) relaxes TCS/STM so drifts can be sustained.
    if (this.handbrake > 0.1 && this.speed > 8) this.driftTimer = 1.6;
    else if (this.driftTimer > 0 && Math.abs(this.slipAngle) > 0.18 && this.throttle > 0.4) this.driftTimer = Math.max(this.driftTimer, 0.6);
    this.driftTimer = Math.max(0, (this.driftTimer || 0) - dt);
    // Steering limited to roughly what the front tires can use at this speed,
    // with extra lock allowed for counter-steer while sliding.
    const v2 = Math.max(this.vF * this.vF, 1);
    let lim = Math.min(s.steer, (this.dims.wb * s.grip * 9.81 * 1.1) / v2 + 0.07);
    if (this.handbrake > 0.1) lim = Math.max(lim, Math.min(s.steer, 0.32));
    if (Math.sign(inp.steer) === Math.sign(this.slipAngle) && Math.abs(this.slipAngle) > 0.08) lim = Math.max(lim, Math.min(s.steer, Math.abs(this.slipAngle) + 0.12));
    const target = inp.steer * lim;
    const rate = 2.6;
    this.steerAngle += clamp(target - this.steerAngle, -rate * dt, rate * dt);
  }

  // Longitudinal drive force (N) at the driven wheels, plus engine/gearbox state.
  drive(dt, opts, drivenSpeed) {
    const s = this.spec, R = this.dims.wheelR;
    const thr = this.throttle;
    if (s.ev) {
      const dir = this.gear === -1 ? -1 : 1;
      this.rpm = Math.abs(drivenSpeed) / R * s.final * 9.549;
      let T = thr * s.torque * torqueFactor(s, Math.max(this.rpm, 300));
      this.limiter = this.rpm > s.redline;
      if (this.limiter) T = 0;
      if (thr < 0.05) T = -s.torque * 0.08 * clamp(Math.abs(drivenSpeed) / 5, 0, 1) * Math.sign(drivenSpeed) * dir;
      return (T * s.final * 0.92 / R) * dir;
    }
    const n = s.gears.length;
    const ratio = (this.gear === -1 ? 3.2 : s.gears[this.gear - 1]) * s.final;
    const wheelRpm = Math.abs(drivenSpeed) / R * ratio * 9.549;
    const launch = s.redline * 0.42;
    let target = wheelRpm;
    if ((this.gear === 1 || this.gear === -1) && wheelRpm < launch) target = Math.max(wheelRpm, s.idle + thr * (launch - s.idle));
    target = Math.max(target, s.idle);
    if (this.shiftTimer > 0) {
      this.shiftTimer -= dt;
      this.rpm = lerp(this.rpm, target, Math.min(1, dt * 18));
      return 0;
    }
    this.rpm = lerp(this.rpm, target, Math.min(1, dt * 14));
    this.limiter = this.rpm >= s.redline * 0.995;
    let T = thr * s.torque * torqueFactor(s, this.rpm);
    if (this.limiter) { T = 0; this.rpm = s.redline * (0.97 + Math.random() * 0.03); }
    if (thr < 0.05 && this.gear > 0) T = -s.torque * 0.16 * (this.rpm / s.redline) * clamp(Math.abs(drivenSpeed) / 3, 0, 1);
    if (!opts.manual && this.gear > 0) {
      if (this.gear < n && ((this.rpm > s.redline * 0.93 && thr > 0.3) || wheelRpm > s.redline * 1.02)) {
        this.gear++;
        this.shiftTimer = s.shiftTime;
        this.shifted = 1;
      } else if (this.gear > 1) {
        const lowerRpm = wheelRpm * (s.gears[this.gear - 2] / s.gears[this.gear - 1]);
        if (lowerRpm < s.redline * 0.8 && (this.rpm < s.redline * 0.48 || (this.brakeIn > 0.3 && lowerRpm < s.redline * 0.72))) {
          this.gear--;
          this.shiftTimer = s.shiftTime * 0.6;
          this.shifted = -1;
        }
      }
    }
    return ((T * ratio * 0.9) / R) * (this.gear === -1 ? -1 : 1);
  }

  step(dt, inp, opts) {
    const s = this.spec, d = this.dims, m = this.mass, ground = this.ground;
    this.updateBasis();
    const right = this.right, up = this.up, fwd = this.fwd;
    _back.copy(fwd).negate();
    this.vF = this.vel.dot(fwd);
    this.speed = this.vel.length();
    const vSide = this.vel.dot(right);
    this.slipAngle = this.speed > 3 ? Math.atan2(vSide, Math.abs(this.vF)) : 0;

    this.controls(dt, inp, opts);

    let drivenSpeed = 0, drivenCount = 0;
    for (const w of this.wheels) if (w.share > 0) { drivenSpeed += w.contact ? w.vLong : this.vF; drivenCount++; }
    drivenSpeed = drivenCount ? drivenSpeed / drivenCount : this.vF;
    let driveF = this.drive(dt, opts, drivenSpeed);
    const drifting = this.driftTimer > 0;
    if (opts.stm && !drifting && Math.abs(this.slipAngle) > 0.3 && this.speed > 8 && this.throttle > 0) driveF *= 0.55;
    if (opts.stm && drifting && Math.abs(this.slipAngle) > 0.45) driveF *= clamp(1.4 - Math.abs(this.slipAngle), 0.35, 1);

    _F.set(0, -G * m, 0);
    _T.set(0, 0, 0);
    const pos = this.pos;
    const gs = this.gs;

    // Pass 1: suspension raycasts against the heightfield
    let onGround = 0;
    for (const w of this.wheels) {
      _mount.set(w.lx, 0, w.lz).applyQuaternion(this.quat).add(pos);
      w.mx = _mount.x; w.my = _mount.y; w.mz = _mount.z;
      w.contact = false;
      w.len = this.maxLen;
      if (up.y < 0.2) continue;
      ground.sample(_mount.x, _mount.z, gs);
      let t = (_mount.y - gs.h) / up.y;
      ground.sample(_mount.x - up.x * t, _mount.z - up.z * t, gs);
      let gh = gs.h;
      if (gs.surface !== SURF.ASPHALT && !gs.ramp) {
        const bx = _mount.x - up.x * t, bz = _mount.z - up.z * t;
        gh += (Math.sin(bx * 1.7) * Math.sin(bz * 1.3) + Math.sin(bx * 0.6 + bz * 0.9) * 0.6) * (gs.surface === SURF.DIRT ? 0.035 : 0.022);
      }
      t = (_mount.y - gh) / up.y;
      if (t < this.maxLen && t > -d.wheelR) {
        w.contact = true;
        w.len = Math.max(t, s.rest * 0.15 + d.wheelR * 0.5);
        w.comp = this.maxLen - t;
        w.surface = gs.surface;
        w.road = gs.road;
        w.ramp = gs.ramp;
        w.cp.set(_mount.x - up.x * t, _mount.y - up.y * t, _mount.z - up.z * t);
        w.water = Math.max(0, -w.cp.y);
        onGround++;
      } else {
        w.comp = 0;
        w.water = 0;
      }
    }
    this.wheelsOnGround = onGround;
    this.grounded = onGround > 0;
    this.airTime = onGround ? 0 : this.airTime + dt;

    // Anti-roll bars
    for (let a = 0; a < 4; a += 2) {
      const L = this.wheels[a], R = this.wheels[a + 1];
      const diff = (L.contact ? L.comp : 0) - (R.contact ? R.comp : 0);
      L.ar = diff * s.antiRoll;
      R.ar = -diff * s.antiRoll;
    }

    // Pass 2: suspension + tire forces
    const quarter = m * 0.25;
    for (const w of this.wheels) {
      if (!w.contact) { w.prevComp = 0; w.load = 0; w.slip = 0; w.spinning = false; continue; }
      const compVel = clamp((w.comp - w.prevComp) / dt, -6, 6);
      w.prevComp = w.comp;
      let Fs = this.k * w.comp + this.c * compVel + w.ar;
      if (w.comp > s.rest) Fs += (w.comp - s.rest) * this.k * 8;
      Fs = Math.max(0, Fs);
      const load = Math.min(Fs, m * G * 1.6);
      w.load = load;
      _mount.set(w.mx, w.my, w.mz);
      _r.subVectors(_mount, pos);
      _tf.copy(up).multiplyScalar(Fs);
      _F.add(_tf);
      _T.add(_tmp.crossVectors(_r, _tf));

      ground.normal(w.cp.x, w.cp.z, _n, 0.5);
      const steer = w.front ? this.steerAngle : 0;
      _wf.copy(fwd).multiplyScalar(Math.cos(steer)).addScaledVector(right, Math.sin(steer));
      _wf.addScaledVector(_n, -_wf.dot(_n)).normalize();
      _ws.crossVectors(_wf, _n);
      _r.subVectors(w.cp, pos);
      _vc.crossVectors(this.angVel, _r).add(this.vel);
      const vLong = _vc.dot(_wf), vLat = _vc.dot(_ws);
      w.vLong = vLong;

      const mu = s.grip * SURFACE_GRIP[s.tire][w.surface] * opts.envGrip * (w.water > 0.05 ? 0.6 : 1) * (w.front ? 1 : 1.07);
      const maxF = mu * load * 1.2;
      let fx = 0;
      if (w.share > 0) fx += driveF * w.share;
      let brakeF = this.brakeIn * s.brake * (w.front ? 0.62 : 0.38);
      w.locked = false;
      if (this.handbrake > 0.1 && !w.front) { brakeF = Math.max(brakeF, s.brake * 0.55); w.locked = Math.abs(vLong) > 1; }
      if (brakeF > 0) fx -= Math.sign(vLong) * Math.min(brakeF, (quarter * Math.abs(vLong)) / dt);
      const roll = ROLL_DRAG[w.surface] * (s.tire !== 'road' && w.surface > 0 ? 0.6 : 1);
      fx -= vLong * roll;
      if (w.water > 0) fx -= vLong * Math.min(w.water, 1) * 260;

      // Pure lateral force (Pacejka-like), limited at low speed so it can't overshoot.
      const alpha = Math.atan2(vLat, Math.abs(vLong) + 0.6);
      const latMu = mu * (w.locked || (this.handbrake > 0.1 && !w.front) ? 0.42 : 1);
      const maxFy = latMu * load;
      let fy = -maxFy * Math.sin(1.4 * Math.atan(11 * alpha));
      const stopF = (quarter * Math.abs(vLat)) / dt;
      if (Math.abs(fy) > stopF) fy = Math.sign(fy) * stopF;

      // Longitudinal force within the friction ellipse.
      let spinning = false;
      const latUse = maxFy > 1 ? Math.min(0.97, Math.abs(fy) / maxFy) : 0;
      const longAvail = maxF * Math.sqrt(1 - latUse * latUse);
      const driving = w.share > 0 && this.throttle > 0.1 && Math.sign(fx) === Math.sign(driveF);
      if (opts.tcs && driving) {
        const cap = drifting ? maxF * 0.97 : Math.max(maxF * 0.25, longAvail * 0.92);
        if (Math.abs(fx) > cap) fx = Math.sign(fx) * cap;
      } else if (Math.abs(fx) > maxF) {
        spinning = driving;
        fx = Math.sign(fx) * maxF * (opts.abs && this.brakeIn > 0 ? 0.98 : 0.9);
      }
      w.spinning = spinning;
      const ratio = maxF > 1 ? fx / maxF : 0;
      const fyMax = maxFy * (spinning ? 0.45 : Math.sqrt(Math.max(0.1, 1 - ratio * ratio)));
      if (Math.abs(fy) > fyMax) fy = Math.sign(fy) * fyMax;
      w.slip = Math.max(Math.abs(alpha) > 0.12 ? (Math.abs(alpha) - 0.12) * 3 : 0, spinning ? 0.8 : 0, w.locked ? 0.7 : 0) * Math.min(1, this.speed / 6 + (spinning ? 0.7 : 0));
      w.slipLat = alpha;

      _tf.copy(_wf).multiplyScalar(fx).addScaledVector(_ws, fy);
      _F.add(_tf);
      _r.copy(w.cp).addScaledVector(up, d.cgH * 0.6).sub(pos);
      _T.add(_tmp.crossVectors(_r, _tf));

      // wheel spin for visuals
      const targetOmega = w.locked ? 0 : vLong / d.wheelR + (spinning ? Math.sign(driveF) * 25 : 0);
      w.omega = lerp(w.omega, targetOmega, Math.min(1, dt * 20));
    }
    for (const w of this.wheels) {
      if (!w.contact) {
        if (w.share > 0 && this.throttle > 0.1) w.omega += Math.sign(driveF || 1) * 40 * dt;
        w.omega *= 1 - dt * 0.6;
      }
      w.angle -= w.omega * dt;
    }

    // Aerodynamics
    const v = this.speed;
    _F.addScaledVector(this.vel, -0.5 * 1.2 * s.CdA * v);
    if (onGround) _F.addScaledVector(up, -s.down * this.vF * this.vF);
    else _F.addScaledVector(this.vel, -0.05);

    // Body contact with the ground (roll-overs, bottoming out)
    this.bodyScrape = 0;
    const hw = d.W * 0.46, hl = d.L * 0.46;
    const yLow = -d.cgH + d.clear + 0.05, yHigh = -d.cgH + 1.25;
    for (let i = 0; i < 8; i++) {
      _tmp.set(i & 1 ? hw : -hw, i & 2 ? yHigh : yLow, i & 4 ? hl : -hl).applyQuaternion(this.quat);
      const px = pos.x + _tmp.x, py = pos.y + _tmp.y, pz = pos.z + _tmp.z;
      const gh = ground.height(px, pz);
      const pen = gh - py;
      if (pen <= 0) continue;
      _vc.crossVectors(this.angVel, _tmp).add(this.vel);
      const vn = _vc.y;
      const Fn = Math.max(0, 160000 * pen - 9000 * vn);
      _vc.y = 0;
      const vt = _vc.length();
      const ft = vt > 1e-3 ? Math.min(0.55 * Fn, (m / 8) * vt / dt) / vt : 0;
      _tf.set(-_vc.x * ft, Fn, -_vc.z * ft);
      _F.add(_tf);
      _T.add(_n.crossVectors(_tmp, _tf));
      this.bodyScrape = Math.max(this.bodyScrape, vt);
    }

    // Stability management: damp excess yaw when sliding hard
    if (opts.stm && !drifting && onGround >= 3 && this.speed > 6) {
      // yaw rate the driver asks for, capped by what the tires can deliver (positive = left)
      const yawRate = this.angVel.dot(up);
      const rMax = (s.grip * G * 1.05) / Math.max(this.speed, 1);
      const desired = clamp((-this.vF * Math.tan(this.steerAngle)) / d.wb, -rMax, rMax);
      const err = yawRate - desired;
      if (Math.abs(yawRate) > Math.abs(desired) && Math.sign(err) === Math.sign(yawRate) && Math.abs(this.slipAngle) > 0.06) {
        _T.addScaledVector(up, -err * (1 / this.invI.y) * 6 * Math.min(1, (Math.abs(this.slipAngle) - 0.06) * 8));
      }
    }

    // Drift assist: keep a held slide around 30 degrees instead of spinning out.
    if (opts.stm && drifting && onGround >= 2 && this.speed > 6) {
      const b = this.slipAngle, lim = 0.5;
      if (Math.abs(b) > lim) _T.addScaledVector(up, -(b - Math.sign(b) * lim) * (1 / this.invI.y) * 14);
      const yawRate = this.angVel.dot(up);
      if (Math.abs(b) > lim * 0.8 && Math.sign(yawRate) === Math.sign(b)) _T.addScaledVector(up, -yawRate * (1 / this.invI.y) * 2.5);
    }

    // Integrate
    this.vel.addScaledVector(_F, dt / m);
    pos.addScaledVector(this.vel, dt);
    const tx = _T.dot(right), ty = _T.dot(up), tz = _T.dot(_back);
    _tmp.set(0, 0, 0)
      .addScaledVector(right, tx * this.invI.x)
      .addScaledVector(up, ty * this.invI.y)
      .addScaledVector(_back, tz * this.invI.z);
    this.angVel.addScaledVector(_tmp, dt);
    if (!onGround) this.angVel.multiplyScalar(1 - dt * 0.4);
    const w = this.angVel, q = this.quat;
    const qx = q.x, qy = q.y, qz = q.z, qw = q.w, h = 0.5 * dt;
    q.x += h * (w.x * qw + w.y * qz - w.z * qy);
    q.y += h * (w.y * qw + w.z * qx - w.x * qz);
    q.z += h * (w.z * qw + w.x * qy - w.y * qx);
    q.w += h * (-w.x * qx - w.y * qy - w.z * qz);
    q.normalize();

    // Safety: never fall through the world
    const gh = ground.height(pos.x, pos.z);
    if (pos.y < gh - 1.5) { pos.y = gh + 0.5; if (this.vel.y < 0) this.vel.y = 0; }
    this.inWater = pos.y + 0.3 < 0 ? this.inWater + dt : 0;
    this.updateBasis();
  }

  // Collision against static colliders; returns the strongest impact speed.
  collideStatic(colliders) {
    let impact = 0;
    const d = this.dims;
    const r = d.W * 0.5;
    const offs = [-(d.L / 2 - r), 0, d.L / 2 - r];
    for (const o of offs) {
      const cx = this.pos.x + this.fwd.x * o, cz = this.pos.z + this.fwd.z * o;
      colliders.query(cx, cz, r + 2, (c) => {
        if (Colliders.circleHit(c, cx, cz, r, _hit)) impact = Math.max(impact, this.resolve(_hit.nx, _hit.nz, _hit.depth, cx - _hit.nx * r, cz - _hit.nz * r, 0, 0, 0.2));
      });
    }
    return impact;
  }

  // Collision with a moving circle (AI car). Returns impact speed.
  collideMoving(cx, cz, cr, vx, vz) {
    let impact = 0;
    const d = this.dims, r = d.W * 0.5;
    const offs = [-(d.L / 2 - r), 0, d.L / 2 - r];
    for (const o of offs) {
      const px = this.pos.x + this.fwd.x * o, pz = this.pos.z + this.fwd.z * o;
      const dx = px - cx, dz = pz - cz, dist = Math.hypot(dx, dz);
      if (dist >= r + cr || dist < 1e-4) continue;
      const nx = dx / dist, nz = dz / dist;
      impact = Math.max(impact, this.resolve(nx, nz, (r + cr - dist) * 0.7, px - nx * r, pz - nz * r, vx, vz, 0.3));
    }
    return impact;
  }

  resolve(nx, nz, depth, hx, hz, ovx, ovz, e) {
    this.pos.x += nx * depth;
    this.pos.z += nz * depth;
    const rx = hx - this.pos.x, rz = hz - this.pos.z;
    const w = this.angVel;
    const vpx = this.vel.x + w.y * rz - ovx;
    const vpz = this.vel.z - w.y * rx - ovz;
    const vn = vpx * nx + vpz * nz;
    if (vn >= 0) return 0;
    const rn = rz * nx - rx * nz;
    const iy = this.invI.y;
    const invMass = 1 / this.mass + rn * rn * iy;
    const j = (-(1 + e) * vn) / invMass;
    this.vel.x += (j * nx) / this.mass;
    this.vel.z += (j * nz) / this.mass;
    w.y += rn * j * iy;
    const tx = -nz, tz = nx;
    const vt = vpx * tx + vpz * tz;
    const jt = clamp(-vt / invMass, -0.35 * j, 0.35 * j);
    this.vel.x += (jt * tx) / this.mass;
    this.vel.z += (jt * tz) / this.mass;
    return -vn;
  }

  // Collision circles used for smashables and AI cars.
  circles(out) {
    const d = this.dims, r = d.W * 0.5;
    const offs = [-(d.L / 2 - r), 0, d.L / 2 - r];
    for (let i = 0; i < 3; i++) {
      out[i] = out[i] || {};
      out[i].x = this.pos.x + this.fwd.x * offs[i];
      out[i].z = this.pos.z + this.fwd.z * offs[i];
      out[i].y = this.pos.y;
      out[i].r = r;
    }
    return out;
  }
}
