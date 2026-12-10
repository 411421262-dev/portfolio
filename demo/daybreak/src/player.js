// First-person player: movement, camera, health/regeneration, vehicle seat.
import * as THREE from 'three';
import { PLAY_HALF } from './layout.js';

const STAND_EYE = 1.64, CROUCH_EYE = 1.05;

export class Player {
  constructor(G) {
    this.G = G;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.pitchKick = 0;
    this.yawKick = 0;
    this.recoilRecover = 0;
    this.crouched = false;
    this.sprinting = false;
    this.onGround = true;
    this.eyeH = STAND_EYE;
    this.health = 100;
    this.maxHealth = 100;
    this.lastHit = -99;
    this.dead = false;
    this.bobPhase = 0;
    this.moveAmt = 0;
    this.landKick = 0;
    this.stepAcc = 0;
    this.inVehicle = null;
    this.camYawOff = 0;
    this.camPitchOff = 0.25;
    this.fallStartY = 0;
    this.heartT = 0;
    this.outOfBounds = 0;
    this.inWater = false;
    this.indoor = false;
    this.lockControls = false;
    this.seat = null;
  }

  spawn(x, z, yaw = 0, y = null) {
    this.pos.set(x, y ?? this.G.coll.groundAt(x, z, 500), z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw; this.pitch = 0;
    this.health = this.maxHealth;
    this.dead = false;
    this.crouched = false;
    this.inVehicle = null;
    this.seat = null;
  }

  chestPos(out) {
    if (this.inVehicle) return out.copy(this.inVehicle.pos).setY(this.inVehicle.pos.y + 1.5);
    return out.set(this.pos.x, this.pos.y + this.eyeH - 0.4, this.pos.z);
  }

  muzzleWorld(out) {
    const cam = this.G.camera;
    const a = this.G.weapons.ads;
    out.set(0.12 * (1 - a), -0.1 * (1 - a) - 0.04 * a, -0.7).applyQuaternion(cam.quaternion).add(cam.position);
    return out;
  }

  damage(amount, from, explosive = false) {
    const G = this.G;
    if (this.dead || G.cheatGod || amount <= 0) return;
    if (G.cinematic) return;
    this.health -= amount;
    this.lastHit = G.time;
    G.hud.damageFrom(from, amount);
    G.audio.hurt();
    G.shake(explosive ? 0.6 : 0.12);
    if (this.health <= 0) { this.health = 0; G.playerDied(); }
  }

  update(dt, input) {
    const G = this.G;
    if (this.dead) return;
    // regeneration
    if (G.time - this.lastHit > 3.8 && this.health < this.maxHealth) this.health = Math.min(this.maxHealth, this.health + 32 * dt);
    if (this.health < 40) {
      this.heartT -= dt;
      if (this.heartT <= 0) { this.heartT = 0.55 + this.health / 80; G.audio.heartbeat(1 - this.health / 40); }
    }
    // look
    const sens = G.settings.sens * 0.0022 * (1 - G.weapons.ads * (1 - (G.weapons.def?.adsFov ?? 60) / G.settings.fov) * 0.85);
    const inv = G.settings.invertY ? -1 : 1;
    if (!this.lockControls) {
      if (this.inVehicle) {
        this.camYawOff -= input.mouse.dx * 0.0025;
        this.camPitchOff = THREE.MathUtils.clamp(this.camPitchOff + input.mouse.dy * 0.0022 * inv, -0.2, 1.1);
      } else {
        this.yaw -= input.mouse.dx * sens;
        this.pitch -= input.mouse.dy * sens * inv;
      }
    }
    // recoil application
    const kp = this.pitchKick * Math.min(1, dt * 30), ky = this.yawKick * Math.min(1, dt * 30);
    this.pitch += kp; this.yaw += ky;
    this.pitchKick -= kp; this.yawKick -= ky;
    this.recoilRecover += kp * 0.55;
    if (!input.mouse.left) {
      const r = this.recoilRecover * Math.min(1, dt * 6);
      this.pitch -= r; this.recoilRecover -= r;
    }
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.5, 1.5);

    if (this.inVehicle) { this.updateVehicleSeat(dt); return; }

    // movement input
    let fx = 0, fz = 0;
    if (!this.lockControls) {
      if (input.down('KeyW')) fz -= 1;
      if (input.down('KeyS')) fz += 1;
      if (input.down('KeyA')) fx -= 1;
      if (input.down('KeyD')) fx += 1;
      if (input.pressed('KeyC') || input.pressed('ControlLeft')) this.crouched = !this.crouched;
    }
    const len = Math.hypot(fx, fz);
    if (len > 0) { fx /= len; fz /= len; }
    const wantSprint = !this.lockControls && input.down('ShiftLeft') && fz < 0 && !input.mouse.right && !(G.weapons.def?.scope && G.weapons.ads > 0.5);
    if (wantSprint && this.crouched) this.crouched = false;
    this.sprinting = wantSprint && len > 0 && this.onGround;
    const W = G.weapons;
    let speed = 4.7 * (W.def ? W.def.speed : 1);
    if (this.sprinting) speed = 7.3;
    else if (this.crouched) speed = 2.4;
    if (W.ads > 0.5) speed *= 0.6;
    if (this.inWater) speed *= 0.55;
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const wx = fx * c + fz * s, wz = -fx * s + fz * c;
    const accel = this.onGround ? 11 : 2.2;
    this.vel.x += (wx * speed - this.vel.x) * Math.min(1, dt * accel);
    this.vel.z += (wz * speed - this.vel.z) * Math.min(1, dt * accel);
    // jump
    if (!this.lockControls && input.pressed('Space') && this.onGround) {
      if (this.crouched) this.crouched = false;
      else { this.vel.y = 5.4; this.onGround = false; this.fallStartY = this.pos.y; }
    }
    this.vel.y -= 20 * dt;
    const prev = this.pos.clone();
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    const h = this.crouched ? 1.25 : 1.8;
    G.coll.resolve(this.pos, 0.36, h, 0.55);
    // deep water / map bounds
    const th = G.terrain.heightAt(this.pos.x, this.pos.z);
    if (th < -1.25) { this.pos.x = prev.x; this.pos.z = prev.z; G.hud.hint('水深過深，無法前進', 1.2); }
    const ob = Math.max(Math.abs(this.pos.x), Math.abs(this.pos.z));
    if (ob > PLAY_HALF) {
      const k = PLAY_HALF / ob;
      if (Math.abs(this.pos.x) > PLAY_HALF) this.pos.x = Math.sign(this.pos.x) * PLAY_HALF;
      if (Math.abs(this.pos.z) > PLAY_HALF) this.pos.z = Math.sign(this.pos.z) * PLAY_HALF;
      void k;
      G.hud.hint('已到達作戰區域邊界', 1.2);
    }
    this.inWater = th < -0.15;
    // vertical
    this.pos.y += this.vel.y * dt;
    const gy = G.coll.groundAt(this.pos.x, this.pos.z, Math.max(this.pos.y, prev.y), 0.55);
    if (this.vel.y > 0) {
      const ceil = G.coll.ceilingAt(this.pos.x, this.pos.z, prev.y + h, 0.3);
      if (this.pos.y + h > ceil) { this.pos.y = ceil - h; this.vel.y = 0; }
    }
    const wasGround = this.onGround;
    if (this.pos.y <= gy + 0.02 || (wasGround && this.vel.y <= 0 && this.pos.y - gy < 0.45)) {
      if (!wasGround) {
        const fall = this.fallStartY - gy;
        this.landKick = Math.min(1, -this.vel.y / 10);
        if (fall > 6) this.damage((fall - 6) * 12, null);
        G.audio.footstep(this.surface(), 0.4);
      }
      this.pos.y = gy;
      this.vel.y = 0;
      this.onGround = true;
    } else {
      if (wasGround) this.fallStartY = this.pos.y;
      this.onGround = false;
    }
    this.landKick = Math.max(0, this.landKick - dt * 4);
    // bob + footsteps
    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.moveAmt = Math.min(1, hs / 4.7);
    if (this.onGround && hs > 0.5) {
      this.bobPhase += dt * hs * 1.75;
      this.stepAcc += hs * dt;
      const stride = this.sprinting ? 2.4 : this.crouched ? 1.3 : 1.9;
      if (this.stepAcc > stride) { this.stepAcc = 0; G.audio.footstep(this.surface(), this.crouched ? 0.12 : this.sprinting ? 0.35 : 0.22); }
    }
    const targetEye = this.crouched ? CROUCH_EYE : STAND_EYE;
    this.eyeH += (targetEye - this.eyeH) * Math.min(1, dt * 10);
    // indoor test (roof above head)
    this.indoor = G.coll.ceilingAt(this.pos.x, this.pos.z, this.pos.y + 1.9, 0.1) < this.pos.y + 8;
  }

  surface() {
    if (this.inWater) return 'water';
    const G = this.G;
    const sup = {};
    G.coll.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.1, 0.3, sup);
    if (sup.support) return sup.support.surf === 'wood' ? 'wood' : sup.support.surf === 'metal' ? 'metal' : 'concrete';
    return G.terrain.surfaceAt(this.pos.x, this.pos.z);
  }

  updateVehicleSeat(dt) {
    const v = this.inVehicle;
    this.pos.copy(v.pos);
    this.moveAmt = 0;
    this.sprinting = false;
    this.camYawOff *= 1 - Math.min(1, dt * 0.6);
  }

  applyCamera(cam, dt, shake) {
    const t = this.G.time;
    if (this.inVehicle) {
      const v = this.inVehicle;
      const yaw = v.yaw + this.camYawOff;
      const dist = 8.5, hgt = 3.0;
      const cp = Math.cos(this.camPitchOff), sp = Math.sin(this.camPitchOff);
      const target = new THREE.Vector3(v.pos.x, v.pos.y + 1.8, v.pos.z);
      const want = target.clone().add(new THREE.Vector3(Math.sin(yaw) * dist * cp, hgt * 0.4 + sp * dist, Math.cos(yaw) * dist * cp));
      const gy = this.G.terrain.heightAt(want.x, want.z) + 0.8;
      if (want.y < gy) want.y = gy;
      if (!this._camInit) { cam.position.copy(want); this._camInit = true; }
      cam.position.lerp(want, Math.min(1, dt * 8));
      cam.lookAt(target);
      return;
    }
    this._camInit = false;
    const bob = this.onGround ? Math.sin(this.bobPhase * 2) * 0.035 * this.moveAmt * (1 - this.G.weapons.ads * 0.8) : 0;
    cam.position.set(this.pos.x, this.pos.y + this.eyeH + bob - this.landKick * 0.08, this.pos.z);
    const sx = (Math.random() - 0.5) * shake * 0.03, sy = (Math.random() - 0.5) * shake * 0.03;
    // scope sway
    let swx = 0, swy = 0;
    const W = this.G.weapons;
    if (W.scoped) {
      const breath = this.G.input.down('ShiftLeft') ? 0.15 : 1;
      swx = Math.sin(t * 0.9) * 0.004 * breath; swy = Math.sin(t * 1.3) * 0.003 * breath;
    }
    cam.rotation.set(this.pitch + sy + swy, this.yaw + sx + swx, Math.sin(this.bobPhase) * 0.004 * this.moveAmt, 'YXZ');
  }
}
