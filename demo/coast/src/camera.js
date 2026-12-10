// Chase / hood / bumper / cinematic cameras with speed FOV and shake.
import * as THREE from 'three';
import { clamp, lerp, damp } from './noise.js';

export const CAMERA_MODES = ['追尾（遠）', '追尾（近）', '引擎蓋', '保險桿'];

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _look = new THREE.Vector3();

export class CameraRig {
  constructor(camera, ground) {
    this.camera = camera;
    this.ground = ground;
    this.mode = 0;
    this.pos = new THREE.Vector3(0, 50, 50);
    this.yaw = 0;
    this.orbit = 0;
    this.orbitPitch = 0;
    this.dragging = false;
    this.shake = 0;
    this.baseFov = 68;
    this.orbitTimer = 0;
    this.showcase = 0;
    const el = document.getElementById('game');
    let lx = 0, ly = 0;
    el.addEventListener('pointerdown', (e) => { this.dragging = true; lx = e.clientX; ly = e.clientY; });
    window.addEventListener('pointerup', () => { this.dragging = false; });
    window.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.orbit -= (e.clientX - lx) * 0.006;
      this.orbitPitch = clamp(this.orbitPitch + (e.clientY - ly) * 0.004, -0.3, 0.9);
      lx = e.clientX; ly = e.clientY;
      this.orbitTimer = 1.5;
    });
  }

  cycle() { this.mode = (this.mode + 1) % CAMERA_MODES.length; }

  snap(car) {
    this.yaw = car.heading;
    this.update(car, 1, 0, true);
  }

  update(car, dt, look = 0, snap = false) {
    const cam = this.camera;
    const speed = car.speed;
    if (look) { this.orbit = look * 2.2; this.orbitTimer = 0.2; }
    if (!this.dragging && this.orbitTimer <= 0) {
      this.orbit = damp(this.orbit, 0, 3, dt);
      this.orbitPitch = damp(this.orbitPitch, 0, 3, dt);
    }
    this.orbitTimer -= dt;

    if (this.showcase) {
      this.showcase += dt;
      const a = car.heading + this.showcase * 0.35 + 2.4;
      _v.set(car.pos.x + Math.sin(a) * 7.5, car.pos.y + 1.6, car.pos.z + Math.cos(a) * 7.5);
      this.pos.lerp(_v, snap ? 1 : 1 - Math.exp(-dt * 4));
      cam.position.copy(this.pos);
      cam.lookAt(car.pos.x, car.pos.y + 0.3, car.pos.z);
      cam.fov = 45;
      cam.updateProjectionMatrix();
      return;
    }

    let fovTarget = this.baseFov + clamp(speed / 90, 0, 1) * 18;
    if (this.mode <= 1) {
      // Follow heading blended with the velocity direction so drifts show the car's side.
      let target = car.heading;
      if (speed > 4) {
        const vh = Math.atan2(-car.vel.x, -car.vel.z);
        let diff = vh - target;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (car.vF < -1) diff = 0;
        target += clamp(diff, -0.6, 0.6) * 0.55;
      }
      if (car.gear === -1 && car.vF < -2) target += Math.PI;
      let dy = target - this.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      this.yaw = snap ? target : this.yaw + dy * (1 - Math.exp(-dt * 5.5));
      const dist = (this.mode === 0 ? 7.2 : 5.2) + car.dims.L * 0.35 + clamp(speed / 80, 0, 1) * 1.5;
      const height = (this.mode === 0 ? 2.3 : 1.6) + car.dims.cgH * 0.5;
      const a = this.yaw + this.orbit;
      const pitchH = height + this.orbitPitch * dist;
      _v.set(car.pos.x + Math.sin(a) * dist, car.pos.y + pitchH, car.pos.z + Math.cos(a) * dist);
      const gh = this.ground.height(_v.x, _v.z) + 0.6;
      if (_v.y < gh) _v.y = gh;
      if (snap) this.pos.copy(_v);
      else {
        this.pos.x = damp(this.pos.x, _v.x, 14, dt);
        this.pos.z = damp(this.pos.z, _v.z, 14, dt);
        this.pos.y = damp(this.pos.y, _v.y, 7, dt);
      }
      cam.position.copy(this.pos);
      _look.set(car.pos.x - Math.sin(this.yaw) * 2.5, car.pos.y + 0.9 + car.dims.cgH * 0.3, car.pos.z - Math.cos(this.yaw) * 2.5);
      cam.up.set(0, 1, 0);
      cam.lookAt(_look);
    } else {
      const d = car.dims;
      const frontX = Math.max(...d.top.map((p) => p[0]));
      const sx = this.mode === 2 ? d.cabin[3][0] + 0.15 : frontX + 0.05;
      const sy = this.mode === 2 ? d.cabin[3][1] + 0.36 : 0.55;
      const local = _w.set(0, sy - d.cgH, -(sx - d.xcg));
      local.applyQuaternion(car.quat).add(car.pos);
      cam.position.copy(local);
      _look.copy(car.fwd).multiplyScalar(20).add(local);
      if (this.orbit) {
        _w.copy(car.fwd).applyAxisAngle(car.up, this.orbit).multiplyScalar(20);
        _look.copy(local).add(_w);
      }
      cam.up.copy(car.up);
      cam.lookAt(_look);
      fovTarget += 6;
      this.pos.copy(cam.position);
      this.yaw = car.heading;
    }
    if (this.shake > 0) {
      const s = this.shake;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
      cam.position.z += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    const rumble = car.wheelsOnGround && car.wheels.some((w) => w.contact && w.surface !== 0) ? clamp(speed / 40, 0, 1) * 0.03 : 0;
    if (rumble) cam.position.y += (Math.random() - 0.5) * rumble;
    cam.fov = lerp(cam.fov, fovTarget, 1 - Math.exp(-dt * 3));
    cam.updateProjectionMatrix();
  }
}
