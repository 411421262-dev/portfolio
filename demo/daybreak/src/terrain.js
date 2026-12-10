// Heightfield terrain: procedural heights, mesh, painted macro texture, water.
import * as THREE from 'three';
import { fbm, ridged, smoothstep, lerp, clamp, mulberry32 } from './noise.js';
import {
  WORLD_HALF, LOC, FLATTEN, HARBOR_RECT, riverX, RIVER_Z0, LAKE, ROADS, BRIDGES,
} from './layout.js';

const CELL = 5;
const N = Math.round((WORLD_HALF * 2) / CELL);
const V = N + 1;

function riverSlope(z) {
  return 0.24 * Math.cos(0.006 * z) + 0.255 * Math.cos(0.017 * z + 1);
}

// Height before towns are flattened in.
function baseHeight(x, z) {
  let h = 11 + fbm(x * 0.0035, z * 0.0035, 5) * 24 + fbm(x * 0.012 + 7.3, z * 0.012 - 3.1, 3) * 4.5;
  if (h < 3) h = 3 - (3 - h) * 0.25;
  const m = smoothstep(-200, -470, z);
  if (m > 0) h += m * (45 + ridged(x * 0.0055 + 3, z * 0.0055, 4) * 75);
  h += smoothstep(540, 720, x) * 60;
  h += smoothstep(-560, -740, z) * 50;
  const cw = x - (-480 + 20 * Math.sin(z * 0.012) + fbm(z * 0.008, 3.3, 3) * 40);
  const cs = (505 + 15 * Math.sin(x * 0.015) + fbm(x * 0.008, 9.1, 3) * 35) - z;
  const land = smoothstep(-20, 50, Math.min(cw, cs));
  return lerp(-16, h, land);
}

export function riverDist(x, z) {
  if (z < RIVER_Z0 - 10) return 1e9;
  const s = riverSlope(z);
  return Math.abs(x - riverX(z)) / Math.sqrt(1 + s * s);
}

const FLATS = [];
function buildFlats() {
  for (const f of FLATTEN) {
    const l = LOC[f.at];
    FLATS.push({ x: l.x, z: l.z, r1: f.r1, r2: f.r2, h: Math.max(3, baseHeight(l.x, l.z)) });
  }
  for (const b of BRIDGES) {
    const rx = riverX(b.z);
    const hw = Math.max(4, baseHeight(rx - 40, b.z)), he = Math.max(4, baseHeight(rx + 40, b.z));
    const h = Math.max(hw, he, 6);
    b.deckY = h + 0.12;
    b.x = rx;
    FLATS.push({ x: rx - b.half - 6, z: b.z, r1: 10, r2: 26, h });
    FLATS.push({ x: rx + b.half + 6, z: b.z, r1: 10, r2: 26, h });
  }
}

function fullHeight(x, z) {
  let h = baseHeight(x, z);
  const d = riverDist(x, z);
  if (d < 26) h = lerp(h, -1.5, smoothstep(26, 7, d));
  const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
  if (dl < LAKE.r + 30) h = lerp(h, -2.5, smoothstep(LAKE.r + 30, LAKE.r - 6, dl));
  for (const f of FLATS) {
    const dx = x - f.x, dz = z - f.z;
    if (Math.abs(dx) > f.r2 || Math.abs(dz) > f.r2) continue;
    const df = Math.sqrt(dx * dx + dz * dz);
    if (df < f.r2) h = lerp(h, f.h, smoothstep(f.r2, f.r1, df));
  }
  const R = HARBOR_RECT;
  const hx = Math.max(R.x0 - x, 0, x - R.x1), hz = Math.max(R.z0 - z, 0, z - R.z1);
  const hd = Math.hypot(hx, hz);
  if (hd < 30) h = lerp(h, R.h, smoothstep(30, 0, hd));
  return h;
}

export function flatHeight(key) {
  const f = FLATS.find((q) => Math.abs(q.x - LOC[key].x) < 0.01 && Math.abs(q.z - LOC[key].z) < 0.01);
  return f ? f.h : null;
}

// Tileable value noise canvas helper.
function tileNoise(size, cells, rnd) {
  const g = new Float32Array(cells * cells);
  for (let i = 0; i < g.length; i++) g[i] = rnd();
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells, fy = (y / size) * cells;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = fx - x0, ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = g[(y0 % cells) * cells + (x0 % cells)], b = g[(y0 % cells) * cells + ((x0 + 1) % cells)];
      const c = g[((y0 + 1) % cells) * cells + (x0 % cells)], d = g[((y0 + 1) % cells) * cells + ((x0 + 1) % cells)];
      out[y * size + x] = lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
    }
  }
  return out;
}

export function makeDetailTexture() {
  const S = 256;
  const rnd = mulberry32(99);
  const n1 = tileNoise(S, 64, rnd), n2 = tileNoise(S, 16, rnd), n3 = tileNoise(S, 8, rnd), n4 = tileNoise(S, 128, rnd);
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  for (let i = 0; i < S * S; i++) {
    img.data[i * 4] = clamp((n1[i] * 0.5 + n4[i] * 0.5) * 255, 0, 255);
    img.data[i * 4 + 1] = clamp((n2[i] * 0.6 + n3[i] * 0.4) * 255, 0, 255);
    img.data[i * 4 + 2] = 128;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export class Terrain {
  constructor() {
    buildFlats();
    this.half = WORLD_HALF;
    this.cell = CELL;
    this.n = N;
    this.heights = new Float32Array(V * V);
    for (let j = 0; j < V; j++) {
      for (let i = 0; i < V; i++) {
        this.heights[j * V + i] = fullHeight(-WORLD_HALF + i * CELL, -WORLD_HALF + j * CELL);
      }
    }
    this.normals = new Float32Array(V * V * 3);
    for (let j = 0; j < V; j++) {
      for (let i = 0; i < V; i++) {
        const hl = this.heights[j * V + Math.max(0, i - 1)], hr = this.heights[j * V + Math.min(V - 1, i + 1)];
        const hu = this.heights[Math.max(0, j - 1) * V + i], hd = this.heights[Math.min(V - 1, j + 1) * V + i];
        let nx = hl - hr, ny = 2 * CELL, nz = hu - hd;
        const l = Math.hypot(nx, ny, nz);
        const k = (j * V + i) * 3;
        this.normals[k] = nx / l; this.normals[k + 1] = ny / l; this.normals[k + 2] = nz / l;
      }
    }
  }

  heightAt(x, z) {
    let fx = (x + WORLD_HALF) / CELL, fz = (z + WORLD_HALF) / CELL;
    fx = clamp(fx, 0, N - 0.0001); fz = clamp(fz, 0, N - 0.0001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const tx = fx - i, tz = fz - j;
    const H = this.heights;
    const h00 = H[j * V + i], h10 = H[j * V + i + 1], h01 = H[(j + 1) * V + i], h11 = H[(j + 1) * V + i + 1];
    if (tx + tz <= 1) return h00 + (h10 - h00) * tx + (h01 - h00) * tz;
    return h11 + (h01 - h11) * (1 - tx) + (h10 - h11) * (1 - tz);
  }

  normalAt(x, z, out = new THREE.Vector3()) {
    const fx = clamp((x + WORLD_HALF) / CELL, 0, N), fz = clamp((z + WORLD_HALF) / CELL, 0, N);
    const i = Math.round(fx), j = Math.round(fz);
    const k = (j * V + i) * 3;
    return out.set(this.normals[k], this.normals[k + 1], this.normals[k + 2]);
  }

  slopeAt(x, z) {
    const fx = clamp((x + WORLD_HALF) / CELL, 0, N), fz = clamp((z + WORLD_HALF) / CELL, 0, N);
    return this.normals[(Math.round(fz) * V + Math.round(fx)) * 3 + 1];
  }

  // Ray march against the heightfield. Returns distance or -1.
  raycast(ox, oy, oz, dx, dy, dz, maxDist) {
    let t = 0;
    let step = 1.0;
    let prevT = 0;
    let above = oy - this.heightAt(ox, oz);
    if (above < 0) return 0;
    while (t < maxDist) {
      t = Math.min(maxDist, t + step);
      const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
      const d = y - this.heightAt(x, z);
      if (d < 0) {
        let a = prevT, b = t;
        for (let k = 0; k < 8; k++) {
          const m = (a + b) * 0.5;
          if (oy + dy * m - this.heightAt(ox + dx * m, oz + dz * m) < 0) b = m; else a = m;
        }
        return (a + b) * 0.5;
      }
      prevT = t;
      step = clamp(d * 0.6, 0.6, 6);
    }
    return -1;
  }

  buildMesh(detailTex) {
    const pos = new Float32Array(V * V * 3);
    const nor = new Float32Array(V * V * 3);
    const uv = new Float32Array(V * V * 2);
    for (let j = 0; j < V; j++) {
      for (let i = 0; i < V; i++) {
        const k = j * V + i;
        pos[k * 3] = -WORLD_HALF + i * CELL;
        pos[k * 3 + 1] = this.heights[k];
        pos[k * 3 + 2] = -WORLD_HALF + j * CELL;
        nor[k * 3] = this.normals[k * 3]; nor[k * 3 + 1] = this.normals[k * 3 + 1]; nor[k * 3 + 2] = this.normals[k * 3 + 2];
        uv[k * 2] = i / N;
        uv[k * 2 + 1] = 1 - j / N;
      }
    }
    const idx = new Uint32Array(N * N * 6);
    let p = 0;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const v00 = j * V + i, v10 = v00 + 1, v01 = v00 + V, v11 = v01 + 1;
        idx[p++] = v00; idx[p++] = v01; idx[p++] = v10;
        idx[p++] = v10; idx[p++] = v01; idx[p++] = v11;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();

    this.macroCanvas = this.paintMacro();
    const tex = new THREE.CanvasTexture(this.macroCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.97, metalness: 0 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.detailMap = { value: detailTex };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vWXZ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D detailMap;\nvarying vec2 vWXZ;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          float dA = texture2D(detailMap, vWXZ * 0.21).r;
          float dB = texture2D(detailMap, vWXZ * 0.027).g;
          float dC = texture2D(detailMap, vWXZ * 0.9).r;
          diffuseColor.rgb *= (0.62 + dA * 0.55) * (0.78 + dB * 0.44) * (0.85 + dC * 0.3);`);
    };
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'terrain';
    this.mesh = mesh;
    return mesh;
  }

  paintMacro() {
    const S = 2048;
    const mpp = (WORLD_HALF * 2) / S;
    // Road + compound masks drawn with canvas 2D.
    const mc = document.createElement('canvas');
    mc.width = mc.height = S;
    const m = mc.getContext('2d');
    m.fillStyle = '#000';
    m.fillRect(0, 0, S, S);
    const toPx = (v) => (v + WORLD_HALF) / mpp;
    m.lineCap = 'round';
    m.lineJoin = 'round';
    for (const pass of [[1.9, 'rgba(255,0,0,0.35)'], [1.0, 'rgba(255,0,0,1)']]) {
      for (const r of ROADS) {
        m.strokeStyle = pass[1];
        m.lineWidth = (r.w * pass[0]) / mpp;
        m.beginPath();
        r.pts.forEach((p, i) => (i ? m.lineTo(toPx(p[0]), toPx(p[1])) : m.moveTo(toPx(p[0]), toPx(p[1]))));
        m.stroke();
      }
    }
    m.globalCompositeOperation = 'lighter';
    for (const f of FLATTEN) {
      const l = LOC[f.at];
      const g = m.createRadialGradient(toPx(l.x), toPx(l.z), 0, toPx(l.x), toPx(l.z), (f.r1 * 0.95) / mpp);
      g.addColorStop(0, 'rgba(0,200,0,1)');
      g.addColorStop(0.6, 'rgba(0,140,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      m.fillStyle = g;
      m.beginPath();
      m.arc(toPx(l.x), toPx(l.z), (f.r1 * 0.95) / mpp, 0, Math.PI * 2);
      m.fill();
    }
    const R = HARBOR_RECT;
    m.fillStyle = 'rgba(0,0,255,1)';
    m.fillRect(toPx(R.x0), toPx(R.z0), (R.x1 - R.x0) / mpp, (R.z1 - R.z0) / mpp);
    const mask = m.getImageData(0, 0, S, S).data;

    const rnd = mulberry32(7);
    const NS = 256;
    const nA = tileNoise(NS, 32, rnd), nB = tileNoise(NS, 8, rnd), nC = tileNoise(NS, 96, rnd);
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S);
    const d = img.data;
    const GRASS1 = [70, 92, 46], GRASS2 = [118, 116, 64], GRASS3 = [52, 74, 40];
    const DIRT = [122, 102, 78], GRAVEL = [118, 112, 100], ROCK = [110, 106, 100], ROCK2 = [84, 80, 76];
    const SAND = [190, 174, 136], MUD = [82, 74, 60], SNOW = [228, 232, 238], CONC = [128, 126, 122];
    const col = [0, 0, 0];
    const mix = (a, t) => { col[0] += (a[0] - col[0]) * t; col[1] += (a[1] - col[1]) * t; col[2] += (a[2] - col[2]) * t; };
    for (let py = 0; py < S; py++) {
      const z = -WORLD_HALF + (py + 0.5) * mpp;
      for (let px = 0; px < S; px++) {
        const x = -WORLD_HALF + (px + 0.5) * mpp;
        const h = this.heightAt(x, z);
        const ny = this.slopeAt(x, z);
        const ni = (py & (NS - 1)) * NS + (px & (NS - 1));
        const a = nA[(((py >> 2) & (NS - 1)) * NS) + ((px >> 2) & (NS - 1))];
        const b = nB[(((py >> 3) & (NS - 1)) * NS) + ((px >> 3) & (NS - 1))];
        const cN = nC[ni];
        col[0] = GRASS1[0]; col[1] = GRASS1[1]; col[2] = GRASS1[2];
        mix(GRASS2, smoothstep(0.45, 0.8, b) * 0.85);
        mix(GRASS3, smoothstep(0.55, 0.9, a) * 0.6);
        // rock on slopes / altitude
        const rockT = Math.max(smoothstep(0.86, 0.72, ny), smoothstep(70, 110, h + a * 20) * 0.85);
        if (rockT > 0) { mix(ROCK, rockT); mix(ROCK2, rockT * smoothstep(0.4, 0.8, cN) * 0.5); }
        if (h > 118) mix(SNOW, smoothstep(118, 135, h + b * 10) * smoothstep(0.7, 0.85, ny));
        // shorelines
        if (h < 3.2) mix(SAND, smoothstep(3.2, 1.6, h + (a - 0.5) * 1.5));
        if (h < 0.6) mix(MUD, smoothstep(0.6, -1.0, h));
        const k = (py * S + px) * 4;
        const road = mask[k] / 255, comp = mask[k + 1] / 255, harbor = mask[k + 2] / 255;
        if (comp > 0) mix(GRAVEL, Math.min(1, comp * 1.1) * (0.55 + cN * 0.35));
        if (harbor > 0) mix(CONC, harbor * (0.8 + cN * 0.2));
        if (road > 0) mix(DIRT, road * (0.82 + cN * 0.18));
        const v = 0.9 + cN * 0.18;
        d[k] = clamp(col[0] * v, 0, 255);
        d[k + 1] = clamp(col[1] * v, 0, 255);
        d[k + 2] = clamp(col[2] * v, 0, 255);
        d[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  // Surface type at a point (for footsteps / impacts).
  surfaceAt(x, z) {
    const h = this.heightAt(x, z);
    if (h < 0.05) return 'water';
    if (this.slopeAt(x, z) < 0.8 || h > 80) return 'rock';
    return 'dirt';
  }
}

export function makeWater() {
  const geo = new THREE.PlaneGeometry(6000, 6000, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color(1, 1, 1) },
      uSky: { value: new THREE.Color(0.5, 0.7, 0.9) },
      uHorizon: { value: new THREE.Color(0.8, 0.85, 0.9) },
      uDeep: { value: new THREE.Color(0.03, 0.12, 0.16) },
      uFogColor: { value: new THREE.Color(0.8, 0.85, 0.9) },
      uFogDensity: { value: 0.002 },
      uLight: { value: 1 },
    },
    vertexShader: `
      varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uSky; uniform vec3 uHorizon;
      uniform vec3 uDeep; uniform vec3 uFogColor; uniform float uFogDensity; uniform float uLight;
      varying vec3 vW;
      vec2 wave(vec2 p, vec2 dir, float freq, float speed, float amp) {
        float ph = dot(p, dir) * freq + uTime * speed;
        return dir * cos(ph) * amp * freq;
      }
      void main() {
        vec2 p = vW.xz;
        vec2 g = wave(p, normalize(vec2(1.0, 0.3)), 0.21, 1.3, 0.12)
               + wave(p, normalize(vec2(-0.4, 1.0)), 0.37, 1.9, 0.07)
               + wave(p, normalize(vec2(0.7, -0.8)), 0.83, 2.7, 0.03)
               + wave(p, normalize(vec2(-0.9, -0.2)), 1.71, 3.9, 0.012);
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 v = normalize(cameraPosition - vW);
        float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 r = reflect(-v, n);
        vec3 refl = mix(uHorizon, uSky, clamp(r.y * 2.5, 0.0, 1.0));
        vec3 col = mix(uDeep * uLight, refl, fres);
        float spec = pow(max(dot(r, uSunDir), 0.0), 220.0);
        col += uSunColor * spec * 3.0;
        float dist = length(cameraPosition - vW);
        float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, fog);
        gl_FragColor = vec4(col, mix(0.86, 1.0, fres));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0;
  mesh.renderOrder = 1;
  mesh.name = 'water';
  return mesh;
}
