// Visual effects: tire smoke / dust / splash particles, skid marks, rain and snow.
import * as THREE from 'three';
import { makeSoftSprite } from './textures.js';

const PARTICLE_VS = /* glsl */`
attribute float size;
attribute float alpha;
attribute vec3 color;
uniform float scale;
varying float vAlpha;
varying vec3 vColor;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * scale / max(0.1, -mvPosition.z);
  gl_Position = projectionMatrix * mvPosition;
  vAlpha = alpha;
  vColor = color;
  #include <fog_vertex>
}`;
const PARTICLE_FS = /* glsl */`
uniform sampler2D map;
uniform float light;
varying float vAlpha;
varying vec3 vColor;
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(map, gl_PointCoord);
  gl_FragColor = vec4(vColor * light, t.a * vAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export class Particles {
  constructor(scene, max, { additive = false } = {}) {
    this.max = max;
    this.count = 0;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max);
    this.s1 = new Float32Array(max);
    this.a0 = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null }, scale: { value: 400 }, light: { value: 1 } }]),
      vertexShader: PARTICLE_VS, fragmentShader: PARTICLE_FS, transparent: true, depthWrite: false, fog: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.material.uniforms.map.value = makeSoftSprite();
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }

  emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav = 0, drag = 1) {
    if (this.count >= this.max) return;
    const i = this.count++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
    this.life[i] = 0; this.maxLife[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.a0[i] = a;
    this.grav[i] = grav; this.drag[i] = drag;
  }

  copy(dst, src) {
    for (let k = 0; k < 3; k++) {
      this.pos[dst * 3 + k] = this.pos[src * 3 + k];
      this.vel[dst * 3 + k] = this.vel[src * 3 + k];
      this.col[dst * 3 + k] = this.col[src * 3 + k];
    }
    this.life[dst] = this.life[src]; this.maxLife[dst] = this.maxLife[src];
    this.s0[dst] = this.s0[src]; this.s1[dst] = this.s1[src]; this.a0[dst] = this.a0[src];
    this.grav[dst] = this.grav[src]; this.drag[dst] = this.drag[src];
  }

  update(dt, viewportHeight, light = 1) {
    let i = 0;
    while (i < this.count) {
      this.life[i] += dt;
      if (this.life[i] >= this.maxLife[i]) {
        this.count--;
        if (i !== this.count) this.copy(i, this.count);
        continue;
      }
      const t = this.life[i] / this.maxLife[i];
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= k; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k - this.grav[i] * dt; this.vel[i * 3 + 2] *= k;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      this.alpha[i] = this.a0[i] * (1 - t) * Math.min(1, t * 8);
      i++;
    }
    const geo = this.points.geometry;
    geo.setDrawRange(0, this.count);
    for (const name of ['position', 'color', 'size', 'alpha']) geo.attributes[name].needsUpdate = true;
    this.material.uniforms.scale.value = viewportHeight * 0.9;
    this.material.uniforms.light.value = light;
  }
}

export class Skidmarks {
  constructor(scene, max = 5000) {
    this.max = max;
    this.next = 0;
    this.pos = new Float32Array(max * 4 * 3);
    this.col = new Float32Array(max * 4 * 4);
    const idx = new Uint32Array(max * 6);
    for (let q = 0; q < max; q++) {
      const b = q * 4;
      idx.set([b, b + 1, b + 2, b + 1, b + 3, b + 2], q * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
    this.last = [];
    this.dirty = false;
  }

  add(id, x, y, z, rx, rz, halfW, alpha, color = 0.03) {
    const L = this.last[id];
    const lx = x - rx * halfW, lz = z - rz * halfW, ux = x + rx * halfW, uz = z + rz * halfW;
    if (L) {
      const d2 = (L.x - x) ** 2 + (L.z - z) ** 2;
      if (d2 < 0.09) return;
      if (d2 < 16) {
        const q = this.next;
        this.next = (this.next + 1) % this.max;
        const p = this.pos, c = this.col, b = q * 12, cb = q * 16;
        p.set([L.lx, L.y, L.lz, L.ux, L.y, L.uz, lx, y, lz, ux, y, uz], b);
        for (let k = 0; k < 4; k++) c.set([color, color, color, k < 2 ? L.a : alpha], cb + k * 4);
        this.dirty = true;
      }
    }
    this.last[id] = { x, y, z, lx, lz, ux, uz, a: alpha };
  }

  cut(id) { this.last[id] = null; }

  update() {
    if (!this.dirty) return;
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.color.needsUpdate = true;
    this.dirty = false;
  }

  clear() {
    this.pos.fill(0);
    this.col.fill(0);
    this.last = [];
    this.dirty = true;
  }
}

export class Weather {
  constructor(scene) {
    const N = 4000;
    this.N = N;
    this.box = 70;
    const pos = new Float32Array(N * 6);
    this.drops = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      this.drops[i * 3] = (Math.random() - 0.5) * this.box;
      this.drops[i * 3 + 1] = Math.random() * 40;
      this.drops[i * 3 + 2] = (Math.random() - 0.5) * this.box;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xaab4c0, transparent: true, opacity: 0.35, depthWrite: false }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    scene.add(this.rain);

    const sgeo = new THREE.BufferGeometry();
    this.snowPos = new Float32Array(N * 3);
    sgeo.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.snow = new THREE.Points(sgeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.18, transparent: true, opacity: 0.85, depthWrite: false, map: makeSoftSprite() }));
    this.snow.frustumCulled = false;
    this.snow.visible = false;
    scene.add(this.snow);
    this.t = 0;
  }

  update(dt, camPos, carVel, rain, snow) {
    this.t += dt;
    this.rain.visible = rain > 0.02;
    this.snow.visible = snow > 0.02;
    if (!this.rain.visible && !this.snow.visible) return;
    const B = this.box, half = B / 2;
    const d = this.drops;
    const fall = this.rain.visible ? 26 : 2.2;
    const n = Math.floor(this.N * Math.max(rain, snow));
    for (let i = 0; i < this.N; i++) {
      d[i * 3 + 1] -= fall * dt * (0.8 + (i % 7) * 0.05);
      if (this.snow.visible) {
        d[i * 3] += Math.sin(this.t * 0.8 + i) * dt * 0.6;
        d[i * 3 + 2] += Math.cos(this.t * 0.6 + i * 1.3) * dt * 0.6;
      }
      if (d[i * 3 + 1] < -8) d[i * 3 + 1] += 40;
      d[i * 3] = (((d[i * 3] - camPos.x) % B) + B * 1.5) % B - half + camPos.x;
      d[i * 3 + 2] = (((d[i * 3 + 2] - camPos.z) % B) + B * 1.5) % B - half + camPos.z;
    }
    if (this.rain.visible) {
      const p = this.rain.geometry.attributes.position.array;
      const sx = -carVel.x * 0.025, sz = -carVel.z * 0.025;
      for (let i = 0; i < this.N; i++) {
        const o = i * 6;
        const x = d[i * 3], y = i < n ? camPos.y + d[i * 3 + 1] - 10 : -999, z = d[i * 3 + 2];
        p[o] = x; p[o + 1] = y; p[o + 2] = z;
        p[o + 3] = x + sx; p[o + 4] = y + 0.9; p[o + 5] = z + sz;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
    if (this.snow.visible) {
      const p = this.snowPos;
      for (let i = 0; i < this.N; i++) {
        const show = i < n;
        p[i * 3] = d[i * 3];
        p[i * 3 + 1] = show ? camPos.y + d[i * 3 + 1] - 10 : -999;
        p[i * 3 + 2] = d[i * 3 + 2];
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
    }
  }
}
