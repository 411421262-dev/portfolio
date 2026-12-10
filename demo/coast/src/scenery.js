// Static world dressing: water, trees, city, houses, wind turbines, lighthouse, festival grounds, lamp glow.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, smoothstep, lerp } from './noise.js';
import { HALF, CITY, FESTIVAL, FESTIVAL_H, HILLS, MOUNTAIN, forestDensity, farmMask, inCity, inCityGrid, naturalHeight } from './terrain.js';
import { CITY_XS, CITY_ZS } from './roads.js';
import {
  makeWaterNormal, makeWindowTextures, makeBannerTexture, makeGlowTexture, makeTentTexture, makeScreenTexture,
} from './textures.js';

const SEASON_TREES = {
  spring: { broad: [[0.42, 0.66, 0.25], [0.52, 0.72, 0.30], [0.95, 0.72, 0.82], [0.36, 0.58, 0.22]], pine: [0.20, 0.40, 0.20], palm: [0.36, 0.62, 0.24] },
  summer: { broad: [[0.30, 0.50, 0.18], [0.36, 0.56, 0.20], [0.26, 0.44, 0.16], [0.42, 0.58, 0.22]], pine: [0.16, 0.33, 0.16], palm: [0.34, 0.58, 0.22] },
  autumn: { broad: [[0.86, 0.45, 0.12], [0.80, 0.25, 0.10], [0.92, 0.70, 0.18], [0.62, 0.40, 0.14]], pine: [0.18, 0.32, 0.17], palm: [0.50, 0.55, 0.24] },
  winter: { broad: [[0.86, 0.88, 0.92], [0.78, 0.76, 0.74], [0.90, 0.92, 0.95], [0.70, 0.66, 0.62]], pine: [0.62, 0.70, 0.66], palm: [0.42, 0.52, 0.30] },
};

function srgb(c) { return new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace); }

function tintGeo(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const c = color instanceof THREE.Color ? color : new THREE.Color(color);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g;
}

function boxAt(w, h, d, x, y, z, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

export class Scenery {
  constructor(scene, ctx) {
    this.scene = scene;
    this.ctx = ctx;
    this.terrain = ctx.terrain;
    this.colliders = ctx.colliders;
    this.rand = mulberry32(4242);
    this.treeChunks = [];
    this.animated = [];
    this.nightMats = [];
    this.exclusions = ctx.exclusions || [];
    this.lampPools = null;
  }

  build() {
    this.buildWater();
    this.buildCity();
    this.buildFestival();
    this.buildHouses();
    this.buildTurbines();
    this.buildLighthouse();
    this.buildTrees();
  }

  excluded(x, z, r = 0) {
    for (const e of this.exclusions) {
      if (e.type === 'circle') {
        if ((x - e.x) ** 2 + (z - e.z) ** 2 < (e.r + r) ** 2) return true;
      } else {
        const dx = x - e.x, dz = z - e.z;
        const lz = dx * e.fx + dz * e.fz, lx = dx * e.fz - dz * e.fx;
        if (lz > -e.back - r && lz < e.len + r && Math.abs(lx) < e.w / 2 + r) return true;
      }
    }
    return false;
  }

  buildWater() {
    const normal = makeWaterNormal();
    normal.repeat.set(380, 380);
    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x1e6f8e, roughness: 0.06, metalness: 0.05, normalMap: normal, normalScale: new THREE.Vector2(0.45, 0.45),
      transparent: true, opacity: 0.8, envMapIntensity: 1.3,
    });
    const geo = new THREE.PlaneGeometry(12000, 12000, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(geo, this.waterMat);
    this.water.position.y = 0;
    this.water.renderOrder = 2;
    this.water.receiveShadow = true;
    this.scene.add(this.water);
  }

  // ---------- City ----------
  buildCity() {
    const rand = mulberry32(777);
    const wallPos = [], wallUv = [], wallCol = [], roofGeos = [];
    const pushQuad = (p, uv, c) => {
      wallPos.push(...p[0], ...p[1], ...p[2], ...p[0], ...p[2], ...p[3]);
      wallUv.push(...uv[0], ...uv[1], ...uv[2], ...uv[0], ...uv[2], ...uv[3]);
      for (let i = 0; i < 6; i++) wallCol.push(c.r, c.g, c.b);
    };
    const palette = ['#d9d4c7', '#c2c8cf', '#9fb4c8', '#b9a48e', '#e6e1d6', '#8f9aa6', '#c7b49a', '#a9b9b0', '#d0c2b0', '#7d8a99'].map((h) => new THREE.Color(h));
    const addBuilding = (cx, cz, w, d, h, y0, color) => {
      const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, y1 = y0 + h;
      const uW = (len) => len / 32, vH = h / 28;
      const v0 = y0 / 28 % 1;
      pushQuad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [[0, v0], [uW(w), v0], [uW(w), v0 + vH], [0, v0 + vH]], color);
      pushQuad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [[0, v0], [uW(w), v0], [uW(w), v0 + vH], [0, v0 + vH]], color);
      pushQuad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [[0, v0], [uW(d), v0], [uW(d), v0 + vH], [0, v0 + vH]], color);
      pushQuad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [[0, v0], [uW(d), v0], [uW(d), v0 + vH], [0, v0 + vH]], color);
      const roof = new THREE.BoxGeometry(w, 0.6, d);
      roof.translate(cx, y1 + 0.3, cz);
      roofGeos.push(roof);
      if (w > 14 && rand() < 0.8) {
        const n = 1 + Math.floor(rand() * 3);
        for (let i = 0; i < n; i++) {
          const bw = 2 + rand() * 4, bd = 2 + rand() * 4;
          roofGeos.push(boxAt(bw, 1.5 + rand() * 2, bd, cx + (rand() - 0.5) * (w - bw - 2), y1 + 1.2, cz + (rand() - 0.5) * (d - bd - 2)));
        }
      }
    };
    const parkBlock = { i: 1, j: 2 };
    this.cityTrees = [];
    for (let i = 0; i < CITY_XS.length - 1; i++) {
      for (let j = 0; j < CITY_ZS.length - 1; j++) {
        const bx0 = CITY_XS[i] + 14, bx1 = CITY_XS[i + 1] - 14;
        const bz0 = CITY_ZS[j] + 14, bz1 = CITY_ZS[j + 1] - 14;
        if (i === parkBlock.i && j === parkBlock.j) {
          for (let k = 0; k < 40; k++) this.cityTrees.push([lerp(bx0 + 6, bx1 - 6, rand()), lerp(bz0 + 6, bz1 - 6, rand())]);
          const fountain = new THREE.Mesh(new THREE.CylinderGeometry(9, 10, 1.2, 28), new THREE.MeshStandardMaterial({ color: 0xbfb8ab, roughness: 0.8 }));
          fountain.position.set((bx0 + bx1) / 2, CITY.h + 0.6, (bz0 + bz1) / 2);
          const water = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.2, 0.2, 28), this.waterMat);
          water.position.set(0, 0.55, 0);
          fountain.add(water);
          fountain.receiveShadow = true;
          this.scene.add(fountain);
          this.colliders.addCircle(fountain.position.x, fountain.position.z, 10);
          continue;
        }
        const nx = rand() < 0.5 ? 2 : 3, nz = rand() < 0.5 ? 2 : 3;
        const lw = (bx1 - bx0) / nx, ld = (bz1 - bz0) / nz;
        for (let a = 0; a < nx; a++) {
          for (let b = 0; b < nz; b++) {
            const cx = bx0 + lw * (a + 0.5), cz = bz0 + ld * (b + 0.5);
            const dc = Math.hypot(cx - CITY.x, cz - CITY.z);
            const tall = Math.max(0, 1 - dc / 330);
            const w = lw - 5 - rand() * 6, d = ld - 5 - rand() * 6;
            const h = 12 + rand() * 25 + tall * tall * (60 + rand() * 120);
            const color = palette[Math.floor(rand() * palette.length)];
            addBuilding(cx, cz, w, d, h, CITY.h, color);
            if (h > 70 && rand() < 0.6) {
              const h2 = h * (0.25 + rand() * 0.35);
              addBuilding(cx, cz, w * 0.62, d * 0.62, h2, CITY.h + h, color.clone().multiplyScalar(0.92));
            }
            this.colliders.addBox(cx, cz, w / 2, d / 2, 0, 'building');
          }
        }
      }
    }
    const tex = makeWindowTextures();
    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
    wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));
    wallGeo.setAttribute('color', new THREE.Float32BufferAttribute(wallCol, 3));
    wallGeo.computeVertexNormals();
    this.windowMat = new THREE.MeshStandardMaterial({
      map: tex.map, vertexColors: true, roughness: 0.45, metalness: 0.25,
      emissiveMap: tex.emissive, emissive: new THREE.Color(1, 0.86, 0.62), emissiveIntensity: 0,
    });
    const walls = new THREE.Mesh(wallGeo, this.windowMat);
    walls.castShadow = true;
    walls.receiveShadow = true;
    this.scene.add(walls);
    const roofs = new THREE.Mesh(mergeGeometries(roofGeos.map((g) => { g.deleteAttribute('uv'); return g; })), new THREE.MeshStandardMaterial({ color: 0x5b5d60, roughness: 0.9 }));
    roofs.castShadow = true;
    roofs.receiveShadow = true;
    this.scene.add(roofs);
  }

  // ---------- Festival ----------
  buildFestival() {
    const F = FESTIVAL, y = FESTIVAL_H;
    const padMat = new THREE.MeshStandardMaterial({ color: 0x8d8f92, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    const pad = new THREE.Mesh(new THREE.CircleGeometry(F.r, 72), padMat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(F.x, y + 0.01, F.z);
    pad.receiveShadow = true;
    this.scene.add(pad);
    const ring = new THREE.Mesh(new THREE.RingGeometry(F.r - 3, F.r, 72), new THREE.MeshStandardMaterial({ color: 0xff2d7a, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(F.x, y + 0.02, F.z);
    this.scene.add(ring);

    const group = new THREE.Group();
    group.position.set(F.x, y, F.z);
    this.scene.add(group);

    // Entrance arch over the boulevard (north side).
    const archMat = new THREE.MeshStandardMaterial({ color: 0x23233a, roughness: 0.5, metalness: 0.4 });
    const banner = new THREE.MeshStandardMaterial({ map: makeBannerTexture('COASTLINE FESTIVAL', '海岸線嘉年華'), emissive: 0xffffff, emissiveIntensity: 0.25, emissiveMap: null });
    banner.emissiveMap = banner.map;
    const archZ = -F.r + 6;
    for (const sx of [-13, 13]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(2.4, 16, 2.4), archMat);
      p.position.set(sx, 8, archZ);
      p.castShadow = true;
      group.add(p);
      this.colliders.addBox(F.x + sx, F.z + archZ, 1.4, 1.4, 0);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(30, 6, 1.2), [archMat, archMat, archMat, archMat, banner, banner]);
    top.position.set(0, 14, archZ);
    top.castShadow = true;
    group.add(top);

    // Stage with big screen (west side).
    const stage = new THREE.Mesh(new THREE.BoxGeometry(26, 2, 14), new THREE.MeshStandardMaterial({ color: 0x2a2a35, roughness: 0.7 }));
    stage.position.set(-58, 1, 10);
    stage.castShadow = stage.receiveShadow = true;
    group.add(stage);
    this.colliders.addBox(F.x - 58, F.z + 10, 13, 7, 0);
    const screenMat = new THREE.MeshStandardMaterial({ map: makeScreenTexture(), emissive: 0xffffff, emissiveIntensity: 0.9 });
    screenMat.emissiveMap = screenMat.map;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(20, 10), screenMat);
    screen.position.set(-62, 9, 10);
    screen.rotation.y = Math.PI / 2;
    group.add(screen);
    const truss = new THREE.Mesh(new THREE.BoxGeometry(1, 16, 24), archMat);
    truss.position.set(-63, 8, 10);
    truss.castShadow = true;
    group.add(truss);
    this.nightMats.push({ mat: screenMat, day: 0.9, night: 2.2 });
    this.nightMats.push({ mat: banner, day: 0.2, night: 1.4 });

    // Tents around the edge.
    const tentColors = [['#ff2d7a', '#ffffff'], ['#ff9a2e', '#ffffff'], ['#2ec4ff', '#ffffff'], ['#8b5cf6', '#ffffff'], ['#22c55e', '#ffffff']];
    for (let k = 0; k < 9; k++) {
      const a = Math.PI * 0.15 + (k / 9) * Math.PI * 1.3;
      const r = F.r - 16;
      const tx = Math.cos(a) * r, tz = Math.sin(a) * r;
      if (Math.abs(tx) < 10) continue;
      const [ca, cb] = tentColors[k % tentColors.length];
      const tentMat = new THREE.MeshStandardMaterial({ map: makeTentTexture(ca, cb), roughness: 0.8 });
      const roof = new THREE.Mesh(new THREE.ConeGeometry(7, 5, 8, 1, true), tentMat);
      roof.position.set(tx, 6.5, tz);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 6.6, 4, 8, 1, true), new THREE.MeshStandardMaterial({ color: 0xf2efe9, roughness: 0.8, side: THREE.DoubleSide }));
      base.position.set(tx, 2, tz);
      roof.castShadow = base.castShadow = true;
      group.add(roof, base);
      this.colliders.addCircle(F.x + tx, F.z + tz, 6.8);
    }

    // Ferris wheel (east side), slowly rotating.
    const wheel = new THREE.Group();
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, metalness: 0.5, roughness: 0.35, emissive: 0xff4fa0, emissiveIntensity: 0 });
    this.nightMats.push({ mat: wheelMat, day: 0, night: 0.9 });
    const R = 22;
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(R, 0.5, 8, 64), wheelMat));
    const rim2 = new THREE.Mesh(new THREE.TorusGeometry(R, 0.5, 8, 64), wheelMat);
    rim2.position.z = 3;
    wheel.add(rim2);
    const spokes = [];
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const sp = new THREE.BoxGeometry(0.35, R * 2, 0.35);
      sp.rotateZ(a);
      spokes.push(sp);
    }
    wheel.add(new THREE.Mesh(mergeGeometries(spokes), wheelMat));
    const cabinColors = [0xff2d7a, 0xffc93c, 0x2ec4ff, 0x22c55e, 0x8b5cf6, 0xff7a1a];
    this.cabins = [];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.6, 2.4), new THREE.MeshStandardMaterial({ color: cabinColors[k % 6], roughness: 0.5 }));
      cab.position.set(Math.cos(a) * R, Math.sin(a) * R - 1.6, 1.5);
      cab.castShadow = true;
      wheel.add(cab);
      this.cabins.push(cab);
    }
    wheel.position.set(60, R + 6, 0);
    wheel.rotation.y = Math.PI / 2;
    group.add(wheel);
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, R + 8, 8), archMat);
      leg.position.set(60, (R + 6) / 2, s * 4);
      leg.rotation.x = s * 0.25;
      leg.castShadow = true;
      group.add(leg);
    }
    this.colliders.addBox(F.x + 60, F.z, 3, 8, 0);
    this.animated.push((dt) => {
      wheel.rotation.z += dt * 0.08;
      for (const c of this.cabins) c.rotation.z = -wheel.rotation.z;
    });

    // Flag poles around the plaza.
    const flagMats = ['#ff2d7a', '#ff9a2e', '#2ec4ff', '#ffd23f'].map((c) => new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 0.7 }));
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.6, roughness: 0.3 });
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      const px = Math.cos(a) * (F.r - 4), pz = Math.sin(a) * (F.r - 4);
      if (Math.abs(px) < 16 && pz < 0) continue;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 12, 6), poleMat);
      pole.position.set(px, 6, pz);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.8), flagMats[k % 4]);
      flag.position.set(px + 1.5, 10.8, pz);
      group.add(pole, flag);
      this.animated.push((dt, t) => { flag.rotation.y = Math.sin(t * 2 + k) * 0.35; });
    }
  }

  // ---------- Countryside houses & barns ----------
  buildHouses() {
    const rand = mulberry32(31337);
    const wallGeos = [], roofGeos = [];
    const wallColors = ['#f2ede3', '#efe2c8', '#dfe8ef', '#f1d9d2', '#e8e8e8', '#d7c6a8'];
    const roofColors = ['#9c3b2e', '#5b5f66', '#7a4b2f', '#3f4c5a'];
    let placed = 0;
    const net = this.ctx.net;
    for (let tries = 0; tries < 6000 && placed < 85; tries++) {
      const x = (rand() - 0.5) * 3000, z = (rand() - 0.5) * 3000;
      const edge = this.terrain.edgeDistanceAt(x, z);
      if (edge < 14 || edge > 45) continue;
      const h = this.terrain.heightAt(x, z);
      if (h < 4 || h > 110 || this.terrain.slopeAt(x, z) > 0.12) continue;
      if (inCityGrid(x, z, 50) || Math.hypot(x - FESTIVAL.x, z - FESTIVAL.z) < FESTIVAL.r + 40) continue;
      if (this.excluded(x, z, 14) || this.colliders.overlaps(x, z, 16)) continue;
      const near = net.nearestPoint(x, z, (r) => r.style !== 'runway');
      const ang = near ? Math.atan2(near.tx, near.tz) : rand() * Math.PI;
      const barn = farmMask(x, z) > 0.5 && rand() < 0.45;
      const w = barn ? 12 : 8 + rand() * 3, d = barn ? 18 : 7 + rand() * 3, wh = barn ? 7 : 3.2 + (rand() < 0.4 ? 3 : 0);
      const wallC = new THREE.Color(barn ? '#8e2f25' : wallColors[Math.floor(rand() * wallColors.length)]);
      const roofC = new THREE.Color(barn ? '#3c3c3c' : roofColors[Math.floor(rand() * roofColors.length)]);
      const g = new THREE.BoxGeometry(w, wh + 2, d);
      g.translate(0, wh / 2 - 1, 0);
      const roofH = barn ? 4.5 : 3;
      const shape = new THREE.Shape();
      shape.moveTo(-w / 2 - 0.5, 0); shape.lineTo(w / 2 + 0.5, 0); shape.lineTo(0, roofH); shape.closePath();
      const rg = new THREE.ExtrudeGeometry(shape, { depth: d + 1, bevelEnabled: false });
      rg.translate(0, wh, -(d + 1) / 2);
      for (const geo of [g, rg]) { geo.rotateY(ang); geo.translate(x, h - 0.3, z); }
      wallGeos.push(tintGeo(g, wallC));
      roofGeos.push(tintGeo(rg, roofC));
      if (barn && rand() < 0.7) {
        const silo = new THREE.CylinderGeometry(2.6, 2.6, 13, 12);
        const sx = x + Math.cos(ang) * (w / 2 + 4), sz = z - Math.sin(ang) * (w / 2 + 4);
        silo.translate(sx, h + 6, sz);
        wallGeos.push(tintGeo(silo, new THREE.Color('#c9ccd1')));
        const cap = new THREE.SphereGeometry(2.6, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
        cap.translate(sx, h + 12.5, sz);
        roofGeos.push(tintGeo(cap, new THREE.Color('#9aa0a8')));
        this.colliders.addCircle(sx, sz, 2.8);
      }
      this.colliders.addBox(x, z, w / 2 + 0.3, d / 2 + 0.3, ang, 'house');
      placed++;
    }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    for (const geos of [wallGeos, roofGeos]) {
      if (!geos.length) continue;
      const m = new THREE.Mesh(mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g))), mat);
      m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
    }
  }

  // ---------- Wind turbines on the eastern hills ----------
  buildTurbines() {
    const mat = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.5, metalness: 0.1 });
    const spots = [[0, 0], [130, -120], [-120, 110], [150, 140], [-160, -110], [40, 190], [-30, -200]];
    for (const [ox, oz] of spots) {
      const x = HILLS.x + ox * 0.55, z = HILLS.z + oz * 0.55;
      if (this.terrain.edgeDistanceAt(x, z) < 10) continue;
      const h = this.terrain.heightAt(x, z);
      const g = new THREE.Group();
      g.position.set(x, h, z);
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.2, 62, 12), mat);
      tower.position.y = 31;
      tower.castShadow = true;
      g.add(tower);
      const head = new THREE.Group();
      head.position.y = 63;
      head.rotation.y = 0.9;
      g.add(head);
      const nacelle = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 8), mat);
      nacelle.castShadow = true;
      head.add(nacelle);
      const rotor = new THREE.Group();
      rotor.position.z = 4.5;
      head.add(rotor);
      rotor.add(new THREE.Mesh(new THREE.SphereGeometry(1.4, 12, 8), mat));
      for (let k = 0; k < 3; k++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(1.6, 30, 0.4), mat);
        blade.geometry.translate(0, 15, 0);
        blade.rotation.z = (k / 3) * Math.PI * 2;
        blade.castShadow = true;
        rotor.add(blade);
      }
      const speed = 0.6 + this.rand() * 0.4, phase = this.rand() * 6;
      rotor.rotation.z = phase;
      this.animated.push((dt) => { rotor.rotation.z += dt * speed; });
      this.scene.add(g);
      this.colliders.addCircle(x, z, 2.6);
      this.exclusions.push({ type: 'circle', x, z, r: 8 });
    }
  }

  // ---------- Lighthouse on the coast ----------
  buildLighthouse() {
    let x = Math.cos(-0.35) * 1500, z = Math.sin(-0.35) * 1500;
    const a = -0.35;
    for (let r = 1300; r < 1900; r += 10) {
      const h = naturalHeight(Math.cos(a) * r, Math.sin(a) * r);
      const cx = Math.cos(a) * (r - 30), cz = Math.sin(a) * (r - 30);
      if (h < 2.5 && this.terrain.edgeDistanceAt(cx, cz) > 25 && this.terrain.heightAt(cx, cz) > 2) { x = cx; z = cz; break; }
    }
    const h = this.terrain.heightAt(x, z);
    const g = new THREE.Group();
    g.position.set(x, h - 0.5, z);
    const white = new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.6 });
    const red = new THREE.MeshStandardMaterial({ color: 0xc8202a, roughness: 0.6 });
    const segs = 5;
    for (let k = 0; k < segs; k++) {
      const r0 = 4.2 - k * 0.45, r1 = 4.2 - (k + 1) * 0.45;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 5, 20), k % 2 ? red : white);
      m.position.y = 2.5 + k * 5;
      m.castShadow = true;
      g.add(m);
    }
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff6d0, emissive: 0xfff2b0, emissiveIntensity: 0.3 });
    this.nightMats.push({ mat: lampMat, day: 0.3, night: 4 });
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 2.6, 16), lampMat);
    lamp.position.y = 26.3;
    g.add(lamp);
    const capM = new THREE.Mesh(new THREE.ConeGeometry(2.4, 2.4, 16), red);
    capM.position.y = 28.8;
    g.add(capM);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff3c0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const beamGeo = new THREE.ConeGeometry(9, 160, 20, 1, true);
    beamGeo.translate(0, -80, 0);
    beamGeo.rotateZ(Math.PI / 2);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = 26.3;
    g.add(beam);
    this.beamMat = beamMat;
    this.animated.push((dt) => { beam.rotation.y += dt * 0.9; });
    this.scene.add(g);
    this.colliders.addCircle(x, z, 4.4);
    this.exclusions.push({ type: 'circle', x, z, r: 12 });
    this.lighthouse = { x, z };
  }

  // ---------- Trees (instanced, chunked for culling) ----------
  buildTrees() {
    const rand = this.rand;
    const CH = 4, chunkSize = 4000 / CH;
    const chunks = [];
    for (let i = 0; i < CH * CH; i++) chunks.push({ pine: [], broad: [], palm: [] });
    const addTree = (type, x, z, s, ry) => {
      const cx = Math.min(CH - 1, Math.max(0, Math.floor((x + HALF) / chunkSize)));
      const cz = Math.min(CH - 1, Math.max(0, Math.floor((z + HALF) / chunkSize)));
      const h = this.terrain.heightAt(x, z);
      chunks[cz * CH + cx][type].push({ x, y: h - 0.2, z, s, ry, v: rand() });
      this.colliders.addCircle(x, z, type === 'palm' ? 0.35 * s : 0.4 * s, 'tree');
    };
    const total = 30000;
    let placed = 0;
    for (let tries = 0; tries < total * 5 && placed < total; tries++) {
      const x = (rand() - 0.5) * 3500, z = (rand() - 0.5) * 3500;
      const h = this.terrain.heightAt(x, z);
      if (h < 1.0 || h > 265) continue;
      const fd = forestDensity(x, z);
      const isBeach = h < 4.5;
      let p = 0.05 + fd * 1.6;
      if (isBeach) p = 0.22;
      if (farmMask(x, z) > 0.4 && h < 70) p *= 0.12;
      if (rand() > p) continue;
      const edge = this.terrain.edgeDistanceAt(x, z);
      if (edge < 4 + rand() * 6) continue;
      if (inCityGrid(x, z, 25) || Math.hypot(x - FESTIVAL.x, z - FESTIVAL.z) < FESTIVAL.r + 15) continue;
      if (this.terrain.slopeAt(x, z) > 0.75) continue;
      if (this.excluded(x, z, 2)) continue;
      const nearMountain = Math.hypot(x - MOUNTAIN.x, z - MOUNTAIN.z) < 520 || h > 110;
      let type;
      if (isBeach) type = 'palm';
      else if (nearMountain) type = rand() < 0.85 ? 'pine' : 'broad';
      else type = rand() < 0.3 ? 'pine' : 'broad';
      if (type !== 'palm' && this.colliders.overlaps(x, z, 2.2)) continue;
      addTree(type, x, z, 0.8 + rand() * 0.7, rand() * Math.PI * 2);
      placed++;
    }
    for (const [x, z] of this.cityTrees) addTree('broad', x, z, 0.8 + rand() * 0.3, rand() * 6);

    // Geometries
    const trunk = new THREE.CylinderGeometry(0.22, 0.34, 3.2, 6);
    trunk.translate(0, 1.6, 0);
    const pineTop = mergeGeometries([
      new THREE.ConeGeometry(2.4, 4.4, 7).translate(0, 4.4, 0),
      new THREE.ConeGeometry(1.85, 3.6, 7).translate(0, 6.4, 0),
      new THREE.ConeGeometry(1.2, 3.0, 7).translate(0, 8.2, 0),
    ].map((g) => g.toNonIndexed()));
    const blob = (r, x, y, z) => new THREE.IcosahedronGeometry(r, 0).translate(x, y, z);
    const broadTop = mergeGeometries([blob(2.5, 0, 5.2, 0), blob(1.9, 1.4, 4.6, 0.6), blob(1.8, -1.2, 4.8, -0.8), blob(1.6, 0.2, 6.6, -0.3)]);
    const palmTrunkParts = [];
    for (let k = 0; k < 6; k++) {
      const seg = new THREE.CylinderGeometry(0.2 - k * 0.012, 0.24 - k * 0.012, 1.4, 6);
      seg.rotateZ(-0.05 * k);
      seg.translate(k * k * 0.035, 0.7 + k * 1.35, 0);
      palmTrunkParts.push(seg.toNonIndexed());
    }
    const palmTrunk = mergeGeometries(palmTrunkParts);
    const fronds = [];
    for (let k = 0; k < 8; k++) {
      const f = new THREE.PlaneGeometry(0.9, 4.2, 1, 4);
      const pos = f.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const yy = pos.getY(i) + 2.1;
        pos.setXYZ(i, pos.getX(i) * (1 - yy / 5), -0.12 * yy * yy, yy);
      }
      f.computeVertexNormals();
      f.rotateY((k / 8) * Math.PI * 2);
      f.translate(1.25, 8.2, 0);
      fronds.push(f.toNonIndexed());
    }
    const palmTop = mergeGeometries(fronds);

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4130, roughness: 1 });
    const palmTrunkMat = new THREE.MeshStandardMaterial({ color: 0x8a7254, roughness: 1 });
    this.foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
    this.palmMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide });

    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const makeInst = (geo, mat, list) => {
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((t, i) => {
        q.setFromAxisAngle(up, t.ry);
        sv.setScalar(t.s);
        pv.set(t.x, t.y, t.z);
        m4.compose(pv, q, sv);
        mesh.setMatrixAt(i, m4);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      return mesh;
    };
    this.foliageMeshes = [];
    chunks.forEach((c, idx) => {
      const center = new THREE.Vector3(-HALF + ((idx % CH) + 0.5) * chunkSize, 0, -HALF + (Math.floor(idx / CH) + 0.5) * chunkSize);
      const meshes = [];
      if (c.pine.length) {
        meshes.push(makeInst(trunk, trunkMat, c.pine));
        const top = makeInst(pineTop, this.foliageMat, c.pine);
        top.userData = { type: 'pine', list: c.pine };
        meshes.push(top);
        this.foliageMeshes.push(top);
      }
      if (c.broad.length) {
        meshes.push(makeInst(trunk, trunkMat, c.broad));
        const top = makeInst(broadTop, this.foliageMat, c.broad);
        top.userData = { type: 'broad', list: c.broad };
        meshes.push(top);
        this.foliageMeshes.push(top);
      }
      if (c.palm.length) {
        meshes.push(makeInst(palmTrunk, palmTrunkMat, c.palm));
        const top = makeInst(palmTop, this.palmMat, c.palm);
        top.userData = { type: 'palm', list: c.palm };
        meshes.push(top);
        this.foliageMeshes.push(top);
      }
      for (const m of meshes) this.scene.add(m);
      this.treeChunks.push({ center, meshes });
    });
    this.treeCount = placed;
  }

  setSeason(season) {
    const pal = SEASON_TREES[season] || SEASON_TREES.summer;
    const c = new THREE.Color();
    for (const mesh of this.foliageMeshes) {
      const { type, list } = mesh.userData;
      list.forEach((t, i) => {
        let base;
        if (type === 'broad') base = pal.broad[Math.floor(t.v * pal.broad.length) % pal.broad.length];
        else base = type === 'pine' ? pal.pine : pal.palm;
        const k = 0.85 + ((t.v * 7.31) % 1) * 0.3;
        c.setRGB(base[0] * k, base[1] * k, base[2] * k, THREE.SRGBColorSpace);
        mesh.setColorAt(i, c);
      });
      mesh.instanceColor.needsUpdate = true;
    }
    this.waterMat.color.set(season === 'winter' ? 0x2a5a70 : 0x1e6f8e);
  }

  setQuality(level) {
    this.treeDrawDist = [1100, 1700, 2600][level] ?? 1700;
  }

  // Lamp glow pools on the road surface, toggled by night amount.
  buildLampPools(positions) {
    const geo = new THREE.PlaneGeometry(14, 14);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ map: makeGlowTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12 });
    const mesh = new THREE.InstancedMesh(geo, mat, positions.length);
    const m4 = new THREE.Matrix4();
    positions.forEach((p, i) => { m4.makeTranslation(p.x, p.y + 0.06, p.z); mesh.setMatrixAt(i, m4); });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.renderOrder = 3;
    mesh.visible = false;
    this.scene.add(mesh);
    this.lampPools = mesh;
    this.lampPoolMat = mat;
  }

  hideLampPool(i) {
    if (!this.lampPools) return;
    const m4 = new THREE.Matrix4().makeScale(0, 0, 0);
    this.lampPools.setMatrixAt(i, m4);
    this.lampPools.instanceMatrix.needsUpdate = true;
  }

  showLampPool(i, p) {
    if (!this.lampPools) return;
    this.lampPools.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y + 0.06, p.z));
    this.lampPools.instanceMatrix.needsUpdate = true;
  }

  update(dt, t, camPos, night, rain) {
    for (const f of this.animated) f(dt, t);
    const dd = (this.treeDrawDist || 1700) + 700;
    for (const ch of this.treeChunks) {
      const vis = Math.hypot(ch.center.x - camPos.x, ch.center.z - camPos.z) < dd;
      for (const m of ch.meshes) m.visible = vis;
    }
    this.windowMat.emissiveIntensity = night * 1.6;
    for (const n of this.nightMats) n.mat.emissiveIntensity = lerp(n.day, n.night, night);
    if (this.beamMat) this.beamMat.opacity = night * 0.16;
    if (this.lampPoolMat) {
      this.lampPoolMat.opacity = night * 0.85;
      this.lampPools.visible = night > 0.02;
    }
    if (this.waterMat.normalMap) {
      this.waterMat.normalMap.offset.x = t * 0.004;
      this.waterMat.normalMap.offset.y = t * 0.0025;
    }
    this.waterMat.roughness = lerp(0.06, 0.2, rain);
  }
}
