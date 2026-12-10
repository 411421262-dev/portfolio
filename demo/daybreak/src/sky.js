// Sky dome, sun/moon lighting, fog, time of day, rain.
import * as THREE from 'three';
import { clamp, smoothstep, lerp } from './noise.js';

const C = (r, g, b) => new THREE.Color(r, g, b);

export class Atmosphere {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.time = 7.0; // hours
    this.overcast = 0;
    this.rain = 0;
    this.sunDir = new THREE.Vector3();
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSun: { value: new THREE.Vector3(0, 1, 0) },
        uZenith: { value: new THREE.Color() },
        uHorizon: { value: new THREE.Color() },
        uGround: { value: new THREE.Color() },
        uSunColor: { value: new THREE.Color() },
        uNight: { value: 0 },
        uOvercast: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
      fragmentShader: `
        uniform vec3 uSun; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGround; uniform vec3 uSunColor;
        uniform float uNight; uniform float uOvercast; uniform float uTime;
        varying vec3 vDir;
        float hash(vec3 p){ p = fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        float n3(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);
          return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
                     mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
        void main(){
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = mix(uHorizon, uZenith, pow(clamp(h,0.0,1.0), 0.55));
          col = mix(col, uGround, smoothstep(0.0, -0.25, h));
          float sd = max(dot(d, uSun), 0.0);
          col += uSunColor * (pow(sd, 6.0) * 0.25 + pow(sd, 64.0) * 0.6) * (1.0 - uOvercast*0.8);
          col += uSunColor * smoothstep(0.9993, 0.9997, sd) * 12.0 * (1.0 - uOvercast);
          // moon
          float md = max(dot(d, -uSun), 0.0);
          col += vec3(0.8,0.85,1.0) * smoothstep(0.9990, 0.9994, md) * 1.6 * uNight;
          col += vec3(0.15,0.18,0.25) * pow(md, 30.0) * uNight;
          // stars
          if (uNight > 0.01 && h > 0.0) {
            vec3 sp = d * 300.0;
            float s = hash(floor(sp));
            float star = step(0.9975, s) * (0.6 + 0.4*sin(uTime*3.0 + s*100.0));
            col += vec3(star) * uNight * (1.0 - uOvercast) * smoothstep(0.0, 0.2, h);
          }
          // clouds
          if (h > 0.0) {
            vec2 cp = d.xz / (h + 0.12) * 1.6 + vec2(uTime*0.01, uTime*0.004);
            float c = n3(vec3(cp, 0.0)) * 0.55 + n3(vec3(cp*2.3, 1.0)) * 0.3 + n3(vec3(cp*5.1, 2.0)) * 0.15;
            float cov = mix(0.58, 0.25, uOvercast);
            float cl = smoothstep(cov, cov + 0.25, c) * smoothstep(0.0, 0.15, h);
            vec3 cc = mix(uHorizon * 1.05 + uSunColor * 0.12, uHorizon * 0.55, uOvercast);
            col = mix(col, cc, cl * 0.85);
          }
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), this.skyMat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    scene.add(this.sky);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 400;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun);
    scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbcd2ff, 0x5a5040, 1.0);
    scene.add(this.hemi);
    scene.fog = new THREE.FogExp2(0xbfcfe0, 0.0022);
    this.nvg = false;
    this.night = 0;

    // rain streaks
    const N = 3000;
    const pos = new Float32Array(N * 6);
    this.rainSeeds = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      this.rainSeeds[i * 3] = (Math.random() - 0.5) * 60;
      this.rainSeeds[i * 3 + 1] = Math.random() * 30;
      this.rainSeeds[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rainMesh = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0x9aa8b8, transparent: true, opacity: 0.35 }));
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    scene.add(this.rainMesh);
    this.flash = 0;
    this.flashTimer = 5;
    this.apply();
  }

  setTime(h) { this.time = ((h % 24) + 24) % 24; this.apply(); }

  apply() {
    const t = this.time;
    // sun path: rises at 6, sets at 18.5
    const ang = ((t - 6) / 12.5) * Math.PI;
    const el = Math.sin(ang);
    this.sunDir.set(Math.cos(ang) * 0.85, el, -0.45).normalize();
    const day = smoothstep(-0.08, 0.2, el);
    const golden = smoothstep(0.35, 0.02, el) * smoothstep(-0.12, 0.02, el);
    this.night = 1 - smoothstep(-0.2, 0.02, el);
    const oc = this.overcast;
    const zenith = C(0.012, 0.022, 0.05).lerp(C(0.16, 0.32, 0.62), day).lerp(C(0.28, 0.3, 0.33).multiplyScalar(day * 0.9 + 0.08), oc);
    const horizon = C(0.025, 0.035, 0.06).lerp(C(0.62, 0.72, 0.84), day).lerp(C(0.95, 0.52, 0.28), golden * 0.8).lerp(C(0.42, 0.44, 0.46).multiplyScalar(day * 0.9 + 0.06), oc);
    const sunCol = C(1, 0.96, 0.9).lerp(C(1, 0.55, 0.25), golden);
    const u = this.skyMat.uniforms;
    u.uSun.value.copy(this.sunDir);
    u.uZenith.value.copy(zenith);
    u.uHorizon.value.copy(horizon);
    u.uGround.value.copy(horizon).multiplyScalar(0.45);
    u.uSunColor.value.copy(sunCol).multiplyScalar(day);
    u.uNight.value = this.night;
    u.uOvercast.value = oc;
    // lights
    if (el > -0.05) {
      this.lightDir = this.sunDir.clone();
      this.sun.color.copy(sunCol);
      this.sun.intensity = (0.2 + 3.0 * smoothstep(-0.05, 0.3, el)) * (1 - oc * 0.75);
    } else {
      this.lightDir = this.sunDir.clone().negate();
      if (this.lightDir.y < 0.2) this.lightDir.y = 0.4;
      this.lightDir.normalize();
      this.sun.color.set(0x8fa6d8);
      this.sun.intensity = 0.35 * (1 - oc * 0.6);
    }
    this.hemi.color.copy(zenith).lerp(C(1, 1, 1), 0.25);
    this.hemi.groundColor.copy(C(0.18, 0.15, 0.11)).multiplyScalar(0.3 + day * 0.7);
    this.hemi.intensity = 0.25 + day * 1.05 + this.night * 0.25;
    this.fogColor = horizon.clone();
    this.scene.fog.color.copy(this.fogColor);
    this.scene.fog.density = 0.0018 + oc * 0.0026 + this.night * 0.0006 + this.rain * 0.002;
    if (this.nvg) {
      this.hemi.intensity += 2.4 * this.night + 0.3;
      this.hemi.color.set(0xd8ffd8);
      this.scene.fog.density *= 0.6;
    }
    this.hemiBase = this.hemi.intensity;
  }

  update(dt, camPos, water, t) {
    // shadow camera follows player
    const d = this.lightDir;
    this.sun.position.set(camPos.x + d.x * 200, camPos.y + d.y * 200, camPos.z + d.z * 200);
    this.sun.target.position.copy(camPos);
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sky.position.copy(camPos);
    this.skyMat.uniforms.uTime.value = t;
    if (water) {
      const w = water.material.uniforms;
      w.uTime.value = t;
      w.uSunDir.value.copy(this.sunDir.y > 0 ? this.sunDir : this.lightDir);
      w.uSunColor.value.copy(this.sun.color).multiplyScalar(this.sun.intensity * 0.4);
      w.uSky.value.copy(this.skyMat.uniforms.uZenith.value);
      w.uHorizon.value.copy(this.skyMat.uniforms.uHorizon.value);
      w.uFogColor.value.copy(this.scene.fog.color);
      w.uFogDensity.value = this.scene.fog.density;
      w.uLight.value = 0.3 + (1 - this.night) * 0.7;
      w.uDeep.value.setRGB(0.02, 0.09, 0.12).multiplyScalar(this.nvg ? 3 : 1);
    }
    if (this.rain > 0) {
      this.rainMesh.visible = true;
      this.rainMesh.material.opacity = 0.35 * this.rain;
      const p = this.rainMesh.geometry.attributes.position.array;
      const s = this.rainSeeds;
      for (let i = 0; i < s.length / 3; i++) {
        s[i * 3 + 1] -= dt * 22;
        if (s[i * 3 + 1] < -5) s[i * 3 + 1] += 30;
        const x = camPos.x + s[i * 3], y = camPos.y + s[i * 3 + 1] - 8, z = camPos.z + s[i * 3 + 2];
        p[i * 6] = x; p[i * 6 + 1] = y; p[i * 6 + 2] = z;
        p[i * 6 + 3] = x + 0.08; p[i * 6 + 4] = y + 0.7; p[i * 6 + 5] = z + 0.03;
      }
      this.rainMesh.geometry.attributes.position.needsUpdate = true;
      // lightning
      this.flashTimer -= dt;
      if (this.flashTimer < 0) { this.flash = 1; this.flashTimer = 8 + Math.random() * 14; this.onThunder && this.onThunder(); }
    } else this.rainMesh.visible = false;
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 3);
      this.hemi.intensity = this.hemiBase + this.flash * 2.5;
    }
  }
}
