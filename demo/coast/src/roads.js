// Road network: centerline sampling, height profiles, junction pinning, spatial queries and meshes.
import * as THREE from 'three';
import { naturalHeight, CITY, FESTIVAL, FESTIVAL_H } from './terrain.js';
import { clamp, smoothstep, lerp } from './noise.js';
import { makeRoadTexture } from './textures.js';

export const SURF = { ASPHALT: 0, DIRT: 1, GRASS: 2, SAND: 3, SNOW: 4, WATER: 5 };
export const SURF_NAMES = ['柏油', '泥地', '草地', '沙地', '雪地', '水'];

const SAMPLE = 4;
const HCELL = 32;
const HOFF = 2200;
const HN = Math.ceil((HOFF * 2) / HCELL);

export class Road {
  constructor(def, id) {
    this.id = id;
    this.name = def.name;
    this.closed = !!def.closed;
    this.halfW = def.width / 2;
    this.surface = def.surface ?? SURF.ASPHALT;
    this.style = def.style ?? 'highway';
    this.kind = def.kind ?? 'curve';
    this.flatH = def.flatH;
    this.smooth = def.smooth ?? 10;
    this.minH = def.minH ?? 2.5;
    this.blend = def.blend ?? 36;
    this.traffic = def.traffic ?? true;
    this.speed = def.speed ?? 24;
    this.lamps = def.lamps ?? false;
    this.ctrl = def.points.map((p) => [p[0], p[1]]);
    this.pins = [];
  }

  // Interpolated centerline point at distance s (wraps for loops, clamps otherwise).
  pointAt(s, out) {
    const L = this.length;
    if (this.closed) s = ((s % L) + L) % L;
    else s = clamp(s, 0, L - 0.001);
    let i = Math.min(this.count - 2 + (this.closed ? 1 : 0), Math.floor(s / this.step));
    while (i > 0 && this.ps[i] > s) i--;
    while (i < this.count - 1 && this.ps[i + 1] <= s) i++;
    const j = (i + 1) % this.count;
    const segLen = this.closed && j === 0 ? L - this.ps[i] : this.ps[j] - this.ps[i];
    const t = segLen > 0 ? (s - this.ps[i]) / segLen : 0;
    out.x = lerp(this.px[i], this.px[j], t);
    out.z = lerp(this.pz[i], this.pz[j], t);
    out.h = lerp(this.ph[i], this.ph[j], t);
    out.tx = lerp(this.tx[i], this.tx[j], t);
    out.tz = lerp(this.tz[i], this.tz[j], t);
    const tl = Math.hypot(out.tx, out.tz) || 1;
    out.tx /= tl; out.tz /= tl;
    out.i = i;
    return out;
  }
}

export class RoadNetwork {
  constructor(pads = []) {
    this.roads = [];
    this.cells = new Array(HN * HN);
    this.pads = pads;
    this._q = { road: null, i: 0, t: 0, d: 0, h: 0, edge: 0 };
  }

  add(def) {
    const road = new Road(def, this.roads.length);
    if (!road.closed && road.flatH === undefined) {
      for (const end of [0, road.ctrl.length - 1]) {
        const p = road.ctrl[end];
        const hit = this.nearestCenter(p[0], p[1], 260);
        if (hit) {
          p[0] = hit.x; p[1] = hit.z;
          road.pins.push({ end, h: hit.h });
        }
      }
    }
    this.sampleCenterline(road);
    this.computeHeights(road);
    this.finalize(road);
    this.insert(road);
    this.roads.push(road);
    return road;
  }

  nearestCenter(x, z, maxDist) {
    let best = null, bestD = maxDist;
    for (const r of this.roads) {
      const segs = r.closed ? r.count : r.count - 1;
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % r.count;
        const ax = r.px[i], az = r.pz[i], dx = r.px[j] - ax, dz = r.pz[j] - az;
        const len2 = dx * dx + dz * dz || 1e-6;
        const t = clamp(((x - ax) * dx + (z - az) * dz) / len2, 0, 1);
        const qx = ax + dx * t, qz = az + dz * t;
        const d = Math.hypot(x - qx, z - qz);
        if (d < bestD) {
          bestD = d;
          best = { x: qx, z: qz, h: lerp(r.ph[i], r.ph[j], t), road: r, i, t };
        }
      }
    }
    return best;
  }

  sampleCenterline(road) {
    const pts = [];
    if (road.kind === 'curve') {
      const curve = new THREE.CatmullRomCurve3(
        road.ctrl.map((p) => new THREE.Vector3(p[0], 0, p[1])), road.closed, 'centripetal', 0.5);
      const len = curve.getLength();
      const n = Math.max(2, Math.round(len / SAMPLE));
      const sp = curve.getSpacedPoints(n);
      if (road.closed) sp.pop();
      for (const p of sp) pts.push([p.x, p.z]);
    } else {
      const c = road.ctrl;
      const segs = road.closed ? c.length : c.length - 1;
      for (let k = 0; k < segs; k++) {
        const a = c[k], b = c[(k + 1) % c.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const n = Math.max(1, Math.ceil(len / SAMPLE));
        for (let i = 0; i < n; i++) pts.push([lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n)]);
      }
      if (!road.closed) pts.push([c[c.length - 1][0], c[c.length - 1][1]]);
    }
    road.count = pts.length;
    road.px = new Float32Array(pts.length);
    road.pz = new Float32Array(pts.length);
    pts.forEach((p, i) => { road.px[i] = p[0]; road.pz[i] = p[1]; });
  }

  computeHeights(road) {
    const n = road.count;
    const h = new Float32Array(n);
    if (road.flatH !== undefined) {
      h.fill(road.flatH);
    } else {
      for (let i = 0; i < n; i++) h[i] = Math.max(road.minH, naturalHeight(road.px[i], road.pz[i]));
      const R = road.smooth;
      const tmp = new Float32Array(n);
      for (let pass = 0; pass < 4; pass++) {
        for (let i = 0; i < n; i++) {
          let sum = 0, cnt = 0;
          for (let k = -R; k <= R; k++) {
            let j = i + k;
            if (road.closed) j = (j + n) % n;
            else if (j < 0 || j >= n) continue;
            sum += h[j]; cnt++;
          }
          tmp[i] = sum / cnt;
        }
        for (let i = 0; i < n; i++) h[i] = Math.max(road.minH, tmp[i]);
      }
      // Flat pads (festival) force their height onto passing roads.
      for (const pad of this.pads) {
        for (let i = 0; i < n; i++) {
          const d = Math.hypot(road.px[i] - pad.x, road.pz[i] - pad.z);
          const w = 1 - smoothstep(pad.r - 5, pad.r + 70, d);
          if (w > 0) h[i] = lerp(h[i], pad.h, w);
        }
      }
    }
    road.ph = h;
    for (const pin of road.pins) this.applyPin(road, pin.end === 0 ? 0 : n - 1, pin.h, 220);
    if (road.flatH === undefined) this.pinCrossings(road);
  }

  applyPin(road, k, target, reach) {
    const n = road.count, h = road.ph;
    const delta = target - h[k];
    for (let j = 0; j < n; j++) {
      let di = Math.abs(j - k);
      if (road.closed) di = Math.min(di, n - di);
      const w = 1 - smoothstep(0, reach, di * SAMPLE);
      if (w > 0) h[j] += delta * w;
    }
  }

  // Where a new road crosses an existing one, match heights so the junction is level.
  pinCrossings(road) {
    const n = road.count;
    let lastHit = -1000;
    for (let i = 0; i < n; i++) {
      if (!road.closed && (i < 12 || i > n - 13)) continue;
      if (i - lastHit < 20) continue;
      const q = this.query(road.px[i], road.pz[i], this._q, 0);
      if (q && q.d < 3) {
        let bestI = i, bestD = q.d, bestH = q.h;
        for (let k = i + 1; k < Math.min(n, i + 8); k++) {
          const q2 = this.query(road.px[k], road.pz[k], this._q, 0);
          if (q2 && q2.d < bestD) { bestD = q2.d; bestI = k; bestH = q2.h; }
        }
        this.applyPin(road, bestI, bestH, 160);
        lastHit = bestI;
      }
    }
  }

  finalize(road) {
    const n = road.count;
    road.tx = new Float32Array(n);
    road.tz = new Float32Array(n);
    road.ps = new Float32Array(n);
    let s = 0;
    for (let i = 0; i < n; i++) {
      const a = road.closed ? (i - 1 + n) % n : Math.max(0, i - 1);
      const b = road.closed ? (i + 1) % n : Math.min(n - 1, i + 1);
      const dx = road.px[b] - road.px[a], dz = road.pz[b] - road.pz[a];
      const l = Math.hypot(dx, dz) || 1;
      road.tx[i] = dx / l; road.tz[i] = dz / l;
      if (i > 0) s += Math.hypot(road.px[i] - road.px[i - 1], road.pz[i] - road.pz[i - 1]);
      road.ps[i] = s;
    }
    road.length = road.closed ? s + Math.hypot(road.px[0] - road.px[n - 1], road.pz[0] - road.pz[n - 1]) : s;
    road.step = road.length / (road.closed ? n : n - 1);
  }

  insert(road) {
    const n = road.count, segs = road.closed ? n : n - 1;
    const pad = road.halfW + 3;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % n;
      const x0 = Math.min(road.px[i], road.px[j]) - pad, x1 = Math.max(road.px[i], road.px[j]) + pad;
      const z0 = Math.min(road.pz[i], road.pz[j]) - pad, z1 = Math.max(road.pz[i], road.pz[j]) + pad;
      const cx0 = Math.max(0, Math.floor((x0 + HOFF) / HCELL)), cx1 = Math.min(HN - 1, Math.floor((x1 + HOFF) / HCELL));
      const cz0 = Math.max(0, Math.floor((z0 + HOFF) / HCELL)), cz1 = Math.min(HN - 1, Math.floor((z1 + HOFF) / HCELL));
      for (let cz = cz0; cz <= cz1; cz++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const k = cz * HN + cx;
          (this.cells[k] || (this.cells[k] = [])).push((road.id << 16) | i);
        }
      }
    }
  }

  // Nearest road whose surface (plus `extra` margin) contains (x, z), or null.
  query(x, z, out = this._q, extra = 0) {
    const cx = Math.floor((x + HOFF) / HCELL), cz = Math.floor((z + HOFF) / HCELL);
    if (cx < 0 || cz < 0 || cx >= HN || cz >= HN) return null;
    const list = this.cells[cz * HN + cx];
    if (!list) return null;
    let best = Infinity;
    for (let k = 0; k < list.length; k++) {
      const packed = list[k];
      const road = this.roads[packed >>> 16];
      const i = packed & 0xffff;
      const j = i + 1 < road.count ? i + 1 : 0;
      const ax = road.px[i], az = road.pz[i];
      const dx = road.px[j] - ax, dz = road.pz[j] - az;
      const len2 = dx * dx + dz * dz || 1e-6;
      let t = ((x - ax) * dx + (z - az) * dz) / len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + dx * t - x, qz = az + dz * t - z;
      const d = Math.sqrt(qx * qx + qz * qz);
      const score = d - road.halfW;
      if (score < best) {
        best = score;
        out.road = road; out.i = i; out.t = t; out.d = d; out.edge = score;
        out.h = road.ph[i] + (road.ph[j] - road.ph[i]) * t;
      }
    }
    return best <= extra ? out : null;
  }

  // Nearest point on any road (used for respawning). Brute force but only called rarely.
  nearestPoint(x, z, filter) {
    let best = null, bestD = Infinity;
    for (const r of this.roads) {
      if (filter && !filter(r)) continue;
      for (let i = 0; i < r.count; i++) {
        const d = (r.px[i] - x) ** 2 + (r.pz[i] - z) ** 2;
        if (d < bestD) { bestD = d; best = { road: r, i }; }
      }
    }
    if (!best) return null;
    const r = best.road, i = best.i;
    return { road: r, i, x: r.px[i], z: r.pz[i], h: r.ph[i], tx: r.tx[i], tz: r.tz[i], s: r.ps[i], dist: Math.sqrt(bestD) };
  }

  byName(name) { return this.roads.find((r) => r.name === name); }
}

export const CITY_XS = [220, 370, 520, 670, 820];
export const CITY_ZS = [260, 410, 560, 710, 860];
export const AIRSTRIP = { x0: -1000, x1: -220, z: 780, w: 36 };

export function buildRoadNetwork() {
  const pads = [{ x: FESTIVAL.x, z: FESTIVAL.z, r: FESTIVAL.r, h: FESTIVAL_H }];
  const net = new RoadNetwork(pads);
  net.pads = pads;

  const ring = [];
  for (let k = 0; k < 30; k++) {
    const a = (k / 30) * Math.PI * 2;
    const r = 1380 + 50 * Math.sin(3 * a + 0.6) + 30 * Math.sin(5 * a + 1.3);
    ring.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  net.add({ name: '海岸環線', points: ring, closed: true, width: 15, style: 'highway', smooth: 14, speed: 28, lamps: true });

  net.add({
    name: '中央公路', width: 14, style: 'highway', speed: 26, lamps: true,
    points: [[40, -1440], [20, -1100], [-60, -800], [-20, -520], [60, -250], [20, 0], [-40, 300], [30, 600], [0, 900], [-30, 1180], [0, 1360]],
  });

  for (const x of CITY_XS) {
    net.add({ name: '城市街道', kind: 'line', flatH: CITY.h, width: 16, style: 'street', speed: 14, lamps: true, blend: 20, points: [[x, CITY_ZS[0] - 8], [x, CITY_ZS[4] + 8]] });
  }
  for (const z of CITY_ZS) {
    net.add({ name: '城市街道', kind: 'line', flatH: CITY.h, width: 16, style: 'street', speed: 14, lamps: true, blend: 20, points: [[CITY_XS[0] - 8, z], [CITY_XS[4] + 8, z]] });
  }

  net.add({
    name: '西岸公路', width: 14, style: 'highway', speed: 24, lamps: true,
    points: [[-1330, 150], [-1100, 210], [-800, 330], [-560, 392], [-300, 385], [-110, 300], [60, 330], [150, 430], [CITY_XS[0], 560]],
  });
  net.add({
    name: '東港公路', width: 14, style: 'highway', speed: 24, lamps: true,
    points: [[CITY_XS[4], 560], [960, 520], [1150, 440], [1400, 350]],
  });

  let airH = 0;
  for (let x = AIRSTRIP.x0; x <= AIRSTRIP.x1; x += 20) airH += naturalHeight(x, AIRSTRIP.z);
  airH = Math.max(4, airH / ((AIRSTRIP.x1 - AIRSTRIP.x0) / 20 + 1));
  net.add({ name: '機場跑道', kind: 'line', flatH: airH, width: AIRSTRIP.w, style: 'runway', traffic: false, blend: 50, points: [[AIRSTRIP.x0, AIRSTRIP.z], [AIRSTRIP.x1, AIRSTRIP.z]] });

  net.add({
    name: '嘉年華大道', width: 12, style: 'street', speed: 12, traffic: false, lamps: true,
    points: [[FESTIVAL.x, 380], [FESTIVAL.x, 470], [FESTIVAL.x, 600], [FESTIVAL.x - 10, 700], [FESTIVAL.x, AIRSTRIP.z]],
  });

  const M = { x: -550, z: -650 };
  const spiral = [[60, -250], [-100, -285]];
  const phi0 = Math.atan2(-300 - M.z, -200 - M.x);
  const K = 26;
  for (let k = 0; k <= K; k++) {
    const phi = phi0 + (k / K) * Math.PI * 4.1;
    const r = 430 - (430 - 70) * (k / K);
    spiral.push([M.x + Math.cos(phi) * r, M.z + Math.sin(phi) * r]);
  }
  net.add({ name: '山巔之路', width: 11, style: 'highway', speed: 17, smooth: 8, minH: 3, points: spiral });

  const HC = { x: 820, z: -470 };
  const loop = [];
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2;
    const r = 230 + 40 * Math.sin(2 * a + 1) + 25 * Math.sin(5 * a);
    loop.push([HC.x + Math.cos(a) * r, HC.z + Math.sin(a) * r]);
  }
  net.add({ name: '風車泥地道', points: loop, closed: true, width: 11, style: 'dirt', surface: SURF.DIRT, traffic: false, smooth: 6 });
  net.add({ name: '泥地捷徑', width: 10, style: 'dirt', surface: SURF.DIRT, traffic: false, smooth: 6, points: [[HC.x - 250, HC.z], [400, -420], [220, -330], [60, -250]] });
  net.add({ name: '泥地捷徑', width: 10, style: 'dirt', surface: SURF.DIRT, traffic: false, smooth: 4, points: [[1220, -530], [1150, -500], [HC.x + 265, HC.z]] });

  return net;
}

// Ribbon meshes for each road plus shared gravel skirts that hide the terrain seam.
export function buildRoadMeshes(net) {
  const group = new THREE.Group();
  group.name = 'roads';
  const mats = {};
  const styleMat = (style, idx) => {
    const key = style + idx;
    if (!mats[key]) {
      if (!mats['tex_' + style]) mats['tex_' + style] = makeRoadTexture(style);
      mats[key] = new THREE.MeshStandardMaterial({
        map: mats['tex_' + style], roughness: style === 'dirt' ? 1 : 0.88, metalness: 0,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 - idx * 2,
      });
    }
    return mats[key];
  };
  const skirtPos = [], skirtIdx = [];
  const texLen = { highway: 16, street: 14, dirt: 20, runway: 30 };
  net.roads.forEach((road) => {
    const n = road.count, segs = road.closed ? n : n - 1, rows = segs + 1;
    const pos = new Float32Array(rows * 2 * 3), uv = new Float32Array(rows * 2 * 2);
    const tl = texLen[road.style] || 16;
    for (let r = 0; r < rows; r++) {
      const i = r % n;
      const s = r === n ? road.length : road.ps[i];
      const rx = -road.tz[i], rz = road.tx[i];
      const x = road.px[i], z = road.pz[i], h = road.ph[i];
      const hw = road.halfW;
      pos.set([x - rx * hw, h, z - rz * hw, x + rx * hw, h, z + rz * hw], r * 6);
      uv.set([0, s / tl, 1, s / tl], r * 4);
      const base = skirtPos.length / 3;
      const sw = hw + 1.4;
      skirtPos.push(x - rx * hw, h - 0.02, z - rz * hw, x - rx * sw, h - 1.8, z - rz * sw,
        x + rx * hw, h - 0.02, z + rz * hw, x + rx * sw, h - 1.8, z + rz * sw);
      if (r < rows - 1) {
        const nb = base + 4;
        skirtIdx.push(base, base + 1, nb, base + 1, nb + 1, nb, base + 2, nb + 2, base + 3, base + 3, nb + 2, nb + 3);
      }
    }
    const idx = [];
    for (let r = 0; r < segs; r++) {
      const a = r * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const priority = road.style === 'street' ? (road.ctrl[0][0] === road.ctrl[1][0] ? 3 : 2) : road.style === 'runway' ? 1 : road.style === 'dirt' ? 0 : 4;
    const mesh = new THREE.Mesh(geo, styleMat(road.style, priority));
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    group.add(mesh);
  });
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(skirtPos, 3));
  sg.setIndex(skirtIdx);
  sg.computeVertexNormals();
  const skirt = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: 0x6b6258, roughness: 1, side: THREE.DoubleSide }));
  skirt.receiveShadow = true;
  group.add(skirt);
  group.userData.materials = Object.keys(mats).filter((k) => !k.startsWith('tex_')).map((k) => mats[k]);
  return group;
}
