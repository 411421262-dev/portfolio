// Car roster (physics specs) and procedural car model builder.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeNumberTexture } from './textures.js';

export const CLASS_COLORS = { D: '#3fc1e8', C: '#f5c518', B: '#ff8c1a', A: '#ff3b3b', S1: '#a35cff', S2: '#2f6bff', X: '#22d36b' };

// Side profiles: x runs rear(-) to front(+) centred between the axles, y is height above ground at rest.
// cabin = [rear base, roof rear, roof front, front base].
export const BODIES = {
  coupe: {
    L: 4.3, W: 1.8, wb: 2.57, wheelR: 0.33, tireW: 0.235, clear: 0.14, cabinW: 0.8,
    top: [[-2.12, 0.30], [-2.16, 0.52], [-2.10, 0.74], [-1.88, 0.82], [-1.20, 0.86], [0.90, 0.82], [1.45, 0.75], [1.95, 0.65], [2.13, 0.55], [2.16, 0.40], [2.10, 0.24]],
    cabin: [[-1.35, 0.82], [-0.55, 1.24], [0.25, 1.28], [1.00, 0.80]],
    head: { x: 2.0, y: 0.6, z: 0.6, w: 0.38, h: 0.1 }, tail: { x: -2.11, y: 0.68, z: 0.6, w: 0.36, h: 0.09 },
    extras: ['ducktail', 'diffuser'], exhaust: 2,
  },
  hatch: {
    L: 4.05, W: 1.78, wb: 2.55, wheelR: 0.31, tireW: 0.21, clear: 0.15, cabinW: 0.86,
    top: [[-1.98, 0.32], [-2.03, 0.62], [-2.00, 0.96], [0.85, 0.93], [1.40, 0.84], [1.85, 0.74], [2.01, 0.62], [2.03, 0.42], [1.97, 0.27]],
    cabin: [[-1.98, 0.93], [-1.84, 1.43], [0.05, 1.48], [0.95, 0.90]],
    head: { x: 1.92, y: 0.66, z: 0.57, w: 0.4, h: 0.12 }, tail: { x: -2.02, y: 0.86, z: 0.66, w: 0.24, h: 0.22 },
    extras: ['roofspoiler'], exhaust: 1,
  },
  sedan: {
    L: 4.7, W: 1.82, wb: 2.8, wheelR: 0.32, tireW: 0.22, clear: 0.15, cabinW: 0.84,
    top: [[-2.30, 0.32], [-2.35, 0.62], [-2.28, 0.88], [-1.30, 0.93], [0.85, 0.91], [1.60, 0.83], [2.25, 0.72], [2.35, 0.52], [2.30, 0.30]],
    cabin: [[-1.50, 0.91], [-0.85, 1.40], [0.35, 1.43], [1.05, 0.88]],
    head: { x: 2.24, y: 0.7, z: 0.62, w: 0.42, h: 0.12 }, tail: { x: -2.31, y: 0.8, z: 0.6, w: 0.42, h: 0.12 },
    extras: [], exhaust: 1,
  },
  muscle: {
    L: 4.95, W: 1.92, wb: 2.95, wheelR: 0.35, tireW: 0.27, clear: 0.14, cabinW: 0.82,
    top: [[-2.45, 0.30], [-2.50, 0.60], [-2.42, 0.86], [-1.60, 0.92], [-1.05, 0.95], [0.75, 0.92], [1.90, 0.88], [2.42, 0.80], [2.50, 0.55], [2.44, 0.28]],
    cabin: [[-1.30, 0.93], [-0.50, 1.30], [0.35, 1.33], [1.00, 0.90]],
    head: { x: 2.43, y: 0.68, z: 0.66, w: 0.3, h: 0.16 }, tail: { x: -2.47, y: 0.76, z: 0.48, w: 0.72, h: 0.1 },
    extras: ['scoop', 'stripes', 'ducktail'], exhaust: 2,
  },
  rally: {
    L: 4.2, W: 1.86, wb: 2.6, wheelR: 0.33, tireW: 0.235, clear: 0.24, cabinW: 0.84,
    top: [[-2.05, 0.44], [-2.10, 0.72], [-2.03, 1.00], [-1.75, 1.04], [0.80, 1.00], [1.40, 0.92], [1.95, 0.82], [2.10, 0.64], [2.08, 0.42]],
    cabin: [[-1.88, 1.00], [-1.58, 1.48], [0.12, 1.52], [0.98, 0.97]],
    head: { x: 2.0, y: 0.8, z: 0.6, w: 0.38, h: 0.12 }, tail: { x: -2.08, y: 0.92, z: 0.66, w: 0.22, h: 0.18 },
    extras: ['wing', 'scoop', 'number', 'mudflaps', 'lightpod'], exhaust: 1,
  },
  truck: {
    L: 5.2, W: 2.0, wb: 3.2, wheelR: 0.44, tireW: 0.3, clear: 0.34, cabinW: 0.88,
    top: [[-2.55, 0.58], [-2.62, 1.05], [-2.55, 1.32], [-0.62, 1.32], [1.0, 1.30], [1.9, 1.24], [2.5, 1.16], [2.62, 0.95], [2.56, 0.56]],
    cabin: [[-0.72, 1.28], [-0.62, 1.96], [0.58, 1.98], [1.22, 1.26]],
    head: { x: 2.55, y: 1.02, z: 0.66, w: 0.36, h: 0.16 }, tail: { x: -2.6, y: 1.1, z: 0.86, w: 0.12, h: 0.32 },
    extras: ['bed', 'bullbar', 'rack'], exhaust: 1,
  },
  gt3: {
    L: 4.55, W: 1.98, wb: 2.46, wheelR: 0.34, tireW: 0.29, clear: 0.1, cabinW: 0.72,
    top: [[-2.25, 0.24], [-2.30, 0.50], [-2.22, 0.78], [-1.70, 0.86], [-1.0, 0.90], [0.72, 0.78], [1.40, 0.66], [2.05, 0.50], [2.28, 0.36], [2.25, 0.18]],
    cabin: [[-1.25, 0.89], [-0.40, 1.22], [0.25, 1.24], [0.86, 0.77]],
    head: { x: 2.0, y: 0.52, z: 0.66, w: 0.36, h: 0.08 }, tail: { x: -2.27, y: 0.66, z: 0.55, w: 0.5, h: 0.07 },
    extras: ['bigwing', 'diffuser', 'number', 'splitter'], exhaust: 2,
  },
  gt: {
    L: 4.7, W: 1.97, wb: 2.72, wheelR: 0.35, tireW: 0.28, clear: 0.12, cabinW: 0.76,
    top: [[-2.30, 0.28], [-2.35, 0.55], [-2.28, 0.82], [-1.60, 0.88], [-0.95, 0.90], [0.55, 0.86], [1.60, 0.78], [2.25, 0.62], [2.36, 0.42], [2.30, 0.22]],
    cabin: [[-1.40, 0.88], [-0.58, 1.24], [0.10, 1.26], [0.72, 0.85]],
    head: { x: 2.18, y: 0.65, z: 0.68, w: 0.38, h: 0.09 }, tail: { x: -2.32, y: 0.72, z: 0.66, w: 0.3, h: 0.09 },
    extras: ['diffuser', 'ducktail'], exhaust: 4,
  },
  hyper: {
    L: 4.75, W: 2.02, wb: 2.75, wheelR: 0.35, tireW: 0.3, clear: 0.1, cabinW: 0.7,
    top: [[-2.35, 0.26], [-2.40, 0.60], [-2.30, 0.88], [-1.80, 0.92], [-0.90, 0.95], [0.40, 0.78], [1.30, 0.62], [2.20, 0.44], [2.38, 0.30], [2.33, 0.16]],
    cabin: [[-1.15, 0.93], [-0.38, 1.14], [0.30, 1.15], [1.18, 0.66]],
    head: { x: 2.17, y: 0.42, z: 0.7, w: 0.42, h: 0.08 }, tail: { x: -2.37, y: 0.8, z: 0, w: 1.7, h: 0.05 },
    extras: ['diffuser', 'fin', 'splitter'], exhaust: 0,
  },
};

const base = { idle: 900, ev: false, curve: 1.0, shiftTime: 0.2, zeta: 0.42, tire: 'road', frontSplit: 0.5 };
export const CARS = [
  {
    ...base, id: 'kaze', name: 'Kaze Z86', cls: 'C', pi: 590, price: 32000, body: 'coupe', color: '#e8eef4',
    desc: '輕量後驅跑車，好甩尾、好上手。', mass: 1250, torque: 330, redline: 7800, curve: 1.1,
    gears: [3.6, 2.3, 1.7, 1.3, 1.05, 0.86], final: 3.9, drive: 'RWD', weightFront: 0.53, grip: 1.02,
    CdA: 0.64, down: 0.25, brake: 12500, steer: 0.62, rest: 0.22, sag: 0.07, antiRoll: 15000,
  },
  {
    ...base, id: 'vesper', name: 'Vesper Hatch 1.6T', cls: 'D', pi: 480, price: 18000, body: 'hatch', color: '#ffcc1f',
    desc: '前驅渦輪小鋼炮，穩定靈活。', mass: 1180, torque: 250, redline: 6800, curve: 0.7,
    gears: [3.5, 2.1, 1.5, 1.15, 0.92, 0.78], final: 4.2, drive: 'FWD', weightFront: 0.62, grip: 1.0,
    CdA: 0.68, down: 0.15, brake: 11000, steer: 0.6, rest: 0.22, sag: 0.075, antiRoll: 14000,
  },
  {
    ...base, id: 'titan', name: 'Titan Charger 6.4', cls: 'B', pi: 680, price: 55000, body: 'muscle', color: '#c81d25',
    desc: '大排氣量 V8 美式肌肉車，直線霸王。', mass: 1720, torque: 680, redline: 6400, curve: 1.0,
    gears: [3.0, 1.95, 1.4, 1.1, 0.88, 0.7], final: 3.4, drive: 'RWD', weightFront: 0.55, grip: 1.0,
    CdA: 0.78, down: 0.2, brake: 15000, steer: 0.58, rest: 0.25, sag: 0.08, antiRoll: 17000,
  },
  {
    ...base, id: 'atlas', name: 'Atlas Trail 4x4', cls: 'B', pi: 650, price: 70000, body: 'truck', color: '#3f6b3a',
    desc: '高底盤四驅越野皮卡，泥地沙灘無所畏懼。', mass: 2150, torque: 700, redline: 5800, curve: 0.6,
    gears: [3.8, 2.4, 1.6, 1.2, 0.95], final: 4.1, drive: 'AWD', frontSplit: 0.5, weightFront: 0.56, grip: 0.96, tire: 'offroad',
    CdA: 1.2, down: 0, brake: 17000, steer: 0.56, rest: 0.36, sag: 0.11, antiRoll: 22000, zeta: 0.38,
  },
  {
    ...base, id: 'ridge', name: 'Ridge RX Rally', cls: 'A', pi: 740, price: 85000, body: 'rally', color: '#1e5bd8',
    desc: '四驅拉力賽車，柏油泥地兩相宜。', mass: 1320, torque: 460, redline: 7400, curve: 0.6,
    gears: [3.3, 2.2, 1.65, 1.3, 1.05, 0.88], final: 4.0, drive: 'AWD', frontSplit: 0.45, weightFront: 0.58, grip: 1.03, tire: 'rally',
    CdA: 0.72, down: 0.4, brake: 13500, steer: 0.66, rest: 0.3, sag: 0.09, antiRoll: 13000,
  },
  {
    ...base, id: 'falco', name: 'Falco GT3 RS', cls: 'S1', pi: 860, price: 240000, body: 'gt3', color: '#ff7a00',
    desc: '賽道血統，強大下壓力，彎道之王。', mass: 1360, torque: 560, redline: 9000, curve: 1.15,
    gears: [3.2, 2.3, 1.75, 1.4, 1.15, 0.97], final: 3.6, drive: 'RWD', weightFront: 0.42, grip: 1.15,
    CdA: 0.74, down: 1.6, brake: 17000, steer: 0.6, rest: 0.18, sag: 0.055, antiRoll: 26000, shiftTime: 0.12,
  },
  {
    ...base, id: 'strada', name: 'Strada V12 GTS', cls: 'S1', pi: 880, price: 320000, body: 'gt', color: '#111418',
    desc: '前置 V12 豪華超跑，極速驚人。', mass: 1620, torque: 740, redline: 8700, curve: 1.1,
    gears: [3.1, 2.2, 1.65, 1.3, 1.05, 0.88, 0.74], final: 3.4, drive: 'RWD', weightFront: 0.5, grip: 1.08,
    CdA: 0.72, down: 0.6, brake: 17500, steer: 0.58, rest: 0.2, sag: 0.065, antiRoll: 22000, shiftTime: 0.14,
  },
  {
    ...base, id: 'lumina', name: 'Lumina Volt EV', cls: 'S2', pi: 960, price: 900000, body: 'hyper', color: '#e6f1ff',
    desc: '1340 匹電動超跑，瞬間扭力，四驅暴力。', mass: 1950, torque: 1100, evPower: 1000000, ev: true, redline: 22000, idle: 0,
    gears: [1], final: 7.0, drive: 'AWD', frontSplit: 0.45, weightFront: 0.48, grip: 1.2,
    CdA: 0.7, down: 1.4, brake: 21000, steer: 0.6, rest: 0.17, sag: 0.055, antiRoll: 26000,
  },
];

export const TRAFFIC_BODIES = ['sedan', 'sedan', 'hatch', 'coupe', 'truck', 'sedan', 'muscle'];

export function carById(id) { return CARS.find((c) => c.id === id) || CARS[0]; }

export function carDims(spec) {
  const b = BODIES[spec.body];
  const a = b.wb * (1 - spec.weightFront);
  const rearDist = b.wb * spec.weightFront;
  const xcg = b.wb / 2 - a;
  const k = (spec.mass * 9.81) / 4 / spec.sag;
  const cgH = b.wheelR + spec.rest - spec.sag;
  const track = b.W - b.tireW - 0.04;
  return { ...b, a, rearDist, xcg, k, cgH, track };
}

export function torqueFactor(spec, rpm) {
  if (spec.ev) return Math.min(1, spec.evPower / Math.max(1, spec.torque * rpm * 0.10472));
  const x = rpm / spec.redline;
  return Math.max(0.2, 1 - spec.curve * (x - 0.6) * (x - 0.6));
}

// Display stats in 0-10 range plus estimated horsepower.
export function carStats(spec) {
  let peak = 0;
  for (let r = 1000; r <= spec.redline; r += 100) peak = Math.max(peak, spec.torque * torqueFactor(spec, r) * r * 0.10472);
  if (spec.ev) peak = spec.evPower;
  const hp = Math.round(peak / 745.7);
  const vTop = Math.cbrt(peak / (0.6 * spec.CdA)) * 3.6;
  const pw = peak / spec.mass;
  return {
    hp,
    top: Math.round(Math.min(vTop, 420)),
    speed: Math.min(10, vTop / 42),
    accel: Math.min(10, pw / 55),
    handling: Math.min(10, (spec.grip - 0.8) * 22 + spec.down * 1.6),
    braking: Math.min(10, (spec.brake / spec.mass) * 0.9),
    launch: Math.min(10, (spec.drive === 'AWD' ? 3 : 0) + pw / 90 + (spec.ev ? 2 : 0)),
    offroad: Math.min(10, spec.rest * 18 + (spec.tire === 'offroad' ? 3.5 : spec.tire === 'rally' ? 2.5 : 0) + (spec.drive === 'AWD' ? 1 : 0)),
  };
}

// ---------------- Model builder ----------------

const shared = {};
function sharedMats() {
  if (shared.glass) return shared;
  shared.glass = new THREE.MeshStandardMaterial({ color: 0x0c1218, roughness: 0.06, metalness: 0.7, envMapIntensity: 1.4 });
  shared.dark = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.6, metalness: 0.2 });
  shared.chrome = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.18, metalness: 1.0 });
  shared.rubber = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.92, side: THREE.DoubleSide });
  shared.rim = new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.35, metalness: 0.8 });
  shared.head = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d8, emissiveIntensity: 0.5, roughness: 0.2 });
  shared.tail = new THREE.MeshStandardMaterial({ color: 0x5a0000, emissive: 0xff1a1a, emissiveIntensity: 0.6, roughness: 0.3 });
  shared.white = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.5 });
  shared.caliper = new THREE.MeshStandardMaterial({ color: 0xd11f1f, roughness: 0.4, metalness: 0.3 });
  shared.disc = new THREE.MeshStandardMaterial({ color: 0x777b80, roughness: 0.35, metalness: 0.9 });
  return shared;
}
export function sharedCarMaterials() { return sharedMats(); }

function profileShape(b) {
  const s = new THREE.Shape();
  const t = b.top;
  s.moveTo(t[0][0], t[0][1]);
  for (let i = 1; i < t.length; i++) s.lineTo(t[i][0], t[i][1]);
  const fx = b.wb / 2, rx = -b.wb / 2, ar = b.wheelR + 0.1, wy = b.wheelR;
  s.lineTo(fx + ar, b.clear);
  s.lineTo(fx + ar, wy);
  s.absarc(fx, wy, ar, 0, Math.PI, false);
  s.lineTo(fx - ar, b.clear);
  s.lineTo(rx + ar, b.clear);
  s.lineTo(rx + ar, wy);
  s.absarc(rx, wy, ar, 0, Math.PI, false);
  s.lineTo(rx - ar, b.clear);
  s.closePath();
  return s;
}

function topY(b, x) {
  const t = b.top;
  let best = 0;
  for (let i = 0; i < t.length - 1; i++) {
    const [x0, y0] = t[i], [x1, y1] = t[i + 1];
    if ((x >= x0 && x <= x1) || (x >= x1 && x <= x0)) {
      const k = x1 === x0 ? 0 : (x - x0) / (x1 - x0);
      best = Math.max(best, y0 + (y1 - y0) * k);
    }
  }
  return best;
}

// Outermost x of the side profile at height y (front: max x, rear: min x).
function contourX(b, y, front) {
  const t = b.top;
  let best = front ? -Infinity : Infinity;
  for (let i = 0; i < t.length - 1; i++) {
    const [x0, y0] = t[i], [x1, y1] = t[i + 1];
    if ((y >= y0 && y <= y1) || (y >= y1 && y <= y0)) {
      const k = y1 === y0 ? 0.5 : (y - y0) / (y1 - y0);
      const x = x0 + (x1 - x0) * k;
      best = front ? Math.max(best, x) : Math.min(best, x);
    }
  }
  if (!isFinite(best)) best = front ? Math.max(...t.map((p) => p[0])) : Math.min(...t.map((p) => p[0]));
  return best;
}

function extrude(shape, width, bevel = 0.06) {
  const depth = Math.max(0.05, width - bevel * 2);
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.7, bevelSegments: 3, curveSegments: 10 });
  g.translate(0, 0, -depth / 2);
  return g;
}

// Box in shape space (x along car, y up, z lateral) for body-attached parts.
function sbox(w, h, d, x, y, z, rotZ = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotZ) g.rotateZ(rotZ);
  g.translate(x, y, z);
  return g;
}

function polyPrism(points, width) {
  const s = new THREE.Shape();
  s.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) s.lineTo(points[i][0], points[i][1]);
  s.closePath();
  return extrude(s, width, 0.035);
}

// Convert shape-space geometry (front at +x) to car local space (front at -z, origin at CG).
function toLocal(g, d) {
  g.rotateY(Math.PI / 2);
  g.translate(0, -d.cgH, d.xcg);
  return g;
}

function wheelGeometry(R, tw) {
  const ri = R * 0.68, w = tw / 2;
  const pts = [
    new THREE.Vector2(ri, -w), new THREE.Vector2(R - 0.045, -w), new THREE.Vector2(R - 0.005, -w + 0.04),
    new THREE.Vector2(R, 0), new THREE.Vector2(R - 0.005, w - 0.04), new THREE.Vector2(R - 0.045, w), new THREE.Vector2(ri, w),
  ];
  const tire = new THREE.LatheGeometry(pts, 26);
  tire.rotateZ(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(ri, ri, tw * 0.86, 22);
  rim.rotateZ(Math.PI / 2);
  const spokes = [];
  for (let k = 0; k < 5; k++) {
    const sp = new THREE.BoxGeometry(0.03, ri * 1.7, 0.07);
    sp.rotateX((k / 5) * Math.PI * 2);
    sp.translate(tw * 0.43 + 0.012, 0, 0);
    spokes.push(sp.toNonIndexed());
  }
  const hub = new THREE.CylinderGeometry(ri * 0.22, ri * 0.22, 0.04, 12).rotateZ(Math.PI / 2).translate(tw * 0.43 + 0.02, 0, 0);
  spokes.push(hub.toNonIndexed());
  const spokeGeo = mergeGeometries(spokes);
  return { tire, rim, spokes: spokeGeo, ri };
}

function stripUv(g) {
  const n = g.index ? g.toNonIndexed() : g;
  if (n.attributes.uv) n.deleteAttribute('uv');
  return n;
}

/**
 * Build a car model. Options: lowDetail merges the wheels statically (for traffic/AI at range),
 * paint material can be shared by passing paintMat.
 */
export function buildCarModel(spec, color, opts = {}) {
  const d = carDims(spec);
  const b = d;
  const M = sharedMats();
  const paint = opts.paintMat || (opts.lowDetail
    ? new THREE.MeshStandardMaterial({ color, metalness: 0.45, roughness: 0.32 })
    : new THREE.MeshPhysicalMaterial({ color, metalness: 0.5, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.07 }));
  const tailMat = opts.lowDetail ? M.tail : M.tail.clone();
  const headMat = opts.lowDetail ? M.head : M.head.clone();
  const parts = { paint: [], glass: [], dark: [], chrome: [], head: [], tail: [], white: [], rubber: [], rim: [] };
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  parts.paint.push(extrude(profileShape(b), b.W, 0.08));
  const cab = b.cabin;
  parts.glass.push(polyPrism(cab, b.W * b.cabinW));
  const lerp2 = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  const rf = lerp2(cab[2], cab[3], 0.1), rr = lerp2(cab[1], cab[0], 0.1);
  parts.paint.push(polyPrism([[cab[1][0] - 0.02, cab[1][1] + 0.025], [cab[2][0] + 0.02, cab[2][1] + 0.025], rf, rr], b.W * b.cabinW + 0.05));
  // pillars between windows (B-pillar)
  const bx = (cab[1][0] + cab[2][0]) / 2 - 0.05;
  parts.paint.push(sbox(0.1, cab[2][1] - cab[3][1] - 0.02, b.W * b.cabinW + 0.06, bx, (cab[2][1] + cab[3][1]) / 2, 0, (cab[0][0] < -1.8 ? 0 : 0.12)));

  const hw = b.W / 2;
  // lights
  // Lights and plates sit on the (bevelled) body surface.
  const H = b.head, T = b.tail, skin = 0.08 * 0.7;
  const hx = contourX(b, H.y, true) + skin - 0.03, tx = contourX(b, T.y, false) - skin + 0.03;
  for (const s of [-1, 1]) parts.head.push(sbox(0.1, H.h, H.w, hx, H.y, s * H.z));
  if (T.z === 0) parts.tail.push(sbox(0.08, T.h * 1.4, T.w, tx, T.y, 0));
  else for (const s of [-1, 1]) parts.tail.push(sbox(0.08, T.h * 1.4, T.w * 1.15, tx, T.y, s * T.z));
  const frontX = Math.max(...b.top.map((p) => p[0]));
  const rearX = Math.min(...b.top.map((p) => p[0]));
  const fy = b.clear + 0.22, ry = b.clear + 0.34;
  parts.dark.push(sbox(0.1, 0.16, b.W * 0.5, contourX(b, fy, true) + skin - 0.04, fy, 0));
  if (!['gt3', 'rally', 'hyper'].includes(spec.body)) {
    parts.white.push(sbox(0.04, 0.11, 0.5, contourX(b, fy, true) + skin + 0.01, fy, 0));
    parts.white.push(sbox(0.04, 0.11, 0.5, contourX(b, ry, false) - skin - 0.01, ry, 0));
  }
  // mirrors
  for (const s of [-1, 1]) parts.paint.push(sbox(0.16, 0.1, 0.16, cab[3][0] - 0.12, cab[3][1] + 0.12, s * (b.W * b.cabinW / 2 + 0.1)));
  // exhausts
  for (let k = 0; k < b.exhaust; k++) {
    const z = b.exhaust === 1 ? -hw * 0.55 : (k % 2 ? 1 : -1) * hw * (b.exhaust === 4 ? (k < 2 ? 0.45 : 0.62) : 0.55);
    parts.chrome.push(new THREE.CylinderGeometry(0.045, 0.05, 0.25, 10).rotateZ(Math.PI / 2).translate(rearX + 0.02, b.clear + 0.1, z));
  }
  const ex = new Set(b.extras);
  const deckX = b.top[3][0];
  if (ex.has('ducktail')) parts.paint.push(sbox(0.22, 0.05, b.W * 0.82, deckX + 0.08, topY(b, deckX + 0.08) + 0.03, 0, -0.25));
  if (ex.has('diffuser')) parts.dark.push(sbox(0.35, 0.12, b.W * 0.7, rearX + 0.15, b.clear + 0.06, 0));
  if (ex.has('splitter')) parts.dark.push(sbox(0.3, 0.03, b.W * 0.9, frontX - 0.1, b.clear + 0.02, 0));
  if (ex.has('scoop')) parts.dark.push(sbox(0.5, 0.09, 0.42, 1.25, topY(b, 1.25) + 0.03, 0, -0.06));
  if (ex.has('roofspoiler')) parts.paint.push(sbox(0.3, 0.05, b.W * b.cabinW, cab[1][0] - 0.12, cab[1][1] + 0.01, 0, -0.18));
  if (ex.has('wing')) {
    const wx = cab[1][0] - 0.05, wy = cab[1][1] + 0.08;
    parts.paint.push(sbox(0.42, 0.04, b.W * 0.92, wx - 0.1, wy, 0, -0.1));
    for (const s of [-1, 1]) parts.dark.push(sbox(0.3, 0.16, 0.03, wx - 0.1, wy - 0.05, s * b.W * 0.46));
  }
  if (ex.has('bigwing')) {
    const wx = rearX + 0.22, wy = 1.2;
    parts.dark.push(sbox(0.42, 0.04, b.W * 0.95, wx, wy, 0, -0.12));
    for (const s of [-1, 1]) {
      parts.dark.push(sbox(0.45, 0.24, 0.025, wx, wy - 0.02, s * b.W * 0.475));
      parts.dark.push(sbox(0.08, wy - topY(b, wx), 0.04, wx + 0.05, (wy + topY(b, wx)) / 2, s * 0.35));
    }
  }
  if (ex.has('fin')) parts.paint.push(polyPrism([[-0.9, 0.95], [-2.25, 0.86], [-2.2, 1.05]], 0.04));
  if (ex.has('mudflaps')) for (const s of [-1, 1]) for (const ax of [b.wb / 2, -b.wb / 2]) parts.dark.push(sbox(0.02, 0.28, b.tireW + 0.04, ax - b.wheelR - 0.14, b.clear + 0.05, s * (b.track / 2)));
  if (ex.has('lightpod')) for (let k = 0; k < 4; k++) parts.head.push(new THREE.CylinderGeometry(0.085, 0.085, 0.06, 14).rotateZ(Math.PI / 2).translate(frontX - 0.12, b.head.y + 0.06, (k - 1.5) * 0.24));
  if (ex.has('bed')) parts.dark.push(sbox(1.75, 0.04, b.W - 0.28, -1.6, 1.33, 0));
  if (ex.has('bullbar')) {
    parts.dark.push(sbox(0.08, 0.08, b.W * 0.8, frontX + 0.12, 0.95, 0));
    parts.dark.push(sbox(0.08, 0.08, b.W * 0.8, frontX + 0.12, 0.62, 0));
    for (const s of [-1, 1]) parts.dark.push(sbox(0.08, 0.55, 0.08, frontX + 0.12, 0.78, s * 0.45));
  }
  if (ex.has('rack')) {
    for (const s of [-1, 1]) parts.dark.push(sbox(1.0, 0.05, 0.05, (cab[1][0] + cab[2][0]) / 2, cab[2][1] + 0.08, s * 0.7));
    parts.head.push(sbox(0.08, 0.1, 1.1, cab[2][0] - 0.05, cab[2][1] + 0.12, 0));
  }
  if (ex.has('stripes')) {
    const pts = b.top.filter((p) => p[1] > 0.7);
    const deck = pts.filter((p) => p[0] < cab[0][0]);
    const stripePts = [...deck, [cab[0][0], topY(b, cab[0][0])], cab[1], cab[2], [cab[3][0], topY(b, cab[3][0])], ...pts.filter((p) => p[0] > cab[3][0])];
    const iA = deck.length;
    for (let i = 0; i < stripePts.length - 1; i++) {
      const [x0, y0] = stripePts[i], [x1, y1] = stripePts[i + 1];
      if (x1 <= x0 || i === iA || i === iA + 2) continue;
      const len = Math.hypot(x1 - x0, y1 - y0), ang = Math.atan2(y1 - y0, x1 - x0);
      for (const s of [-1, 1]) parts.white.push(sbox(len, 0.012, 0.16, (x0 + x1) / 2, (y0 + y1) / 2 + 0.035, s * 0.16, ang));
    }
  }

  // Wheels: either static (merged) or animated groups.
  const wg = wheelGeometry(b.wheelR, b.tireW);
  const wheelDefs = [
    { front: true, left: true, x: -b.track / 2, z: -d.a },
    { front: true, left: false, x: b.track / 2, z: -d.a },
    { front: false, left: true, x: -b.track / 2, z: d.rearDist },
    { front: false, left: false, x: b.track / 2, z: d.rearDist },
  ];
  const wheels = [];
  const localParts = { rubber: [], rim: [], chrome: [] };
  const restY = -d.cgH + b.wheelR;
  for (const w of wheelDefs) {
    if (opts.lowDetail) {
      const tf = (g) => g.clone().rotateY(w.left ? Math.PI : 0).translate(w.x, restY, w.z);
      localParts.rubber.push(stripUv(tf(wg.tire)));
      localParts.rim.push(stripUv(tf(wg.rim)));
      localParts.chrome.push(stripUv(tf(wg.spokes)));
      continue;
    }
    const pivot = new THREE.Group();
    pivot.position.set(w.x, restY, w.z);
    const spin = new THREE.Group();
    if (w.left) spin.scale.x = -1;
    const tire = new THREE.Mesh(wg.tire, M.rubber);
    const rim = new THREE.Mesh(wg.rim, M.rim);
    const sp = new THREE.Mesh(wg.spokes, M.chrome);
    tire.castShadow = true;
    spin.add(tire, rim, sp);
    pivot.add(spin);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(wg.ri * 0.8, wg.ri * 0.8, 0.03, 18).rotateZ(Math.PI / 2), M.disc);
    disc.position.x = (w.left ? -1 : 1) * b.tireW * 0.18;
    spin.add(disc);
    const cal = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.12), M.caliper);
    cal.position.set((w.left ? -1 : 1) * b.tireW * 0.22, wg.ri * 0.45, (w.front ? 1 : -1) * wg.ri * 0.3);
    pivot.add(cal);
    root.add(pivot);
    wheels.push({ ...w, pivot, spin });
  }

  const matFor = { paint, glass: M.glass, dark: M.dark, chrome: M.chrome, head: headMat, tail: tailMat, white: M.white, rubber: M.rubber, rim: M.rim };
  for (const [key, list] of Object.entries(parts)) {
    const all = list.map((g) => toLocal(stripUv(g), d)).concat(localParts[key] || []);
    if (!all.length) continue;
    const geo = mergeGeometries(all);
    const mesh = new THREE.Mesh(geo, matFor[key]);
    mesh.castShadow = key !== 'glass' && key !== 'head' && key !== 'tail';
    mesh.receiveShadow = key === 'paint';
    body.add(mesh);
  }

  if (ex.has('number') && !opts.lowDetail) {
    const num = String(opts.number ?? (7 + (spec.id.length * 3) % 80));
    const decal = new THREE.MeshStandardMaterial({ map: makeNumberTexture(num), transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), decal);
      p.position.set(s * (hw + 0.052), 0.62 - d.cgH, -(0.05 - d.xcg));
      p.rotation.y = s * Math.PI / 2;
      body.add(p);
    }
  }

  return { root, body, wheels, paint, tailMat, headMat, dims: d };
}
