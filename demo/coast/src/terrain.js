// Island heightfield: procedural generation, road flattening, mesh, colouring and height queries.
import * as THREE from 'three';
import { mulberry32, createNoise2D, fbm, ridged, smoothstep, lerp, hash2 } from './noise.js';
import { makeDetailTexture } from './textures.js';

export const WORLD = 4000;
export const HALF = WORLD / 2;
export const GRID = 500;
export const CELL = WORLD / GRID;
export const VERTS = GRID + 1;
export const WATER_LEVEL = 0;

export const MOUNTAIN = { x: -550, z: -650, s: 430, h: 330 };
export const HILLS = { x: 820, z: -470, s: 330, h: 100 };
export const CITY = { x: 520, z: 560, r: 440, h: 14 };
export const FESTIVAL = { x: -430, z: 520, r: 95 };

const rng = mulberry32(90210);
const nCoast = createNoise2D(rng);
const nHills = createNoise2D(rng);
const nDetail = createNoise2D(rng);
const nRidge = createNoise2D(rng);
const nForest = createNoise2D(rng);
const nFarm = createNoise2D(rng);
const nTint = createNoise2D(rng);

function baseHeight(x, z) {
  const r = Math.hypot(x, z);
  const coastR = 1660 + 170 * fbm(nCoast, x / 700 + 3.1, z / 700 - 1.7, 3);
  const land = smoothstep(coastR + 80, coastR - 240, r);
  let h = 16 + 20 * fbm(nHills, x / 900, z / 900, 4) + 5 * fbm(nDetail, x / 170, z / 170, 3);
  const dm = ((x - MOUNTAIN.x) ** 2 + (z - MOUNTAIN.z) ** 2) / (MOUNTAIN.s * MOUNTAIN.s);
  h += Math.exp(-dm) * (MOUNTAIN.h + 80 * (ridged(nRidge, x / 260, z / 260, 4) - 0.5));
  const dh = ((x - HILLS.x) ** 2 + (z - HILLS.z) ** 2) / (HILLS.s * HILLS.s);
  h += Math.exp(-dh) * (HILLS.h + 30 * fbm(nDetail, x / 220 + 5, z / 220 + 9, 3));
  return lerp(-26, h, land);
}

export const FESTIVAL_H = Math.max(5, baseHeight(FESTIVAL.x, FESTIVAL.z));

export function naturalHeight(x, z) {
  let h = baseHeight(x, z);
  const dc = Math.hypot(x - CITY.x, z - CITY.z);
  h = lerp(h, CITY.h, smoothstep(CITY.r + 280, CITY.r, dc));
  const df = Math.hypot(x - FESTIVAL.x, z - FESTIVAL.z);
  h = lerp(h, FESTIVAL_H, smoothstep(FESTIVAL.r + 120, FESTIVAL.r + 10, df));
  return h;
}

export function forestDensity(x, z) {
  return smoothstep(0.0, 0.42, fbm(nForest, x / 520 + 7.3, z / 520 - 2.1, 3));
}

export function farmMask(x, z) {
  return smoothstep(0.08, 0.22, fbm(nFarm, x / 650, z / 650, 2));
}

export function inCity(x, z, margin = 0) {
  return Math.hypot(x - CITY.x, z - CITY.z) < CITY.r + margin;
}

// The built-up street grid (paved), slightly smaller than the flattened plateau.
export function inCityGrid(x, z, margin = 0) {
  return Math.abs(x - CITY.x) < 310 + margin && Math.abs(z - CITY.z) < 310 + margin;
}

const lin = (r, g, b) => [r ** 2.2, g ** 2.2, b ** 2.2];
const PALETTES = {
  spring: {
    g1: lin(0.40, 0.62, 0.25), g2: lin(0.52, 0.68, 0.30), forest: lin(0.24, 0.42, 0.17), hedge: lin(0.20, 0.36, 0.14),
    fields: [lin(0.56, 0.72, 0.30), lin(0.42, 0.63, 0.23), lin(0.52, 0.40, 0.27), lin(0.86, 0.80, 0.32), lin(0.70, 0.62, 0.80)],
  },
  summer: {
    g1: lin(0.44, 0.57, 0.23), g2: lin(0.62, 0.61, 0.31), forest: lin(0.25, 0.38, 0.15), hedge: lin(0.20, 0.32, 0.12),
    fields: [lin(0.88, 0.75, 0.38), lin(0.46, 0.63, 0.24), lin(0.55, 0.42, 0.28), lin(0.78, 0.68, 0.33), lin(0.95, 0.80, 0.22)],
  },
  autumn: {
    g1: lin(0.60, 0.54, 0.27), g2: lin(0.70, 0.52, 0.25), forest: lin(0.45, 0.31, 0.15), hedge: lin(0.48, 0.26, 0.12),
    fields: [lin(0.72, 0.60, 0.36), lin(0.56, 0.43, 0.26), lin(0.46, 0.35, 0.25), lin(0.78, 0.62, 0.31), lin(0.66, 0.50, 0.30)],
  },
  winter: {
    g1: lin(0.91, 0.93, 0.97), g2: lin(0.85, 0.88, 0.94), forest: lin(0.80, 0.84, 0.90), hedge: lin(0.62, 0.66, 0.70),
    fields: [lin(0.93, 0.94, 0.98), lin(0.89, 0.91, 0.96), lin(0.87, 0.89, 0.94), lin(0.91, 0.93, 0.97), lin(0.90, 0.92, 0.96)],
  },
};
const ROCK = lin(0.50, 0.48, 0.45);
const SNOW = lin(0.95, 0.96, 0.99);
const SAND = lin(0.88, 0.81, 0.61);
const WETSAND = lin(0.66, 0.62, 0.48);
const SEABED = lin(0.45, 0.58, 0.50);
const GRAVEL = lin(0.52, 0.49, 0.44);
const PAVE = lin(0.62, 0.62, 0.60);

function mix3(out, a, b, t) {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
}

export class Terrain {
  constructor() {
    this.heights = new Float32Array(VERTS * VERTS);
    this.edgeDist = new Float32Array(VERTS * VERTS).fill(1e4);
    this.mesh = null;
  }

  generate() {
    const H = this.heights;
    for (let iz = 0; iz < VERTS; iz++) {
      const z = -HALF + iz * CELL;
      for (let ix = 0; ix < VERTS; ix++) H[iz * VERTS + ix] = naturalHeight(-HALF + ix * CELL, z);
    }
  }

  // Pull terrain under roads and flat pads so drivable surfaces always sit on solid ground.
  flatten(roads, pads) {
    const H = this.heights, E = this.edgeDist;
    const n = VERTS * VERTS;
    const W = new Float32Array(n), T = new Float32Array(n), D = new Float32Array(n).fill(1e9);
    for (const road of roads) {
      const core = road.halfW + 8, reach = core + road.blend;
      const count = road.count, segs = road.closed ? count : count - 1;
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % count;
        const ax = road.px[i], az = road.pz[i], bx = road.px[j], bz = road.pz[j];
        const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz || 1e-6;
        const ix0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach + HALF) / CELL));
        const ix1 = Math.min(GRID, Math.ceil((Math.max(ax, bx) + reach + HALF) / CELL));
        const iz0 = Math.max(0, Math.floor((Math.min(az, bz) - reach + HALF) / CELL));
        const iz1 = Math.min(GRID, Math.ceil((Math.max(az, bz) + reach + HALF) / CELL));
        for (let iz = iz0; iz <= iz1; iz++) {
          const z = -HALF + iz * CELL;
          for (let ix = ix0; ix <= ix1; ix++) {
            const x = -HALF + ix * CELL;
            let t = ((x - ax) * dx + (z - az) * dz) / len2;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const qx = ax + dx * t - x, qz = az + dz * t - z;
            const d = Math.sqrt(qx * qx + qz * qz);
            if (d > reach) continue;
            const idx = iz * VERTS + ix;
            const edge = d - road.halfW;
            if (edge < E[idx]) E[idx] = edge;
            const w = 1 - smoothstep(core, reach, d);
            if (w > W[idx] + 1e-4 || (w >= W[idx] - 1e-4 && d < D[idx])) {
              W[idx] = w;
              D[idx] = d;
              T[idx] = road.ph[i] + (road.ph[j] - road.ph[i]) * t - 0.12;
            }
          }
        }
      }
    }
    for (const pad of pads) {
      const core = pad.r + 6, reach = core + 40;
      const ix0 = Math.max(0, Math.floor((pad.x - reach + HALF) / CELL)), ix1 = Math.min(GRID, Math.ceil((pad.x + reach + HALF) / CELL));
      const iz0 = Math.max(0, Math.floor((pad.z - reach + HALF) / CELL)), iz1 = Math.min(GRID, Math.ceil((pad.z + reach + HALF) / CELL));
      for (let iz = iz0; iz <= iz1; iz++) {
        for (let ix = ix0; ix <= ix1; ix++) {
          const idx = iz * VERTS + ix;
          const d = Math.hypot(-HALF + ix * CELL - pad.x, -HALF + iz * CELL - pad.z);
          const w = 1 - smoothstep(core, reach, d);
          if (w > W[idx]) { W[idx] = w; T[idx] = pad.h - 0.12; }
        }
      }
    }
    for (let i = 0; i < n; i++) if (W[i] > 0) H[i] = lerp(H[i], T[i], W[i]);
  }

  heightAt(x, z) {
    let fx = (x + HALF) / CELL, fz = (z + HALF) / CELL;
    if (fx < 0) fx = 0; else if (fx > GRID - 1e-4) fx = GRID - 1e-4;
    if (fz < 0) fz = 0; else if (fz > GRID - 1e-4) fz = GRID - 1e-4;
    const ix = fx | 0, iz = fz | 0;
    const u = fx - ix, v = fz - iz;
    const i00 = iz * VERTS + ix;
    const H = this.heights;
    const h00 = H[i00], h10 = H[i00 + 1], h01 = H[i00 + VERTS], h11 = H[i00 + VERTS + 1];
    if (u + v <= 1) return h00 + (h10 - h00) * u + (h01 - h00) * v;
    return h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
  }

  // Bilinear lookup of the per-vertex distance to the nearest road edge.
  edgeDistanceAt(x, z) {
    let fx = (x + HALF) / CELL, fz = (z + HALF) / CELL;
    if (fx < 0 || fz < 0 || fx >= GRID || fz >= GRID) return 1e4;
    const ix = fx | 0, iz = fz | 0;
    const u = fx - ix, v = fz - iz;
    const i00 = iz * VERTS + ix, E = this.edgeDist;
    const a = lerp(E[i00], E[i00 + 1], u), b = lerp(E[i00 + VERTS], E[i00 + VERTS + 1], u);
    return lerp(a, b, v);
  }

  slopeAt(x, z) {
    const e = 4;
    const dx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const dz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    return Math.hypot(dx, dz) / (2 * e);
  }

  buildMesh() {
    const count = VERTS * VERTS;
    const pos = new Float32Array(count * 3);
    const nor = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    const col = new Float32Array(count * 3);
    const H = this.heights;
    for (let iz = 0; iz < VERTS; iz++) {
      for (let ix = 0; ix < VERTS; ix++) {
        const i = iz * VERTS + ix;
        const x = -HALF + ix * CELL, z = -HALF + iz * CELL;
        pos[i * 3] = x; pos[i * 3 + 1] = H[i]; pos[i * 3 + 2] = z;
        const hl = H[iz * VERTS + Math.max(0, ix - 1)], hr = H[iz * VERTS + Math.min(GRID, ix + 1)];
        const hd = H[Math.max(0, iz - 1) * VERTS + ix], hu = H[Math.min(GRID, iz + 1) * VERTS + ix];
        const nx = hl - hr, ny = 2 * CELL, nz = hd - hu;
        const len = Math.hypot(nx, ny, nz);
        nor[i * 3] = nx / len; nor[i * 3 + 1] = ny / len; nor[i * 3 + 2] = nz / len;
        uv[i * 2] = (x + HALF) / 9;
        uv[i * 2 + 1] = (z + HALF) / 9;
      }
    }
    const index = new Uint32Array(GRID * GRID * 6);
    let k = 0;
    for (let iz = 0; iz < GRID; iz++) {
      for (let ix = 0; ix < GRID; ix++) {
        const a = iz * VERTS + ix, b = a + VERTS, c = b + 1, d = a + 1;
        index[k++] = a; index[k++] = b; index[k++] = d;
        index[k++] = b; index[k++] = c; index[k++] = d;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.computeBoundingSphere();
    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true, map: makeDetailTexture(), roughness: 0.96, metalness: 0,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.receiveShadow = true;
    this.mesh.name = 'terrain';
    return this.mesh;
  }

  recolor(season) {
    const pal = PALETTES[season] || PALETTES.summer;
    const winter = season === 'winter';
    const geo = this.mesh.geometry;
    const col = geo.attributes.color.array, nor = geo.attributes.normal.array;
    const H = this.heights, E = this.edgeDist;
    const c = [0, 0, 0], tmp = [0, 0, 0];
    const ca = Math.cos(0.35), sa = Math.sin(0.35);
    for (let iz = 0; iz < VERTS; iz++) {
      const z = -HALF + iz * CELL;
      for (let ix = 0; ix < VERTS; ix++) {
        const i = iz * VERTS + ix;
        const x = -HALF + ix * CELL;
        const h = H[i], ny = nor[i * 3 + 1];
        const tint = nTint(x / 140, z / 140) * 0.6 + nTint(x / 37 + 9, z / 37 - 4) * 0.4;
        mix3(c, pal.g1, pal.g2, smoothstep(-0.4, 0.6, tint));
        mix3(c, c, pal.forest, forestDensity(x, z) * 0.75);

        // Patchwork farmland on gentle lowland.
        const farm = farmMask(x, z);
        if (farm > 0 && h > 3.5 && h < 70 && ny > 0.965 && !inCity(x, z, 60)) {
          const u = x * ca + z * sa, v = -x * sa + z * ca;
          const fi = Math.floor(u / 120), fj = Math.floor(v / 85);
          const hsh = hash2(fi, fj);
          const field = pal.fields[Math.floor(hsh * pal.fields.length)];
          const fu = u / 120 - fi, fv = v / 85 - fj;
          const border = Math.min(fu, 1 - fu) * 120 < 4 || Math.min(fv, 1 - fv) * 85 < 4;
          mix3(tmp, field, field, 0);
          if (border) mix3(tmp, pal.hedge, pal.hedge, 0);
          mix3(c, c, tmp, farm * 0.92);
        }

        const rockT = smoothstep(0.88, 0.70, ny);
        mix3(c, c, winter ? mix3(tmp, ROCK, SNOW, 0.45) : ROCK, rockT);
        const alt = h + tint * 25;
        mix3(c, c, ROCK, smoothstep(160, 235, alt) * (winter ? 0.4 : 1));
        mix3(c, c, SNOW, smoothstep(248, 290, alt));

        const beach = smoothstep(3.4, 1.8, h + tint * 0.8);
        if (beach > 0) mix3(c, c, winter ? mix3(tmp, SAND, SNOW, 0.3) : SAND, beach);
        if (h < 0.6) {
          mix3(c, SAND, WETSAND, smoothstep(0.6, -0.6, h));
          mix3(c, c, SEABED, smoothstep(-0.6, -8, h));
        }
        if (inCityGrid(x, z, 4)) mix3(c, PAVE, PAVE, 0), mix3(c, c, GRAVEL, (tint + 1) * 0.15);
        const edge = E[i];
        if (edge < 4.5 && h > 0.4) mix3(c, c, winter ? mix3(tmp, GRAVEL, SNOW, 0.5) : GRAVEL, smoothstep(4.5, 1.0, edge) * 0.85);

        col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
      }
    }
    geo.attributes.color.needsUpdate = true;
  }
}
