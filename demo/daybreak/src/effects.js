// Particles, tracers, decals, explosions and dynamic lights.
import * as THREE from 'three';

const VERT = `
  attribute vec3 iPos; attribute vec4 iCol; attribute vec2 iSR;
  varying vec2 vUv; varying vec4 vCol; varying float vFogDepth;
  void main() {
    vUv = uv; vCol = iCol;
    vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
    float c = cos(iSR.y), s = sin(iSR.y);
    vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * iSR.x;
    mv.xy += p;
    vFogDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG = `
  uniform sampler2D map; uniform vec3 fogColor; uniform float fogDensity; uniform float additive;
  varying vec2 vUv; varying vec4 vCol; varying float vFogDepth;
  void main() {
    vec4 t = texture2D(map, vUv);
    vec4 c = vec4(vCol.rgb * t.rgb, vCol.a * t.a);
    float f = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    if (additive > 0.5) c.rgb *= (1.0 - f) * c.a; else c.rgb = mix(c.rgb, fogColor, f);
    if (c.a < 0.004) discard;
    gl_FragColor = c;
  }`;

class ParticleSystem {
  constructor(scene, max, map, additive) {
    this.max = max;
    this.n = 0;
    this.additive = additive;
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.attributes.position);
    g.setAttribute('uv', base.attributes.uv);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.aSR = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2);
    for (const a of [this.aPos, this.aCol, this.aSR]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.aPos);
    g.setAttribute('iCol', this.aCol);
    g.setAttribute('iSR', this.aSR);
    g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, additive: { value: additive ? 1 : 0 } },
      vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 3 : 2;
    scene.add(this.mesh);
    this.geo = g;
    // particle state (SoA)
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max);
    this.s1 = new Float32Array(max);
    this.c = new Float32Array(max * 3);
    this.a0 = new Float32Array(max);
    this.rot = new Float32Array(max);
    this.rv = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
  }

  spawn(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav = 0, drag = 0, rot = Math.random() * 6.28, rv = 0) {
    let i = this.n;
    if (i >= this.max) i = Math.floor(Math.random() * this.max); else this.n++;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.life[i] = 0; this.maxLife[i] = life;
    this.s0[i] = s0; this.s1[i] = s1;
    this.c[i * 3] = r; this.c[i * 3 + 1] = g; this.c[i * 3 + 2] = b;
    this.a0[i] = a; this.rot[i] = rot; this.rv[i] = rv;
    this.grav[i] = grav; this.drag[i] = drag;
  }

  update(dt, fog) {
    let i = 0;
    while (i < this.n) {
      this.life[i] += dt;
      if (this.life[i] >= this.maxLife[i]) {
        const j = --this.n;
        if (i !== j) {
          for (let k = 0; k < 3; k++) { this.p[i * 3 + k] = this.p[j * 3 + k]; this.v[i * 3 + k] = this.v[j * 3 + k]; this.c[i * 3 + k] = this.c[j * 3 + k]; }
          this.life[i] = this.life[j]; this.maxLife[i] = this.maxLife[j]; this.s0[i] = this.s0[j]; this.s1[i] = this.s1[j];
          this.a0[i] = this.a0[j]; this.rot[i] = this.rot[j]; this.rv[i] = this.rv[j]; this.grav[i] = this.grav[j]; this.drag[i] = this.drag[j];
        }
        continue;
      }
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.v[i * 3] *= d; this.v[i * 3 + 1] = this.v[i * 3 + 1] * d - this.grav[i] * dt; this.v[i * 3 + 2] *= d;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      this.rot[i] += this.rv[i] * dt;
      i++;
    }
    const P = this.aPos.array, C = this.aCol.array, S = this.aSR.array;
    for (let k = 0; k < this.n; k++) {
      const t = this.life[k] / this.maxLife[k];
      P[k * 3] = this.p[k * 3]; P[k * 3 + 1] = this.p[k * 3 + 1]; P[k * 3 + 2] = this.p[k * 3 + 2];
      const fadeIn = Math.min(1, t * 12);
      const a = this.a0[k] * fadeIn * (1 - t) * (this.additive ? 1 : (1 - t * 0.3));
      C[k * 4] = this.c[k * 3]; C[k * 4 + 1] = this.c[k * 3 + 1]; C[k * 4 + 2] = this.c[k * 3 + 2]; C[k * 4 + 3] = a;
      S[k * 2] = this.s0[k] + (this.s1[k] - this.s0[k]) * Math.sqrt(t);
      S[k * 2 + 1] = this.rot[k];
    }
    this.geo.instanceCount = this.n;
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSR.needsUpdate = true;
    if (fog) { this.mat.uniforms.fogColor.value.copy(fog.color); this.mat.uniforms.fogDensity.value = fog.density; }
  }
}

export class Effects {
  constructor(scene, T, terrain, audio) {
    this.scene = scene;
    this.terrain = terrain;
    this.audio = audio;
    this.add = new ParticleSystem(scene, 2500, T.glow, true);
    this.flashes = new ParticleSystem(scene, 200, T.flash, true);
    this.smoke = new ParticleSystem(scene, 2500, T.smoke, false);
    // tracers
    this.maxTracers = 160;
    const tg = new THREE.BoxGeometry(1, 1, 1);
    this.tracerMesh = new THREE.InstancedMesh(tg, new THREE.MeshBasicMaterial({ color: 0xffd38a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), this.maxTracers);
    this.tracerMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.tracerMesh.count = 0;
    this.tracerMesh.frustumCulled = false;
    scene.add(this.tracerMesh);
    this.tracers = [];
    // decals
    this.maxDecals = 260;
    const dg = new THREE.PlaneGeometry(1, 1);
    this.decalMesh = new THREE.InstancedMesh(dg, new THREE.MeshStandardMaterial({ map: T.hole, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 1 }), this.maxDecals);
    this.decalMesh.count = 0;
    this.decalMesh.frustumCulled = false;
    this.decalMesh.receiveShadow = true;
    scene.add(this.decalMesh);
    this.decalIdx = 0;
    this.scorchMesh = new THREE.InstancedMesh(dg, new THREE.MeshStandardMaterial({ map: T.scorch, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 1 }), 40);
    this.scorchMesh.count = 0;
    this.scorchMesh.frustumCulled = false;
    scene.add(this.scorchMesh);
    this.scorchIdx = 0;
    // debris
    this.maxDebris = 150;
    this.debrisMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 0.9 }), this.maxDebris);
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisMesh.count = 0;
    this.debrisMesh.castShadow = true;
    this.debrisMesh.frustumCulled = false;
    scene.add(this.debrisMesh);
    this.debris = [];
    // lights (fixed count to avoid shader recompiles)
    this.lights = [];
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xffaa55, 0, 30, 2);
      scene.add(l);
      this.lights.push({ l, life: 0, max: 1, peak: 0 });
    }
    this.emitters = [];
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3();
    this._z = new THREE.Vector3(0, 0, 1);
    this.shake = 0;
  }

  light(pos, color, intensity, dist, life) {
    let best = this.lights[0];
    for (const L of this.lights) if (L.life <= 0 || L.peak < best.peak) { best = L; if (L.life <= 0) break; }
    best.l.position.copy(pos);
    best.l.color.set(color);
    best.l.distance = dist;
    best.peak = intensity; best.life = life; best.max = life;
    best.l.intensity = intensity;
  }

  tracer(from, to, speed = 700, width = 0.03) {
    const len = from.distanceTo(to);
    if (len < 2) return;
    if (this.tracers.length >= this.maxTracers) this.tracers.shift();
    const dir = to.clone().sub(from).divideScalar(len);
    this.tracers.push({ from: from.clone(), dir, len, t: 0, speed, seg: Math.min(7, len * 0.4), width });
  }

  decal(pos, normal, size = 0.16) {
    const i = this.decalIdx++ % this.maxDecals;
    this._q.setFromUnitVectors(this._z, normal);
    this._q.multiply(new THREE.Quaternion().setFromAxisAngle(this._z, Math.random() * 6.28));
    this._p.copy(pos).addScaledVector(normal, 0.01);
    this._s.set(size, size, size);
    this._m.compose(this._p, this._q, this._s);
    this.decalMesh.setMatrixAt(i, this._m);
    this.decalMesh.count = Math.max(this.decalMesh.count, i + 1);
    this.decalMesh.instanceMatrix.needsUpdate = true;
  }

  scorch(pos, size) {
    const i = this.scorchIdx++ % 40;
    const n = this.terrain.normalAt(pos.x, pos.z, new THREE.Vector3());
    this._q.setFromUnitVectors(this._z, n);
    this._p.set(pos.x, this.terrain.heightAt(pos.x, pos.z) + 0.05, pos.z);
    this._s.set(size, size, size);
    this._m.compose(this._p, this._q, this._s);
    this.scorchMesh.setMatrixAt(i, this._m);
    this.scorchMesh.count = Math.max(this.scorchMesh.count, i + 1);
    this.scorchMesh.instanceMatrix.needsUpdate = true;
  }

  muzzle(pos, dir, big = 1) {
    this.flashes.spawn(pos.x, pos.y, pos.z, 0, 0, 0, 0.05, 0.35 * big, 0.55 * big, 1, 0.85, 0.6, 1);
    this.smoke.spawn(pos.x + dir.x * 0.3, pos.y + dir.y * 0.3, pos.z + dir.z * 0.3, dir.x * 1.5, 0.4, dir.z * 1.5, 0.6, 0.2, 0.9 * big, 0.7, 0.7, 0.7, 0.25, -0.3, 2);
  }

  impact(pos, normal, surface) {
    const n = normal;
    const R = () => Math.random() - 0.5;
    if (surface === 'flesh') {
      for (let i = 0; i < 6; i++) this.smoke.spawn(pos.x, pos.y, pos.z, n.x * 1.5 + R() * 2, R() * 2 + 0.5, n.z * 1.5 + R() * 2, 0.35 + Math.random() * 0.3, 0.15, 0.6, 0.45, 0.04, 0.03, 0.8, 2, 3);
      return;
    }
    if (surface === 'water') {
      for (let i = 0; i < 8; i++) this.smoke.spawn(pos.x, pos.y, pos.z, R() * 1.5, 3 + Math.random() * 3, R() * 1.5, 0.6, 0.1, 0.4, 0.85, 0.9, 0.95, 0.7, 9, 0.5);
      return;
    }
    const col = surface === 'dirt' ? [0.42, 0.35, 0.26] : surface === 'wood' ? [0.45, 0.33, 0.2] : surface === 'metal' ? [0.5, 0.5, 0.5] : [0.62, 0.6, 0.56];
    for (let i = 0; i < 5; i++) {
      this.smoke.spawn(pos.x, pos.y, pos.z, n.x * (1 + Math.random() * 2) + R(), n.y * 1.5 + Math.random() * 1.2, n.z * (1 + Math.random() * 2) + R(), 0.5 + Math.random() * 0.6, 0.1, 0.7, col[0], col[1], col[2], 0.55, 1.5, 3);
    }
    if (surface === 'metal' || surface === 'concrete' || surface === 'rock') {
      for (let i = 0; i < (surface === 'metal' ? 8 : 3); i++) {
        this.add.spawn(pos.x, pos.y, pos.z, n.x * 4 + R() * 6, n.y * 4 + Math.random() * 4, n.z * 4 + R() * 6, 0.15 + Math.random() * 0.2, 0.06, 0.03, 1, 0.75, 0.35, 1, 12, 1);
      }
    }
    if (surface === 'dirt') {
      for (let i = 0; i < 4; i++) this.smoke.spawn(pos.x, pos.y, pos.z, n.x * 2 + R() * 2, 2 + Math.random() * 3, n.z * 2 + R() * 2, 0.5, 0.06, 0.08, 0.25, 0.2, 0.15, 1, 12, 0);
    }
    this.decal(pos, n, surface === 'metal' ? 0.12 : 0.17);
  }

  explosion(pos, scale = 1) {
    const R = () => Math.random() - 0.5;
    this.light(pos.clone().add(new THREE.Vector3(0, 1.5, 0)), 0xffa040, 900 * scale, 45 * scale, 0.45);
    this.flashes.spawn(pos.x, pos.y + 0.8, pos.z, 0, 0, 0, 0.12, 3 * scale, 8 * scale, 1, 0.8, 0.5, 1);
    for (let i = 0; i < 28 * scale; i++) {
      this.add.spawn(pos.x + R() * scale, pos.y + 0.5 + Math.random() * scale, pos.z + R() * scale,
        R() * 9 * scale, Math.random() * 7 * scale, R() * 9 * scale, 0.35 + Math.random() * 0.45, 1.2 * scale, 3.5 * scale,
        1, 0.45 + Math.random() * 0.3, 0.12, 0.9, -1, 4, Math.random() * 6, R() * 2);
    }
    for (let i = 0; i < 26 * scale; i++) {
      const gr = 0.12 + Math.random() * 0.1;
      this.smoke.spawn(pos.x + R() * 2 * scale, pos.y + 0.5 + Math.random() * 2 * scale, pos.z + R() * 2 * scale,
        R() * 5 * scale, 1.5 + Math.random() * 4 * scale, R() * 5 * scale, 2.5 + Math.random() * 3, 1.5 * scale, 6 * scale,
        gr, gr * 0.95, gr * 0.9, 0.85, -0.6, 1.2, Math.random() * 6, R() * 0.6);
    }
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      this.smoke.spawn(pos.x, pos.y + 0.3, pos.z, Math.cos(a) * 9 * scale, 0.3, Math.sin(a) * 9 * scale, 1.4, 1, 3.5 * scale, 0.45, 0.4, 0.33, 0.6, 0, 2.5);
    }
    for (let i = 0; i < 40 * scale; i++) {
      this.add.spawn(pos.x, pos.y + 0.5, pos.z, R() * 26, Math.random() * 18, R() * 26, 0.6 + Math.random() * 0.8, 0.12, 0.05, 1, 0.7, 0.3, 1, 14, 0.5);
    }
    for (let i = 0; i < 12 * scale; i++) {
      if (this.debris.length >= this.maxDebris) this.debris.shift();
      this.debris.push({ p: pos.clone().add(new THREE.Vector3(R(), 0.6, R())), v: new THREE.Vector3(R() * 14, 5 + Math.random() * 10, R() * 14), r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0), rv: R() * 20, s: 0.08 + Math.random() * 0.22, life: 4 + Math.random() * 3 });
    }
    this.scorch(pos, 4 * scale);
  }

  addEmitter(pos, duration, kind = 'fire') { this.emitters.push({ pos: pos.clone(), t: duration, kind, acc: 0 }); }

  update(dt, fog) {
    // emitters (burning wrecks)
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i];
      e.t -= dt; e.acc += dt;
      if (e.t <= 0) { this.emitters.splice(i, 1); continue; }
      while (e.acc > 0.08) {
        e.acc -= 0.08;
        const R = () => Math.random() - 0.5;
        this.smoke.spawn(e.pos.x + R(), e.pos.y + 1, e.pos.z + R(), R() * 0.6, 2 + Math.random(), R() * 0.6, 4 + Math.random() * 2, 1, 5, 0.1, 0.1, 0.1, 0.6, -0.2, 0.3);
        if (e.kind === 'fire') this.add.spawn(e.pos.x + R() * 1.5, e.pos.y + 0.6, e.pos.z + R() * 1.5, R() * 0.5, 1.5 + Math.random() * 1.5, R() * 0.5, 0.5 + Math.random() * 0.3, 0.9, 0.3, 1, 0.5, 0.15, 0.8, -1, 1);
      }
    }
    this.add.update(dt, fog);
    this.flashes.update(dt, fog);
    this.smoke.update(dt, fog);
    // tracers
    let n = 0;
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.t += dt * t.speed;
      if (t.t - t.seg > t.len) { this.tracers.splice(i, 1); continue; }
    }
    for (const t of this.tracers) {
      const head = Math.min(t.t, t.len), tail = Math.max(0, t.t - t.seg);
      const L = head - tail;
      if (L <= 0.01) continue;
      this._p.copy(t.from).addScaledVector(t.dir, (head + tail) / 2);
      this._q.setFromUnitVectors(this._z, t.dir);
      this._s.set(t.width, t.width, L);
      this._m.compose(this._p, this._q, this._s);
      this.tracerMesh.setMatrixAt(n++, this._m);
    }
    this.tracerMesh.count = n;
    this.tracerMesh.instanceMatrix.needsUpdate = true;
    // debris
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      if (d.life <= 0) { this.debris.splice(i, 1); continue; }
      d.v.y -= 20 * dt;
      d.p.addScaledVector(d.v, dt);
      const g = this.terrain.heightAt(d.p.x, d.p.z);
      if (d.p.y < g + d.s * 0.5) { d.p.y = g + d.s * 0.5; d.v.multiplyScalar(0.35); d.v.y = Math.abs(d.v.y) * 0.4; d.rv *= 0.5; }
      d.r.x += d.rv * dt; d.r.y += d.rv * 0.7 * dt;
    }
    for (let i = 0; i < this.debris.length; i++) {
      const d = this.debris[i];
      this._q.setFromEuler(d.r);
      this._s.set(d.s, d.s * 0.6, d.s * 0.8);
      this._m.compose(d.p, this._q, this._s);
      this.debrisMesh.setMatrixAt(i, this._m);
    }
    this.debrisMesh.count = this.debris.length;
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    for (const L of this.lights) {
      if (L.life > 0) { L.life -= dt; L.l.intensity = Math.max(0, L.peak * (L.life / L.max)); } else L.l.intensity = 0;
    }
  }
}
