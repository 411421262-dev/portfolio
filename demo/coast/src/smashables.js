// Breakable props (fences, cones, hay bales, lamp posts, XP boards) rendered with instancing.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './noise.js';
import { makeBoardTexture } from './textures.js';

const _m4 = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);

export class Smashables {
  constructor(scene, ground) {
    this.scene = scene;
    this.ground = ground;
    this.types = {};
    this.cell = 10;
    this.map = new Map();
    this.flying = [];
    this.rand = mulberry32(99);
    this.time = 0;
    this.defineDefaults();
  }

  defineDefaults() {
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.95 });
    const fenceParts = [
      new THREE.BoxGeometry(0.14, 1.2, 0.14).translate(-1.9, 0.6, 0),
      new THREE.BoxGeometry(0.14, 1.2, 0.14).translate(1.9, 0.6, 0),
      new THREE.BoxGeometry(4, 0.14, 0.06).translate(0, 0.95, 0),
      new THREE.BoxGeometry(4, 0.14, 0.06).translate(0, 0.5, 0),
    ];
    this.defineType('fence', [{ geo: mergeGeometries(fenceParts), mat: wood }], { radius: 1.6, mass: 0.015, points: 120, respawn: true, name: '圍欄' });

    const coneMat = new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.6 });
    const cone = mergeGeometries([
      new THREE.ConeGeometry(0.28, 0.75, 12).translate(0, 0.42, 0),
      new THREE.BoxGeometry(0.55, 0.06, 0.55).translate(0, 0.03, 0),
    ].map((g) => g.toNonIndexed()));
    this.defineType('cone', [{ geo: cone, mat: coneMat }], { radius: 0.4, mass: 0.002, points: 60, respawn: true, name: '三角錐' });

    const hayMat = new THREE.MeshStandardMaterial({ color: 0xd8b85a, roughness: 1 });
    const bale = new THREE.CylinderGeometry(0.8, 0.8, 1.3, 14).rotateZ(Math.PI / 2).translate(0, 0.8, 0);
    this.defineType('bale', [{ geo: bale, mat: hayMat }], { radius: 1.0, mass: 0.05, points: 150, respawn: true, name: '乾草捆' });

    const poleMat = new THREE.MeshStandardMaterial({ color: 0x6f747a, metalness: 0.6, roughness: 0.4 });
    this.lampHeadMat = new THREE.MeshStandardMaterial({ color: 0xfff8e8, emissive: 0xffd9a0, emissiveIntensity: 0 });
    const pole = mergeGeometries([
      new THREE.CylinderGeometry(0.1, 0.16, 8, 8).translate(0, 4, 0),
      new THREE.BoxGeometry(0.12, 0.12, 2.2).translate(0, 7.9, 1.0),
    ].map((g) => g.toNonIndexed()));
    const head = new THREE.BoxGeometry(0.45, 0.18, 0.9).translate(0, 7.8, 2.0);
    this.defineType('lamp', [{ geo: pole, mat: poleMat }, { geo: head, mat: this.lampHeadMat, noShadow: true }], { radius: 0.35, mass: 0.06, points: 100, respawn: true, name: '路燈' });

    const boardTex = makeBoardTexture();
    const boardFront = new THREE.MeshStandardMaterial({ map: boardTex, emissive: 0xffffff, emissiveMap: boardTex, emissiveIntensity: 0.35, roughness: 0.6 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x2c2c34, metalness: 0.5, roughness: 0.5 });
    const posts = mergeGeometries([
      new THREE.BoxGeometry(0.2, 3.2, 0.2).translate(-1.6, 1.6, 0),
      new THREE.BoxGeometry(0.2, 3.2, 0.2).translate(1.6, 1.6, 0),
    ]);
    const panel = new THREE.BoxGeometry(4.2, 2.1, 0.12).translate(0, 3.3, 0);
    this.defineType('board', [{ geo: posts, mat: postMat }, { geo: panel, mat: boardFront }], { radius: 2.2, mass: 0.03, points: 0, respawn: false, name: 'XP 看板' });
    this.boardMat = boardFront;
  }

  defineType(name, parts, opts) {
    this.types[name] = { name, parts, opts, items: [], meshes: [] };
  }

  add(typeName, x, z, ry = 0, extra = {}) {
    const type = this.types[typeName];
    const y = this.ground.height(x, z);
    const item = {
      type, index: type.items.length, x, y, z, ry, state: 0, scale: 1, timer: 0, respawnAt: 0,
      pos: new THREE.Vector3(x, y, z), quat: new THREE.Quaternion().setFromAxisAngle(UP, ry),
      vel: new THREE.Vector3(), ang: new THREE.Vector3(), ...extra,
    };
    type.items.push(item);
    const k = this.key(Math.floor(x / this.cell), Math.floor(z / this.cell));
    let list = this.map.get(k);
    if (!list) this.map.set(k, (list = []));
    list.push(item);
    return item;
  }

  key(cx, cz) { return (cx + 4096) * 8192 + (cz + 4096); }

  build() {
    for (const type of Object.values(this.types)) {
      if (!type.items.length) continue;
      for (const part of type.parts) {
        const mesh = new THREE.InstancedMesh(part.geo, part.mat, type.items.length);
        mesh.castShadow = !part.noShadow;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        this.scene.add(mesh);
        type.meshes.push(mesh);
      }
      for (const item of type.items) this.writeMatrix(item);
    }
  }

  writeMatrix(item) {
    const s = item.state === 2 ? 0 : item.scale;
    _s.setScalar(s);
    _m4.compose(item.pos, item.quat, _s);
    for (const mesh of item.type.meshes) {
      mesh.setMatrixAt(item.index, _m4);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // Test the car's collision circles against static props; returns the smashed items.
  check(circles, carVel) {
    const hits = [];
    const speed = Math.hypot(carVel.x, carVel.z);
    for (const c of circles) {
      const cx0 = Math.floor((c.x - c.r - 3) / this.cell), cx1 = Math.floor((c.x + c.r + 3) / this.cell);
      const cz0 = Math.floor((c.z - c.r - 3) / this.cell), cz1 = Math.floor((c.z + c.r + 3) / this.cell);
      for (let cz = cz0; cz <= cz1; cz++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const list = this.map.get(this.key(cx, cz));
          if (!list) continue;
          for (const item of list) {
            if (item.state !== 0) continue;
            if (Math.abs(c.y - item.y) > 4) continue;
            const rr = c.r + item.type.opts.radius;
            if ((c.x - item.x) ** 2 + (c.z - item.z) ** 2 > rr * rr) continue;
            this.smash(item, carVel, speed);
            hits.push(item);
          }
        }
      }
    }
    return hits;
  }

  smash(item, carVel, speed) {
    const r = this.rand;
    item.state = 1;
    item.timer = 0;
    item.vel.set(
      carVel.x * (0.9 + r() * 0.4) + (r() - 0.5) * speed * 0.3,
      2.5 + speed * (0.12 + r() * 0.12),
      carVel.z * (0.9 + r() * 0.4) + (r() - 0.5) * speed * 0.3,
    );
    item.ang.set((r() - 0.5) * speed * 0.5, (r() - 0.5) * speed * 0.3, (r() - 0.5) * speed * 0.5);
    this.flying.push(item);
    if (item.onSmash) item.onSmash(item);
  }

  update(dt, playerPos) {
    this.time += dt;
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const it = this.flying[i];
      it.timer += dt;
      if (it.state === 1) {
        it.vel.y -= 9.81 * dt;
        it.pos.addScaledVector(it.vel, dt);
        const gh = this.ground.height(it.pos.x, it.pos.z);
        if (it.pos.y < gh) {
          it.pos.y = gh;
          if (it.vel.y < 0) it.vel.y *= -0.3;
          it.vel.x *= 0.6; it.vel.z *= 0.6;
          it.ang.multiplyScalar(0.6);
        }
        it.vel.multiplyScalar(1 - 0.4 * dt);
        const w = it.ang.length();
        if (w > 1e-4) {
          _q.setFromAxisAngle(_s.copy(it.ang).divideScalar(w), w * dt);
          it.quat.premultiply(_q);
        }
        if (it.timer > 6) it.scale = Math.max(0, 1 - (it.timer - 6));
        if (it.timer > 7) {
          it.state = 2;
          it.respawnAt = it.type.opts.respawn ? this.time + 50 : Infinity;
        }
        this.writeMatrix(it);
      } else if (it.state === 2) {
        if (this.time > it.respawnAt && (playerPos.x - it.x) ** 2 + (playerPos.z - it.z) ** 2 > 150 * 150) {
          it.state = 0;
          it.scale = 1;
          it.pos.set(it.x, it.y, it.z);
          it.quat.setFromAxisAngle(UP, it.ry);
          it.vel.set(0, 0, 0);
          this.writeMatrix(it);
          if (it.onRespawn) it.onRespawn(it);
          this.flying.splice(i, 1);
        } else if (it.respawnAt === Infinity) {
          this.flying.splice(i, 1);
        }
      }
    }
  }

  // Remove an item permanently (e.g. XP boards already collected in a previous session).
  hide(item) {
    item.state = 2;
    item.respawnAt = Infinity;
    this.writeMatrix(item);
  }

  setNight(night) {
    this.lampHeadMat.emissiveIntensity = night * 4;
  }
}
