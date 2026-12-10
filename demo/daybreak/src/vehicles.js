// Vehicles: drivable light tactical vehicle, enemy APC / truck, helicopters.
import * as THREE from 'three';

const burntMat = new THREE.MeshStandardMaterial({ color: 0x1c1a19, roughness: 1 });
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

function box(g, mat, w, h, l, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  m.castShadow = true; m.receiveShadow = true;
  g.add(m);
  return m;
}
function wheel(g, mat, r, w, x, y, z) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14), mat);
  m.rotation.z = Math.PI / 2;
  m.position.set(x, y, z);
  m.castShadow = true;
  g.add(m);
  return m;
}

class Vehicle {
  constructor(G, opts) {
    this.G = G;
    this.pos = new THREE.Vector3(opts.x, 0, opts.z);
    this.yaw = opts.yaw ?? 0;
    this.pitch = 0; this.roll = 0;
    this.team = opts.team || 'neutral';
    this.alive = true;
    this.isVehicle = true;
    this.group = new THREE.Group();
    G.scene.add(this.group);
    G.vehicles.push(this);
  }
  aimPoint(out) { return out.copy(this.pos).setY(this.pos.y + 1.5); }
  get firing() { return false; }
  initBox(hx, hy, hz) {
    this.hx = hx; this.hy = hy; this.hz = hz;
    this.radius = Math.max(hx, hz);
    this.box = this.G.coll.addDynamic(this.pos.x, this.pos.y + hy, this.pos.z, hx, hy, hz, this.yaw, 'vehicle', this);
  }
  syncBox() { this.G.coll.moveBox(this.box, this.pos.x, this.pos.y + this.hy, this.pos.z, this.yaw); }
  damage(amount, type, attacker) {
    if (!this.alive || this.invuln) return;
    const k = type === 'bullet' ? this.bulletMul ?? 0.25 : 1;
    this.hp -= amount * k;
    if (this.hp <= 0) this.destroy(attacker);
  }
  destroy() {
    this.alive = false;
    const G = this.G;
    G.combat.explode(this.pos.clone().setY(this.pos.y + 1.2), 10, 260, null, 2.0);
    G.fx.addEmitter(this.pos.clone().setY(this.pos.y + 1.0), 40, 'fire');
    this.group.traverse((o) => { if (o.isMesh) o.material = burntMat; });
    if (this.onDestroyed) this.onDestroyed(this);
  }
  groundPose(halfL, halfW, dt) {
    const G = this.G;
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const pt = (lx, lz) => {
      const x = this.pos.x + lx * c + lz * s, z = this.pos.z - lx * s + lz * c;
      return G.coll.groundAt(x, z, this.pos.y + 1.2, 1.2, null, this.box);
    };
    const hf = pt(0, -halfL), hb = pt(0, halfL), hl = pt(-halfW, 0), hr = pt(halfW, 0);
    const target = (hf + hb + hl + hr) / 4;
    const tp = Math.atan2(hf - hb, halfL * 2), tr = Math.atan2(hl - hr, halfW * 2);
    this.pitch += (tp - this.pitch) * Math.min(1, dt * 10);
    this.roll += (tr - this.roll) * Math.min(1, dt * 10);
    return target;
  }
  applyPose() {
    this.group.position.copy(this.pos);
    this.group.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
  }
}

// ---------------------------------------------------------------- jeep
export class Jeep extends Vehicle {
  constructor(G, opts) {
    super(G, opts);
    this.team = 'player';
    this.hp = this.maxHp = 520;
    this.speed = 0;
    this.steer = 0;
    this.velY = 0;
    const T = G.T;
    const paint = new THREE.MeshStandardMaterial({ map: T.metal, color: 0x9a8a62, roughness: 0.7, metalness: 0.25 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1d1e1f, roughness: 0.85 });
    const tire = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.95 });
    const seat = new THREE.MeshStandardMaterial({ color: 0x3a3426, roughness: 0.9 });
    const g = this.group;
    box(g, paint, 2.0, 0.5, 4.4, 0, 0.75, 0);
    box(g, paint, 1.95, 0.4, 1.45, 0, 1.18, -1.45);
    box(g, dark, 1.6, 0.3, 0.2, 0, 1.05, -2.25);
    box(g, paint, 0.15, 0.45, 2.6, 0.95, 1.2, 0.85);
    box(g, paint, 0.15, 0.45, 2.6, -0.95, 1.2, 0.85);
    box(g, paint, 1.95, 0.45, 0.15, 0, 1.2, 2.15);
    box(g, seat, 0.6, 0.15, 0.6, -0.45, 1.1, 0.05); box(g, seat, 0.6, 0.6, 0.12, -0.45, 1.4, 0.35);
    box(g, seat, 0.6, 0.15, 0.6, 0.45, 1.1, 0.05); box(g, seat, 0.6, 0.6, 0.12, 0.45, 1.4, 0.35);
    box(g, dark, 1.9, 0.05, 0.05, 0, 2.1, -0.75); box(g, dark, 0.05, 0.75, 0.05, 0.92, 1.72, -0.75); box(g, dark, 0.05, 0.75, 0.05, -0.92, 1.72, -0.75);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.65), new THREE.MeshStandardMaterial({ color: 0x8aa0b0, transparent: true, opacity: 0.25, roughness: 0, metalness: 0.8, side: THREE.DoubleSide }));
    glass.position.set(0, 1.72, -0.76); g.add(glass);
    for (const x of [-0.92, 0.92]) { box(g, dark, 0.07, 1.0, 0.07, x, 1.9, 0.9); box(g, dark, 0.07, 0.07, 1.7, x, 2.38, 0.05); }
    box(g, dark, 1.9, 0.07, 0.07, 0, 2.38, 0.9);
    box(g, dark, 0.5, 0.25, 0.08, -0.45, 1.5, -0.55, -0.6); // wheel
    const lightM = new THREE.MeshStandardMaterial({ color: 0xffffee, emissive: 0xffeeaa, emissiveIntensity: 0.6 });
    box(g, lightM, 0.25, 0.15, 0.05, 0.7, 1.15, -2.2); box(g, lightM, 0.25, 0.15, 0.05, -0.7, 1.15, -2.2);
    const spare = wheel(g, tire, 0.42, 0.3, 0, 1.35, 2.3); spare.rotation.set(Math.PI / 2, 0, 0);
    this.wheels = [];
    for (const [x, z] of [[-0.95, -1.45], [0.95, -1.45], [-0.95, 1.45], [0.95, 1.45]]) {
      const w = new THREE.Group(); w.position.set(x, 0.45, z); g.add(w);
      const m = wheel(w, tire, 0.45, 0.36, 0, 0, 0);
      m.position.set(0, 0, 0);
      this.wheels.push({ g: w, m, front: z < 0 });
    }
    this.pos.y = G.coll.groundAt(this.pos.x, this.pos.z, 500);
    this.initBox(1.0, 0.55, 2.2);
    this.applyPose();
    this.interact = { id: 'jeep', pos: this.pos, radius: 3.4, text: '駕駛輕型戰術車', hold: 0, kind: 'vehicle', vehicle: this };
    G.interactables.push(this.interact);
  }

  aimPoint(out) { return out.copy(this.pos).setY(this.pos.y + 1.6); }

  update(dt, input) {
    const G = this.G;
    if (!this.alive) return;
    const driving = G.player.inVehicle === this;
    let thr = 0, st = 0, brake = false;
    if (driving && input) {
      if (input.down('KeyW') || input.down('ArrowUp')) thr += 1;
      if (input.down('KeyS') || input.down('ArrowDown')) thr -= 1;
      if (input.down('KeyA') || input.down('ArrowLeft')) st += 1;
      if (input.down('KeyD') || input.down('ArrowRight')) st -= 1;
      brake = input.down('Space');
    }
    this.steer += (st - this.steer) * Math.min(1, dt * 5);
    const water = G.terrain.heightAt(this.pos.x, this.pos.z) < -0.3;
    const maxF = water ? 6 : 27, maxR = -8;
    if (thr > 0) this.speed += (this.speed < 0 ? 22 : 11 * (1 - this.speed / maxF)) * dt;
    else if (thr < 0) this.speed -= (this.speed > 0 ? 22 : 8) * dt;
    else this.speed *= 1 - Math.min(1, dt * 0.6);
    if (brake) this.speed *= 1 - Math.min(1, dt * 3);
    this.speed = THREE.MathUtils.clamp(this.speed, maxR, maxF);
    this.speed -= Math.sin(this.pitch) * 7 * dt;
    if (Math.abs(this.speed) < 0.05 && thr === 0) this.speed = 0;
    const grip = brake ? 1.6 : 1.0;
    this.yaw += this.steer * Math.min(1, Math.abs(this.speed) / 5) * 0.9 * grip * dt * Math.sign(this.speed) * (1 - Math.min(0.45, Math.abs(this.speed) / 60));
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const prev = this.pos.clone();
    this.pos.x += fx * this.speed * dt;
    this.pos.z += fz * this.speed * dt;
    // collisions: two circles front and back
    let hitSpeed = 0;
    for (const off of [-1.4, 0, 1.4]) {
      const c = new THREE.Vector3(this.pos.x + fx * -off, this.pos.y + 0.3, this.pos.z + fz * -off);
      const before = c.clone();
      G.coll.resolve(c, 1.05, 1.4, 0.7, (b) => b === this.box || b.tag === 'tree' && false);
      const push = c.sub(before);
      if (push.lengthSq() > 1e-6) { this.pos.x += push.x; this.pos.z += push.z; hitSpeed = Math.max(hitSpeed, Math.abs(this.speed)); }
    }
    if (hitSpeed > 2) {
      if (hitSpeed > 9) { this.damage(hitSpeed * 4, 'crash'); G.shake(0.4); G.audio.impact('metal', this.pos); }
      this.speed *= -0.25;
    }
    if (G.terrain.heightAt(this.pos.x, this.pos.z) < -1.6 || Math.abs(this.pos.x) > 590 || Math.abs(this.pos.z) > 590) { this.pos.copy(prev); this.speed = 0; }
    // run over soldiers
    if (Math.abs(this.speed) > 5) {
      for (const s of G.soldiers) {
        if (!s.alive || s.team === 'ally' || s.type === 'civilian') continue;
        if (s.pos.distanceTo(this.pos) < 2.2) { s.damage(999, this.pos, G.playerEntity, 'body'); if (driving) { G.onPlayerKill(s, false, 2, false); G.hud.hitmarker(true); } }
      }
    }
    const gy = this.groundPose(1.45, 0.95, dt);
    if (gy < this.pos.y - 0.3) { this.velY -= 20 * dt; this.pos.y += this.velY * dt; if (this.pos.y < gy) { this.pos.y = gy; this.velY = 0; } }
    else { this.pos.y += (gy - this.pos.y) * Math.min(1, dt * 15); this.velY = 0; }
    for (const w of this.wheels) {
      w.m.rotation.x -= (this.speed * dt) / 0.45;
      if (w.front) w.g.rotation.y = this.steer * 0.45;
    }
    this.applyPose();
    this.syncBox();
    if (driving) G.audio.setEngine(true, Math.min(1, Math.abs(this.speed) / 25) + (thr !== 0 ? 0.1 : 0));
  }

  destroy(attacker) {
    super.destroy(attacker);
    const G = this.G;
    if (G.player.inVehicle === this) { G.exitVehicle(true); G.player.damage(70, this.pos, true); }
    const i = G.interactables.indexOf(this.interact);
    if (i >= 0) G.interactables.splice(i, 1);
  }
}

// ---------------------------------------------------------------- APC / truck
export class Armored extends Vehicle {
  constructor(G, opts) {
    super(G, opts);
    this.team = 'enemy';
    this.kind = opts.kind || 'apc';
    this.path = opts.path || null;
    this.pathIdx = 0;
    this.speed = 0;
    this.maxSpeed = opts.speed ?? 7;
    this.stopped = false;
    this.turretYaw = 0;
    this.fireT = 2;
    this.burst = 0;
    this.target = null;
    const paint = new THREE.MeshStandardMaterial({ map: G.T.metal, color: this.kind === 'apc' ? 0x5a5f52 : 0x5d5a48, roughness: 0.7, metalness: 0.3 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b1c1d, roughness: 0.9 });
    const g = this.group;
    this.wheels = [];
    if (this.kind === 'apc') {
      this.hp = this.maxHp = 1500;
      this.bulletMul = 0.02;
      box(g, paint, 2.8, 1.5, 7.0, 0, 1.45, 0);
      box(g, paint, 2.7, 0.9, 1.4, 0, 1.4, -3.9, -0.55);
      box(g, paint, 2.6, 0.3, 6.6, 0, 2.3, 0.2);
      for (const z of [-2.6, -0.9, 0.9, 2.6]) for (const x of [-1.35, 1.35]) this.wheels.push(wheel(g, dark, 0.6, 0.45, x, 0.6, z));
      this.turret = new THREE.Group(); this.turret.position.set(0, 2.45, -0.6); g.add(this.turret);
      box(this.turret, paint, 1.7, 0.7, 2.0, 0, 0.35, 0);
      const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.6, 8), dark);
      gun.rotation.x = Math.PI / 2; gun.position.set(0.25, 0.4, -2.2); this.turret.add(gun);
      this.muzzleLocal = new THREE.Vector3(0.25, 0.4, -3.5);
      this.initBox(1.45, 1.4, 3.8);
    } else {
      this.hp = this.maxHp = 500;
      this.bulletMul = 0.15;
      const tarp = new THREE.MeshStandardMaterial({ map: G.T.tarp, color: 0xffffff, roughness: 0.95 });
      box(g, paint, 2.4, 2.0, 2.0, 0, 1.75, -3.0);
      box(g, dark, 2.2, 0.7, 0.1, 0, 2.2, -4.0);
      box(g, paint, 2.5, 0.4, 5.4, 0, 1.1, 0.8);
      box(g, tarp, 2.5, 2.2, 5.2, 0, 2.4, 0.9);
      for (const z of [-3.0, 0.5, 2.5]) for (const x of [-1.15, 1.15]) this.wheels.push(wheel(g, dark, 0.55, 0.4, x, 0.55, z));
      this.initBox(1.25, 1.75, 3.9);
    }
    this.pos.y = G.coll.groundAt(this.pos.x, this.pos.z, 500, 0.55, null, this.box);
    this.applyPose();
    this.syncBox();
  }

  update(dt) {
    if (!this.alive) return;
    const G = this.G;
    if (this.path && !this.stopped && this.pathIdx < this.path.length) {
      const [tx, tz] = this.path[this.pathIdx];
      const dx = tx - this.pos.x, dz = tz - this.pos.z, d = Math.hypot(dx, dz);
      if (d < 3) this.pathIdx++;
      const want = Math.atan2(-dx, -dz);
      let dy = want - this.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      this.yaw += THREE.MathUtils.clamp(dy, -0.6 * dt, 0.6 * dt);
      this.speed += (this.maxSpeed - this.speed) * Math.min(1, dt * 0.8);
    } else this.speed *= 1 - Math.min(1, dt * 1.5);
    this.pos.x += -Math.sin(this.yaw) * this.speed * dt;
    this.pos.z += -Math.cos(this.yaw) * this.speed * dt;
    const gy = this.groundPose(3.0, 1.3, dt);
    this.pos.y += (gy - this.pos.y) * Math.min(1, dt * 8);
    for (const w of this.wheels) w.rotation.x -= (this.speed * dt) / 0.6;
    this.applyPose();
    this.syncBox();
    if (this.kind === 'apc' && this.turret) this.updateTurret(dt);
  }

  updateTurret(dt) {
    const G = this.G;
    this.thinkT = (this.thinkT || 0) - dt;
    if (this.thinkT <= 0) {
      this.thinkT = 0.4;
      this.target = null;
      const eye = _v.copy(this.pos).setY(this.pos.y + 3.0);
      let best = 1e9;
      for (const t of G.enemyTargets()) {
        const d = t.pos.distanceTo(this.pos);
        if (d > 170 || d > best) continue;
        const tp = t.aimPoint(_v2);
        if (G.coll.lineOfSight(eye.x, eye.y, eye.z, tp.x, tp.y, tp.z, (b) => b === this.box)) { this.target = t; best = d; }
      }
      if (this.target && !this.stopped && this.onContact) this.onContact(this);
    }
    if (!this.target) return;
    const want = Math.atan2(-(this.target.pos.x - this.pos.x), -(this.target.pos.z - this.pos.z)) - this.yaw;
    let dy = want - this.turretYaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    this.turretYaw += THREE.MathUtils.clamp(dy, -1.2 * dt, 1.2 * dt);
    this.turret.rotation.y = this.turretYaw;
    this.fireT -= dt;
    if (Math.abs(dy) < 0.1 && this.fireT <= 0) {
      if (this.burst <= 0) this.burst = 4 + Math.floor(Math.random() * 3);
      this.burst--;
      this.fireT = this.burst > 0 ? 0.28 : 2.2 + Math.random() * 1.5;
      this.group.updateMatrixWorld(true);
      const from = this.turret.localToWorld(this.muzzleLocal.clone());
      const tp = this.target.aimPoint(new THREE.Vector3());
      const dist = from.distanceTo(tp);
      const hit = Math.random() < 0.3 * G.diff.acc * Math.max(0.3, 1 - dist / 200);
      const aim = tp.clone().add(new THREE.Vector3((Math.random() - 0.5) * (hit ? 0.3 : 5), (Math.random() - 0.5) * (hit ? 0.3 : 2), (Math.random() - 0.5) * (hit ? 0.3 : 5)));
      const dir = aim.clone().sub(from).normalize();
      const wh = G.coll.raycast(from.x, from.y, from.z, dir.x, dir.y, dir.z, dist + 40, { skip: (b) => b === this.box });
      const end = wh ? from.clone().addScaledVector(dir, wh.t) : aim;
      G.fx.tracer(from, end, 400, 0.06);
      G.fx.muzzle(from, dir, 2);
      G.audio.shot('apc', from);
      if (wh && wh.t < dist - 0.5) {
        G.fx.impact(end, new THREE.Vector3(wh.nx, wh.ny, wh.nz), 'concrete');
        if (wh.t < 200) { G.fx.smoke.spawn(end.x, end.y, end.z, 0, 1, 0, 1.2, 0.5, 2.5, 0.4, 0.38, 0.35, 0.7, 0, 1); }
      } else if (hit) {
        if (this.target === G.playerEntity) G.player.damage(28 * G.diff.dmg, from);
        else this.target.damage(60, from, null, 'body');
      } else {
        G.combat.whizCheck(from, dir, dist + 30, { team: 'enemy' });
        G.fx.smoke.spawn(end.x, G.terrain.heightAt(end.x, end.z) + 0.3, end.z, 0, 1, 0, 1, 0.5, 2.0, 0.4, 0.36, 0.3, 0.7, 0, 1);
      }
    }
  }
}

// ---------------------------------------------------------------- helicopter
export class Heli extends Vehicle {
  constructor(G, opts) {
    super(G, opts);
    this.team = opts.team || 'ally';
    this.hp = this.maxHp = opts.hp ?? 1400;
    this.invuln = this.team === 'ally';
    this.vel = new THREE.Vector3();
    this.mode = opts.mode || 'idle';
    this.path = null;
    this.pathIdx = 0;
    this.cruise = opts.cruise ?? 30;
    this.rotorSpeed = opts.rotorOn === false ? 0 : 1;
    this.orbit = opts.orbit || null;
    this.fireT = 3;
    this.rocketT = 8;
    this.burst = 0;
    this.pos.y = opts.y ?? G.terrain.heightAt(opts.x, opts.z);
    const paint = new THREE.MeshStandardMaterial({ map: G.T.metal, color: this.team === 'enemy' ? 0x3a3d40 : 0x5c6448, roughness: 0.6, metalness: 0.35 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x141516, roughness: 0.8 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x223040, roughness: 0.1, metalness: 0.8 });
    const g = this.group;
    const body = new THREE.Group(); body.position.y = 1.8; g.add(body);
    this.body = body;
    box(body, paint, 2.3, 2.0, 5.0, 0, 0, 0);
    box(body, glass, 2.0, 1.2, 1.4, 0, 0.15, -3.0, 0.35);
    box(body, paint, 2.1, 1.0, 1.3, 0, -0.55, -2.9);
    box(body, paint, 0.6, 0.6, 6.5, 0, 0.4, 5.5);
    box(body, paint, 0.15, 1.8, 1.2, 0, 1.3, 8.4, 0.3);
    box(body, dark, 1.9, 1.5, 0.1, 1.11, -0.05, -0.3, 0, Math.PI / 2); // door gap
    box(body, dark, 1.9, 1.5, 0.1, -1.11, -0.05, -0.3, 0, Math.PI / 2);
    box(body, paint, 1.2, 0.5, 1.6, 0, 1.25, -0.3);
    for (const x of [-1.1, 1.1]) {
      box(body, dark, 0.1, 0.1, 4.2, x, -1.75, 0);
      box(body, dark, 0.08, 0.7, 0.08, x, -1.4, -1.2); box(body, dark, 0.08, 0.7, 0.08, x, -1.4, 1.2);
    }
    if (this.team === 'enemy') {
      for (const x of [-1.6, 1.6]) { box(body, dark, 0.9, 0.12, 0.5, x * 0.8, -0.3, 0); box(body, paint, 0.35, 0.35, 1.6, x, -0.5, -0.1); }
    }
    this.rotor = new THREE.Group(); this.rotor.position.set(0, 1.65, -0.3); body.add(this.rotor);
    for (let i = 0; i < 4; i++) { const b = box(this.rotor, dark, 0.35, 0.05, 7.5, 0, 0, 3.75); b.parent.remove(b); const arm = new THREE.Group(); arm.rotation.y = (i / 4) * Math.PI * 2; arm.add(b); this.rotor.add(arm); }
    this.blur = new THREE.Mesh(new THREE.CircleGeometry(7.5, 32), new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }));
    this.blur.rotation.x = -Math.PI / 2; this.rotor.add(this.blur);
    this.tailRotor = new THREE.Group(); this.tailRotor.position.set(0.35, 1.3, 8.6); body.add(this.tailRotor);
    box(this.tailRotor, dark, 0.05, 2.2, 0.2, 0, 0, 0);
    this.initBox(1.2, 1.6, 4.0);
    this.applyPose();
    this.syncBox();
  }

  flyPath(points, speed, onDone, landAtEnd = false) {
    this.mode = 'path'; this.path = points; this.pathIdx = 0; this.cruise = speed; this.onDone = onDone; this.landAtEnd = landAtEnd;
    this.rotorSpeed = Math.max(this.rotorSpeed, 0.6);
  }

  update(dt) {
    const G = this.G;
    if (!this.alive) {
      if (this.crashing) {
        this.vel.y -= 12 * dt;
        this.pos.addScaledVector(this.vel, dt);
        this.yaw += dt * 3;
        const gy = G.terrain.heightAt(this.pos.x, this.pos.z);
        if (this.pos.y < Math.max(gy, 0)) { this.crashing = false; G.combat.explode(this.pos.clone(), 12, 300, null, 2.5); G.fx.addEmitter(this.pos.clone(), 60, 'fire'); }
        this.applyPose();
      }
      return;
    }
    this.rotorSpeed = Math.min(1, this.rotorSpeed + dt * 0.4);
    this.rotor.rotation.y += dt * 28 * this.rotorSpeed;
    this.tailRotor.rotation.x += dt * 40 * this.rotorSpeed;
    let accel = new THREE.Vector3();
    if (this.mode === 'path' && this.path) {
      const [tx, ty, tz] = this.path[this.pathIdx];
      const to = _v.set(tx - this.pos.x, ty - this.pos.y, tz - this.pos.z);
      const d = to.length();
      const last = this.pathIdx === this.path.length - 1;
      if (d < (last ? 0.6 : 8)) {
        if (last) { this.mode = 'hover'; this.vel.multiplyScalar(0.5); const cb = this.onDone; this.onDone = null; if (cb) cb(this); }
        else this.pathIdx++;
      } else {
        const want = to.normalize().multiplyScalar(last ? Math.min(this.cruise, d * 0.6 + 1) : this.cruise);
        accel.copy(want).sub(this.vel).multiplyScalar(1.2);
        const hy = Math.atan2(-(tx - this.pos.x), -(tz - this.pos.z));
        if (Math.hypot(tx - this.pos.x, tz - this.pos.z) > 4) {
          let dy = hy - this.yaw;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          this.yaw += THREE.MathUtils.clamp(dy, -0.9 * dt, 0.9 * dt);
        }
      }
    } else if (this.mode === 'orbit' && this.orbit) {
      const o = this.orbit;
      o.a = (o.a || 0) + dt * (this.cruise / o.r) * 0.6;
      const tx = o.x + Math.cos(o.a) * o.r, tz = o.z + Math.sin(o.a) * o.r;
      const ty = Math.max(G.terrain.heightAt(tx, tz), 0) + o.alt;
      const want = _v.set(tx - this.pos.x, ty - this.pos.y, tz - this.pos.z).multiplyScalar(0.6);
      if (want.length() > this.cruise) want.setLength(this.cruise);
      accel.copy(want).sub(this.vel).multiplyScalar(1.0);
      const P = G.player.pos;
      const fy = Math.atan2(-(P.x - this.pos.x), -(P.z - this.pos.z));
      let dy = fy - this.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      this.yaw += THREE.MathUtils.clamp(dy, -0.8 * dt, 0.8 * dt);
      this.gunship(dt, Math.abs(dy));
    } else {
      accel.copy(this.vel).multiplyScalar(-2);
    }
    this.vel.addScaledVector(accel, dt);
    this.pos.addScaledVector(this.vel, dt);
    const gy = G.terrain.heightAt(this.pos.x, this.pos.z);
    if (this.pos.y < gy) { this.pos.y = gy; this.vel.y = Math.max(0, this.vel.y); }
    // tilt from acceleration in local frame
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const fwdA = -(accel.x * -s + accel.z * -c) * 0;
    const lv = this.vel.x * -s + this.vel.z * -c, sv = this.vel.x * c - this.vel.z * s;
    this.pitch += (-lv * 0.012 + fwdA - this.pitch) * Math.min(1, dt * 3);
    this.roll += (-sv * 0.02 - this.roll) * Math.min(1, dt * 3);
    this.applyPose();
    this.syncBox();
    G.audio.setRotor('heli' + this.id, this.pos, this.rotorSpeed > 0.05);
  }

  gunship(dt, aimErr) {
    const G = this.G;
    const P = G.player;
    if (P.dead) return;
    const tp = G.playerEntity.aimPoint(new THREE.Vector3());
    const from = this.pos.clone().add(new THREE.Vector3(0, 0.8, 0)).addScaledVector(new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), 3.2);
    const dist = from.distanceTo(tp);
    if (dist > 220 || aimErr > 0.35) return;
    const los = G.coll.lineOfSight(from.x, from.y, from.z, tp.x, tp.y, tp.z, (b) => b === this.box);
    if (!los) return;
    this.fireT -= dt;
    this.rocketT -= dt;
    if (this.fireT <= 0) {
      if (this.burst <= 0) this.burst = 10 + Math.floor(Math.random() * 8);
      this.burst--;
      this.fireT = this.burst > 0 ? 0.09 : 2.5 + Math.random() * 2;
      const hit = Math.random() < 0.18 * G.diff.acc;
      const aim = tp.clone().add(new THREE.Vector3((Math.random() - 0.5) * (hit ? 0.2 : 6), (Math.random() - 0.5) * (hit ? 0.2 : 2), (Math.random() - 0.5) * (hit ? 0.2 : 6)));
      const dir = aim.clone().sub(from).normalize();
      const wh = G.coll.raycast(from.x, from.y, from.z, dir.x, dir.y, dir.z, dist + 50, { skip: (b) => b === this.box });
      const end = wh ? from.clone().addScaledVector(dir, wh.t) : aim;
      G.fx.tracer(from, end, 600, 0.04);
      G.audio.shot('heli', from);
      if (wh && wh.t < dist - 0.5) G.fx.impact(end, new THREE.Vector3(wh.nx, wh.ny, wh.nz), 'dirt');
      else if (hit) P.damage(16 * G.diff.dmg, from);
      else G.combat.whizCheck(from, dir, dist + 30, { team: 'enemy' });
    }
    if (this.rocketT <= 0) {
      this.rocketT = 7 + Math.random() * 5;
      const dir = tp.clone().add(new THREE.Vector3((Math.random() - 0.5) * 8, 0, (Math.random() - 0.5) * 8)).sub(from).normalize();
      G.combat.fireRocket(from.clone().add(new THREE.Vector3(0, -0.8, 0)), dir, 'enemy', this);
    }
  }

  destroy(attacker) {
    this.alive = false;
    this.crashing = true;
    this.vel.y = 2;
    const G = this.G;
    G.fx.explosion(this.pos.clone(), 1.5);
    G.audio.explosion(this.pos, 1.5);
    G.fx.addEmitter(this.pos.clone(), 4, 'fire');
    G.audio.setRotor('heli' + this.id, this.pos, false);
    this.rotorSpeed = 0;
    if (this.onDestroyed) this.onDestroyed(this, attacker);
  }
}
