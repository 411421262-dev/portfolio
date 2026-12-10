// Hitscan resolution, AI shots, grenades, rockets, explosions, weapon pickups.
import * as THREE from 'three';
import { WEAPONS, worldGun } from './weapons.js';

const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function surfOf(hit, terrain) {
  if (!hit) return 'dirt';
  if (hit.terrain) return 'terrain';
  const b = hit.shape;
  if (b.tag === 'tree') return 'wood';
  if (b.tag === 'barrel' || b.tag === 'jammer' || b.tag === 'gate') return 'metal';
  return b.surf || 'concrete';
}

export class Combat {
  constructor(G) {
    this.G = G;
    this.projectiles = [];
    this.pickups = [];
    this.grenadeGeo = new THREE.SphereGeometry(0.06, 10, 8);
    this.grenadeMat = new THREE.MeshStandardMaterial({ color: 0x4f553f, roughness: 0.7 });
    const rg = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 8), new THREE.MeshStandardMaterial({ color: 0x4f553f, roughness: 0.7 }));
    body.rotation.x = Math.PI / 2; rg.add(body);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 8), new THREE.MeshStandardMaterial({ color: 0x3a3d30, roughness: 0.6 }));
    tip.rotation.x = -Math.PI / 2; tip.position.z = -0.33; rg.add(tip);
    this.rocketProto = rg;
  }

  terrainSurf(p) { return this.G.terrain.surfaceAt(p.x, p.z); }

  // ---------------------------------------------------------------- player hitscan
  playerShot(origin, dir, def, shotIndex, first) {
    const G = this.G;
    const maxT = 700;
    const own = G.player.inVehicle;
    const hit = G.coll.raycast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, maxT, own ? { skip: (b) => b.data === own } : null);
    let tWorld = hit ? hit.t : maxT;
    // water surface
    let water = false;
    if (dir.y < 0 && origin.y > 0) {
      const tw = origin.y / -dir.y;
      if (tw < tWorld) { tWorld = tw; water = true; }
    }
    let best = null;
    for (const s of G.soldiers) {
      if (!s.alive || s.team === 'ally' || s.type === 'civilian') continue;
      const h = s.rayHit(origin, dir, tWorld);
      if (h && (!best || h.t < best.t)) best = { ...h, s };
    }
    const muzzle = G.player.muzzleWorld(tmpC);
    if (best) {
      const s = best.s;
      const p = origin.clone().addScaledVector(dir, best.t);
      const dist = best.t;
      const [r0, r1] = def.range;
      const fall = dist <= r0 ? 1 : dist >= r1 ? def.minMul : 1 - ((dist - r0) / (r1 - r0)) * (1 - def.minMul);
      let dmg = def.dmg * fall * (best.part === 'head' ? def.head : best.part === 'leg' ? 0.8 : 1);
      const killed = s.damage(dmg, origin, G.playerEntity, best.part);
      G.fx.impact(p, dir.clone().negate(), 'flesh');
      if (first) G.audio.impact('flesh', p);
      G.hud.hitmarker(killed, false, best.part === 'head');
      G.audio.hitmarker(killed);
      G.stats.hits++;
      if (killed) G.onPlayerKill(s, best.part === 'head', dist);
      if (def.tracerEvery && shotIndex % def.tracerEvery === 0) G.fx.tracer(muzzle, p);
      return;
    }
    const p = origin.clone().addScaledVector(dir, tWorld);
    if (water) { G.fx.impact(p, UP, 'water'); if (first) G.audio.impact('water', p); }
    else if (hit) {
      const n = tmpA.set(hit.nx, hit.ny, hit.nz);
      let surf = surfOf(hit);
      if (surf === 'terrain') surf = this.terrainSurf(p);
      G.fx.impact(p, n, surf);
      if (first) G.audio.impact(surf, p);
      if (hit.shape && hit.shape.tag === 'barrel' && hit.shape.data) this.damageBarrel(hit.shape.data, def.dmg);
      if (hit.shape && hit.shape.tag === 'vehicle' && hit.shape.data.alive) {
        hit.shape.data.damage(def.dmg, 'bullet', G.playerEntity);
        if (hit.shape.data.team === 'enemy') G.hud.hitmarker(false, true);
      }
    }
    if (def.tracerEvery && shotIndex % def.tracerEvery === 0) G.fx.tracer(muzzle, p);
    // near-miss suppression alerts enemies
    for (const s of G.soldiers) {
      if (!s.alive || s.team !== 'enemy' || s.state === 'combat') continue;
      tmpB.copy(s.pos).sub(origin);
      const along = tmpB.dot(dir);
      if (along < 0 || along > tWorld) continue;
      const perp = tmpB.addScaledVector(dir, -along).length();
      if (perp < 4) s.enterCombat(G.playerEntity, G.player.pos);
    }
  }

  playerMelee() {
    const G = this.G, P = G.player;
    const cam = G.camera;
    const fwd = cam.getWorldDirection(tmpA);
    let best = null, bestD = 2.6;
    for (const s of G.soldiers) {
      if (!s.alive || s.team !== 'enemy') continue;
      const d = s.pos.distanceTo(P.pos);
      if (d > bestD) continue;
      tmpB.copy(s.pos).sub(P.pos).setY(0).normalize();
      if (tmpB.dot(tmpC.copy(fwd).setY(0).normalize()) < 0.45) continue;
      best = s; bestD = d;
    }
    if (best) {
      best.damage(999, P.pos, G.playerEntity, 'body');
      G.fx.impact(best.chest(tmpB), fwd.clone().negate(), 'flesh');
      G.audio.impact('flesh', best.pos);
      G.hud.hitmarker(true);
      G.audio.hitmarker(true);
      G.onPlayerKill(best, false, bestD, true);
      G.shake(0.2);
    }
  }

  // ---------------------------------------------------------------- AI shots
  aiShot(s, tgt) {
    const G = this.G;
    const from = s.muzzle(new THREE.Vector3());
    const isPlayer = tgt === G.playerEntity;
    const tp = tgt.aimPoint(new THREE.Vector3());
    const dist = from.distanceTo(tp);
    const wdef = WEAPONS[s.T.gun];
    G.audio.shot(s.type === 'boss' ? 'lmg' : wdef.sound, from, false, s.team === 'ally' ? 0.75 : 1);
    const dir0 = tp.clone().sub(from).normalize();
    G.fx.muzzle(from, dir0, 0.8);
    if (s.team === 'enemy') G.markFiring(s);
    let acc = s.T.acc * (s.team === 'enemy' ? G.diff.acc : 1);
    acc *= THREE.MathUtils.clamp(1.15 - dist / (s.T.range * 1.15), 0.12, 1);
    acc *= Math.min(1, 0.15 + s.seenTime / 2.2);
    if (isPlayer) {
      const P = G.player;
      acc *= P.sprinting ? 0.5 : P.moveAmt > 0.3 ? 0.75 : 1;
      acc *= P.crouched ? 0.8 : 1;
      if (P.inVehicle) acc *= 1.1;
      // attack tokens: only a few enemies get to aim properly at the player at once
      const tok = this.tokens || (this.tokens = new Map());
      for (const [k, t] of tok) if (G.time - t > 1.6 || !k.alive) tok.delete(k);
      const max = G.diff.tokens;
      if (tok.has(s) || tok.size < max) tok.set(s, G.time);
      else acc *= 0.2;
    }
    if (s.flinch > 0) acc *= 0.5;
    const hit = Math.random() < acc;
    const aim = tp.clone();
    const side = new THREE.Vector3().crossVectors(dir0, UP).normalize();
    if (hit) aim.addScaledVector(side, (Math.random() - 0.5) * 0.2).y += (Math.random() - 0.5) * 0.25;
    else {
      const r = 0.7 + Math.random() * 1.6, a = Math.random() * Math.PI * 2;
      aim.addScaledVector(side, Math.cos(a) * r);
      aim.y += Math.sin(a) * r * 0.6;
    }
    const dir = aim.clone().sub(from);
    const len = dir.length();
    dir.divideScalar(len);
    const wh = G.coll.raycast(from.x, from.y, from.z, dir.x, dir.y, dir.z, hit ? len : len + 220);
    const showTracer = s.team === 'enemy' ? Math.random() < 0.75 : Math.random() < 0.5;
    if (wh && (!hit || wh.t < len - 0.3)) {
      const p = from.clone().addScaledVector(dir, wh.t);
      let surf = surfOf(wh);
      if (surf === 'terrain') surf = this.terrainSurf(p);
      if (wh.t < 300) G.fx.impact(p, tmpA.set(wh.nx, wh.ny, wh.nz), surf);
      if (showTracer) G.fx.tracer(from, p, 500, 0.022);
      if (wh.shape && wh.shape.tag === 'barrel' && wh.shape.data && s.team === 'ally') this.damageBarrel(wh.shape.data, 10);
      if (wh.shape && wh.shape.tag === 'vehicle' && wh.shape.data.alive && wh.shape.data.team !== s.team) wh.shape.data.damage(s.T.dmg * 0.6, 'bullet', s);
      this.whizCheck(from, dir, wh.t, s);
      return;
    }
    if (hit) {
      if (showTracer) G.fx.tracer(from, aim, 500, 0.022);
      if (isPlayer) G.player.damage(s.T.dmg * G.diff.dmg, from);
      else if (tgt.isVehicle) tgt.damage(s.T.dmg * 0.5, 'bullet', s);
      else {
        tgt.damage(s.T.dmg, from, s, Math.random() < 0.15 ? 'head' : 'body');
        G.fx.impact(aim, dir.clone().negate(), 'flesh');
      }
    } else {
      const end = from.clone().addScaledVector(dir, Math.min(len + 60, 260));
      if (showTracer) G.fx.tracer(from, end, 500, 0.022);
      this.whizCheck(from, dir, len + 60, s);
    }
  }

  whizCheck(from, dir, maxT, s) {
    const G = this.G;
    if (s.team !== 'enemy') return;
    const cam = G.camera.position;
    tmpB.copy(cam).sub(from);
    const along = tmpB.dot(dir);
    if (along < 0 || along > maxT) return;
    const perp = tmpB.addScaledVector(dir, -along).length();
    if (perp < 2.5) { G.audio.whiz(cam.clone().addScaledVector(dir, 3)); G.hud.suppress(0.25); }
  }

  // ---------------------------------------------------------------- projectiles
  throwGrenade(P, cam) {
    const dir = cam.getWorldDirection(new THREE.Vector3());
    const pos = cam.position.clone().addScaledVector(dir, 0.5).add(new THREE.Vector3(0, -0.1, 0));
    const vel = dir.multiplyScalar(19).add(new THREE.Vector3(0, 4, 0)).add(P.vel.clone().multiplyScalar(0.6));
    this.spawnGrenade(pos, vel, 'player', 2.8);
  }

  aiGrenade(s, target) {
    const from = s.chest(new THREE.Vector3()).add(new THREE.Vector3(0, 0.5, 0));
    const to = target.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4, 0, (Math.random() - 0.5) * 4));
    const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz);
    const T = 0.9 + d / 25;
    const vy = (to.y - from.y + 0.5 * 20 * T * T) / T;
    const vel = new THREE.Vector3(dx / T, vy, dz / T);
    this.spawnGrenade(from, vel, 'enemy', 3.6);
    this.G.say && Math.random() < 0.5 && this.G.hud.callout('手榴彈！');
  }

  spawnGrenade(pos, vel, owner, fuse) {
    const mesh = new THREE.Mesh(this.grenadeGeo, this.grenadeMat);
    mesh.castShadow = true;
    mesh.position.copy(pos);
    this.G.scene.add(mesh);
    this.projectiles.push({ kind: 'grenade', pos: pos.clone(), vel, owner, fuse, mesh, rest: false });
  }

  fireRocket(origin, dir, owner, ownerVehicle = null) {
    const mesh = this.rocketProto.clone();
    mesh.position.copy(origin);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
    this.G.scene.add(mesh);
    this.projectiles.push({ kind: 'rocket', pos: origin.clone(), vel: dir.clone().multiplyScalar(owner === 'player' ? 70 : 55), owner, life: 6, mesh, ownerVehicle });
    this.G.audio.shot('shotgun', owner === 'player' ? null : origin);
    this.G.fx.muzzle(origin, dir, 2);
    if (owner === 'player') this.G.alertNoise(this.G.player.pos, 180);
  }

  update(dt) {
    const G = this.G;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.kind === 'grenade') {
        p.fuse -= dt;
        if (p.fuse <= 0) {
          G.scene.remove(p.mesh);
          this.projectiles.splice(i, 1);
          this.explode(p.pos, 9, 260, p.owner === 'player' ? G.playerEntity : null, 1);
          continue;
        }
        if (!p.rest) {
          p.vel.y -= 20 * dt;
          const step = p.vel.clone().multiplyScalar(dt);
          const len = step.length();
          if (len > 1e-5) {
            const d = step.clone().divideScalar(len);
            const h = G.coll.raycast(p.pos.x, p.pos.y, p.pos.z, d.x, d.y, d.z, len + 0.06);
            if (h) {
              const n = new THREE.Vector3(h.nx, h.ny, h.nz);
              p.pos.addScaledVector(d, Math.max(0, h.t - 0.06));
              const vn = p.vel.dot(n);
              p.vel.addScaledVector(n, -1.45 * vn).multiplyScalar(0.55);
              if (Math.abs(vn) > 2) G.audio.bounce(p.pos);
              if (p.vel.length() < 0.6 && n.y > 0.6) p.rest = true;
            } else p.pos.add(step);
          }
          p.mesh.position.copy(p.pos);
          p.mesh.rotation.x += dt * 8;
        }
      } else if (p.kind === 'rocket') {
        p.life -= dt;
        p.vel.y -= 1.5 * dt;
        const step = p.vel.clone().multiplyScalar(dt);
        const len = step.length();
        const d = step.clone().divideScalar(len);
        let tHit = len;
        const h = G.coll.raycast(p.pos.x, p.pos.y, p.pos.z, d.x, d.y, d.z, len, p.ownerVehicle ? { skip: (b) => b.data === p.ownerVehicle } : null);
        if (h) tHit = h.t;
        for (const s of G.soldiers) {
          if (!s.alive || (p.owner === 'player' && s.team === 'ally')) continue;
          const sh = s.rayHit(p.pos, d, tHit);
          if (sh) tHit = Math.min(tHit, sh.t);
        }
        if (p.owner !== 'player') {
          const pc = G.camera.position;
          if (pc.distanceTo(p.pos) < 2.2) tHit = 0;
        }
        const water = p.pos.y + step.y < 0;
        if (tHit < len || p.life <= 0 || water) {
          const at = p.pos.clone().addScaledVector(d, Math.max(0, tHit - 0.1));
          G.scene.remove(p.mesh);
          this.projectiles.splice(i, 1);
          this.explode(at, 8, 420, p.owner === 'player' ? G.playerEntity : null, 1.2, true);
          continue;
        }
        p.pos.add(step);
        p.mesh.position.copy(p.pos);
        p.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), d);
        G.fx.smoke.spawn(p.pos.x, p.pos.y, p.pos.z, (Math.random() - 0.5) * 0.4, 0.3, (Math.random() - 0.5) * 0.4, 1.4, 0.3, 1.8, 0.75, 0.75, 0.75, 0.5, -0.2, 1);
        G.fx.add.spawn(p.pos.x, p.pos.y, p.pos.z, 0, 0, 0, 0.06, 0.6, 0.3, 1, 0.6, 0.2, 1);
      }
    }
    // pickups: auto ammo
    const P = G.player;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const k = this.pickups[i];
      k.life -= dt;
      if (k.life <= 0) { G.scene.remove(k.mesh); this.pickups.splice(i, 1); continue; }
      if (P.dead || P.inVehicle) continue;
      if (k.pos.distanceTo(P.pos) < 1.6) {
        const slot = G.weapons.slots.findIndex((w) => w && w.id === k.id);
        if (slot >= 0) {
          const w = G.weapons.slots[slot], d = WEAPONS[k.id];
          if (w.reserve < d.maxReserve) {
            w.reserve = Math.min(d.maxReserve, w.reserve + k.ammo);
            G.audio.mech('pickup');
            G.hud.toast(`+${k.ammo} ${d.name} 彈藥`);
            G.scene.remove(k.mesh); this.pickups.splice(i, 1);
          }
        }
      }
    }
  }

  dropWeapon(s) {
    if (!s.T.gun || s.T.boss) return;
    const id = s.T.gun;
    const mesh = worldGun(WEAPONS[id].model);
    const g = this.G.coll.groundAt(s.pos.x, s.pos.z, s.pos.y + 0.5);
    mesh.position.set(s.pos.x + (Math.random() - 0.5), g + 0.05, s.pos.z + (Math.random() - 0.5));
    mesh.rotation.set(0, Math.random() * 6.28, Math.PI / 2);
    this.G.scene.add(mesh);
    const d = WEAPONS[id];
    this.pickups.push({ id, mesh, pos: mesh.position, ammo: Math.ceil(d.mag * (0.8 + Math.random())), life: 120 });
    if (this.pickups.length > 30) { const o = this.pickups.shift(); this.G.scene.remove(o.mesh); }
  }

  nearestPickup(pos, r = 2.2) {
    let best = null, bd = r;
    for (const k of this.pickups) {
      const d = k.pos.distanceTo(pos);
      if (d < bd && !this.G.weapons.slots.some((w) => w && w.id === k.id)) { best = k; bd = d; }
    }
    return best;
  }

  takePickup(k) {
    const G = this.G, W = G.weapons;
    const d = WEAPONS[k.id];
    const slot = d.secondary ? 1 : 0;
    const old = W.slots[slot];
    if (old) {
      // drop the old one in place
      const mesh = worldGun(WEAPONS[old.id].model);
      mesh.position.copy(k.pos);
      mesh.rotation.set(0, Math.random() * 6.28, Math.PI / 2);
      G.scene.add(mesh);
      this.pickups.push({ id: old.id, mesh, pos: mesh.position, ammo: old.mag + old.reserve, life: 120 });
    }
    G.scene.remove(k.mesh);
    this.pickups.splice(this.pickups.indexOf(k), 1);
    W.slots[slot] = { id: k.id, mag: d.mag, reserve: Math.min(d.maxReserve, k.ammo + d.mag) };
    W.equip(slot);
    G.audio.mech('pickup');
  }

  damageBarrel(b, dmg) {
    if (!b.alive) return;
    b.hp -= dmg;
    if (b.hp <= 0) {
      b.alive = false;
      this.G.after(0.12 + Math.random() * 0.15, () => {
        this.G.scene.remove(b.mesh);
        this.G.coll.remove(b.box);
        this.explode(b.pos, 8, 300, this.G.playerEntity, 1.1);
        this.G.fx.addEmitter(b.pos, 8, 'fire');
      });
    }
  }

  // ---------------------------------------------------------------- explosions
  explode(pos, radius, maxDmg, owner, scale = 1, rocket = false) {
    const G = this.G;
    G.fx.explosion(pos, scale);
    G.audio.explosion(pos, scale);
    G.alertNoise(pos, 250);
    const camD = G.camera.position.distanceTo(pos);
    G.shake(Math.max(0, 1.2 - camD / 40) * scale);
    if (camD < radius * 1.4) G.hud.flashbang(Math.max(0, 1 - camD / (radius * 1.4)) * 0.35);
    const losFrom = tmpA.copy(pos).add(new THREE.Vector3(0, 0.6, 0));
    const fall = (d) => Math.pow(Math.max(0, 1 - d / radius), 1.15);
    // player
    const P = G.player;
    if (!P.dead) {
      const cp = P.chestPos(tmpB);
      const d = cp.distanceTo(pos);
      if (d < radius && (d < 2 || G.coll.lineOfSight(losFrom.x, losFrom.y, losFrom.z, cp.x, cp.y, cp.z))) {
        const self = owner === G.playerEntity;
        const k = P.inVehicle ? 0.4 : 1;
        P.damage(maxDmg * fall(d) * (self ? 0.55 : G.diff.dmg) * k, pos, true);
      }
    }
    for (const s of G.soldiers) {
      if (!s.alive) continue;
      const cp = s.chest(tmpB);
      const d = cp.distanceTo(pos);
      if (d > radius) continue;
      if (d > 2 && !G.coll.lineOfSight(losFrom.x, losFrom.y, losFrom.z, cp.x, cp.y, cp.z)) continue;
      if (s.team === 'ally' || s.type === 'civilian') { if (d < radius * 0.5 && s.team === 'ally') s.damage(80, pos); continue; }
      const killed = s.damage(maxDmg * fall(d) * (rocket ? 1.4 : 1), pos, owner, 'body');
      if (killed && owner === G.playerEntity) { G.hud.hitmarker(true); G.onPlayerKill(s, false, d, false, true); }
    }
    for (const v of G.vehicles) {
      if (!v.alive) continue;
      const d = v.pos.distanceTo(pos) - v.radius * 0.6;
      if (d < radius) v.damage(maxDmg * (rocket ? 2.2 : 1) * fall(Math.max(0, d)), 'explosive', owner);
    }
    for (const b of G.world.barrels) {
      if (!b.alive) continue;
      if (b.pos.distanceTo(pos) < radius * 0.7) this.damageBarrel(b, 100);
    }
  }
}
