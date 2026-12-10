// Builds every static structure of the peninsula: towns, port, fort, outposts,
// bridges, vegetation. Geometry is batched per material and 200 m chunk.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, fbm, noise2, smoothstep } from './noise.js';
import { LOC, ROADS, BRIDGES, HARBOR_RECT, PLAY_HALF, riverX, distToRoads, AREAS } from './layout.js';
import { riverDist } from './terrain.js';
import { worldGun, WEAPONS } from './weapons.js';

const FACES = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
];

class Batcher {
  constructor() { this.buckets = new Map(); }
  _b(mat, x, z) {
    const key = mat + '|' + Math.floor((x + 800) / 200) + ',' + Math.floor((z + 800) / 200);
    let b = this.buckets.get(key);
    if (!b) { b = { mat, pos: [], nor: [], uv: [], idx: [] }; this.buckets.set(key, b); }
    return b;
  }
  box(mat, cx, cy, cz, sx, sy, sz, rot = 0, tile = 2) {
    const b = this._b(mat, cx, cz);
    const c = Math.cos(rot), s = Math.sin(rot);
    const h = [sx / 2, sy / 2, sz / 2];
    for (const f of FACES) {
      const base = b.pos.length / 3;
      const hu = Math.abs(f.u[0]) * h[0] + Math.abs(f.u[1]) * h[1] + Math.abs(f.u[2]) * h[2];
      const hv = Math.abs(f.v[0]) * h[0] + Math.abs(f.v[1]) * h[1] + Math.abs(f.v[2]) * h[2];
      for (let k = 0; k < 4; k++) {
        const su = k === 1 || k === 2 ? 1 : -1, sv = k >= 2 ? 1 : -1;
        const lx = f.n[0] * h[0] + f.u[0] * su * hu + f.v[0] * sv * hv;
        const ly = f.n[1] * h[1] + f.u[1] * su * hu + f.v[1] * sv * hv;
        const lz = f.n[2] * h[2] + f.u[2] * su * hu + f.v[2] * sv * hv;
        b.pos.push(cx + lx * c + lz * s, cy + ly, cz - lx * s + lz * c);
        b.nor.push(f.n[0] * c + f.n[2] * s, f.n[1], -f.n[0] * s + f.n[2] * c);
        b.uv.push(((su + 1) * hu) / tile, ((sv + 1) * hv) / tile);
      }
      b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  quad(mat, a, bq, cq, d, tile = 2) {
    const b = this._b(mat, a[0], a[2]);
    const e1 = new THREE.Vector3(bq[0] - a[0], bq[1] - a[1], bq[2] - a[2]);
    const e2 = new THREE.Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const n = new THREE.Vector3().crossVectors(e1, e2).normalize();
    const lu = e1.length() / tile, lv = e2.length() / tile;
    const base = b.pos.length / 3;
    for (const p of [a, bq, cq, d]) { b.pos.push(p[0], p[1], p[2]); b.nor.push(n.x, n.y, n.z); }
    b.uv.push(0, 0, lu, 0, lu, lv, 0, lv);
    b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  tri(mat, a, bq, cq, tile = 2) {
    const b = this._b(mat, a[0], a[2]);
    const e1 = new THREE.Vector3(bq[0] - a[0], bq[1] - a[1], bq[2] - a[2]);
    const e2 = new THREE.Vector3(cq[0] - a[0], cq[1] - a[1], cq[2] - a[2]);
    const n = new THREE.Vector3().crossVectors(e1, e2).normalize();
    const base = b.pos.length / 3;
    for (const p of [a, bq, cq]) { b.pos.push(p[0], p[1], p[2]); b.nor.push(n.x, n.y, n.z); }
    b.uv.push(0, 0, e1.length() / tile, 0, (e2.length() / tile) * 0.5, e2.length() / tile);
    b.idx.push(base, base + 1, base + 2);
  }
  geo(mat, g, m) {
    const p = g.attributes.position, nAttr = g.attributes.normal, uAttr = g.attributes.uv;
    const e = m.elements;
    const b = this._b(mat, e[12], e[14]);
    const base = b.pos.length / 3;
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); b.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(nAttr, i).applyMatrix3(nm).normalize(); b.nor.push(v.x, v.y, v.z);
      if (uAttr) b.uv.push(uAttr.getX(i), uAttr.getY(i)); else b.uv.push(0, 0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) b.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) b.idx.push(base + i);
  }
  build(scene, mats) {
    for (const b of this.buckets.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      g.setIndex(b.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(b.idx, 1) : new THREE.Uint16BufferAttribute(b.idx, 1));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mats[b.mat]);
      mesh.castShadow = !mats[b.mat].userData.noShadow;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      scene.add(mesh);
    }
    this.buckets.clear();
  }
}

function M(map, color, opts = {}) {
  const m = new THREE.MeshStandardMaterial({ map, color, roughness: opts.r ?? 0.9, metalness: opts.m ?? 0, ...(opts.extra || {}) });
  return m;
}

export class World {
  constructor(scene, terrain, coll, T) {
    this.scene = scene;
    this.terrain = terrain;
    this.coll = coll;
    this.T = T;
    this.B = new Batcher();
    this.rnd = mulberry32(2031);
    this.footprints = [];
    this.barrels = [];
    this.ammoCrates = [];
    this.interactables = [];
    this.intel = [];
    this.flags = {};
    this.jammers = {};
    this.spots = {};
    this.houses = [];
    this.animated = [];
    this.vehicleSpawns = [];
    this.lamps = [];
    const mats = {
      plaster: M(T.plaster, 0xffffff),
      plasterA: M(T.plaster, 0xe7d3ad),
      plasterB: M(T.plaster, 0xc6d0d3),
      plasterC: M(T.plaster, 0xd9b9a0),
      plasterD: M(T.plaster, 0xb9c4a6),
      brick: M(T.brick, 0xffffff),
      concrete: M(T.concrete, 0xffffff),
      concreteDark: M(T.concrete, 0x8a8a86),
      metal: M(T.metal, 0xb7bcbf, { r: 0.6, m: 0.4 }),
      metalRust: M(T.metal, 0xa77e5c, { r: 0.75, m: 0.3 }),
      metalGreen: M(T.metal, 0x7d8c66, { r: 0.7, m: 0.3 }),
      metalBlue: M(T.metal, 0x7f98ad, { r: 0.65, m: 0.35 }),
      wood: M(T.wood, 0xffffff),
      woodDark: M(T.wood, 0x8a7a68),
      roof: M(T.roof, 0xffffff),
      crate: M(T.crate, 0xffffff),
      milcrate: M(T.milcrate, 0xffffff),
      sandbag: M(T.sandbag, 0xffffff, { r: 1 }),
      hesco: M(T.sandbag, 0xd8c7a0, { r: 1 }),
      contRed: M(T.container, 0xb04a36, { r: 0.7, m: 0.3 }),
      contBlue: M(T.container, 0x3d6a96, { r: 0.7, m: 0.3 }),
      contGreen: M(T.container, 0x4f7a4a, { r: 0.7, m: 0.3 }),
      contOrange: M(T.container, 0xc77a2e, { r: 0.7, m: 0.3 }),
      contGray: M(T.container, 0x9a9a9a, { r: 0.7, m: 0.3 }),
      asphalt: M(T.asphalt, 0xffffff, { r: 0.95 }),
      tarp: M(T.tarp, 0xffffff),
      tarpTan: M(T.tarp, 0xd6c49a),
      steel: M(null, 0x4a4d50, { r: 0.45, m: 0.75 }),
      dark: M(null, 0x1e1f21, { r: 0.8 }),
      rust: M(T.metal, 0x6a4a36, { r: 0.85, m: 0.2 }),
      burnt: M(T.metal, 0x2a2624, { r: 0.95 }),
      white: M(null, 0xe8e8e2, { r: 0.7 }),
      yellow: M(null, 0xd4a72c, { r: 0.6 }),
      red: M(null, 0xa02a22, { r: 0.6 }),
      hay: M(T.tarp, 0xe0c070, { r: 1 }),
      glass: M(null, 0x1b2329, { r: 0.15, m: 0.6 }),
      glassLit: new THREE.MeshStandardMaterial({ color: 0x2a2010, emissive: 0xffb45a, emissiveIntensity: 0, roughness: 0.3 }),
      lampLit: new THREE.MeshStandardMaterial({ color: 0xfff2d0, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.3 }),
      bark: M(T.bark, 0xffffff),
      rock: M(T.concrete, 0x8d8a82, { r: 1 }),
    };
    mats.glassLit.userData.noShadow = true;
    mats.lampLit.userData.noShadow = true;
    this.mats = mats;
    this._v = new THREE.Vector3();
  }

  h(x, z) { return this.terrain.heightAt(x, z); }
  L(x, z, rot, lx, lz) {
    const c = Math.cos(rot), s = Math.sin(rot);
    return [x + lx * c + lz * s, z - lx * s + lz * c];
  }
  R(a, b) { return a + (b - a) * this.rnd(); }
  pick(arr) { return arr[Math.floor(this.rnd() * arr.length)]; }

  // Solid box: visual + collider.
  solid(mat, cx, cy, cz, sx, sy, sz, rot = 0, tile = 2, tag = 'solid') {
    if (mat) this.B.box(mat, cx, cy, cz, sx, sy, sz, rot, tile);
    const b = this.coll.addBox(cx, cy, cz, sx / 2, sy / 2, sz / 2, rot, tag);
    b.surf = !mat ? 'concrete' : /metal|cont|steel|yellow|red|white|rust|burnt/.test(mat) ? 'metal'
      : /wood|crate|hay/.test(mat) ? 'wood' : /sandbag|hesco/.test(mat) ? 'dirt' : 'concrete';
    return b;
  }
  // Box in a local frame.
  lbox(f, mat, lx, ly, lz, sx, sy, sz, collide = true, tile = 2, tag = 'solid') {
    const [x, z] = this.L(f.x, f.z, f.rot, lx, lz);
    if (collide) return this.solid(mat, x, f.y + ly, z, sx, sy, sz, f.rot, tile, tag);
    this.B.box(mat, x, f.y + ly, z, sx, sy, sz, f.rot, tile);
    return null;
  }
  areaFree(x, z, r) {
    const arr = this.coll.query(x - r, z - r, x + r, z + r, []);
    return arr.length === 0;
  }

  // ------------------------------------------------------------------ buildings
  house(x, z, rot, w, d, o = {}) {
    const H = o.h ?? 3.2, t = 0.25;
    const mat = o.mat || 'plasterA';
    let y0 = Infinity, y1 = -Infinity;
    for (const [a, b] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [0, 0]]) {
      const [px, pz] = this.L(x, z, rot, a, b);
      const hh = this.h(px, pz);
      y0 = Math.min(y0, hh); y1 = Math.max(y1, hh);
    }
    const f = { x, z, rot, y: y1 + 0.15 };
    // foundation + floor
    const fdepth = f.y - y0 + 0.6;
    this.lbox(f, 'concreteDark', 0, -fdepth / 2, 0, w + 0.3, fdepth, d + 0.3, true, 2);
    this.lbox(f, o.floor || 'wood', 0, 0.02, 0, w - 0.1, 0.04, d - 0.1, false, 2);
    const dw = o.doorW ?? 2.0, dh = 2.35;
    const doorX = o.doorX ?? 0;
    const wall = (lx, lz, sx, sz, hgt = H, ly = H / 2) => this.lbox(f, mat, lx, ly, lz, sx, hgt, sz, true, 2.5);
    // front (+z) with door gap
    const left = -w / 2, right = w / 2;
    const dl = doorX - dw / 2, dr = doorX + dw / 2;
    wall((left + dl) / 2, d / 2 - t / 2, dl - left, t);
    wall((dr + right) / 2, d / 2 - t / 2, right - dr, t);
    wall(doorX, d / 2 - t / 2, dw, t, H - dh, dh + (H - dh) / 2);
    // back wall (optional back door)
    if (o.backDoor) {
      wall((left - 1) / 2, -d / 2 + t / 2, -1 - left, t);
      wall((1 + right) / 2, -d / 2 + t / 2, right - 1, t);
      wall(0, -d / 2 + t / 2, 2, t, H - dh, dh + (H - dh) / 2);
    } else wall(0, -d / 2 + t / 2, w, t);
    // sides
    wall(-w / 2 + t / 2, 0, t, d - 2 * t);
    wall(w / 2 - t / 2, 0, t, d - 2 * t);
    // interior partition
    if (w >= 10 && !o.open) {
      const px = -w / 2 + w * 0.42;
      this.lbox(f, mat, px, H / 2, -d / 4 - 0.5, t, H, d / 2 - 1.0 - t, true, 2.5);
      this.lbox(f, mat, px, H / 2, d / 2 - t - 0.9, t, H, 1.8 - t, true, 2.5);
    }
    // windows
    const lit = this.rnd() < 0.35;
    const win = (lx, lz, alongX) => {
      const gm = lit && this.rnd() < 0.7 ? 'glassLit' : 'glass';
      this.lbox(f, gm, lx, 1.55, lz, alongX ? 1.1 : t + 0.06, 1.1, alongX ? t + 0.06 : 1.1, false, 2);
      this.lbox(f, 'woodDark', lx, 0.95, lz, alongX ? 1.3 : t + 0.16, 0.1, alongX ? t + 0.16 : 1.3, false, 2);
    };
    for (let lx = -w / 2 + 1.6; lx <= w / 2 - 1.5; lx += 2.6) {
      if (Math.abs(lx - doorX) > dw / 2 + 0.8) win(lx, d / 2 - t / 2, true);
      win(lx, -d / 2 + t / 2, true);
    }
    for (let lz = -d / 2 + 1.8; lz <= d / 2 - 1.7; lz += 2.8) { win(-w / 2 + t / 2, lz, false); win(w / 2 - t / 2, lz, false); }
    // roof
    if (o.roof === 'flat') {
      this.lbox(f, 'concreteDark', 0, H + 0.15, 0, w + 0.3, 0.3, d + 0.3, true, 3);
      for (const [lx, lz, sx, sz] of [[0, d / 2, w + 0.3, 0.25], [0, -d / 2, w + 0.3, 0.25], [w / 2, 0, 0.25, d], [-w / 2, 0, 0.25, d]]) {
        this.lbox(f, mat, lx, H + 0.6, lz, sx, 0.6, sz, true, 2.5);
      }
    } else {
      const rh = Math.min(2.4, d * 0.32), ov = 0.45;
      const P = (lx, ly, lz) => { const [px, pz] = this.L(x, z, rot, lx, lz); return [px, f.y + ly, pz]; };
      const xa = -w / 2 - ov, xb = w / 2 + ov, za = -d / 2 - ov, zb = d / 2 + ov;
      const eave = H - ov * (rh / (d / 2));
      // slopes: front (+z) and back (-z)
      this.B.quad('roof', P(xa, eave, zb), P(xb, eave, zb), P(xb, H + rh, 0), P(xa, H + rh, 0), 2);
      this.B.quad('roof', P(xb, eave, za), P(xa, eave, za), P(xa, H + rh, 0), P(xb, H + rh, 0), 2);
      // undersides
      this.B.quad('woodDark', P(xb, eave - 0.05, zb), P(xa, eave - 0.05, zb), P(xa, H + rh - 0.05, 0), P(xb, H + rh - 0.05, 0), 2);
      this.B.quad('woodDark', P(xa, eave - 0.05, za), P(xb, eave - 0.05, za), P(xb, H + rh - 0.05, 0), P(xa, H + rh - 0.05, 0), 2);
      // gables
      this.B.tri(mat, P(w / 2, H, d / 2), P(w / 2, H, -d / 2), P(w / 2, H + rh, 0), 2.5);
      this.B.tri(mat, P(-w / 2, H, -d / 2), P(-w / 2, H, d / 2), P(-w / 2, H + rh, 0), 2.5);
      this.lbox(f, null, 0, H + rh * 0.35, 0, w, rh * 0.7, d, true, 2, 'nowalk');
      this.lbox(f, 'woodDark', 0, H + 0.05, 0, w - 0.2, 0.1, d - 0.2, false); // ceiling
    }
    // furniture
    if (!o.empty) {
      const fx = this.R(-w / 2 + 1.5, -1), fz = this.R(-d / 2 + 1.5, 0);
      this.lbox(f, 'woodDark', fx, 0.4, fz, 1.6, 0.8, 0.9, true);
      if (this.rnd() < 0.6) this.lbox(f, 'crate', w / 2 - 1.0, 0.45, -d / 2 + 1.0, 0.9, 0.9, 0.9, true, 0.9);
      if (this.rnd() < 0.5) this.lbox(f, 'woodDark', -w / 2 + 0.5, 0.9, 0, 0.6, 1.8, 2.0, true);
    }
    const info = { x, z, rot, w, d, y: f.y, f };
    info.inside = (lx, lz) => { const [px, pz] = this.L(x, z, rot, lx, lz); return new THREE.Vector3(px, f.y, pz); };
    this.houses.push(info);
    this.footprints.push({ x, z, w, d, rot, kind: 'house' });
    return info;
  }

  // Non-enterable multi-storey block.
  block(x, z, rot, w, d, floors, mat = 'plasterB') {
    const fh = 3.1;
    let y0 = Infinity, y1 = -Infinity;
    for (const [a, b] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) {
      const [px, pz] = this.L(x, z, rot, a, b);
      const hh = this.h(px, pz); y0 = Math.min(y0, hh); y1 = Math.max(y1, hh);
    }
    const H = floors * fh;
    const f = { x, z, rot, y: y1 };
    const base = y1 - y0 + 0.6;
    this.lbox(f, mat, 0, (H - base) / 2 + 0.0, 0, w, H + base, d, true, 3);
    this.lbox(f, 'concreteDark', 0, H + 0.4, 0, w + 0.3, 0.8, d + 0.3, true, 3);
    // windows on all sides
    const lit = this.rnd() < 0.4;
    for (let fl = 0; fl < floors; fl++) {
      const wy = fl * fh + 1.7;
      for (let lx = -w / 2 + 1.6; lx <= w / 2 - 1.4; lx += 2.6) {
        for (const sz of [1, -1]) this.lbox(f, lit && this.rnd() < 0.4 ? 'glassLit' : 'glass', lx, wy, sz * (d / 2 + 0.02), 1.2, 1.3, 0.1, false);
      }
      for (let lz = -d / 2 + 1.6; lz <= d / 2 - 1.4; lz += 2.6) {
        for (const sx of [1, -1]) this.lbox(f, lit && this.rnd() < 0.4 ? 'glassLit' : 'glass', sx * (w / 2 + 0.02), wy, lz, 0.1, 1.3, 1.2, false);
      }
      if (fl > 0) this.lbox(f, 'concreteDark', 0, fl * fh, d / 2 + 0.06, w + 0.1, 0.18, 0.15, false);
    }
    this.lbox(f, 'dark', 0, 1.15, d / 2 + 0.03, 1.6, 2.3, 0.1, false);
    this.footprints.push({ x, z, w, d, rot, kind: 'block' });
    return { x, z, rot, w, d, y: f.y, top: f.y + H + 0.8 };
  }

  // Wall between two points (on terrain).
  wallLine(x1, z1, x2, z2, hgt, t, mat, tile = 2.5, tag = 'solid') {
    const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
    const rot = Math.atan2(-dz, dx);
    const n = Math.max(1, Math.ceil(len / 8));
    for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n;
      const ax = x1 + dx * a, az = z1 + dz * a, bx = x1 + dx * b, bz = z1 + dz * b;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      const ha = this.h(ax, az), hb = this.h(bx, bz), hm = this.h(mx, mz);
      const lo = Math.min(ha, hb, hm) - 0.5, hi = Math.max(ha, hb, hm) + hgt * 0.5 + Math.min(ha, hb, hm) * 0 ;
      const top = Math.min(ha, hb, hm) + hgt + (Math.max(ha, hb, hm) - Math.min(ha, hb, hm)) * 0.5;
      this.solid(mat, mx, (lo + top) / 2, mz, len / n + 0.02, top - lo, t, rot, tile, tag);
      void hi;
    }
  }
  sandbags(pts, hgt = 1.15) {
    for (let i = 0; i < pts.length - 1; i++) this.wallLine(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], hgt, 0.75, 'sandbag', 1.2);
  }
  sandbagArc(cx, cz, r, a0, a1, hgt = 1.15) {
    const pts = [];
    const n = Math.max(2, Math.ceil(((a1 - a0) * r) / 2.5));
    for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); }
    this.sandbags(pts, hgt);
  }

  crate(x, z, s = 1.2, rot = 0, mat = 'crate', stack = 1, y = null) {
    const g = y ?? this.h(x, z);
    for (let i = 0; i < stack; i++) {
      const rr = rot + (i ? this.R(-0.3, 0.3) : 0);
      this.solid(mat, x, g + s / 2 + i * s, z, s, s, s, rr, s);
    }
  }

  barrel(x, z, explosive = true, y = null) {
    const g = y ?? this.h(x, z);
    if (!this._barrelGeo) {
      this._barrelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.95, 14);
      this._barrelMatE = new THREE.MeshStandardMaterial({ color: 0xa3261c, roughness: 0.55, metalness: 0.4 });
      this._barrelMatN = new THREE.MeshStandardMaterial({ color: 0x3d5a3a, roughness: 0.6, metalness: 0.35 });
      this._barrelBand = new THREE.MeshStandardMaterial({ color: 0xe7c230, roughness: 0.5 });
    }
    const mesh = new THREE.Mesh(this._barrelGeo, explosive ? this._barrelMatE : this._barrelMatN);
    mesh.position.set(x, g + 0.475, z);
    mesh.castShadow = true; mesh.receiveShadow = true;
    if (explosive) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.325, 0.325, 0.12, 14), this._barrelBand);
      band.position.y = 0.18; mesh.add(band);
    }
    this.scene.add(mesh);
    const box = this.coll.addCylinder(x, z, 0.33, g, g + 0.95, explosive ? 'barrel' : 'solid');
    if (explosive) {
      const b = { mesh, box, hp: 25, alive: true, pos: new THREE.Vector3(x, g + 0.5, z) };
      box.data = b;
      this.barrels.push(b);
    }
  }

  tent(x, z, rot, w = 6, d = 4, mat = 'tarp', hgt = 2.6) {
    const g = this.h(x, z);
    const P = (lx, ly, lz) => { const [px, pz] = this.L(x, z, rot, lx, lz); return [px, g + ly, pz]; };
    const wall = 1.2;
    this.B.quad(mat, P(-w / 2, wall, d / 2), P(w / 2, wall, d / 2), P(w / 2, hgt, 0), P(-w / 2, hgt, 0), 2);
    this.B.quad(mat, P(w / 2, wall, -d / 2), P(-w / 2, wall, -d / 2), P(-w / 2, hgt, 0), P(w / 2, hgt, 0), 2);
    this.B.quad(mat, P(w / 2, wall, d / 2), P(-w / 2, wall, d / 2), P(-w / 2, hgt, 0), P(w / 2, hgt, 0), 2);
    this.B.quad(mat, P(-w / 2, wall, -d / 2), P(w / 2, wall, -d / 2), P(w / 2, hgt, 0), P(-w / 2, hgt, 0), 2);
    const f = { x, z, rot, y: g };
    this.lbox(f, mat, 0, wall / 2, -d / 2, w, wall, 0.06, true, 2);
    this.lbox(f, mat, -w / 2, wall / 2, 0, 0.06, wall, d, true, 2);
    this.lbox(f, mat, w / 2, wall / 2, 0, 0.06, wall, d, true, 2);
    this.lbox(f, mat, w / 2 - 1.2, wall / 2, d / 2, 2.4 - 0.2, wall, 0.06, true, 2);
    this.lbox(f, mat, -w / 2 + 1.2, wall / 2, d / 2, 2.4 - 0.2, wall, 0.06, true, 2);
    this.B.tri(mat, P(w / 2, wall, d / 2), P(w / 2, wall, -d / 2), P(w / 2, hgt, 0));
    this.B.tri(mat, P(-w / 2, wall, -d / 2), P(-w / 2, wall, d / 2), P(-w / 2, hgt, 0));
    this.lbox(f, null, 0, (wall + hgt) / 2, 0, w, hgt - wall, d * 0.5, true, 2, 'nowalk');
    this.footprints.push({ x, z, w, d, rot, kind: 'tent' });
    return f;
  }

  watchtower(x, z, hgt = 5.5) {
    const g = this.h(x, z);
    const s = 3.2;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.solid('woodDark', x + a * s * 0.45, g + hgt / 2, z + b * s * 0.45, 0.25, hgt, 0.25, 0, 1);
    this.solid('wood', x, g + hgt, z, s, 0.2, s, 0, 1.5);
    for (const [a, b, sx, sz] of [[0, -1, s, 0.1], [0, 1, s, 0.1], [-1, 0, 0.1, s], [1, 0, 0.1, s]]) {
      this.solid('wood', x + (a * s) / 2, g + hgt + 0.55, z + (b * s) / 2, sx, 0.9, sz, 0, 1.5);
    }
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.B.box('woodDark', x + a * s * 0.45, g + hgt + 1.3, z + b * s * 0.45, 0.15, 2.4, 0.15);
    this.B.box('metalRust', x, g + hgt + 2.55, z, s + 0.6, 0.12, s + 0.6, 0, 2);
    this.footprints.push({ x, z, w: s, d: s, rot: 0, kind: 'tower' });
    return new THREE.Vector3(x, g + hgt + 0.1, z);
  }

  container(x, y, z, rot, mat, collide = true) {
    const w = 12.2, hh = 2.6, d = 2.45;
    if (collide) this.solid(mat, x, y + hh / 2, z, w, hh, d, rot, 3);
    else this.B.box(mat, x, y + hh / 2, z, w, hh, d, rot, 3);
    this.footprints.push({ x, z, w, d, rot, kind: 'container' });
  }

  wreck(x, z, rot, burnt = false) {
    const g = this.h(x, z);
    const f = { x, z, rot, y: g };
    const body = burnt ? 'burnt' : this.pick(['metalRust', 'metalBlue', 'metalGreen', 'white']);
    this.lbox(f, body, 0, 0.75, 0, 4.2, 0.7, 1.8, true, 2);
    this.lbox(f, body, -0.3, 1.4, 0, 2.2, 0.65, 1.65, true, 2);
    this.lbox(f, 'glass', -0.3, 1.42, 0, 2.25, 0.5, 1.6, false);
    for (const [a, b] of [[-1.3, 0.85], [1.3, 0.85], [-1.3, -0.85], [1.3, -0.85]]) {
      this.lbox(f, 'dark', a, 0.35, b, 0.7, 0.7, 0.3, false);
    }
    this.footprints.push({ x, z, w: 4.2, d: 1.8, rot, kind: 'car' });
  }

  jersey(x, z, rot, n = 1) {
    for (let i = 0; i < n; i++) {
      const [px, pz] = this.L(x, z, rot, (i - (n - 1) / 2) * 3.1, 0);
      const g = this.h(px, pz);
      this.solid('concrete', px, g + 0.5, pz, 3, 1.0, 0.6, rot, 1.5);
      this.B.box('concrete', px, g + 0.12, pz, 3, 0.24, 0.85, rot, 1.5);
    }
  }

  hescoLine(x1, z1, x2, z2) { this.wallLine(x1, z1, x2, z2, 2.3, 1.2, 'hesco', 1.2); }

  lamp(x, z) {
    const g = this.h(x, z);
    this.solid('steel', x, g + 3, z, 0.16, 6, 0.16, 0, 1);
    this.B.box('steel', x + 0.6, g + 6, z, 1.3, 0.12, 0.12);
    this.B.box('lampLit', x + 1.15, g + 5.92, z, 0.45, 0.1, 0.3);
    this.lamps.push(new THREE.Vector3(x + 1.15, g + 5.8, z));
  }

  pole(x, z) {
    const g = this.h(x, z);
    this.solid('woodDark', x, g + 4.5, z, 0.25, 9, 0.25, 0, 1);
    this.B.box('woodDark', x, g + 8.4, z, 0.15, 0.15, 2.0);
  }

  flag(x, z, team = 'enemy') {
    const g = this.h(x, z);
    this.solid('steel', x, g + 4, z, 0.1, 8, 0.1, 0, 1);
    const geo = new THREE.PlaneGeometry(1.8, 1.1, 8, 4);
    geo.translate(0.9, 0, 0);
    const mat = new THREE.MeshStandardMaterial({ color: team === 'enemy' ? 0x8a1f1a : 0x3c5a8a, side: THREE.DoubleSide, roughness: 0.9 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x + 0.05, g + 7.3, z);
    mesh.castShadow = true;
    this.scene.add(mesh);
    const base = geo.attributes.position.array.slice();
    this.animated.push((t) => {
      const p = geo.attributes.position.array;
      for (let i = 0; i < p.length; i += 3) {
        const u = base[i] / 1.8;
        p[i + 2] = Math.sin(t * 4 + base[i] * 2.5) * 0.18 * u;
        p[i + 1] = base[i + 1] + Math.sin(t * 3 + base[i] * 2) * 0.05 * u;
      }
      geo.attributes.position.needsUpdate = true;
    });
    return { mesh, setTeam(tm) { mat.color.set(tm === 'enemy' ? 0x8a1f1a : 0x3c5a8a); } };
  }

  ammoCrate(x, z, rot = 0) {
    const g = this.h(x, z);
    this.solid('milcrate', x, g + 0.4, z, 1.4, 0.8, 0.8, rot, 1.4);
    const pos = new THREE.Vector3(x, g + 0.9, z);
    this.ammoCrates.push(pos);
    this.interactables.push({ id: 'ammo', pos, radius: 2.2, text: '補充彈藥', hold: 0, kind: 'ammo' });
    return pos;
  }

  weaponRack(x, z, id) {
    const g = this.h(x, z);
    this.solid('woodDark', x, g + 0.5, z, 1.4, 1.0, 0.6, 0, 1);
    const gun = worldGun(WEAPONS[id].model);
    gun.position.set(x, g + 1.08, z);
    gun.rotation.set(0, Math.PI / 2, 0);
    this.scene.add(gun);
    this.interactables.push({ id: 'rack-' + id, pos: new THREE.Vector3(x, g + 1.1, z), radius: 2.0, text: `拿取 ${WEAPONS[id].name}`, hold: 0.4, kind: 'weapon', weapon: id });
  }

  addIntel(pos) {
    if (!this._intelGeo) {
      this._intelGeo = new THREE.BoxGeometry(0.45, 0.06, 0.32);
      this._intelMat = new THREE.MeshStandardMaterial({ color: 0x222428, emissive: 0x3a8cff, emissiveIntensity: 0.25, roughness: 0.4 });
    }
    const m = new THREE.Mesh(this._intelGeo, this._intelMat);
    m.position.copy(pos).add(new THREE.Vector3(0, 0.83, 0));
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.28), new THREE.MeshBasicMaterial({ color: 0x5ab4ff }));
    scr.position.set(0, 0.14, -0.16); scr.rotation.x = -0.25;
    m.add(scr);
    this.scene.add(m);
    const tableG = pos.y;
    this.solid('woodDark', pos.x, tableG + 0.38, pos.z, 1.1, 0.76, 0.7, 0, 1);
    const it = { id: 'intel' + this.intel.length, pos: m.position.clone(), radius: 2.0, text: '取得敵軍情報', hold: 0.6, kind: 'intel', mesh: m, taken: false };
    this.intel.push(it);
    this.interactables.push(it);
  }

  laptop(pos, id, text) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.04, 0.32), new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.4 }));
    m.position.copy(pos).add(new THREE.Vector3(0, 0.8, 0));
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.27), new THREE.MeshBasicMaterial({ color: 0x7fd18a }));
    scr.position.set(0, 0.14, -0.16); scr.rotation.x = -0.25;
    m.add(scr);
    this.scene.add(m);
    this.solid('woodDark', pos.x, pos.y + 0.38, pos.z, 1.2, 0.76, 0.75, 0, 1);
    return { id, pos: m.position.clone(), mesh: m, screen: scr, text };
  }

  // ------------------------------------------------------------------ places
  buildFOB() {
    const c = LOC.fob, g = this.h(c.x, c.z);
    // HESCO perimeter, open NW corner toward the road
    this.hescoLine(380, 360, 440, 360);
    this.hescoLine(440, 360, 440, 430);
    this.hescoLine(440, 430, 370, 430);
    this.hescoLine(370, 430, 370, 374);
    this.sandbagArc(372, 362, 6, Math.PI * 0.5, Math.PI * 1.2);
    // helipad
    const hp = [420, 408];
    this.solid('asphalt', hp[0], this.h(hp[0], hp[1]) + 0.05, hp[1], 16, 0.3, 16, 0, 4, 'solid');
    const hy = this.h(hp[0], hp[1]) + 0.21;
    this.B.box('white', hp[0] - 1.6, hy, hp[1], 0.6, 0.02, 5.5);
    this.B.box('white', hp[0] + 1.6, hy, hp[1], 0.6, 0.02, 5.5);
    this.B.box('white', hp[0], hy, hp[1], 2.6, 0.02, 0.6);
    this.spots.fobPad = new THREE.Vector3(hp[0], hy, hp[1]);
    // tents
    this.tent(386, 384, 0, 9, 5, 'tarpTan');
    this.tent(386, 400, 0, 9, 5, 'tarpTan');
    const cmd = this.tent(386, 417, 0, 10, 6, 'tarp');
    this.B.box('woodDark', cmd.x, g + 0.75, cmd.z, 2.6, 0.08, 1.4);
    this.ammoCrate(400, 372, 0.2);
    this.ammoCrate(402, 375, -0.4);
    ['r338', 'm7', 'k4s', 'v9', 'm12', 'l60'].forEach((id, i) => this.weaponRack(410 + i * 2.2, 389, id));
    this.crate(397, 378, 1.0, 0.3, 'milcrate', 2);
    this.crate(405, 380, 1.0, 0.1, 'milcrate', 1);
    // comms mast
    this.solid('steel', 432, g + 9, 368, 0.4, 18, 0.4, 0, 1);
    this.B.box('white', 432, g + 17.5, 368, 0.1, 2, 0.1);
    this.tent(428, 380, Math.PI / 2, 4, 3, 'tarp');
    this.solid('metalGreen', 420, g + 1.0, 425, 3, 2, 2, 0, 2); // generator
    this.lamp(378, 368); this.lamp(432, 425); this.lamp(410, 392);
    this.flag(398, 395, 'ally');
    this.vehicleSpawns.push({ x: 410, z: 370, rot: Math.PI * 0.75 });
    this.spots.fobSpawn = new THREE.Vector3(396, g, 392);
    this.spots.fobCmd = new THREE.Vector3(cmd.x, g, cmd.z);
    this.spots.fobGuards = [[376, 366], [415, 395], [384, 409], [430, 372]];
  }

  buildKorsa() {
    const c = LOC.korsa;
    const lots = [[200, 195, 0], [215, 180, Math.PI / 2], [250, 190, Math.PI], [262, 210, -Math.PI / 2], [195, 225, Math.PI / 2],
      [205, 255, 0], [245, 245, Math.PI], [270, 185, 0], [180, 205, Math.PI / 2], [232, 170, 0], [210, 285, 0], [252, 283, -Math.PI / 2]];
    for (const [x, z, r] of lots) {
      if (distToRoads(x, z) < 8) continue;
      const w = this.R(7.5, 10.5), d = this.R(6.5, 8.5);
      this.house(x, z, r, w, d, { mat: this.pick(['plasterA', 'plasterC', 'plaster', 'plasterD']), roof: this.rnd() < 0.3 ? 'flat' : 'pitched' });
    }
    // checkpoint on the FOB road
    const cp = [264, 254];
    const rot = Math.atan2(-(220 - 280), 230 - 290) + Math.PI / 2;
    this.jersey(cp[0] - 5, cp[1] + 5, rot, 1);
    this.jersey(cp[0] + 5, cp[1] - 5, rot, 1);
    this.sandbagArc(cp[0] + 9, cp[1] + 2, 3, -0.5, 2.5);
    this.sandbagArc(cp[0] - 3, cp[1] - 10, 3, 2.6, 5.6);
    const hb = this.h(cp[0] + 6, cp[1] + 8);
    this.solid('plasterB', cp[0] + 7, hb + 1.3, cp[1] + 9, 2.4, 2.6, 2.4, rot, 2);
    this.B.box('red', cp[0], this.h(cp[0], cp[1]) + 1.0, cp[1], 6.5, 0.12, 0.12, rot);
    // command tent with the laptop
    const tf = this.tent(226, 210, 0.15, 8, 6, 'tarp');
    this.spots.korsaLaptop = this.laptop(new THREE.Vector3(tf.x, tf.y, tf.z + 0.6), 'korsaLaptop');
    this.watchtower(200, 240);
    this.spots.korsaTower = new THREE.Vector3(200, this.h(200, 240) + 5.6, 240);
    for (const [x, z] of [[222, 226], [238, 214], [214, 205]]) this.barrel(x, z, true);
    this.crate(236, 205, 1.1, 0.4, 'milcrate', 2);
    this.crate(219, 232, 1.1, 0.2, 'crate', 1);
    this.wreck(245, 230, 0.7, true);
    this.ammoCrate(231, 202, 0.1);
    this.flag(240, 222, 'enemy');
  }

  buildVesta() {
    const c = LOC.vesta;
    const sq = 24;
    // square: monument + stalls
    const g = this.h(c.x, c.z);
    this.solid('concrete', c.x, g + 0.4, c.z, 6, 0.8, 6, 0, 2);
    this.solid('concrete', c.x, g + 2.2, c.z, 1.6, 3.6, 1.6, 0, 2);
    this.solid('steel', c.x, g + 4.8, c.z, 0.9, 1.6, 0.9, 0, 1);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const x = c.x + Math.cos(a) * 15, z = c.z + Math.sin(a) * 15;
      const gg = this.h(x, z);
      this.B.box('tarpTan', x, gg + 2.4, z, 3.2, 0.08, 2.4, a);
      for (const [p, q] of [[-1.5, -1.1], [1.5, -1.1], [-1.5, 1.1], [1.5, 1.1]]) {
        const [px, pz] = this.L(x, z, a, p, q);
        this.B.box('woodDark', px, gg + 1.2, pz, 0.1, 2.4, 0.1);
      }
      this.solid('wood', x, gg + 0.5, z, 2.6, 1.0, 1.0, a, 1);
    }
    // church landmark
    const ch = { x: c.x + 45, z: c.z - 40, rot: 0 };
    this.house(ch.x, ch.z, 0, 11, 20, { mat: 'plaster', h: 6, empty: true, open: true });
    const cg = this.h(ch.x, ch.z + 12);
    this.solid('plaster', ch.x, cg + 9, ch.z + 12, 5, 18, 5, 0, 2.5);
    this.B.box('roof', ch.x, cg + 18.6, ch.z + 12, 5.4, 1.2, 5.4);
    this.B.box('dark', ch.x, cg + 15.5, ch.z + 14.55, 1.2, 2, 0.1);
    this.spots.churchTop = new THREE.Vector3(ch.x, cg + 18, ch.z + 12);
    this.footprints.push({ x: ch.x, z: ch.z, w: 11, d: 20, rot: 0, kind: 'house' });
    // jammer yard reserved at LOC.j2
    const j2 = LOC.j2;
    // town grid
    for (let gx = -5; gx <= 5; gx++) {
      for (let gz = -5; gz <= 5; gz++) {
        const x = c.x + gx * 19 + this.R(-2.5, 2.5), z = c.z + gz * 19 + this.R(-2.5, 2.5);
        const dc = Math.hypot(x - c.x, z - c.z);
        if (Math.abs(x - c.x) < sq + 4 && Math.abs(z - c.z) < sq + 4) continue;
        if (dc > 102) continue;
        if (Math.hypot(x - ch.x, z - ch.z) < 18) continue;
        if (Math.hypot(x - j2.x, z - j2.z) < 18) continue;
        if (distToRoads(x, z) < 10) continue;
        if (this.rnd() < 0.12) continue;
        const rot = this.pick([0, Math.PI / 2, Math.PI, -Math.PI / 2]);
        if (dc < 70 && this.rnd() < 0.35) {
          this.block(x, z, rot, this.R(10, 13), this.R(9, 11), this.pick([2, 2, 3]), this.pick(['plasterB', 'plasterA', 'brick', 'plasterC']));
        } else {
          this.house(x, z, rot, this.R(8, 11.5), this.R(7, 9), { mat: this.pick(['plasterA', 'plasterB', 'plasterC', 'plaster', 'brick']), roof: this.rnd() < 0.35 ? 'flat' : 'pitched' });
        }
      }
    }
    // street clutter
    for (let i = 0; i < 9; i++) {
      const a = this.R(0, Math.PI * 2), r = this.R(30, 95);
      const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      if (distToRoads(x, z) > 3 || !this.areaFree(x, z, 3.5)) continue;
      this.wreck(x, z, this.R(0, 6.28), this.rnd() < 0.4);
    }
    for (const [x, z, r] of [[c.x - 30, c.z + 14, 0.3], [c.x + 32, c.z + 4, -0.2], [c.x - 4, c.z - 30, 1.5]]) this.jersey(x, z, r, 2);
    this.sandbagArc(c.x + 18, c.z + 18, 4, 0, Math.PI * 1.1);
    this.sandbagArc(c.x - 18, c.z - 18, 4, Math.PI, Math.PI * 2.1);
    for (const [x, z] of [[c.x + 8, c.z + 20], [c.x - 22, c.z - 6], [c.x + 20, c.z - 14]]) this.barrel(x, z, true);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      this.lamp(c.x + Math.cos(a) * 27, c.z + Math.sin(a) * 27);
    }
    this.ammoCrate(c.x - 12, c.z + 22, 0.5);
    this.flag(c.x + 6, c.z - 6, 'enemy');
  }

  buildPort() {
    const R = HARBOR_RECT, y = R.h;
    // quay wall + piers
    this.solid('concrete', R.x0 - 1, y - 6, (R.z0 + R.z1) / 2, 2.4, 12.2, R.z1 - R.z0 + 30, 0, 3);
    for (const pz of [5, 75, 128]) {
      this.solid('concrete', R.x0 - 32, y - 0.5, pz, 60, 1.2, 9, 0, 3);
      for (let px = R.x0 - 58; px < R.x0 - 4; px += 10) {
        this.B.box('concreteDark', px, y - 6, pz - 3.5, 1, 11, 1); this.B.box('concreteDark', px, y - 6, pz + 3.5, 1, 11, 1);
      }
      for (let px = R.x0 - 60; px < R.x0; px += 8) this.solid('steel', px, y + 0.3, pz + 4.1, 0.4, 0.5, 0.4, 0, 1);
    }
    // cargo ship
    const sx = R.x0 - 40, sz = 40;
    this.solid('contRed', sx, -2.5, sz, 76, 13, 17, 0, 6);
    this.solid('metalBlue', sx, 4.5, sz, 76, 1.2, 17.2, 0, 6);
    this.solid('white', sx - 28, 10, sz, 10, 10, 13, 0, 3);
    this.B.box('glass', sx - 22.9, 13, sz, 0.1, 1.4, 11);
    this.solid('dark', sx - 30, 18, sz, 2, 6, 2, 0, 1);
    for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) this.container(sx - 8 + i * 13, 5.1 + k * 2.6, sz + this.R(-3, 3) * 0.3, 0, this.pick(['contRed', 'contBlue', 'contGreen', 'contOrange', 'contGray']));
    // warehouses
    const wh = (x, z, rot, w, d) => {
      const f = this.house(x, z, rot, w, d, { mat: 'metalGreen', h: 7, roof: 'flat', doorW: 6, empty: true, open: true, floor: 'concrete', backDoor: true });
      for (let i = 0; i < 5; i++) {
        const [px, pz] = this.L(x, z, rot, this.R(-w / 2 + 2.5, w / 2 - 2.5), this.R(-d / 2 + 2.5, d / 2 - 4));
        this.crate(px, pz, 1.3, this.R(0, 1), this.pick(['crate', 'milcrate']), 1 + Math.floor(this.rnd() * 2), f.y);
      }
      return f;
    };
    const w1 = wh(-420, 18, 0, 28, 18);
    const w2 = wh(-420, 108, Math.PI, 28, 18);
    const w3 = wh(-372, 62, -Math.PI / 2, 26, 16);
    const off = this.house(-372, 5, Math.PI / 2, 12, 8, { mat: 'concrete', roof: 'flat' });
    this.spots.portIntel = [
      this.laptop(w1.inside(-8, -4), 'portIntel1'),
      this.laptop(w2.inside(8, -4), 'portIntel2'),
      this.laptop(off.inside(-3, -1.5), 'portIntel3'),
    ];
    // container yard
    const cols = ['contRed', 'contBlue', 'contGreen', 'contOrange', 'contGray'];
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 3; j++) {
        if (this.rnd() < 0.2) continue;
        const x = -455 + j * 0 + i * 0, z = 40 + j * 8;
        const cx = -452 + (i % 2) * 14, cz = 38 + j * 7 + Math.floor(i / 2) * 22;
        const st = 1 + Math.floor(this.rnd() * 2.3);
        for (let k = 0; k < st; k++) this.container(cx, y + k * 2.6, cz, Math.PI / 2 * 0, this.pick(cols));
        void x; void z;
      }
    }
    for (let i = 0; i < 6; i++) this.container(-395 + (i % 3) * 3.2, y, 140 - 4 + Math.floor(i / 3) * 14, Math.PI / 2, this.pick(cols));
    // gantry cranes
    for (const cz of [30, 85]) {
      const cx = R.x0 + 6;
      for (const dz of [-6, 6]) {
        this.solid('yellow', cx + 6, y + 14, cz + dz, 1.2, 28, 1.2, 0, 2);
        this.solid('yellow', cx - 8, y + 14, cz + dz, 1.2, 28, 1.2, 0, 2);
      }
      this.B.box('yellow', cx - 10, y + 28.5, cz, 52, 1.6, 2.2, 0, 3);
      this.B.box('yellow', cx - 1, y + 27, cz - 6, 16, 1.2, 1.2); this.B.box('yellow', cx - 1, y + 27, cz + 6, 16, 1.2, 1.2);
      this.B.box('dark', cx - 20, y + 26.5, cz, 3, 2, 3);
    }
    for (const [x, z] of [[-440, 0], [-400, 50], [-430, 130], [-360, 30]]) this.barrel(x, z, true, y);
    for (let i = 0; i < 8; i++) this.lamp(-465 + (i % 4) * 34, -10 + Math.floor(i / 4) * 140);
    this.ammoCrate(-388, 30, 0);
    this.wreck(-360, 100, 1.2, false);
    this.spots.portEntry = new THREE.Vector3(-330, this.h(-330, 70), 70);
  }

  buildFarm() {
    const c = LOC.farm;
    const fh = this.house(358, -142, 0, 12, 9, { mat: 'plasterA', backDoor: true });
    void fh;
    // barn (enterable, big doors)
    const barn = this.house(392, -108, Math.PI, 14, 20, { mat: 'wood', h: 5, doorW: 4.5, empty: true, open: true, backDoor: true, floor: 'wood' });
    this.spots.mira = barn.inside(3, 5);
    for (let i = 0; i < 6; i++) {
      const p = barn.inside(this.R(-5, 5), this.R(-7, 7));
      this.solid('hay', p.x, p.y + 0.55, p.z, 1.6, 1.1, 1.1, this.R(0, 1), 1);
    }
    // silo
    const sg = this.h(410, -135);
    const silo = new THREE.CylinderGeometry(3.2, 3.2, 14, 18);
    this.B.geo('metal', silo, new THREE.Matrix4().makeTranslation(410, sg + 7, -135));
    this.B.geo('metal', new THREE.ConeGeometry(3.4, 2.2, 18), new THREE.Matrix4().makeTranslation(410, sg + 15.1, -135));
    this.coll.addCylinder(410, -135, 3.2, sg - 1, sg + 16, 'solid');
    this.house(345, -110, Math.PI / 2, 7, 6, { mat: 'wood', roof: 'pitched' });
    // fences
    const fence = (x1, z1, x2, z2) => {
      const n = Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 3);
      for (let i = 0; i <= n; i++) {
        const x = x1 + ((x2 - x1) * i) / n, z = z1 + ((z2 - z1) * i) / n;
        this.B.box('woodDark', x, this.h(x, z) + 0.6, z, 0.15, 1.2, 0.15);
      }
      const rot = Math.atan2(-(z2 - z1), x2 - x1), len = Math.hypot(x2 - x1, z2 - z1);
      for (let i = 0; i < n; i++) {
        const a = i / n, b = (i + 1) / n;
        const mx = x1 + (x2 - x1) * (a + b) / 2, mz = z1 + (z2 - z1) * (a + b) / 2;
        const hh = this.h(mx, mz);
        this.B.box('wood', mx, hh + 0.5, mz, len / n, 0.12, 0.06, rot, 1);
        this.B.box('wood', mx, hh + 0.95, mz, len / n, 0.12, 0.06, rot, 1);
      }
    };
    fence(330, -175, 420, -175); fence(420, -175, 425, -80); fence(330, -175, 325, -85);
    for (let i = 0; i < 8; i++) {
      const x = this.R(420, 460), z = this.R(-160, -90);
      const hg = this.h(x, z);
      const bale = new THREE.CylinderGeometry(0.8, 0.8, 1.4, 12);
      const m = new THREE.Matrix4().makeRotationZ(Math.PI / 2).premultiply(new THREE.Matrix4().makeTranslation(x, hg + 0.8, z));
      this.B.geo('hay', bale, m);
      this.coll.addCylinder(x, z, 0.8, hg, hg + 1.6, 'solid');
    }
    // tractor
    const tg = this.h(375, -150);
    this.solid('red', 375, tg + 1.1, -150, 3.2, 1.2, 1.6, 0.4, 2);
    this.solid('red', 374, tg + 2.1, -150.4, 1.4, 1.2, 1.4, 0.4, 2);
    this.crate(372, -122, 1.1, 0.2, 'crate', 2);
    this.barrel(368, -120, true); this.barrel(366, -158, true);
    this.ammoCrate(350, -125, 0.3);
    this.spots.farmLZ = new THREE.Vector3(345, this.h(345, -165), -165);
  }

  buildBridges() {
    for (const b of BRIDGES) {
      const x0 = b.x - b.half - 6, x1 = b.x + b.half + 6, y = b.deckY;
      const len = x1 - x0, cx = (x0 + x1) / 2;
      this.solid('concrete', cx, y - 0.6, b.z, len, 1.2, b.width, 0, 3);
      this.B.box('asphalt', cx, y + 0.01, b.z, len, 0.02, b.width - 1.2, 0, 4);
      for (const s of [-1, 1]) {
        this.solid('concrete', cx, y + 0.5, b.z + s * (b.width / 2 - 0.2), len, 1.0, 0.4, 0, 2);
      }
      for (let px = b.x - b.half + 6; px <= b.x + b.half - 6; px += 12) {
        this.solid('concreteDark', px, y - 6, b.z, 2, 11, b.width - 1.5, 0, 2);
      }
      for (const s of [-1, 1]) for (const ex of [x0 + 1, x1 - 1]) this.lamp(ex, b.z + s * (b.width / 2 + 1.2));
    }
    this.spots.naraWest = new THREE.Vector3(BRIDGES[0].x - BRIDGES[0].half - 10, 0, -60);
    this.spots.naraEast = new THREE.Vector3(BRIDGES[0].x + BRIDGES[0].half + 10, 0, -60);
  }

  buildJammer(key) {
    const l = LOC[key];
    const g = this.h(l.x, l.z);
    // fenced pad
    this.solid('concrete', l.x, g + 0.15, l.z, 8, 0.3, 8, 0, 2);
    this.sandbagArc(l.x, l.z, 9, 0.4, 2.6);
    this.sandbagArc(l.x, l.z, 9, 3.6, 5.6);
    this.solid('metalGreen', l.x + 6, g + 0.9, l.z + 4, 2.4, 1.8, 1.6, 0.3, 2);
    this.barrel(l.x - 6, l.z + 5, true);
    this.crate(l.x - 5, l.z - 6, 1.1, 0.4, 'milcrate', 1);
    // tower as its own group so it can topple
    const grp = new THREE.Group();
    grp.position.set(l.x, g + 0.3, l.z);
    const mat = new THREE.MeshStandardMaterial({ color: 0x9a9fa3, roughness: 0.5, metalness: 0.6 });
    const H = 22;
    const geos = [];
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const bot = new THREE.Vector3(a * 1.6, 0, b * 1.6), top = new THREE.Vector3(a * 0.4, H, b * 0.4);
      const len = bot.distanceTo(top);
      const leg = new THREE.BoxGeometry(0.14, len, 0.14);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(bot).normalize());
      leg.applyQuaternion(q);
      const mid = bot.clone().add(top).multiplyScalar(0.5);
      leg.translate(mid.x, mid.y, mid.z);
      geos.push(leg);
    }
    for (let yy = 1.5; yy < H; yy += 2.2) {
      const s = 1.6 - (yy / H) * 1.2;
      for (const [sx, sz, w, d] of [[0, s, 2 * s, 0.08], [0, -s, 2 * s, 0.08], [s, 0, 0.08, 2 * s], [-s, 0, 0.08, 2 * s]]) {
        const bx = new THREE.BoxGeometry(w, 0.08, d); bx.translate(sx, yy, sz); geos.push(bx);
      }
      const diag = new THREE.BoxGeometry(2 * s * 1.3, 0.06, 0.06); diag.rotateZ(0.7); diag.translate(0, yy + 1.1, s); geos.push(diag);
      const diag2 = new THREE.BoxGeometry(0.06, 0.06, 2 * s * 1.3); diag2.rotateX(0.7); diag2.translate(s, yy + 1.1, 0); geos.push(diag2);
    }
    for (let i = 0; i < 3; i++) {
      const dish = new THREE.CylinderGeometry(0.7, 0.7, 0.15, 14); dish.rotateX(Math.PI / 2); dish.rotateY((i / 3) * Math.PI * 2);
      dish.translate(Math.sin((i / 3) * Math.PI * 2) * 0.8, H - 3 - i * 1.4, Math.cos((i / 3) * Math.PI * 2) * 0.8); geos.push(dish);
    }
    const ant = new THREE.BoxGeometry(0.08, 4, 0.08); ant.translate(0, H + 2, 0); geos.push(ant);
    const merged = mergeGeometries(geos.map((q) => q.toNonIndexed()));
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    grp.add(mesh);
    const blink = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a1a }));
    blink.position.y = H + 4;
    grp.add(blink);
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.6, 0.8), new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.5, metalness: 0.5 }));
    box.position.set(0, 0.8, 1.7);
    grp.add(box);
    this.scene.add(grp);
    const colBox = this.coll.addBox(l.x, g + 8, l.z, 1.4, 8, 1.4, 0, 'jammer');
    const j = { key, group: grp, blink, colBox, pos: new THREE.Vector3(l.x, g, l.z + 2.6), destroyed: false, planted: false, fall: 0, fallDir: this.R(0, 6.28) };
    this.animated.push((t, dt) => {
      if (!j.destroyed) blink.visible = Math.sin(t * 5) > 0;
      else if (j.fall < 1) {
        j.fall = Math.min(1, j.fall + dt * 0.55);
        const k = j.fall * j.fall;
        grp.rotation.set(Math.cos(j.fallDir) * k * 1.45, 0, Math.sin(j.fallDir) * k * 1.45);
      }
    });
    this.jammers[key] = j;
  }

  outpost(key, variant) {
    const l = LOC[key], g = this.h(l.x, l.z);
    const o = { key, center: new THREE.Vector3(l.x, g, l.z), guards: [], towerTop: null };
    if (variant === 'radar') {
      const grp = new THREE.Group();
      grp.position.set(l.x + 10, g + 4, l.z - 6);
      const dish = new THREE.Mesh(new THREE.SphereGeometry(3, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.35), new THREE.MeshStandardMaterial({ color: 0xd8d8d0, side: THREE.DoubleSide, roughness: 0.5 }));
      dish.rotation.x = Math.PI / 2 + 0.5;
      dish.castShadow = true;
      grp.add(dish);
      this.scene.add(grp);
      this.solid('steel', l.x + 10, g + 2, l.z - 6, 0.8, 4, 0.8, 0, 1);
      this.animated.push((t) => { grp.rotation.y = t * 0.6; });
      this.house(l.x - 8, l.z + 6, 0.2, 8, 6, { mat: 'concrete', roof: 'flat' });
    } else if (variant === 'quarry') {
      for (let i = 0; i < 9; i++) {
        const a = this.R(0, 6.28), r = this.R(18, 34);
        const x = l.x + Math.cos(a) * r, z = l.z + Math.sin(a) * r;
        const s = this.R(3, 7);
        this.solid('rock', x, this.h(x, z) + s * 0.35, z, s, s * 0.8, s * this.R(0.7, 1.2), this.R(0, 3), 3);
      }
      this.house(l.x + 6, l.z + 12, Math.PI, 10, 7, { mat: 'metalRust', roof: 'flat' });
      this.solid('yellow', l.x - 12, g + 1.6, l.z + 4, 6, 2.2, 2.6, 0.5, 2);
      this.solid('yellow', l.x - 14.5, g + 3.1, l.z + 2.6, 2.2, 1.6, 2.4, 0.5, 2);
    } else if (variant === 'bunker') {
      const f = { x: l.x, z: l.z, rot: 0.3, y: g };
      this.lbox(f, 'concrete', 0, 1.3, -6, 12, 2.6, 0.8, true, 3);
      this.lbox(f, 'concrete', -6, 1.3, -2, 0.8, 2.6, 8, true, 3);
      this.lbox(f, 'concrete', 6, 1.3, -2, 0.8, 2.6, 8, true, 3);
      this.lbox(f, 'concrete', 0, 2.8, -2.5, 13, 0.6, 8, true, 3);
      this.lbox(f, 'concrete', -4, 1.3, 2, 4, 2.6, 0.8, true, 3);
      this.lbox(f, 'concrete', 4, 1.3, 2, 4, 2.6, 0.8, true, 3);
      this.sandbagArc(l.x, l.z, 16, -2.6, 0.4);
    } else {
      this.house(l.x + 9, l.z - 8, Math.PI / 2, 8, 6, { mat: 'plasterD', roof: 'flat' });
    }
    this.tent(l.x - 10, l.z - 8, 0.4, 6, 4, 'tarp');
    o.towerTop = this.watchtower(l.x + (variant === 'quarry' ? -22 : 14), l.z + 12);
    this.sandbagArc(l.x, l.z, 6, 0.3, 2.4);
    this.sandbagArc(l.x, l.z, 6, 3.4, 5.4);
    for (let i = 0; i < 3; i++) this.barrel(l.x + this.R(-14, 14), l.z + this.R(-14, 14), this.rnd() < 0.7);
    this.crate(l.x - 4, l.z + 9, 1.1, 0.3, 'milcrate', 2);
    this.ammoCrate(l.x + 3, l.z - 3, 0.2);
    o.flag = this.flag(l.x, l.z, 'enemy');
    this.flags[key] = o.flag;
    return o;
  }

  buildFort() {
    const c = LOC.fort, g = this.h(c.x, c.z);
    const S = 48, WH = 7.5, WT = 2.2;
    const y = g;
    const wall = (x1, z1, x2, z2) => {
      const len = Math.hypot(x2 - x1, z2 - z1), rot = Math.atan2(-(z2 - z1), x2 - x1);
      this.solid('concrete', (x1 + x2) / 2, y + WH / 2 - 2, (z1 + z2) / 2, len, WH + 4, WT, rot, 3);
      this.B.box('concreteDark', (x1 + x2) / 2, y + WH + 0.1, (z1 + z2) / 2, len, 0.3, WT + 0.3, rot, 3);
    };
    wall(c.x - S, c.z - S, c.x + S, c.z - S);
    wall(c.x + S, c.z - S, c.x + S, c.z + S);
    wall(c.x - S, c.z - S, c.x - S, c.z + S);
    wall(c.x - S, c.z + S, c.x - 5, c.z + S);
    wall(c.x + 5, c.z + S, c.x + S, c.z + S);
    // corner towers with flat tops for snipers
    this.spots.fortTowers = [];
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const tx = c.x + a * S, tz = c.z + b * S;
      this.solid('concrete', tx, y + 3, tz, 7, 14, 7, 0, 3);
      for (const [p, q, w, d] of [[0, 3.4, 7, 0.4], [0, -3.4, 7, 0.4], [3.4, 0, 0.4, 7], [-3.4, 0, 0.4, 7]]) this.solid('concrete', tx + p, y + 10.6, tz + q, w, 1.2, d, 0, 2);
      this.spots.fortTowers.push(new THREE.Vector3(tx, y + 10.0, tz));
    }
    // gate (destroyable)
    const gateMat = new THREE.MeshStandardMaterial({ map: this.T.metal, color: 0x6a6f60, roughness: 0.6, metalness: 0.5 });
    const gate = new THREE.Mesh(new THREE.BoxGeometry(10, 6.5, 0.5), gateMat);
    gate.position.set(c.x, y + 3.25, c.z + S);
    gate.castShadow = true; gate.receiveShadow = true;
    this.scene.add(gate);
    const gateBox = this.coll.addBox(c.x, y + 3.25, c.z + S, 5, 3.25, 0.35, 0, 'gate');
    this.spots.fortGate = { mesh: gate, box: gateBox, pos: new THREE.Vector3(c.x, y, c.z + S + 2.2), open: false };
    this.B.box('concreteDark', c.x, y + 7, c.z + S, 11, 1.2, 2.6, 0, 3);
    // inside
    const hq = this.house(c.x - 24, c.z - 22, 0, 16, 12, { mat: 'concrete', roof: 'flat', h: 3.6 });
    this.block(c.x - 24, c.z - 36, 0, 16, 8, 2, 'concrete');
    this.house(c.x + 26, c.z + 20, -Math.PI / 2, 20, 9, { mat: 'concrete', roof: 'flat' });
    this.house(c.x + 26, c.z - 22, -Math.PI / 2, 14, 10, { mat: 'metalGreen', h: 5, roof: 'flat', doorW: 5, empty: true, open: true });
    // warhead bunker
    const wb = this.house(c.x, c.z - 30, Math.PI, 12, 10, { mat: 'concreteDark', roof: 'flat', h: 3.6, empty: true, open: true, floor: 'concrete' });
    this.spots.warhead = wb.inside(0, 1.5);
    this.spots.hqIntel = hq.inside(4, -2);
    for (const [x, z, r] of [[c.x - 10, c.z + 8, 0.2], [c.x + 10, c.z + 6, -0.3]]) this.tent(x, z, r, 7, 5, 'tarp');
    for (const [x, z] of [[c.x - 30, c.z + 30], [c.x + 32, c.z - 4]]) {
      this.sandbagArc(x, z, 3.5, 0, Math.PI * 2);
      const gg = this.h(x, z);
      this.B.box('steel', x, gg + 1.6, z, 0.5, 1.2, 0.5);
      const barrel = new THREE.Matrix4().makeRotationX(-0.9).premultiply(new THREE.Matrix4().makeTranslation(x, gg + 2.4, z - 1));
      this.B.geo('steel', new THREE.CylinderGeometry(0.12, 0.12, 3.2, 8), barrel);
    }
    for (let i = 0; i < 6; i++) this.barrel(c.x + this.R(-35, 35), c.z + this.R(-10, 38), true);
    for (let i = 0; i < 8; i++) this.crate(c.x + this.R(-38, 38), c.z + this.R(-20, 40), 1.2, this.R(0, 2), this.pick(['crate', 'milcrate']), 1 + (this.rnd() < 0.3 ? 1 : 0));
    this.sandbagArc(c.x, c.z + S - 12, 6, Math.PI * 0.1, Math.PI * 0.9);
    this.sandbagArc(c.x - 15, c.z + 2, 4, 0, Math.PI);
    this.sandbagArc(c.x + 15, c.z - 10, 4, Math.PI, Math.PI * 2);
    this.solid('asphalt', c.x + 18, y + 0.05, c.z + 2, 12, 0.3, 12, 0, 4);
    for (let i = 0; i < 6; i++) this.lamp(c.x + (i % 3 - 1) * 30, c.z + (i < 3 ? -40 : 40));
    // RPG cache outside the gate and in the yard
    this.spots.fortRPG = new THREE.Vector3(c.x + 14, this.h(c.x + 14, c.z + S + 22), c.z + S + 22);
    this.crate(c.x + 14, c.z + S + 22, 1.1, 0.4, 'milcrate', 1);
    this.ammoCrate(c.x - 12, c.z + S + 20, 0);
    this.flag(c.x, c.z - 8, 'enemy');
  }

  scatterDetail() {
    // wrecks + power poles along roads
    for (const r of ROADS) {
      let acc = 0;
      for (let i = 0; i < r.pts.length - 1; i++) {
        const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        const nx = -(bz - az) / len, nz = (bx - ax) / len;
        for (let s = 0; s < len; s += 45) {
          acc++;
          const x = ax + ((bx - ax) * s) / len + nx * (r.w * 0.5 + 4), z = az + ((bz - az) * s) / len + nz * (r.w * 0.5 + 4);
          if (this.h(x, z) < 1.5 || riverDist(x, z) < 26) continue;
          if (!this.areaFree(x, z, 2)) continue;
          if (acc % 2 === 0) this.pole(x, z);
          if (this.rnd() < 0.07) {
            const wx = ax + ((bx - ax) * (s + 20)) / len - nx * (r.w * 0.3), wz = az + ((bz - az) * (s + 20)) / len - nz * (r.w * 0.3);
            if (this.areaFree(wx, wz, 4) && riverDist(wx, wz) > 30) this.wreck(wx, wz, Math.atan2(-(bz - az), bx - ax) + this.R(-0.5, 0.5), this.rnd() < 0.5);
          }
        }
      }
    }
  }

  buildVegetation() {
    const rnd = mulberry32(77);
    const pineTrunks = [], pineCrowns = [], oakTrunks = [], oakCrowns = [], bushes = [], rocks = [];
    const nearPlace = (x, z) => {
      for (const [k] of AREAS) { const l = LOC[k]; if (Math.hypot(x - l.x, z - l.z) < 70) return true; }
      return Math.abs(x - LOC.fort.x) < 80 && Math.abs(z - LOC.fort.z) < 80;
    };
    const step = 8.5;
    for (let z = -790; z < 790; z += step) {
      for (let x = -790; x < 790; x += step) {
        const px = x + (rnd() - 0.5) * step, pz = z + (rnd() - 0.5) * step;
        const inPlay = Math.abs(px) < PLAY_HALF + 10 && Math.abs(pz) < PLAY_HALF + 10;
        const h = this.h(px, pz);
        if (h < 2.2) continue;
        const forest = fbm(px * 0.006 + 11, pz * 0.006 - 4, 3);
        let dens = smoothstep(-0.05, 0.25, forest) * 0.75 + 0.03;
        if (!inPlay) dens = Math.max(dens, 0.4);
        if (rnd() > dens) continue;
        const slope = this.terrain.slopeAt(px, pz);
        if (slope < 0.7) continue;
        if (inPlay) {
          if (distToRoads(px, pz) < 5) continue;
          if (nearPlace(px, pz)) { if (rnd() < 0.85) continue; }
          if (riverDist(px, pz) < 24) continue;
          if (!this.areaFree(px, pz, 3)) continue;
        }
        const high = h > 45 || pz < -250;
        const s = 0.75 + rnd() * 0.6;
        const rot = rnd() * 6.28;
        const isPine = high ? rnd() < 0.85 : rnd() < 0.45;
        (isPine ? pineTrunks : oakTrunks).push([px, h, pz, s, rot]);
        if (inPlay) this.coll.addCylinder(px, pz, 0.32 * s + 0.08, h - 0.5, h + 6 * s, 'tree');
      }
    }
    for (let i = 0; i < 2400; i++) {
      const x = (rnd() - 0.5) * 2 * PLAY_HALF, z = (rnd() - 0.5) * 2 * PLAY_HALF;
      const h = this.h(x, z);
      if (h < 1.5 || distToRoads(x, z) < 3 || this.terrain.slopeAt(x, z) < 0.75) continue;
      if (!this.areaFree(x, z, 1.5)) continue;
      bushes.push([x, h, z, 0.6 + rnd() * 0.9, rnd() * 6.28]);
    }
    for (let i = 0; i < 500; i++) {
      const x = (rnd() - 0.5) * 2 * 760, z = (rnd() - 0.5) * 2 * 760;
      const h = this.h(x, z);
      if (h < 0.5) continue;
      if (Math.abs(x) < PLAY_HALF && Math.abs(z) < PLAY_HALF) {
        if (distToRoads(x, z) < 6 || nearPlace(x, z) || !this.areaFree(x, z, 3)) continue;
      }
      const s = (h > 40 ? 1.5 : 0.7) + rnd() * 2.2;
      rocks.push([x, h, z, s, rnd() * 6.28]);
      if (Math.abs(x) < PLAY_HALF && Math.abs(z) < PLAY_HALF && s > 1.2) this.coll.addCylinder(x, z, s * 0.75, h - 1, h + s * 0.8, 'solid');
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
    const inst = (geo, mat, list, shadow = true, colorFn = null) => {
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((t, i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t[4]);
        sv.set(t[3], t[3], t[3]); pv.set(t[0], t[1], t[2]);
        m4.compose(pv, q, sv);
        im.setMatrixAt(i, m4);
        if (colorFn) im.setColorAt(i, colorFn(i));
      });
      im.castShadow = shadow; im.receiveShadow = true;
      im.computeBoundingSphere();
      this.scene.add(im);
      return im;
    };
    const bark = this.mats.bark;
    const leafMat = new THREE.MeshStandardMaterial({ map: this.T.foliage, color: 0xffffff, roughness: 0.95 });
    const pineMat = new THREE.MeshStandardMaterial({ map: this.T.foliage, color: 0x8fa58a, roughness: 0.95 });
    const trunkG = new THREE.CylinderGeometry(0.16, 0.3, 4.2, 6); trunkG.translate(0, 2.0, 0);
    const pineG = mergeGeometries([
      (() => { const g = new THREE.ConeGeometry(2.4, 4.2, 8); g.translate(0, 3.6, 0); return g; })(),
      (() => { const g = new THREE.ConeGeometry(1.9, 3.6, 8); g.translate(0, 5.6, 0); return g; })(),
      (() => { const g = new THREE.ConeGeometry(1.25, 3.0, 8); g.translate(0, 7.5, 0); return g; })(),
    ]);
    const oakG = mergeGeometries([
      (() => { const g = new THREE.IcosahedronGeometry(2.4, 1); g.translate(0, 5.0, 0); return g; })(),
      (() => { const g = new THREE.IcosahedronGeometry(1.8, 1); g.translate(1.2, 5.9, 0.6); return g; })(),
      (() => { const g = new THREE.IcosahedronGeometry(1.7, 1); g.translate(-1.1, 5.5, -0.8); return g; })(),
    ].map((g) => g.toNonIndexed()));
    const jitter = (g, amt, seed) => {
      const r = mulberry32(seed), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { p.setXYZ(i, p.getX(i) + (r() - 0.5) * amt, p.getY(i) + (r() - 0.5) * amt, p.getZ(i) + (r() - 0.5) * amt); }
      g.computeVertexNormals();
    };
    jitter(oakG, 0.5, 3);
    const tint = (base, v) => (i) => { const k = 0.8 + (((i * 7919) % 100) / 100) * v; return new THREE.Color(base).multiplyScalar(k); };
    inst(trunkG, bark, pineTrunks);
    inst(pineG, pineMat, pineTrunks, true, tint(0xffffff, 0.4));
    inst(trunkG, bark, oakTrunks);
    inst(oakG, leafMat, oakTrunks, true, (i) => new THREE.Color().setHSL(0.22 + ((i * 37) % 10) / 120, 0.35, 0.42 + ((i * 13) % 10) / 60));
    const bushG = new THREE.IcosahedronGeometry(0.9, 0); bushG.scale(1, 0.7, 1); bushG.translate(0, 0.35, 0);
    inst(bushG, leafMat, bushes, false, tint(0xa8b890, 0.4));
    const rockG = new THREE.DodecahedronGeometry(1, 0); rockG.scale(1, 0.7, 1.2); jitter(rockG, 0.3, 5);
    inst(rockG, this.mats.rock, rocks, true);
  }

  build() {
    this.buildFOB();
    this.buildKorsa();
    this.buildVesta();
    this.buildPort();
    this.buildFarm();
    this.buildBridges();
    this.buildFort();
    for (const k of ['j1', 'j2', 'j3']) this.buildJammer(k);
    this.outposts = {
      cross: this.outpost('cross', 'basic'),
      radar: this.outpost('radar', 'radar'),
      quarry: this.outpost('quarry', 'quarry'),
      bunker: this.outpost('bunker', 'bunker'),
    };
    this.scatterDetail();
    // intel collectibles in random houses
    const hs = this.houses.filter((h) => h.w >= 7 && h.w <= 13);
    const r = mulberry32(55);
    const used = new Set();
    for (let i = 0; i < 10 && hs.length; i++) {
      let k = Math.floor(r() * hs.length);
      for (let t = 0; t < 10 && used.has(k); t++) k = Math.floor(r() * hs.length);
      used.add(k);
      const hh = hs[k];
      this.addIntel(hh.inside(hh.w / 2 - 1.3, -hh.d / 2 + 1.2));
    }
    this.buildVegetation();
    this.B.build(this.scene, this.mats);
  }

  setNight(k) {
    this.mats.glassLit.emissiveIntensity = k * 1.6;
    this.mats.lampLit.emissiveIntensity = k * 3.0;
  }

  update(t, dt) { for (const f of this.animated) f(t, dt); }
}
