// Sky dome, sun/moon lighting, fog, clouds, stars and environment reflections for the day/night cycle.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { clamp, smoothstep, lerp } from './noise.js';

const SKY_FRAG_HEAD = /* glsl */`
uniform vec3 horizonColor;
uniform float starAmount;
uniform vec3 moonDir;
uniform float cloudCover;
uniform float cloudTime;
uniform float dayLight;
uniform float overcast;
float hash13(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float cfbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

const SKY_FRAG_TAIL = /* glsl */`
vec3 col = retColor * (1.0 - overcast * 0.55);
if (starAmount > 0.001 && direction.y > 0.0) {
  vec3 sd = direction * 300.0;
  vec3 cell = floor(sd);
  float h1 = hash13(cell);
  if (h1 > 0.991) {
    vec3 jit = vec3(hash13(cell + 1.7), hash13(cell + 3.1), hash13(cell + 5.3));
    vec3 sp = normalize(cell + jit);
    float d = length(direction - sp);
    float s = smoothstep(0.0022, 0.0, d) * (0.3 + 0.7 * hash13(cell + 9.0));
    col += vec3(s * 1.4) * starAmount * smoothstep(0.0, 0.2, direction.y) * (1.0 - overcast);
  }
}
float md = dot(direction, normalize(moonDir));
col += vec3(0.95, 0.96, 1.0) * smoothstep(0.99935, 0.99965, md) * starAmount * 2.0 * (1.0 - overcast * 0.8);
col += vec3(0.22, 0.28, 0.4) * pow(max(md, 0.0), 260.0) * starAmount * 0.5;
if (direction.y > 0.0) {
  vec2 cuv = direction.xz / (direction.y + 0.12) * 1.1 + vec2(cloudTime * 0.012, cloudTime * 0.005);
  float n = cfbm(cuv);
  float lo = mix(0.62, 0.22, cloudCover);
  float dens = smoothstep(lo, lo + 0.28, n) * smoothstep(0.0, 0.1, direction.y);
  float sunGlow = pow(max(dot(direction, vSunDirection), 0.0), 6.0);
  vec3 lit = mix(vec3(0.03, 0.035, 0.05), vec3(0.95, 0.93, 0.9), dayLight) * (1.0 - overcast * 0.45);
  lit += vec3(1.0, 0.65, 0.4) * sunGlow * dayLight * 0.8;
  float shade = mix(1.0, 0.72, smoothstep(0.5, 0.95, n));
  col = mix(col, lit * shade, dens * 0.92);
}
float hz = smoothstep(-0.04, 0.2, direction.y);
col = mix(horizonColor, col, hz);
gl_FragColor = vec4(col, 1.0);
`;

// CPU port of the Preetham sky model to find the horizon colour for fog matching.
const TR = [5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5];
const MIE = [1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14];
function skyColor(dir, sun, turbidity, rayleigh, mieCoef, g, out) {
  const sunE = 1000 * Math.max(0, 1 - Math.exp(-((1.6110731556870734 - Math.acos(clamp(sun.y, -1, 1))) / 1.5)));
  const c = 0.2 * turbidity * 10e-18;
  const zen = Math.acos(Math.max(0, dir.y));
  const inv = 1 / (Math.cos(zen) + 0.15 * Math.pow(93.885 - (zen * 180) / Math.PI, -1.253));
  const sR = 8.4e3 * inv, sM = 1.25e3 * inv;
  const cosT = dir.x * sun.x + dir.y * sun.y + dir.z * sun.z;
  const rPhase = 0.05968310365946075 * (1 + Math.pow(cosT * 0.5 + 0.5, 2));
  const g2 = g * g;
  const mPhase = 0.07957747154594767 * ((1 - g2) / Math.pow(1 - 2 * g * cosT + g2, 1.5));
  const fade = clamp(Math.pow(1 - sun.y, 5), 0, 1);
  for (let k = 0; k < 3; k++) {
    const bR = TR[k] * rayleigh, bM = 0.434 * c * MIE[k] * mieCoef;
    const fex = Math.exp(-(bR * sR + bM * sM));
    const ratio = (bR * rPhase + bM * mPhase) / (bR + bM);
    let Lin = Math.pow(sunE * ratio * (1 - fex), 1.5);
    Lin *= lerp(1, Math.pow(sunE * ratio * fex, 0.5), fade);
    const L0 = 0.1 * fex;
    const tex = (Lin + L0) * 0.04 + [0, 0.0003, 0.00075][k];
    out[k] = Math.pow(tex, 1 / 2.4);
  }
  return out;
}

export class Atmosphere {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.sunDir = new THREE.Vector3(0.3, 0.8, 0.3).normalize();
    this.moonDir = new THREE.Vector3();
    this.horizon = new THREE.Color();
    this.day = 1;
    this.night = 0;
    this.rain = 0;
    this.time = 0;

    const base = Sky.SkyShader;
    const uniforms = THREE.UniformsUtils.clone(base.uniforms);
    Object.assign(uniforms, {
      horizonColor: { value: new THREE.Color() },
      starAmount: { value: 0 },
      moonDir: { value: new THREE.Vector3(0, 1, 0) },
      cloudCover: { value: 0.35 },
      cloudTime: { value: 0 },
      dayLight: { value: 1 },
      overcast: { value: 0 },
    });
    const frag = SKY_FRAG_HEAD + base.fragmentShader.replace('gl_FragColor = vec4( retColor, 1.0 );', SKY_FRAG_TAIL);
    this.skyMat = new THREE.ShaderMaterial({
      uniforms, vertexShader: base.vertexShader, fragmentShader: frag, side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.skyMat);
    this.sky.scale.setScalar(3000);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    scene.add(this.sky);
    uniforms.turbidity.value = 2.4;
    uniforms.rayleigh.value = 2.2;
    uniforms.mieCoefficient.value = 0.004;
    uniforms.mieDirectionalG.value = 0.82;

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.shadowExtent = 75;
    const sc = this.sun.shadow.camera;
    sc.left = -this.shadowExtent; sc.right = this.shadowExtent; sc.top = this.shadowExtent; sc.bottom = -this.shadowExtent;
    sc.near = 10; sc.far = 900;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;
    scene.add(this.sun);
    scene.add(this.sun.target);

    this.hemi = new THREE.HemisphereLight(0xbcd8ff, 0x4a4030, 0.8);
    scene.add(this.hemi);

    scene.fog = new THREE.Fog(0xcfe0ee, 300, 3400);

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envTarget = null;
    this.lastEnvSun = new THREE.Vector3(0, -2, 0);
    this.lastEnvRain = -1;
    this.envTimer = 0;
    this._c = [0, 0, 0];
    this._acc = [0, 0, 0];
    this._dir = new THREE.Vector3();
  }

  setShadowQuality(size, extent) {
    this.sun.castShadow = size > 0;
    if (size > 0 && this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    }
    this.shadowExtent = extent;
    const sc = this.sun.shadow.camera;
    sc.left = -extent; sc.right = extent; sc.top = extent; sc.bottom = -extent;
    sc.updateProjectionMatrix();
  }

  // hours: 0..24, rain: 0..1
  update(dt, hours, rain, camera, focus) {
    this.time += dt;
    this.rain = rain;
    const th = ((hours - 6) / 12) * Math.PI;
    this.sunDir.set(Math.cos(th), Math.sin(th) * 0.82, 0.25 + Math.sin(th) * 0.35).normalize();
    this.moonDir.set(-this.sunDir.x * 0.9, -this.sunDir.y, -this.sunDir.z * 0.6 + 0.3).normalize();
    const sy = this.sunDir.y;
    this.day = smoothstep(-0.08, 0.22, sy);
    this.night = 1 - smoothstep(-0.12, 0.06, sy);

    const u = this.skyMat.uniforms;
    u.sunPosition.value.copy(this.sunDir);
    u.moonDir.value.copy(this.moonDir);
    u.starAmount.value = this.night;
    u.cloudCover.value = lerp(0.38, 0.97, rain);
    u.overcast.value = rain * 0.85;
    u.cloudTime.value = this.time;
    u.dayLight.value = clamp(this.day * 1.05, 0.0, 1);
    u.turbidity.value = lerp(2.4, 10, rain);

    // Average horizon colour over a few azimuths.
    const acc = this._acc;
    acc[0] = acc[1] = acc[2] = 0;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      this._dir.set(Math.cos(a), 0.04, Math.sin(a)).normalize();
      skyColor(this._dir, this.sunDir, u.turbidity.value, u.rayleigh.value, u.mieCoefficient.value, u.mieDirectionalG.value, this._c);
      acc[0] += this._c[0] / 6; acc[1] += this._c[1] / 6; acc[2] += this._c[2] / 6;
    }
    const lum = acc[0] * 0.3 + acc[1] * 0.59 + acc[2] * 0.11;
    const r = lerp(acc[0], lum * 0.55, rain), g = lerp(acc[1], lum * 0.57, rain), b = lerp(acc[2], lum * 0.62, rain);
    const nightMin = 0.012, k = 0.82;
    this.horizon.setRGB(Math.max(r * k, nightMin * 0.8), Math.max(g * k, nightMin), Math.max(b * k, nightMin * 1.6));
    u.horizonColor.value.copy(this.horizon);
    this.scene.fog.color.copy(this.horizon);
    this.scene.fog.near = lerp(550, 25, rain);
    this.scene.fog.far = lerp(4200, 950, rain);

    // Key light: sun by day, moon by night.
    const sunUp = sy > -0.02;
    const dir = sunUp ? this.sunDir : this.moonDir;
    if (sunUp) {
      const warm = 1 - smoothstep(0.02, 0.35, sy);
      this.sun.color.setRGB(1, lerp(0.97, 0.62, warm), lerp(0.92, 0.38, warm));
      this.sun.intensity = 3.4 * smoothstep(-0.02, 0.12, sy) * (1 - rain * 0.7);
    } else {
      this.sun.color.setRGB(0.55, 0.65, 1.0);
      this.sun.intensity = 0.35 * smoothstep(0.0, 0.25, this.moonDir.y) * (1 - rain * 0.7);
    }
    this.hemi.color.setRGB(lerp(0.08, 0.72, this.day), lerp(0.1, 0.82, this.day), lerp(0.18, 1.0, this.day));
    this.hemi.groundColor.setRGB(lerp(0.03, 0.32, this.day), lerp(0.03, 0.28, this.day), lerp(0.04, 0.2, this.day));
    this.hemi.intensity = lerp(0.5, 0.7, this.day) * (1 - rain * 0.2);
    this.scene.environmentIntensity = lerp(0.12, 0.5, this.day);
    this.renderer.toneMappingExposure = lerp(1.1, 0.55, this.day) * lerp(1, 1.2, rain);

    this.sky.position.copy(camera.position);

    if (focus) {
      const ext = this.shadowExtent;
      const texel = (2 * ext) / this.sun.shadow.mapSize.x;
      const z = dir;
      const x = this._dir.set(0, 1, 0).cross(z).normalize();
      const y = new THREE.Vector3().crossVectors(z, x);
      const px = focus.x * x.x + focus.y * x.y + focus.z * x.z;
      const py = focus.x * y.x + focus.y * y.y + focus.z * y.z;
      const dx = Math.round(px / texel) * texel - px, dy = Math.round(py / texel) * texel - py;
      this.sun.target.position.set(focus.x + x.x * dx + y.x * dy, focus.y + x.y * dx + y.y * dy, focus.z + x.z * dx + y.z * dy);
      this.sun.position.copy(this.sun.target.position).addScaledVector(dir, 450);
      this.sun.target.updateMatrixWorld();
    }

    this.envTimer -= dt;
    if (this.envTimer <= 0 && (this.lastEnvSun.distanceToSquared(this.sunDir) > 0.0006 || Math.abs(this.lastEnvRain - rain) > 0.05)) {
      this.refreshEnvironment();
    }
  }

  refreshEnvironment() {
    this.envTimer = 1.5;
    this.lastEnvSun.copy(this.sunDir);
    this.lastEnvRain = this.rain;
    const pos = this.sky.position.clone();
    this.sky.position.set(0, 0, 0);
    this.envScene.add(this.sky);
    const target = this.pmrem.fromScene(this.envScene, 0, 0.1, 5000);
    this.scene.add(this.sky);
    this.sky.position.copy(pos);
    if (this.envTarget) this.envTarget.dispose();
    this.envTarget = target;
    this.scene.environment = target.texture;
  }
}
