// Soldier models + AI (enemies, squadmates, civilians) and encounter groups.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { worldGun, WEAPONS } from './weapons.js';

export const TYPES = {
  rifleman: { hp: 100, gun: 'k4', burst: [3, 6], rpm: 560, dmg: 13, acc: 0.42, range: 120, speed: 3.6, mag: 30 },
  smg:      { hp: 100, gun: 'v9', burst: [5, 9], rpm: 780, dmg: 10, acc: 0.38, range: 55, speed: 4.3, mag: 32, aggressive: true },
  shotgun:  { hp: 115, gun: 'm12', burst: [1, 1], rpm: 70, dmg: 34, acc: 0.6, range: 22, speed: 4.5, mag: 6, rusher: true },
  sniper:   { hp: 90, gun: 'r338', burst: [1, 1], rpm: 22, dmg: 48, acc: 0.55, range: 280, speed: 3.0, mag: 5, sniper: true },
  lmg:      { hp: 170, gun: 'l60', burst: [8, 14], rpm: 640, dmg: 12, acc: 0.33, range: 130, speed: 3.0, mag: 100 },
  boss:     { hp: 1500, armor: 0.45, gun: 'l60', burst: [12, 20], rpm: 700, dmg: 13, acc: 0.38, range: 130, speed: 2.7, mag: 100, boss: true },
  ally:     { hp: 260, gun: 'k4', burst: [3, 5], rpm: 520, dmg: 34, acc: 0.3, range: 140, speed: 4.8, mag: 30 },
  allySniper: { hp: 260, gun: 'r338', burst: [1, 1], rpm: 30, dmg: 140, acc: 0.42, range: 300, speed: 4.8, mag: 5 },
  guard:    { hp: 200, gun: 'k4', burst: [3, 5], rpm: 520, dmg: 30, acc: 0.3, range: 120, speed: 3.5, mag: 30 },
  civilian: { hp: 100, gun: null, speed: 4.4 },
};

// ------------------------------------------------------------------ models
const GEO = {};
function colored(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
function boxAt(w, h, d, x, y, z, hex, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  g.translate(x, y, z);
  return colored(g, hex);
}
function limbGeo(a, b, w, hex) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const d = B.clone().sub(A), len = d.length();
  const g = new THREE.BoxGeometry(w, w, len);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize());
  g.applyQuaternion(q);
  const m = A.add(B).multiplyScalar(0.5);
  g.translate(m.x, m.y, m.z);
  return colored(g, hex);
}

function buildGeos(team) {
  if (GEO[team]) return GEO[team];
  const ally = team === 'ally', civ = team === 'civ', boss = team === 'boss';
  const cloth = civ ? 0x6d7f96 : 0xffffff;
  const vest = civ ? 0x4a4a52 : ally ? 0x8c8160 : boss ? 0x2a2420 : 0x26272a;
  const glove = civ ? 0xc9a184 : 0x222222;
  const skin = 0xc69c80;
  const torso = [
    boxAt(0.4, 0.56, 0.24, 0, 0.3, 0, cloth),
    civ ? boxAt(0.1, 0.1, 0.1, 0, 0.1, 0, cloth) : boxAt(0.45, 0.42, 0.31, 0, 0.3, 0, vest),
    civ ? boxAt(0.1, 0.1, 0.1, 0, 0.1, 0, cloth) : boxAt(0.32, 0.12, 0.08, 0, 0.18, -0.18, vest),
    boxAt(0.12, 0.08, 0.15, 0, 0.6, 0, skin),
  ];
  if (civ) {
    // arms tied in front
    torso.push(limbGeo([0.24, 0.52, 0], [0.2, 0.22, -0.1], 0.1, cloth), limbGeo([-0.24, 0.52, 0], [-0.2, 0.22, -0.1], 0.1, cloth));
    torso.push(limbGeo([0.2, 0.22, -0.1], [0.04, 0.1, -0.2], 0.09, cloth), limbGeo([-0.2, 0.22, -0.1], [-0.04, 0.1, -0.2], 0.09, cloth));
    torso.push(boxAt(0.14, 0.08, 0.1, 0, 0.1, -0.22, glove));
  } else {
    torso.push(limbGeo([0.25, 0.52, 0], [0.22, 0.28, -0.14], 0.11, cloth));
    torso.push(limbGeo([0.22, 0.28, -0.14], [0.08, 0.36, -0.36], 0.1, cloth));
    torso.push(limbGeo([-0.25, 0.52, 0], [-0.18, 0.32, -0.26], 0.11, cloth));
    torso.push(limbGeo([-0.18, 0.32, -0.26], [0.02, 0.4, -0.58], 0.1, cloth));
    torso.push(boxAt(0.08, 0.09, 0.1, 0.08, 0.34, -0.38, glove), boxAt(0.09, 0.07, 0.1, 0.02, 0.38, -0.6, glove));
    // pouches / radio
    if (!civ) torso.push(boxAt(0.1, 0.18, 0.08, -0.14, 0.42, 0.17, vest));
  }
  const head = [
    boxAt(0.2, 0.24, 0.22, 0, 0.13, 0, civ || ally ? skin : boss ? skin : 0x161616),
  ];
  if (civ) head.push(boxAt(0.22, 0.08, 0.24, 0, 0.27, 0.01, 0x3a2a20));
  else {
    const helm = new THREE.SphereGeometry(0.15, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
    helm.scale(1, 0.85, 1.08); helm.translate(0, 0.2, 0.0);
    head.push(colored(helm, ally ? 0x5b6346 : boss ? 0x3a2b22 : 0x2c2e30));
    if (ally) head.push(boxAt(0.24, 0.06, 0.06, 0, 0.12, 0.0, 0x333333));
    else head.push(boxAt(0.16, 0.05, 0.03, 0, 0.17, -0.11, boss ? 0x8a1a1a : 0x0c0c0c));
  }
  const legC = civ ? 0x3b4250 : 0xffffff;
  const thigh = boxAt(0.17, 0.46, 0.19, 0, -0.23, 0, legC);
  const shin = mergeGeometries([boxAt(0.15, 0.44, 0.16, 0, -0.22, 0, legC), boxAt(0.16, 0.12, 0.28, 0, -0.44, -0.05, 0x1d1c1a)]);
  const pelvis = boxAt(0.38, 0.2, 0.23, 0, 0, 0, legC);
  const camo = civ ? null : true;
  GEO[team] = { torso: mergeGeometries(torso), head: mergeGeometries(head), thigh, shin, pelvis, camo };
  return GEO[team];
}

const MATS = {};
function teamMat(team, T) {
  if (MATS[team]) return MATS[team];
  const map = team === 'ally' ? T.camoAlly : team === 'boss' ? T.camoBoss : team === 'civ' ? null : T.camoEnemy;
  MATS[team] = {
    body: new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.9 }),
    head: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }),
  };
  return MATS[team];
}

function buildModel(team, T, scale = 1) {
  const g = buildGeos(team), m = teamMat(team, T);
  const root = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = 0.95; root.add(hips);
  const pelvis = new THREE.Mesh(g.pelvis, m.body); hips.add(pelvis);
  const torso = new THREE.Group(); torso.position.y = 0.05; hips.add(torso);
  const tm = new THREE.Mesh(g.torso, m.body); torso.add(tm);
  const head = new THREE.Group(); head.position.y = 0.62; torso.add(head);
  head.add(new THREE.Mesh(g.head, m.head));
  const legs = [];
  for (const s of [-1, 1]) {
    const th = new THREE.Group(); th.position.set(s * 0.1, -0.05, 0); hips.add(th);
    th.add(new THREE.Mesh(g.thigh, m.body));
    const kn = new THREE.Group(); kn.position.y = -0.46; th.add(kn);
    kn.add(new THREE.Mesh(g.shin, m.body));
    legs.push({ th, kn });
  }
  root.scale.setScalar(scale);
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  return { root, hips, torso, head, legs };
}

// ------------------------------------------------------------------ soldier
let NEXT_ID = 1;
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

export class Soldier {
  constructor(G, opts) {
    this.G = G;
    this.id = NEXT_ID++;
    this.type = opts.type || 'rifleman';
    this.T = TYPES[this.type];
    this.team = opts.team || 'enemy';
    this.name = opts.name || null;
    this.enc = opts.enc || null;
    this.isStatic = !!opts.static;
    this.patrol = opts.patrol || null;
    this.patrolIdx = 0;
    const modelTeam = this.team === 'ally' ? 'ally' : this.type === 'civilian' ? 'civ' : this.type === 'boss' ? 'boss' : 'enemy';
    this.model = buildModel(modelTeam, G.T, this.type === 'boss' ? 1.12 : 1);
    this.pos = new THREE.Vector3(opts.x, 0, opts.z);
    this.pos.y = opts.y ?? G.coll.groundAt(opts.x, opts.z, G.terrain.heightAt(opts.x, opts.z) + 1.0);
    this.home = this.pos.clone();
    this.yaw = opts.yaw ?? Math.random() * Math.PI * 2;
    this.aimPitch = 0;
    const hpMul = this.team === 'enemy' ? G.diff.enemyHp : 1;
    this.maxHp = this.T.hp * hpMul;
    this.hp = this.maxHp;
    this.alive = true;
    this.state = this.team === 'ally' ? 'follow' : this.patrol ? 'patrol' : 'idle';
    this.awareness = 0;
    this.target = null;
    this.lastSeen = new THREE.Vector3();
    this.lastSeenT = -99;
    this.seenTime = 0;
    this.visible = false;
    this.thinkT = Math.random() * 0.3;
    this.path = null;
    this.pathIdx = 0;
    this.dest = null;
    this.running = false;
    this.crouch = 0;
    this.wantCrouch = false;
    this.walkPhase = Math.random() * 6;
    this.moveSpeed = 0;
    this.burstLeft = 0;
    this.fireT = 1 + Math.random();
    this.ammo = this.T.mag || 0;
    this.reloadT = 0;
    this.repositionT = 2 + Math.random() * 3;
    this.grenadeT = 12 + Math.random() * 15;
    this.stuckT = 0;
    this.lastPos = this.pos.clone();
    this.deathT = 0;
    this.flinch = 0;
    this.down = 0;
    this.followSlot = opts.slot ?? 0;
    this.escort = false;
    this.invuln = !!opts.invuln;
    this.lookYaw = this.yaw;
    this.idleLook = 0;
    this.velY = 0;
    if (this.T.gun) {
      const gun = worldGun(WEAPONS[this.T.gun].model);
      gun.position.set(0.1, 0.46, -0.2);
      this.model.torso.add(gun);
      this.gun = gun;
      this.muzzleLocal = gun.userData.muzzle.clone();
    }
    if (this.isStatic) this.wantCrouch = !!opts.crouch;
    this.model.root.position.copy(this.pos);
    this.model.root.rotation.y = this.yaw;
    G.scene.add(this.model.root);
  }

  get eye() { return _v.set(this.pos.x, this.pos.y + (this.crouch > 0.5 ? 1.15 : 1.62), this.pos.z); }
  chest(out = new THREE.Vector3()) { return out.set(this.pos.x, this.pos.y + (this.crouch > 0.5 ? 0.85 : 1.25), this.pos.z); }
  muzzle(out = new THREE.Vector3()) {
    if (!this.gun) return this.chest(out);
    this.model.root.updateMatrixWorld(true);
    return this.gun.localToWorld(out.copy(this.muzzleLocal));
  }

  // Ray vs simplified hitboxes. Returns { t, part } or null.
  rayHit(o, d, maxT) {
    if (!this.alive) return null;
    const c = this.crouch > 0.5;
    const s = this.type === 'boss' ? 1.12 : 1;
    const hy = this.pos.y + (c ? 1.18 : 1.68) * s;
    // quick reject
    const dx = this.pos.x - o.x, dz = this.pos.z - o.z;
    const tc = dx * d.x + dz * d.z;
    if (tc < -1 || tc > maxT + 1) return null;
    let best = null;
    const tHead = raySphere(o, d, this.pos.x, hy, this.pos.z, 0.16 * s);
    if (tHead >= 0 && tHead < maxT) best = { t: tHead, part: 'head' };
    const tBody = rayCapsule(o, d, this.pos.x, this.pos.z, this.pos.y + (c ? 0.55 : 0.95) * s, this.pos.y + (c ? 1.02 : 1.48) * s, 0.27 * s);
    if (tBody >= 0 && tBody < maxT && (!best || tBody < best.t)) best = { t: tBody, part: 'body' };
    const tLeg = rayCapsule(o, d, this.pos.x, this.pos.z, this.pos.y + 0.05, this.pos.y + (c ? 0.55 : 0.95) * s, 0.2 * s);
    if (tLeg >= 0 && tLeg < maxT && (!best || tLeg < best.t)) best = { t: tLeg, part: 'leg' };
    return best;
  }

  damage(amount, from, attacker = null, part = 'body') {
    if (!this.alive) return false;
    if (this.invuln || this.team === 'ally') {
      if (this.team === 'ally') {
        this.hp -= amount;
        if (this.hp <= 0 && this.down <= 0) { this.down = 9; this.hp = this.maxHp; }
      }
      return false;
    }
    if (this.T.armor && part !== 'head') amount *= 1 - this.T.armor;
    this.hp -= amount;
    this.flinch = 0.25;
    if (from) {
      if (this.state !== 'combat') this.enterCombat(attacker, from);
      else if (attacker && (!this.target || !this.visible)) { this.target = attacker; this.lastSeen.copy(from); this.lastSeenT = this.G.time; }
    }
    if (this.hp <= 0) { this.die(from, part); return true; }
    return false;
  }

  die(from, part) {
    this.alive = false;
    this.state = 'dead';
    this.deathT = 0;
    this.fallDir = from ? Math.atan2(this.pos.x - from.x, this.pos.z - from.z) : Math.random() * 6.28;
    this.fallBack = Math.random() < 0.6;
    if (this.enc) this.enc.onDeath(this);
    this.G.onSoldierDeath(this, part);
  }

  enterCombat(target, pos) {
    if (!this.alive || this.team === 'civ') return;
    this.state = 'combat';
    if (target) this.target = target;
    if (pos) { this.lastSeen.copy(pos); this.lastSeenT = this.G.time; }
    this.repositionT = 0.3 + Math.random() * 0.8;
    this.awareness = 1;
    if (this.enc && !this.enc.alerted) this.enc.alert(this.target, this.lastSeen);
  }

  hearNoise(pos, radius) {
    if (!this.alive || this.team !== 'enemy') return;
    const d = this.pos.distanceTo(pos);
    if (d > radius) return;
    if (this.state === 'combat') return;
    if (d < radius * 0.5) this.enterCombat(this.G.playerEntity, pos);
    else { this.state = 'alert'; this.lastSeen.copy(pos); this.lastSeenT = this.G.time; this.alertT = 12; this.setDest(pos.x + (Math.random() - 0.5) * 8, pos.z + (Math.random() - 0.5) * 8, false); }
  }

  setDest(x, z, run) {
    this.running = run;
    const G = this.G;
    if (this.isStatic) return;
    this.dest = new THREE.Vector3(x, 0, z);
    if (G.nav.clearLine(this.pos.x, this.pos.z, x, z)) { this.path = [[x, z]]; this.pathIdx = 0; return; }
    if (G.pathBudget > 0) {
      G.pathBudget--;
      const p = G.nav.findPath(this.pos.x, this.pos.z, x, z, 4000);
      this.path = p; this.pathIdx = 0;
    } else { this.path = null; this._wantPath = true; }
  }

  // --- perception
  canSee(ent, range, fovCos) {
    const e = this.eye;
    const tp = ent.aimPoint ? ent.aimPoint(_v2) : _v2.copy(ent.pos).setY(ent.pos.y + 1.2);
    const dx = tp.x - e.x, dy = tp.y - e.y, dz = tp.z - e.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d > range) return false;
    if (fovCos > -1) {
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      if ((dx * fx + dz * fz) / (Math.hypot(dx, dz) || 1) < fovCos) return false;
    }
    return this.G.coll.lineOfSight(e.x, e.y, e.z, tp.x, tp.y, tp.z, skipSoft);
  }

  think(dt) {
    const G = this.G;
    if (this.team === 'civ' || this.type === 'civilian') return;
    // pick visible target
    const night = G.atmo.night;
    const baseRange = (this.T.sniper ? 320 : 150) * (1 - night * 0.55);
    const candidates = this.team === 'enemy' ? G.enemyTargets() : G.allyTargets(this);
    let best = null, bestD = 1e9;
    const fov = this.state === 'combat' ? -1 : 0.25;
    for (const c of candidates) {
      const d = c.pos.distanceTo(this.pos);
      if (d > baseRange * (c.firing ? 1.6 : 1) || d >= bestD) continue;
      if (c === G.playerEntity && G.player.hiddenK) { /* nothing */ }
      if (this.canSee(c, baseRange * (c.firing ? 1.6 : 1), fov)) { best = c; bestD = d; }
    }
    if (best) {
      if (this.state !== 'combat') {
        // awareness build-up
        let rate = 1 / (0.35 + bestD / 38);
        if (best === G.playerEntity) {
          const P = G.player;
          rate *= P.crouched ? 0.55 : 1;
          rate *= P.sprinting ? 1.5 : 1;
          rate *= best.firing ? 3 : 1;
          rate *= 1 - night * 0.45;
          rate *= G.diff.detect;
        }
        this.awareness += rate * dt;
        if (this.awareness >= 1) this.enterCombat(best, best.pos);
        else if (this.awareness > 0.35 && this.state !== 'alert') {
          this.state = 'alert'; this.alertT = 10; this.lastSeen.copy(best.pos); this.lastSeenT = G.time;
        }
        this.lookYaw = Math.atan2(-(best.pos.x - this.pos.x), -(best.pos.z - this.pos.z));
      } else {
        if (this.target !== best && (!this.visible || bestD < this.target?.pos.distanceTo(this.pos) * 0.6)) { this.target = best; this.seenTime = 0; }
      }
      if (this.target === best) { this.visible = true; this.lastSeen.copy(best.pos); this.lastSeenT = G.time; }
      else this.visible = this.target && this.target.alive !== false && this.canSee(this.target, baseRange * 1.4, -1);
    } else {
      this.visible = false;
      if (this.state !== 'combat') this.awareness = Math.max(0, this.awareness - dt * 0.15);
    }
  }

  update(dt) {
    const G = this.G;
    if (!this.alive) { this.animateDeath(dt); return; }
    if (this.down > 0) { this.down -= dt; this.animate(dt, 0); this.model.hips.position.y = 0.35; this.model.torso.rotation.x = -0.6; return; }
    this.thinkT -= dt;
    if (this.thinkT <= 0) { this.thinkT = 0.2 + Math.random() * 0.12; this.think(0.26); }
    if (this.flinch > 0) this.flinch -= dt;
    if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) this.ammo = this.T.mag; }
    if (this.team === 'ally') this.allyBrain(dt);
    else if (this.type === 'civilian') this.civBrain(dt);
    else this.enemyBrain(dt);
    // movement
    let speed = 0;
    if (this._wantPath && this.dest && G.pathBudget > 0) { this._wantPath = false; this.setDest(this.dest.x, this.dest.z, this.running); }
    if (this.path && this.pathIdx < this.path.length && !this.isStatic) {
      const [tx, tz] = this.path[this.pathIdx];
      const dx = tx - this.pos.x, dz = tz - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.6) { this.pathIdx++; }
      else {
        speed = (this.running ? this.T.speed * 1.45 : this.T.speed * 0.55) * (this.crouch > 0.5 ? 0.6 : 1);
        const step = Math.min(d, speed * dt);
        this.pos.x += (dx / d) * step; this.pos.z += (dz / d) * step;
        if (this.state !== 'combat' || !this.visible) this.lookYaw = Math.atan2(-dx, -dz);
      }
      if (this.pathIdx >= this.path.length) this.path = null;
      // stuck detection
      this.stuckT += dt;
      if (this.stuckT > 1.5) {
        if (this.pos.distanceTo(this.lastPos) < 0.4 && this.path) { this.path = null; this.repositionT = 0; this.idleLook = 0; }
        this.lastPos.copy(this.pos); this.stuckT = 0;
      }
    }
    if (!this.isStatic) {
      G.coll.resolve(this.pos, 0.33, 1.7, 0.6);
      const gy = G.coll.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.1, 0.6);
      if (gy < this.pos.y - 0.05) { this.velY -= 20 * dt; this.pos.y = Math.max(gy, this.pos.y + this.velY * dt); }
      else { this.pos.y = gy; this.velY = 0; }
      if (G.terrain.heightAt(this.pos.x, this.pos.z) < -1.3) { this.pos.copy(this.lastPos); this.path = null; }
    }
    // turning
    let dy = this.lookYaw - this.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    this.yaw += dy * Math.min(1, dt * 6);
    this.crouch += ((this.wantCrouch ? 1 : 0) - this.crouch) * Math.min(1, dt * 6);
    this.moveSpeed = speed;
    const distToCam = this.pos.distanceTo(G.camera.position);
    this.animate(dt, speed, distToCam);
  }

  // ---------------- enemy behaviour
  enemyBrain(dt) {
    const G = this.G;
    if (this.state === 'idle') {
      this.wantCrouch = this.isStatic && this.wantCrouch;
      this.idleLook -= dt;
      if (this.idleLook <= 0) { this.idleLook = 3 + Math.random() * 5; this.lookYaw = this.yaw + (Math.random() - 0.5) * 2.2; }
      if (!this.isStatic && !this.path && Math.random() < dt * 0.05) {
        const a = Math.random() * 6.28, r = 2 + Math.random() * 6;
        const x = this.home.x + Math.cos(a) * r, z = this.home.z + Math.sin(a) * r;
        if (G.nav.walkable(x, z)) this.setDest(x, z, false);
      }
    } else if (this.state === 'patrol') {
      if (!this.path) {
        const p = this.patrol[this.patrolIdx % this.patrol.length];
        this.patrolIdx++;
        this.setDest(p[0], p[1], false);
      }
    } else if (this.state === 'alert') {
      this.alertT -= dt;
      this.wantCrouch = false;
      if (!this.path && Math.random() < dt * 0.4) {
        const x = this.lastSeen.x + (Math.random() - 0.5) * 14, z = this.lastSeen.z + (Math.random() - 0.5) * 14;
        if (G.nav.walkable(x, z)) this.setDest(x, z, false);
      }
      if (this.alertT <= 0) { this.state = this.patrol ? 'patrol' : 'idle'; this.awareness = 0; }
    } else if (this.state === 'combat') this.combat(dt);
  }

  combat(dt) {
    const G = this.G;
    const tgt = this.target;
    if (!tgt || tgt.alive === false) { this.target = null; this.visible = false; }
    const since = G.time - this.lastSeenT;
    const tp = this.lastSeen;
    const dist = this.pos.distanceTo(tp);
    // facing
    if (this.visible && tgt) this.lookYaw = Math.atan2(-(tgt.pos.x - this.pos.x), -(tgt.pos.z - this.pos.z));
    else if (!this.path) this.lookYaw = Math.atan2(-(tp.x - this.pos.x), -(tp.z - this.pos.z));
    // reposition
    this.repositionT -= dt;
    if (!this.isStatic && this.repositionT <= 0 && this.reloadT <= 0) {
      this.repositionT = this.T.rusher ? 1.5 : 4 + Math.random() * 4;
      if (this.T.rusher || (this.T.aggressive && dist > 12)) {
        const a = Math.random() * 6.28;
        this.setDest(tp.x + Math.cos(a) * 3, tp.z + Math.sin(a) * 3, true);
      } else if (since > 6) {
        // flank / search towards last known position
        const a = Math.random() * 6.28;
        this.setDest(tp.x + Math.cos(a) * 6, tp.z + Math.sin(a) * 6, true);
      } else this.pickCover(tp, dist);
    }
    // stance
    if (this.reloadT > 0) this.wantCrouch = true;
    else if (!this.path) this.wantCrouch = this.coverCrouch ?? (Math.random() < 0.4);
    else this.wantCrouch = false;
    // shooting
    this.fireT -= dt;
    if (this.visible && tgt && this.reloadT <= 0 && this.flinch <= 0) {
      this.seenTime += dt;
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const dx = tgt.pos.x - this.pos.x, dz = tgt.pos.z - this.pos.z;
      const facing = (dx * fx + dz * fz) / (Math.hypot(dx, dz) || 1);
      if (facing > 0.92 && this.fireT <= 0 && this.pos.distanceTo(tgt.pos) < this.T.range * 1.3) {
        if (this.burstLeft <= 0) this.burstLeft = this.T.burst[0] + Math.floor(Math.random() * (this.T.burst[1] - this.T.burst[0] + 1));
        G.combat.aiShot(this, tgt);
        this.ammo--;
        this.burstLeft--;
        this.fireT = 60 / this.T.rpm;
        if (this.burstLeft <= 0) this.fireT = 0.5 + Math.random() * 1.1 * G.diff.pause;
        if (this.ammo <= 0) { this.reloadT = 2.4; this.burstLeft = 0; }
      }
    } else this.seenTime = Math.max(0, this.seenTime - dt * 0.5);
    // grenades
    this.grenadeT -= dt;
    if (this.grenadeT <= 0 && !this.visible && since > 2.5 && since < 15 && dist > 9 && dist < 32 && G.enemyGrenadeT <= 0 && this.team === 'enemy') {
      this.grenadeT = 18 + Math.random() * 15;
      G.enemyGrenadeT = 9 * G.diff.pause;
      G.combat.aiGrenade(this, tp);
    }
    // give up searching
    if (since > 40 && !this.visible) { this.state = 'alert'; this.alertT = 15; }
  }

  pickCover(tp, dist) {
    const G = this.G;
    const want = this.T.sniper ? 80 : Math.min(this.T.range * 0.45, 35);
    let best = null, bestS = -1e9;
    const eyeT = _v2.set(tp.x, tp.y + 1.6, tp.z);
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * 6.28, r = 3 + Math.random() * 10;
      const x = this.pos.x + Math.cos(a) * r, z = this.pos.z + Math.sin(a) * r;
      if (!G.nav.walkable(x, z)) continue;
      const gy = G.terrain.heightAt(x, z);
      const d = Math.hypot(tp.x - x, tp.z - z);
      let s = -Math.abs(d - want) * 0.25 - r * 0.15;
      const lowBlocked = !G.coll.lineOfSight(eyeT.x, eyeT.y, eyeT.z, x, gy + 0.8, z);
      const highOpen = G.coll.lineOfSight(eyeT.x, eyeT.y, eyeT.z, x, gy + 1.55, z);
      if (lowBlocked && highOpen) s += 8; else if (lowBlocked) s += 2; else if (highOpen) s += 1;
      if (s > bestS) { bestS = s; best = [x, z, lowBlocked]; }
    }
    if (best) { this.setDest(best[0], best[1], dist < 60); this.coverCrouch = best[2]; }
  }

  // ---------------- ally behaviour
  allyBrain(dt) {
    const G = this.G, P = G.player;
    const ppos = P.pos;
    const yaw = P.yaw;
    const side = this.followSlot === 0 ? -1 : 1;
    const ox = Math.cos(yaw) * side * 3.2 + Math.sin(yaw) * 3.5, oz = -Math.sin(yaw) * side * 3.2 + Math.cos(yaw) * 3.5;
    const sx = ppos.x + ox, sz = ppos.z + oz;
    const dToP = Math.hypot(this.pos.x - ppos.x, this.pos.z - ppos.z);
    if (P.inVehicle) { this.model.root.visible = false; this.pos.set(ppos.x, ppos.y, ppos.z); this.path = null; return; }
    if (!this.model.root.visible) { this.model.root.visible = true; this.teleportNear(); }
    if (dToP > 70) { this.teleportNear(); return; }
    const engaged = this.visible && this.target && this.target.alive !== false;
    if (engaged) {
      this.lookYaw = Math.atan2(-(this.target.pos.x - this.pos.x), -(this.target.pos.z - this.pos.z));
      this.fireT -= dt;
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const dx = this.target.pos.x - this.pos.x, dz = this.target.pos.z - this.pos.z;
      const facing = (dx * fx + dz * fz) / (Math.hypot(dx, dz) || 1);
      this.wantCrouch = !this.path;
      if (facing > 0.9 && this.fireT <= 0 && this.reloadT <= 0) {
        if (this.burstLeft <= 0) this.burstLeft = this.T.burst[0] + Math.floor(Math.random() * 3);
        G.combat.aiShot(this, this.target);
        this.burstLeft--; this.ammo--;
        this.fireT = this.burstLeft > 0 ? 60 / this.T.rpm : 0.8 + Math.random() * 1.4;
        if (this.ammo <= 0) this.reloadT = 2.2;
      }
      if (dToP > 18 && !this.path) this.setDest(sx, sz, true);
    } else {
      this.wantCrouch = P.crouched;
      const dSlot = Math.hypot(this.pos.x - sx, this.pos.z - sz);
      if (dSlot > 3.5 && (!this.path || (this.dest && Math.hypot(this.dest.x - sx, this.dest.z - sz) > 4))) {
        const w = G.nav.nearestWalkable(sx, sz, 4);
        if (w) this.setDest(w[0], w[1], dSlot > 8 || P.sprinting);
      }
      if (!this.path) this.lookYaw = yaw + side * 0.4;
    }
  }

  teleportNear() {
    const G = this.G, P = G.player;
    for (let i = 0; i < 12; i++) {
      const a = P.yaw + (Math.random() - 0.5) * 1.6;
      const r = 4 + Math.random() * 4;
      const x = P.pos.x + Math.sin(a) * r, z = P.pos.z + Math.cos(a) * r;
      if (G.nav.walkable(x, z)) {
        this.pos.set(x, G.coll.groundAt(x, z, P.pos.y + 2), z);
        this.path = null;
        this.lastPos.copy(this.pos);
        return;
      }
    }
    this.pos.copy(P.pos);
  }

  civBrain(dt) {
    const G = this.G, P = G.player;
    if (!this.escort) { this.wantCrouch = true; return; }
    this.wantCrouch = false;
    const d = this.pos.distanceTo(P.pos);
    if (d > 3.5 && (!this.path || Math.random() < dt)) {
      const w = G.nav.nearestWalkable(P.pos.x + Math.sin(P.yaw) * 2, P.pos.z + Math.cos(P.yaw) * 2, 4);
      if (w) this.setDest(w[0], w[1], d > 7);
    }
    if (d > 60) { this.teleportNear(); }
  }

  aimPoint(out) { return this.chest(out); }

  // ---------------- animation
  animate(dt, speed, distToCam = 0) {
    const m = this.model;
    m.root.position.copy(this.pos);
    m.root.rotation.y = this.yaw;
    if (distToCam > 160) return;
    const c = this.crouch;
    if (speed > 0.1) this.walkPhase += dt * speed * 2.2;
    const amp = Math.min(1, speed / 3) * (1 - c * 0.5);
    const s = Math.sin(this.walkPhase);
    m.hips.position.y = 0.95 - c * 0.38 + Math.abs(Math.cos(this.walkPhase)) * 0.04 * amp;
    for (let i = 0; i < 2; i++) {
      const ph = i === 0 ? s : -s;
      const L = m.legs[i];
      L.th.rotation.x = ph * 0.65 * amp - c * (i === 0 ? 1.5 : 0.9);
      L.kn.rotation.x = Math.max(0, -Math.sin(this.walkPhase + (i === 0 ? 0 : Math.PI) - 0.8)) * 1.1 * amp + c * (i === 0 ? 1.55 : 1.9);
    }
    // aim pitch toward target
    let pitch = 0;
    if (this.state === 'combat' && this.target && this.visible) {
      const dx = this.target.pos.x - this.pos.x, dz = this.target.pos.z - this.pos.z;
      pitch = Math.atan2((this.target.pos.y + 1.0) - (this.pos.y + 1.4), Math.hypot(dx, dz));
    }
    this.aimPitch += (pitch - this.aimPitch) * Math.min(1, dt * 6);
    m.torso.rotation.x = this.aimPitch + (this.flinch > 0 ? -0.25 : 0) + (this.state !== 'combat' && this.team === 'enemy' ? -0.3 : 0) + amp * 0.12;
    m.torso.rotation.y = 0;
    m.root.rotation.x = 0; m.root.rotation.z = 0;
  }

  animateDeath(dt) {
    const m = this.model;
    this.deathT += dt;
    const k = Math.min(1, this.deathT / 0.7);
    const e = k * k;
    m.root.position.copy(this.pos);
    const dir = this.fallBack ? 1 : -1;
    m.root.rotation.set(dir * e * 1.45, this.yaw, 0, 'YXZ');
    m.hips.position.y = 0.95 - e * 0.55;
    m.torso.rotation.x = -e * 0.3 * dir;
    m.legs[0].kn.rotation.x = e * 0.9; m.legs[1].kn.rotation.x = e * 0.4;
    m.legs[0].th.rotation.x = -e * 0.4;
    if (this.deathT > 50 && this.pos.distanceTo(this.G.camera.position) > 60) this.remove();
  }

  remove() {
    this.removed = true;
    this.G.scene.remove(this.model.root);
  }
}

function skipSoft(b) { return b.tag === 'tree' && Math.random() < 0.5; }

function raySphere(o, d, cx, cy, cz, r) {
  const ox = o.x - cx, oy = o.y - cy, oz = o.z - cz;
  const b = ox * d.x + oy * d.y + oz * d.z;
  const c = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : -1;
}
function rayCapsule(o, d, cx, cz, y0, y1, r) {
  // infinite vertical cylinder then clamp, plus end spheres
  const ox = o.x - cx, oz = o.z - cz;
  const a = d.x * d.x + d.z * d.z;
  let best = -1;
  if (a > 1e-8) {
    const b = 2 * (ox * d.x + oz * d.z), c = ox * ox + oz * oz - r * r;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / (2 * a);
      const y = o.y + d.y * t;
      if (t >= 0 && y >= y0 && y <= y1) best = t;
    }
  }
  for (const yy of [y0, y1]) {
    const t = raySphere(o, d, cx, yy, cz, r);
    if (t >= 0 && (best < 0 || t < best)) best = t;
  }
  return best;
}

// ------------------------------------------------------------------ encounters
export class Encounter {
  constructor(G, id, specs, opts = {}) {
    this.G = G;
    this.id = id;
    this.specs = specs;
    this.soldiers = [];
    this.spawned = false;
    this.alerted = false;
    this.kills = 0;
    this.center = opts.center || new THREE.Vector3(specs[0].x, 0, specs[0].z);
    this.onClear = opts.onClear || null;
    this.cleared = false;
    this.persistent = opts.persistent ?? true;
  }
  spawn() {
    if (this.spawned) return this;
    this.spawned = true;
    for (const s of this.specs) {
      const sol = new Soldier(this.G, { ...s, team: 'enemy', enc: this });
      this.soldiers.push(sol);
      this.G.soldiers.push(sol);
    }
    return this;
  }
  add(spec) {
    const sol = new Soldier(this.G, { ...spec, team: 'enemy', enc: this });
    this.soldiers.push(sol);
    this.G.soldiers.push(sol);
    this.spawned = true;
    return sol;
  }
  alive() { return this.soldiers.filter((s) => s.alive).length; }
  alert(target, pos) {
    this.alerted = true;
    const G = this.G;
    for (const s of this.soldiers) {
      if (!s.alive || s.state === 'combat') continue;
      const delay = 0.4 + Math.random() * 1.6;
      G.after(delay, () => { if (s.alive && s.state !== 'combat') s.enterCombat(target || G.playerEntity, pos || G.player.pos); });
    }
  }
  onDeath() {
    this.kills++;
    if (!this.cleared && this.alive() === 0 && this.spawned) {
      this.cleared = true;
      if (this.onClear) this.onClear(this);
    }
  }
}
