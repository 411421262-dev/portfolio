// Ambient road traffic and AI race opponents (kinematic path followers).
import * as THREE from 'three';
import { CARS, BODIES, TRAFFIC_BODIES, buildCarModel, carStats } from './cars.js';
import { mulberry32, clamp, lerp } from './noise.js';

const TRAFFIC_COLORS = ['#f2f2f2', '#1b1d22', '#9aa3ad', '#b31b1b', '#1f4fa3', '#2e6b3a', '#d9c7a1', '#5a5f66', '#e0e4ea', '#7a1d2e', '#f0b429', '#3a8dde'];
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _p = {};

function bodySpec(body) {
  const car = CARS.find((c) => c.body === body);
  if (car) return car;
  return { ...CARS[0], id: 'sedan', body, mass: 1450, weightFront: 0.56, rest: 0.22, sag: 0.075 };
}

export class Traffic {
  constructor(scene, net, ground, count = 22) {
    this.scene = scene;
    this.net = net;
    this.ground = ground;
    this.rand = mulberry32(555);
    this.roads = net.roads.filter((r) => r.traffic);
    this.totalLen = this.roads.reduce((a, r) => a + r.length, 0);
    this.cars = [];
    this.enabled = true;
    for (let i = 0; i < count; i++) {
      const body = TRAFFIC_BODIES[i % TRAFFIC_BODIES.length];
      const spec = bodySpec(body);
      const color = TRAFFIC_COLORS[Math.floor(this.rand() * TRAFFIC_COLORS.length)];
      const model = buildCarModel(spec, color, { lowDetail: true });
      scene.add(model.root);
      const car = { model, spec, dims: model.dims, road: null, s: 0, dir: 1, v: 0, speedK: 0.8 + this.rand() * 0.35, stop: 0, x: 0, z: 0, y: 0, heading: 0, vx: 0, vz: 0, near: null };
      this.place(car, null);
      this.cars.push(car);
    }
  }

  place(car, around) {
    for (let tries = 0; tries < 40; tries++) {
      let pick = this.rand() * this.totalLen;
      let road = this.roads[0];
      for (const r of this.roads) { if (pick < r.length) { road = r; break; } pick -= r.length; }
      const s = this.rand() * road.length;
      road.pointAt(s, _p);
      if (around) {
        const d = Math.hypot(_p.x - around.x, _p.z - around.z);
        if (d < 250 || d > 900) continue;
      }
      car.road = road;
      car.s = s;
      car.dir = this.rand() < 0.5 ? 1 : -1;
      car.v = road.speed * car.speedK;
      car.stop = 0;
      return;
    }
  }

  setVisible(v) {
    this.enabled = v;
    for (const c of this.cars) c.model.root.visible = v;
  }

  update(dt, player, camPos) {
    if (!this.enabled) return;
    for (const car of this.cars) {
      const road = car.road;
      const lane = Math.min(3.4, road.halfW * 0.48);
      let target = road.speed * car.speedK;
      // slow down for the player in front
      const fx = Math.sin(car.heading) * -1, fz = Math.cos(car.heading) * -1;
      const dx = player.pos.x - car.x, dz = player.pos.z - car.z;
      const ahead = dx * fx + dz * fz, side = Math.abs(dx * -fz + dz * fx);
      if (ahead > 0 && ahead < 30 && side < 3) target = Math.min(target, Math.max(0, (ahead - 7) * 0.8));
      if (car.stop > 0) { car.stop -= dt; target = 0; }
      car.v = lerp(car.v, target, 1 - Math.exp(-dt * (target < car.v ? 3 : 0.8)));
      car.s += car.dir * car.v * dt;
      if (!road.closed) {
        if (car.s > road.length - 4) { car.s = road.length - 4; car.dir = -1; }
        if (car.s < 4) { car.s = 4; car.dir = 1; }
      }
      road.pointAt(car.s, _p);
      const rx = -_p.tz, rz = _p.tx;
      const nx = _p.x + rx * lane * car.dir, nz = _p.z + rz * lane * car.dir;
      car.vx = (nx - car.x) / Math.max(dt, 1e-3);
      car.vz = (nz - car.z) / Math.max(dt, 1e-3);
      car.x = nx; car.z = nz; car.y = _p.h;
      const hx = _p.tx * car.dir, hz = _p.tz * car.dir;
      car.heading = Math.atan2(-hx, -hz);
      const root = car.model.root;
      root.position.set(car.x, car.y + car.dims.cgH, car.z);
      _e.set(0, car.heading, 0);
      root.quaternion.setFromEuler(_e);
      const dist = Math.hypot(car.x - camPos.x, car.z - camPos.z);
      root.visible = dist < 700;
      if (dist > 1300) this.place(car, player.pos);
    }
  }

  // Collision against the player car + near-miss detection. Returns {impact, nearMiss}.
  interact(player) {
    let impact = 0, nearMiss = 0;
    if (!this.enabled) return { impact, nearMiss };
    for (const car of this.cars) {
      const dx = player.pos.x - car.x, dz = player.pos.z - car.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 400) { car.near = null; continue; }
      if (Math.abs(player.pos.y - car.y - car.dims.cgH) > 3) continue;
      const fx = -Math.sin(car.heading), fz = -Math.cos(car.heading);
      const half = car.dims.L / 2 - car.dims.W / 2;
      let hit = 0;
      for (const o of [-half, half]) hit = Math.max(hit, player.collideMoving(car.x + fx * o, car.z + fz * o, car.dims.W / 2, car.vx, car.vz));
      if (hit > 0.5) {
        impact = Math.max(impact, hit);
        car.stop = 2.5;
        car.v *= 0.3;
        if (car.near) car.near.hit = true;
      }
      const relV = Math.hypot(player.vel.x - car.vx, player.vel.z - car.vz);
      const along = dx * fx + dz * fz, lat = Math.abs(dx * -fz + dz * fx);
      if (!car.near) car.near = { minLat: lat, sign: Math.sign(along), hit: false };
      else {
        car.near.minLat = Math.min(car.near.minLat, lat);
        const sign = Math.sign(along);
        if (sign !== car.near.sign && sign !== 0) {
          if (!car.near.hit && car.near.minLat < 3.4 && relV > 12) nearMiss++;
          car.near = { minLat: lat, sign, hit: false };
        }
      }
    }
    return { impact, nearMiss };
  }
}

export class Racer {
  constructor(scene, spec, color, number) {
    this.spec = spec;
    this.model = buildCarModel(spec, color, { number });
    this.dims = this.model.dims;
    scene.add(this.model.root);
    this.s = 0;
    this.v = 0;
    this.offset = 0;
    this.baseOffset = 0;
    this.finished = false;
    this.finishTime = 0;
    this.x = 0; this.z = 0; this.y = 0; this.vx = 0; this.vz = 0;
    this.heading = 0;
    this.wheelAngle = 0;
    this.name = '';
    this.setPerf(spec);
  }

  // Performance comes from the player's car so races stay fair regardless of the AI's looks.
  setPerf(spec) {
    this.perf = { mass: spec.mass, CdA: spec.CdA, drive: spec.drive, power: carStats(spec).hp * 745.7 };
  }

  dispose(scene) { scene.remove(this.model.root); }

  place(route, s, offset) {
    this.s = s;
    this.offset = this.baseOffset = offset;
    this.v = 0;
    this.finished = false;
    this.apply(route, 0);
  }

  update(dt, race, player) {
    const route = race.route;
    if (!this.finished) {
      const prof = route.profileAt(race.profile, this.s + 6) * race.skill * this.rubber(race, player);
      const P = this.perf, m = P.mass;
      const drag = 0.6 * P.CdA * this.v * this.v / m;
      const acc = Math.min(race.mu * 9.81 * (P.drive === 'AWD' ? 1 : 0.8), P.power / (m * Math.max(this.v, 4))) * 0.92 - drag;
      if (this.v < prof) this.v = Math.min(prof, this.v + Math.max(0, acc) * dt);
      else this.v = Math.max(prof, this.v - race.mu * 9.81 * 1.1 * dt);
      // avoid the player
      const pr = race.playerS - this.s;
      let target = this.baseOffset;
      if (pr > 0 && pr < 14 && Math.abs(race.playerLat - this.offset) < 2.8) target = race.playerLat > this.offset ? race.playerLat - 3.6 : race.playerLat + 3.6;
      target = clamp(target, -race.halfW + 1.4, race.halfW - 1.4);
      this.offset = lerp(this.offset, target, 1 - Math.exp(-dt * 1.5));
    } else {
      this.v = Math.max(0, this.v - 6 * dt);
    }
    this.s += this.v * dt;
    this.apply(route, dt);
  }

  rubber(race, player) {
    const gap = this.s - race.playerS;
    if (gap > 120) return 0.9;
    if (gap < -150) return 1.06;
    return 1 - gap * 0.0006;
  }

  apply(route, dt) {
    route.at(this.s, _p);
    const rx = -_p.tz, rz = _p.tx;
    const nx = _p.x + rx * this.offset, nz = _p.z + rz * this.offset;
    if (dt > 0) { this.vx = (nx - this.x) / dt; this.vz = (nz - this.z) / dt; }
    this.x = nx; this.z = nz; this.y = _p.h;
    this.heading = Math.atan2(-_p.tx, -_p.tz);
    const ahead = route.at(this.s + 3, {}).h, behind = route.at(this.s - 3, {}).h;
    const pitch = Math.atan2(ahead - behind, 6);
    const root = this.model.root;
    root.position.set(nx, _p.h + this.dims.cgH, nz);
    _e.set(pitch, this.heading, clamp(-_p.k * this.v * this.v * 0.002, -0.06, 0.06));
    root.quaternion.setFromEuler(_e);
    this.wheelAngle -= (this.v / this.dims.wheelR) * dt;
    for (const w of this.model.wheels) w.spin.rotation.x = this.wheelAngle;
  }
}
