// Weapon definitions, procedural gun models, first-person viewmodel + firing logic.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const WEAPONS = {
  k4:   { id: 'k4', name: 'K4 突擊步槍', type: 'ar', auto: true, rpm: 720, dmg: 34, head: 3.0, range: [50, 150], minMul: 0.7, mag: 30, reserve: 210, maxReserve: 300, reload: 2.2, reloadEmpty: 2.7, hip: 2.6, ads: 0.22, recoil: [0.5, 0.22], adsFov: 52, adsTime: 0.22, sound: 'ar', model: 'rifle', speed: 0.97, tracerEvery: 3 },
  k4s:  { id: 'k4s', name: 'K4-S 消音步槍', type: 'ar', auto: true, rpm: 720, dmg: 30, head: 3.0, range: [40, 120], minMul: 0.7, mag: 30, reserve: 180, maxReserve: 270, reload: 2.2, reloadEmpty: 2.7, hip: 2.6, ads: 0.25, recoil: [0.42, 0.2], adsFov: 52, adsTime: 0.22, sound: 'ar', suppressed: true, model: 'rifleS', speed: 0.97, tracerEvery: 0 },
  v9:   { id: 'v9', name: 'V9 衝鋒槍', type: 'smg', auto: true, rpm: 900, dmg: 26, head: 2.5, range: [18, 55], minMul: 0.55, mag: 32, reserve: 224, maxReserve: 320, reload: 1.8, reloadEmpty: 2.2, hip: 2.0, ads: 0.55, recoil: [0.36, 0.26], adsFov: 58, adsTime: 0.16, sound: 'smg', model: 'smg', speed: 1.05, tracerEvery: 3 },
  m12:  { id: 'm12', name: 'M12 霰彈槍', type: 'shotgun', auto: false, rpm: 80, dmg: 17, pellets: 9, head: 1.5, range: [8, 26], minMul: 0.25, mag: 6, reserve: 36, maxReserve: 48, shellReload: 0.48, hip: 4.5, ads: 3.4, recoil: [3.2, 0.6], adsFov: 62, adsTime: 0.2, sound: 'shotgun', model: 'shotgun', speed: 1.0, pump: true, tracerEvery: 0 },
  r338: { id: 'r338', name: 'R-338 狙擊步槍', type: 'sniper', auto: false, rpm: 44, dmg: 140, head: 3.0, range: [200, 500], minMul: 0.85, mag: 5, reserve: 30, maxReserve: 40, reload: 3.0, reloadEmpty: 3.3, hip: 7, ads: 0.0, recoil: [3.6, 0.4], adsFov: 13, adsTime: 0.32, sound: 'sniper', model: 'sniper', speed: 0.9, scope: true, bolt: true, tracerEvery: 1 },
  m7:   { id: 'm7', name: 'M7 精準射手步槍', type: 'sniper', auto: false, rpm: 280, dmg: 74, head: 2.8, range: [120, 350], minMul: 0.8, mag: 10, reserve: 60, maxReserve: 90, reload: 2.6, reloadEmpty: 3.0, hip: 5.5, ads: 0.04, recoil: [1.7, 0.4], adsFov: 24, adsTime: 0.27, sound: 'dmr', model: 'dmr', speed: 0.93, scope: true, tracerEvery: 1 },
  l60:  { id: 'l60', name: 'L60 輕機槍', type: 'lmg', auto: true, rpm: 650, dmg: 33, head: 2.6, range: [60, 160], minMul: 0.7, mag: 100, reserve: 300, maxReserve: 400, reload: 5.0, reloadEmpty: 5.4, hip: 3.6, ads: 0.6, recoil: [0.48, 0.34], adsFov: 54, adsTime: 0.33, sound: 'lmg', model: 'lmg', speed: 0.86, tracerEvery: 2 },
  p17:  { id: 'p17', name: 'P17 手槍', type: 'pistol', auto: false, rpm: 420, dmg: 30, head: 2.6, range: [15, 45], minMul: 0.6, mag: 15, reserve: 90, maxReserve: 120, reload: 1.5, reloadEmpty: 1.8, hip: 1.8, ads: 0.55, recoil: [1.3, 0.35], adsFov: 62, adsTime: 0.13, sound: 'pistol', model: 'pistol', speed: 1.06, secondary: true, tracerEvery: 0 },
  rk7:  { id: 'rk7', name: 'RK-7 火箭筒', type: 'launcher', auto: false, rpm: 30, dmg: 0, mag: 1, reserve: 3, maxReserve: 6, reload: 3.2, reloadEmpty: 3.2, hip: 3, ads: 0.3, recoil: [4, 0.5], adsFov: 50, adsTime: 0.35, sound: 'shotgun', model: 'rpg', speed: 0.88, rocket: true, secondary: true, tracerEvery: 0 },
};

// ---------------------------------------------------------------- gun models
const MAT = {};
function mats() {
  if (MAT.metal) return MAT;
  MAT.metal = new THREE.MeshStandardMaterial({ color: 0x4a4d52, roughness: 0.45, metalness: 0.35 });
  MAT.poly = new THREE.MeshStandardMaterial({ color: 0x45463f, roughness: 0.78, metalness: 0.0 });
  MAT.tan = new THREE.MeshStandardMaterial({ color: 0x9a8a68, roughness: 0.8, metalness: 0.0 });
  MAT.od = new THREE.MeshStandardMaterial({ color: 0x5f664c, roughness: 0.8, metalness: 0.0 });
  MAT.wood = new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.7, metalness: 0.0 });
  MAT.lens = new THREE.MeshStandardMaterial({ color: 0x203a50, roughness: 0.05, metalness: 0.6, emissive: 0x0a1420 });
  MAT.dot = new THREE.MeshBasicMaterial({ color: 0xff2020, toneMapped: false });
  MAT.brass = new THREE.MeshStandardMaterial({ color: 0xc9a14a, roughness: 0.35, metalness: 0.7 });
  MAT.olive = new THREE.MeshStandardMaterial({ color: 0x6a7150, roughness: 0.7, metalness: 0.0 });
  return MAT;
}

function bx(g, mat, w, h, l, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  g.add(m);
  return m;
}
function cyl(g, mat, r, l, x, y, z, seg = 10, r2 = r) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r2, l, seg), mat);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  g.add(m);
  return m;
}
function redDot(g, z = -0.05, y = 0) {
  const M = mats();
  bx(g, M.metal, 0.046, 0.012, 0.085, 0, y - 0.03, z);
  bx(g, M.metal, 0.006, 0.036, 0.07, 0.021, y - 0.012, z);
  bx(g, M.metal, 0.006, 0.036, 0.07, -0.021, y - 0.012, z);
  bx(g, M.metal, 0.046, 0.006, 0.07, 0, y + 0.009, z);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.036, 0.03), new THREE.MeshStandardMaterial({ color: 0x6688aa, transparent: true, opacity: 0.12, roughness: 0, metalness: 1 }));
  glass.position.set(0, y - 0.008, z - 0.03);
  g.add(glass);
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0016, 10), M.dot);
  dot.position.set(0, y, z - 0.032);
  g.add(dot);
}

// Returns { group, muzzle, mag, ejector } with sight line on the local -Z axis through origin.
export function buildGun(model) {
  const M = mats();
  const g = new THREE.Group();
  const muzzle = new THREE.Object3D();
  const ej = new THREE.Object3D();
  let mag = null;
  switch (model) {
    case 'rifle':
    case 'rifleS': {
      bx(g, M.metal, 0.058, 0.07, 0.36, 0, -0.068, -0.04);
      bx(g, M.poly, 0.064, 0.072, 0.26, 0, -0.072, -0.35);
      bx(g, M.metal, 0.02, 0.012, 0.6, 0, -0.03, -0.2); // rail
      cyl(g, M.metal, 0.011, 0.2, 0, -0.066, -0.57);
      if (model === 'rifleS') { cyl(g, M.metal, 0.021, 0.2, 0, -0.066, -0.76, 12); muzzle.position.set(0, -0.066, -0.87); }
      else { cyl(g, M.metal, 0.017, 0.055, 0, -0.066, -0.69, 8); muzzle.position.set(0, -0.066, -0.73); }
      mag = bx(g, M.poly, 0.036, 0.17, 0.075, 0, -0.18, -0.13, 0.22);
      bx(g, M.poly, 0.034, 0.1, 0.045, 0, -0.145, 0.07, -0.3);
      bx(g, M.poly, 0.05, 0.075, 0.2, 0, -0.08, 0.24);
      bx(g, M.poly, 0.052, 0.11, 0.05, 0, -0.095, 0.33);
      bx(g, M.metal, 0.03, 0.035, 0.06, 0, -0.03, -0.55); // front sight block
      redDot(g, -0.06);
      ej.position.set(0.035, -0.06, -0.05);
      break;
    }
    case 'smg': {
      bx(g, M.metal, 0.055, 0.075, 0.28, 0, -0.07, -0.08);
      bx(g, M.poly, 0.058, 0.06, 0.12, 0, -0.075, -0.27);
      cyl(g, M.metal, 0.012, 0.12, 0, -0.065, -0.38);
      muzzle.position.set(0, -0.065, -0.45);
      bx(g, M.metal, 0.02, 0.012, 0.36, 0, -0.03, -0.12);
      mag = bx(g, M.poly, 0.03, 0.2, 0.05, 0, -0.19, -0.13, 0.08);
      bx(g, M.poly, 0.032, 0.1, 0.045, 0, -0.14, 0.03, -0.25);
      bx(g, M.metal, 0.012, 0.012, 0.22, 0.02, -0.07, 0.17);
      bx(g, M.metal, 0.012, 0.012, 0.22, -0.02, -0.07, 0.17);
      bx(g, M.poly, 0.05, 0.07, 0.03, 0, -0.08, 0.28);
      redDot(g, -0.08);
      ej.position.set(0.032, -0.06, -0.06);
      break;
    }
    case 'shotgun': {
      bx(g, M.metal, 0.055, 0.07, 0.3, 0, -0.05, -0.02);
      cyl(g, M.metal, 0.014, 0.62, 0, -0.03, -0.46);
      cyl(g, M.metal, 0.013, 0.5, 0, -0.065, -0.4);
      mag = bx(g, M.wood, 0.06, 0.055, 0.17, 0, -0.07, -0.36);
      bx(g, M.wood, 0.045, 0.09, 0.1, 0, -0.11, 0.1, -0.5);
      bx(g, M.wood, 0.05, 0.08, 0.28, 0, -0.1, 0.27, 0.12);
      bx(g, M.metal, 0.006, 0.012, 0.006, 0, -0.008, -0.76);
      bx(g, M.metal, 0.03, 0.01, 0.02, 0, -0.012, 0.06);
      muzzle.position.set(0, -0.03, -0.78);
      ej.position.set(0.032, -0.04, -0.02);
      break;
    }
    case 'sniper': {
      bx(g, M.od, 0.06, 0.075, 0.4, 0, -0.09, -0.02);
      cyl(g, M.metal, 0.014, 0.6, 0, -0.08, -0.5);
      cyl(g, M.metal, 0.02, 0.08, 0, -0.08, -0.83, 8);
      muzzle.position.set(0, -0.08, -0.88);
      // scope
      cyl(g, M.metal, 0.02, 0.3, 0, 0, -0.06, 14);
      cyl(g, M.metal, 0.028, 0.06, 0, 0, -0.24, 14, 0.022);
      cyl(g, M.metal, 0.025, 0.05, 0, 0, 0.11, 14);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.026, 16), M.lens); lens.position.set(0, 0, -0.271); lens.rotation.y = Math.PI; g.add(lens);
      bx(g, M.metal, 0.02, 0.045, 0.02, 0, -0.035, -0.12);
      bx(g, M.metal, 0.02, 0.045, 0.02, 0, -0.035, 0.03);
      mag = bx(g, M.metal, 0.04, 0.08, 0.09, 0, -0.15, -0.05);
      bx(g, M.od, 0.04, 0.11, 0.05, 0, -0.17, 0.12, -0.35);
      bx(g, M.od, 0.05, 0.09, 0.26, 0, -0.1, 0.3);
      bx(g, M.metal, 0.06, 0.012, 0.012, 0.04, -0.06, 0.06); // bolt handle
      ej.position.set(0.035, -0.07, 0.0);
      break;
    }
    case 'dmr': {
      bx(g, M.tan, 0.058, 0.075, 0.36, 0, -0.088, -0.03);
      bx(g, M.tan, 0.062, 0.068, 0.3, 0, -0.088, -0.37);
      bx(g, M.metal, 0.02, 0.012, 0.62, 0, -0.045, -0.2);
      cyl(g, M.metal, 0.013, 0.3, 0, -0.082, -0.66);
      cyl(g, M.metal, 0.02, 0.08, 0, -0.082, -0.85, 8);
      muzzle.position.set(0, -0.082, -0.9);
      cyl(g, M.metal, 0.018, 0.24, 0, 0, -0.05, 14);
      cyl(g, M.metal, 0.025, 0.05, 0, 0, -0.2, 14, 0.019);
      cyl(g, M.metal, 0.022, 0.04, 0, 0, 0.09, 14);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.023, 16), M.lens); lens.position.set(0, 0, -0.226); lens.rotation.y = Math.PI; g.add(lens);
      bx(g, M.metal, 0.018, 0.04, 0.02, 0, -0.028, -0.12);
      bx(g, M.metal, 0.018, 0.04, 0.02, 0, -0.028, 0.02);
      mag = bx(g, M.poly, 0.036, 0.13, 0.07, 0, -0.18, -0.1, 0.12);
      bx(g, M.poly, 0.034, 0.1, 0.045, 0, -0.15, 0.08, -0.3);
      bx(g, M.tan, 0.05, 0.085, 0.24, 0, -0.1, 0.27);
      bx(g, M.tan, 0.04, 0.03, 0.12, 0, -0.045, 0.26);
      ej.position.set(0.035, -0.07, -0.02);
      break;
    }
    case 'lmg': {
      bx(g, M.metal, 0.075, 0.09, 0.4, 0, -0.08, -0.04);
      bx(g, M.poly, 0.07, 0.06, 0.24, 0, -0.09, -0.36);
      cyl(g, M.metal, 0.016, 0.34, 0, -0.07, -0.62);
      cyl(g, M.metal, 0.022, 0.06, 0, -0.07, -0.81, 8);
      muzzle.position.set(0, -0.07, -0.85);
      mag = bx(g, M.olive, 0.1, 0.12, 0.13, -0.02, -0.18, -0.1);
      bx(g, M.metal, 0.02, 0.05, 0.16, 0, -0.01, -0.09); // carry handle
      bx(g, M.poly, 0.034, 0.1, 0.045, 0, -0.16, 0.08, -0.3);
      bx(g, M.poly, 0.055, 0.09, 0.24, 0, -0.09, 0.27);
      bx(g, M.metal, 0.012, 0.25, 0.012, 0.02, -0.17, -0.55, 1.2);
      bx(g, M.metal, 0.012, 0.25, 0.012, -0.02, -0.17, -0.55, 1.2);
      redDot(g, -0.18, 0);
      ej.position.set(0.04, -0.07, -0.05);
      break;
    }
    case 'pistol': {
      bx(g, M.metal, 0.03, 0.032, 0.18, 0, -0.022, -0.06);
      bx(g, M.poly, 0.028, 0.03, 0.15, 0, -0.05, -0.05);
      mag = bx(g, M.poly, 0.026, 0.11, 0.045, 0, -0.105, 0.0, -0.22);
      bx(g, M.metal, 0.004, 0.008, 0.006, 0, -0.002, -0.14);
      bx(g, M.metal, 0.02, 0.008, 0.006, 0, -0.002, 0.025);
      muzzle.position.set(0, -0.025, -0.16);
      ej.position.set(0.02, -0.015, -0.04);
      break;
    }
    case 'rpg': {
      cyl(g, M.olive, 0.045, 1.0, 0.07, -0.07, -0.1, 14);
      cyl(g, M.metal, 0.055, 0.12, 0.07, -0.07, 0.42, 14, 0.045);
      mag = cyl(g, M.olive, 0.05, 0.22, 0.07, -0.07, -0.7, 10, 0.03);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.18, 10), M.olive); tip.rotation.x = -Math.PI / 2; tip.position.set(0.07, -0.07, -0.89); mag.add(tip);
      tip.position.set(0, -0.2, 0); tip.rotation.set(Math.PI, 0, 0);
      bx(g, M.poly, 0.03, 0.12, 0.05, 0.07, -0.16, 0.0, -0.3);
      bx(g, M.poly, 0.03, 0.1, 0.05, 0.07, -0.15, -0.25, -0.2);
      bx(g, M.metal, 0.012, 0.03, 0.04, 0, -0.012, -0.12);
      bx(g, M.metal, 0.012, 0.015, 0.012, 0, -0.004, -0.38);
      bx(g, M.metal, 0.03, 0.01, 0.3, 0.025, -0.03, -0.25);
      muzzle.position.set(0.07, -0.07, -0.65);
      ej.position.set(0.07, -0.07, 0.45);
      break;
    }
    default: break;
  }
  g.add(muzzle); g.add(ej);
  return { group: g, muzzle, mag, ejector: ej };
}

// Merge a gun into a few meshes for third-person use (one per material).
const worldGunCache = {};
export function worldGun(model) {
  if (!worldGunCache[model]) {
    const { group, muzzle } = buildGun(model);
    group.updateMatrixWorld(true);
    const byMat = new Map();
    group.traverse((o) => {
      if (!o.isMesh || o.material === MAT.dot || o.material.transparent) return;
      const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
      const key = o.material;
      if (!byMat.has(key)) byMat.set(key, []);
      byMat.get(key).push(geo.index ? geo.toNonIndexed() : geo);
    });
    const parts = [];
    for (const [mat, list] of byMat) {
      for (const gg of list) { for (const k of Object.keys(gg.attributes)) if (!['position', 'normal', 'uv'].includes(k)) gg.deleteAttribute(k); }
      parts.push([mergeGeometries(list), mat]);
    }
    worldGunCache[model] = { parts, muzzle: muzzle.position.clone() };
  }
  const c = worldGunCache[model];
  const g = new THREE.Group();
  for (const [geo, mat] of c.parts) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    g.add(m);
  }
  g.userData.muzzle = c.muzzle;
  return g;
}

// ---------------------------------------------------------------- viewmodel
function limb(a, b, w, mat) {
  const d = b.clone().sub(a);
  const len = d.length();
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, w * 0.95, len), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize());
  return m;
}

const HIP = { rifle: [0.125, -0.115, -0.3], rifleS: [0.125, -0.115, -0.3], smg: [0.125, -0.115, -0.28], shotgun: [0.125, -0.105, -0.3], sniper: [0.125, -0.105, -0.3], dmr: [0.125, -0.108, -0.3], lmg: [0.135, -0.12, -0.32], pistol: [0.11, -0.1, -0.3], rpg: [0.07, -0.07, -0.25] };
const ADSZ = { rifle: -0.2, rifleS: -0.2, smg: -0.2, shotgun: -0.18, sniper: -0.12, dmr: -0.13, lmg: -0.2, pistol: -0.32, rpg: -0.2 };
const GRIPS = {
  rifle: [[0, -0.15, 0.07], [0, -0.1, -0.36]], rifleS: [[0, -0.15, 0.07], [0, -0.1, -0.36]],
  smg: [[0, -0.15, 0.03], [0, -0.1, -0.26]], shotgun: [[0, -0.12, 0.1], [0, -0.09, -0.36]],
  sniper: [[0, -0.17, 0.12], [0, -0.12, -0.35]], dmr: [[0, -0.16, 0.09], [0, -0.12, -0.36]], lmg: [[0, -0.16, 0.08], [0, -0.12, -0.38]],
  pistol: [[0, -0.1, 0.0], [-0.012, -0.1, 0.01]], rpg: [[0.07, -0.18, 0.0], [0.07, -0.17, -0.25]],
};

export class ViewModel {
  constructor(sleeveTex) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(54, 1, 0.01, 10);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    this.dir = new THREE.DirectionalLight(0xffffff, 2);
    this.scene.add(this.hemi, this.dir, this.dir.target);
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.sleeve = new THREE.MeshStandardMaterial({ map: sleeveTex, roughness: 0.9 });
    this.glove = new THREE.MeshStandardMaterial({ color: 0x2b2a26, roughness: 0.85 });
    this.models = {};
    this.cur = null;
    // muzzle flash
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.flash.visible = false;
    this.flash2 = this.flash.clone();
    this.flash2.rotation.y = Math.PI / 2;
    // shells
    this.shells = [];
    this.shellGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.03, 6);
    // knife for melee
    const k = new THREE.Group();
    bx(k, mats().metal, 0.004, 0.025, 0.16, 0, 0, -0.1);
    bx(k, mats().poly, 0.018, 0.022, 0.09, 0, 0, 0.02);
    k.visible = false;
    this.knife = k;
    this.scene.add(k);
    // grenade in hand
    const gr = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), mats().olive);
    gr.visible = false;
    this.grenade = gr;
    this.scene.add(gr);
  }

  setFlashTexture(t) { this.flash.material.map = t; this.flash2.material = this.flash.material; }

  get(model) {
    if (this.models[model]) return this.models[model];
    const gun = buildGun(model);
    const holder = new THREE.Group();
    holder.add(gun.group);
    const [rg, lg] = GRIPS[model];
    const R = new THREE.Vector3(...rg), Lh = new THREE.Vector3(...lg);
    const relbow = new THREE.Vector3(0.12, -0.32, 0.32), lelbow = new THREE.Vector3(-0.2, -0.3, -0.05);
    holder.add(limb(relbow, R.clone().add(new THREE.Vector3(0.01, -0.01, 0.06)), 0.07, this.sleeve));
    holder.add(limb(lelbow, Lh.clone().add(new THREE.Vector3(-0.015, -0.03, 0.05)), 0.07, this.sleeve));
    const rh = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.09), this.glove); rh.position.copy(R); holder.add(rh);
    const lh = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.05, 0.1), this.glove); lh.position.copy(Lh).add(new THREE.Vector3(-0.01, 0.0, 0)); holder.add(lh);
    holder.add(limb(relbow, relbow.clone().add(new THREE.Vector3(0.08, -0.2, 0.25)), 0.085, this.sleeve));
    holder.add(limb(lelbow, lelbow.clone().add(new THREE.Vector3(-0.1, -0.2, 0.25)), 0.085, this.sleeve));
    holder.visible = false;
    holder.scale.setScalar(0.78);
    this.root.add(holder);
    const m = { holder, gun, hip: new THREE.Vector3(...HIP[model]), adsZ: ADSZ[model], magHome: gun.mag ? gun.mag.position.clone() : null };
    this.models[model] = m;
    return m;
  }

  show(model) {
    for (const k in this.models) this.models[k].holder.visible = false;
    this.cur = this.get(model);
    this.cur.holder.visible = true;
    this.cur.gun.muzzle.add(this.flash);
    this.cur.gun.muzzle.add(this.flash2);
  }

  ejectShell(dt) {
    if (!this.cur) return;
    const p = new THREE.Vector3();
    this.cur.gun.ejector.getWorldPosition(p);
    let s = this.shells.find((q) => q.life <= 0);
    if (!s) {
      if (this.shells.length > 12) return;
      s = { mesh: new THREE.Mesh(this.shellGeo, mats().brass), v: new THREE.Vector3(), life: 0 };
      this.scene.add(s.mesh);
      this.shells.push(s);
    }
    s.mesh.visible = true;
    s.mesh.position.copy(p);
    s.v.set(0.9 + Math.random() * 0.4, 0.9 + Math.random() * 0.5, 0.2 + Math.random() * 0.3);
    s.life = 0.6;
    void dt;
  }

  updateShells(dt) {
    for (const s of this.shells) {
      if (s.life <= 0) continue;
      s.life -= dt;
      s.v.y -= 9 * dt;
      s.mesh.position.addScaledVector(s.v, dt);
      s.mesh.rotation.x += dt * 25; s.mesh.rotation.z += dt * 18;
      if (s.life <= 0) s.mesh.visible = false;
    }
  }

  syncLights(sun, hemi, camQuat, env = 0.5) {
    this.hemi.color.copy(hemi.color); this.hemi.groundColor.copy(hemi.groundColor); this.hemi.intensity = hemi.intensity * 1.2;
    this.dir.color.copy(sun.color); this.dir.intensity = sun.intensity * 0.9;
    this.scene.environmentIntensity = env;
    const d = sun.position.clone().sub(sun.target.position).normalize();
    d.applyQuaternion(camQuat.clone().invert());
    this.dir.position.copy(d);
    this.dir.target.position.set(0, 0, 0);
  }
}

// ---------------------------------------------------------------- player weapon logic
export class PlayerWeapons {
  constructor(game) {
    this.G = game;
    this.vm = new ViewModel(game.T.camoAlly);
    this.vm.setFlashTexture(game.T.flash);
    this.slots = [null, null];
    this.cur = 0;
    this.fireT = 0;
    this.reloadT = 0;
    this.reloadTotal = 0;
    this.reloading = false;
    this.shellLoop = false;
    this.switchT = 0;
    this.pendingSlot = -1;
    this.ads = 0;
    this.bloom = 0;
    this.kick = 0;
    this.kickRot = 0;
    this.kickSide = 0;
    this.burst = 0;
    this.shotsFired = 0;
    this.boltT = 0;
    this.meleeT = 0;
    this.throwT = 0;
    this.grenades = 4;
    this.maxGrenades = 4;
    this.flashT = 0;
    this.sway = new THREE.Vector2();
    this.swayRot = new THREE.Vector2();
    this.triggerHeld = false;
    this.lowered = false;
    this.holdBreath = 0;
  }

  get weapon() { return this.slots[this.cur]; }
  get def() { return this.weapon ? WEAPONS[this.weapon.id] : null; }

  give(slot, id, full = true) {
    const d = WEAPONS[id];
    this.slots[slot] = { id, mag: d.mag, reserve: full ? d.reserve : Math.floor(d.reserve / 2) };
    if (slot === this.cur) this.equip(slot, true);
  }

  equip(slot, instant = false) {
    if (!this.slots[slot]) return;
    this.cur = slot;
    this.vm.show(WEAPONS[this.slots[slot].id].model);
    this.reloading = false;
    this.boltT = 0;
    this.switchT = instant ? 0 : 0.45;
    this.G.audio.mech('swap');
  }

  swap(slot) {
    if (slot === this.cur || !this.slots[slot] || this.switchT > 0.2) return;
    this.pendingSlot = slot;
    this.switchT = 0.5;
    this.reloading = false;
    this.G.audio.mech('swap');
  }

  refill() {
    for (const w of this.slots) if (w) { const d = WEAPONS[w.id]; w.reserve = d.maxReserve; if (d.rocket) w.mag = d.mag; }
    this.grenades = this.maxGrenades;
  }

  startReload() {
    const w = this.weapon, d = this.def;
    if (!w || this.reloading || w.mag >= d.mag || w.reserve <= 0 || this.switchT > 0) return;
    this.reloading = true;
    if (d.shellReload) { this.shellLoop = true; this.reloadT = 0.35; this.reloadTotal = 0.35; }
    else { this.reloadTotal = w.mag === 0 ? d.reloadEmpty : d.reload; this.reloadT = this.reloadTotal; this.G.audio.mech('magout'); this._magIn = false; }
  }

  canFire() {
    const P = this.G.player;
    return !this.reloading && this.switchT <= 0 && this.meleeT <= 0 && this.throwT <= 0 && !P.sprinting && this.boltT <= 0 && !P.inVehicle && !this.lowered;
  }

  update(dt, input) {
    const P = this.G.player;
    const d = this.def;
    if (!d) return;
    const w = this.weapon;
    this.fireT -= dt;
    this.boltT = Math.max(0, this.boltT - dt);
    // switching
    if (this.switchT > 0) {
      this.switchT -= dt;
      if (this.pendingSlot >= 0 && this.switchT < 0.25) { this.equip(this.pendingSlot, false); this.switchT = 0.25; this.pendingSlot = -1; }
    }
    // ADS
    const wantAds = input.mouse.right && !P.sprinting && this.meleeT <= 0 && this.throwT <= 0 && !P.inVehicle && !(this.reloading && d.scope) && !this.lowered;
    this.ads += ((wantAds ? 1 : 0) - this.ads) * Math.min(1, dt / (d.adsTime * 0.45));
    if (!wantAds && this.ads < 0.01) this.ads = 0;
    // reload
    if (this.reloading) {
      this.reloadT -= dt;
      if (this.shellLoop) {
        if (this.reloadT <= 0) {
          if (w.mag < d.mag && w.reserve > 0) { w.mag++; w.reserve--; this.G.audio.mech('shell'); this.reloadT = d.shellReload; }
          if (w.mag >= d.mag || w.reserve <= 0 || input.mouse.leftPressed) { this.reloading = false; this.shellLoop = false; this.boltT = 0.35; this.G.audio.mech('bolt'); }
        }
      } else {
        if (!this._magIn && this.reloadT < this.reloadTotal * 0.4) { this._magIn = true; this.G.audio.mech('magin'); }
        if (this.reloadT <= 0) {
          const need = d.mag - w.mag, take = Math.min(need, w.reserve);
          w.mag += take; w.reserve -= take;
          this.reloading = false;
          if (d.bolt || d.type === 'pistol' || d.rocket) {} else this.G.audio.mech('bolt');
        }
      }
    }
    if (input.pressed('KeyR')) this.startReload();
    // firing
    const trigger = input.mouse.left;
    const wantShot = d.auto ? trigger : input.mouse.leftPressed;
    if (wantShot && this.canFire() && this.fireT <= 0) {
      if (w.mag > 0) this.fire(d, w);
      else if (input.mouse.leftPressed) { this.G.audio.mech('dry'); this.startReload(); }
    }
    if (!trigger) this.shotsFired = 0;
    if (w.mag === 0 && w.reserve > 0 && !this.reloading && this.fireT < -0.25 && this.switchT <= 0) this.startReload();
    // recoil recovery & bloom
    this.kick += (0 - this.kick) * Math.min(1, dt * 14);
    this.kickRot += (0 - this.kickRot) * Math.min(1, dt * 10);
    this.kickSide += (0 - this.kickSide) * Math.min(1, dt * 10);
    this.bloom = Math.max(0, this.bloom - dt * 6);
    // melee
    if (this.meleeT > 0) this.meleeT -= dt;
    if (input.pressed('KeyV') && this.meleeT <= 0 && this.switchT <= 0 && !P.inVehicle) {
      this.meleeT = 0.55; this.reloading = false;
      this.G.audio.mech('knife');
      setTimeout(() => this.G.combat.playerMelee(), 120);
    }
    // grenade
    if (this.throwT > 0) {
      const before = this.throwT;
      this.throwT -= dt;
      if (before > 0.3 && this.throwT <= 0.3) this.G.combat.throwGrenade(P, this.G.camera);
    }
    if (input.pressed('KeyG') && this.grenades > 0 && this.throwT <= 0 && this.meleeT <= 0 && !P.inVehicle) {
      this.grenades--; this.throwT = 0.75; this.reloading = false; this.G.audio.mech('pin');
    }
    this.flashT -= dt;
    this.vm.flash.visible = this.vm.flash2.visible = this.flashT > 0;
    this.vm.updateShells(dt);
  }

  fire(d, w) {
    const G = this.G, P = G.player;
    w.mag--;
    this.fireT = 60 / d.rpm;
    this.shotsFired++;
    const cam = G.camera;
    const dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    // spread (degrees)
    const moving = P.moveAmt;
    let spread = d.hip * (1 - this.ads) + d.ads * this.ads;
    spread *= 1 + moving * (1 - this.ads * 0.7) * 0.8 + (P.crouched ? -0.25 : 0) + (P.onGround ? 0 : 1.5);
    spread += this.bloom * (1 - this.ads * 0.6);
    if (d.scope && this.ads > 0.9) spread = d.ads + this.bloom * 0.12 + 0.02;
    const origin = cam.position.clone();
    const pellets = d.pellets || 1;
    for (let i = 0; i < pellets; i++) {
      const sd = dir.clone();
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * THREE.MathUtils.degToRad(spread);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion), right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
      sd.addScaledVector(up, Math.sin(a) * r).addScaledVector(right, Math.cos(a) * r).normalize();
      if (d.rocket) G.combat.fireRocket(origin.clone().addScaledVector(right, 0.15).addScaledVector(up, -0.05), sd, 'player');
      else G.combat.playerShot(origin, sd, d, this.shotsFired, i === 0);
    }
    this.bloom = Math.min(4, this.bloom + (d.auto ? 0.35 : 0.9));
    // recoil
    const adsK = d.scope ? 1 : 1 - this.ads * 0.35;
    const crouchK = P.crouched ? 0.8 : 1;
    P.pitchKick += THREE.MathUtils.degToRad(d.recoil[0] * adsK * crouchK * (0.85 + Math.random() * 0.3));
    P.yawKick += THREE.MathUtils.degToRad((Math.random() - 0.4) * d.recoil[1] * 2 * adsK);
    this.kick = Math.min(0.09, this.kick + (d.type === 'shotgun' || d.type === 'sniper' || d.rocket ? 0.07 : 0.028));
    this.kickRot = Math.min(0.25, this.kickRot + (d.type === 'shotgun' || d.type === 'sniper' ? 0.18 : 0.05));
    this.kickSide = (Math.random() - 0.5) * 0.03;
    G.shake(d.type === 'sniper' || d.rocket ? 0.35 : d.type === 'shotgun' ? 0.3 : 0.08);
    // sound + flash
    G.audio.shot(d.sound, null, !!d.suppressed);
    if (!d.suppressed) {
      this.flashT = 0.045;
      this.vm.flash.rotation.z = Math.random() * 6;
      this.vm.flash.scale.setScalar(d.type === 'pistol' ? 0.6 : d.type === 'lmg' || d.type === 'shotgun' ? 1.3 : 1);
      G.fx.light(cam.position.clone().addScaledVector(dir, 1.2), 0xffb060, 60, 12, 0.06);
      G.alertNoise(P.pos, d.type === 'sniper' ? 220 : 160);
    } else G.alertNoise(P.pos, 18);
    if (!d.rocket && !d.pump && !d.bolt) this.vm.ejectShell();
    if (d.pump && w.mag > 0) { this.boltT = 0.55; setTimeout(() => G.audio.mech('bolt'), 220); }
    if (d.bolt && w.mag > 0) { this.boltT = 0.95; setTimeout(() => { G.audio.mech('bolt'); this.vm.ejectShell(); }, 400); }
    G.stats.shots += pellets > 1 ? 1 : 1;
  }

  // Pose the viewmodel each frame.
  pose(dt, input, cam) {
    const vm = this.vm, m = vm.cur;
    if (!m) return;
    const P = this.G.player, d = this.def;
    const t = performance.now() / 1000;
    // sway from mouse
    const tx = THREE.MathUtils.clamp(-input.mouse.dx * 0.00035, -0.03, 0.03), ty = THREE.MathUtils.clamp(input.mouse.dy * 0.00035, -0.03, 0.03);
    this.sway.x += (tx - this.sway.x) * Math.min(1, dt * 8);
    this.sway.y += (ty - this.sway.y) * Math.min(1, dt * 8);
    const a = this.ads;
    const pos = m.hip.clone().lerp(new THREE.Vector3(0, 0, m.adsZ), a);
    const rot = new THREE.Euler(0, 0, 0);
    // bob
    const bobA = (1 - a * 0.85) * P.moveAmt * (P.sprinting ? 1.8 : 1);
    pos.x += Math.sin(P.bobPhase) * 0.011 * bobA;
    pos.y += -Math.abs(Math.cos(P.bobPhase)) * 0.012 * bobA;
    // idle breathing
    pos.y += Math.sin(t * 1.6) * 0.0012 * (1 - a * 0.8);
    pos.x += this.sway.x * (1 - a * 0.7);
    pos.y += this.sway.y * (1 - a * 0.7);
    rot.y += this.sway.x * 2 * (1 - a * 0.6);
    rot.x += this.sway.y * 2 * (1 - a * 0.6);
    // sprint pose
    const sp = this.sprintBlend = (this.sprintBlend || 0) + ((P.sprinting ? 1 : 0) - (this.sprintBlend || 0)) * Math.min(1, dt * 9);
    pos.x += sp * -0.03; pos.y += sp * -0.05; pos.z += sp * 0.03;
    rot.y += sp * 0.75; rot.x += sp * -0.25; rot.z += sp * 0.25;
    // jump/land
    pos.y += P.landKick * -0.04;
    // recoil
    pos.z += this.kick;
    pos.x += this.kickSide;
    rot.x += this.kickRot;
    // reload
    if (this.reloading) {
      const k = this.shellLoop ? 1 : Math.sin(Math.PI * Math.min(1, 1 - this.reloadT / this.reloadTotal));
      const kk = this.shellLoop ? 0.6 : k;
      rot.z += kk * 0.55; rot.x += kk * 0.25; pos.y -= kk * 0.04; pos.x -= kk * 0.02;
      if (m.gun.mag && !this.shellLoop) {
        const prog = 1 - this.reloadT / this.reloadTotal;
        const off = prog < 0.25 ? prog * 4 : prog < 0.55 ? 1 : Math.max(0, 1 - (prog - 0.55) * 3.5);
        m.gun.mag.position.copy(m.magHome).add(new THREE.Vector3(0, -0.25 * off, 0.04 * off));
      }
    } else if (m.gun.mag) m.gun.mag.position.copy(m.magHome);
    if (this.boltT > 0 && (d.pump || d.bolt)) { const k = Math.sin(Math.PI * (this.boltT / (d.bolt ? 0.95 : 0.55))); rot.z += k * 0.15; pos.y -= k * 0.015; rot.x += k * 0.06; }
    // switching
    if (this.switchT > 0) { const k = Math.min(1, this.switchT / 0.25); pos.y -= k * 0.3; rot.x -= k * 0.6; }
    // melee
    vm.knife.visible = false;
    if (this.meleeT > 0) {
      const k = Math.sin(Math.PI * (1 - this.meleeT / 0.55));
      pos.x -= k * 0.15; pos.y -= k * 0.2; rot.z -= k * 0.5;
      vm.knife.visible = true;
      vm.knife.position.set(0.15 - k * 0.25, -0.12 + k * 0.05, -0.25 - k * 0.15);
      vm.knife.rotation.set(-0.2, 0.6 - k * 1.2, -0.3);
    }
    // grenade throw
    vm.grenade.visible = false;
    if (this.throwT > 0) {
      const k = Math.sin(Math.PI * (1 - this.throwT / 0.75));
      pos.y -= k * 0.25; rot.x -= k * 0.4;
      if (this.throwT > 0.3) { vm.grenade.visible = true; vm.grenade.position.set(0.12 - k * 0.05, -0.12 + k * 0.08, -0.25 - (0.75 - this.throwT) * 0.3); }
    }
    if (this.lowered || P.inVehicle) { pos.y -= 0.4; }
    m.holder.position.copy(pos);
    m.holder.rotation.copy(rot);
    // scope overlay hides model
    const scoped = d.scope && this.ads > 0.88;
    m.holder.visible = !scoped && !P.inVehicle;
    this.scoped = scoped;
    vm.camera.aspect = cam.aspect;
    vm.camera.updateProjectionMatrix();
  }
}
