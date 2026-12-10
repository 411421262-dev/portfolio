// World layout: every named place, road and landmark of the Kavar Peninsula.
// x = east, z = south, y = up. Playable area is roughly |x|,|z| < 580.

export const WORLD_HALF = 800;       // terrain mesh half size
export const PLAY_HALF = 575;        // soft boundary for the player
export const WATER_LEVEL = 0;

export function riverX(z) {
  return 90 + 40 * Math.sin(z * 0.006) + 15 * Math.sin(z * 0.017 + 1);
}
export const RIVER_Z0 = -330;
export const RIVER_Z1 = 640;
export const LAKE = { x: riverX(RIVER_Z0), z: RIVER_Z0, r: 46 };

export const LOC = {
  fob:      { x: 400,  z: 390,  name: '前進基地「獵戶座」', sub: 'FOB ORION · 友軍控制區' },
  korsa:    { x: 230,  z: 220,  name: '科爾薩村', sub: 'KORSA · 敵軍檢查站' },
  vesta:    { x: -170, z: 170,  name: '維斯塔鎮', sub: 'VESTA · 被佔領城鎮' },
  port:     { x: -405, z: 60,   name: '薩倫港', sub: 'PORT SAREN · 瓦塔集團補給港' },
  farm:     { x: 370,  z: -130, name: '哈爾登農莊', sub: 'HALDEN FARM' },
  nara:     { x: riverX(-60), z: -60, name: '納拉橋', sub: 'NARA BRIDGE · 主要補給線' },
  sbridge:  { x: riverX(260), z: 260, name: '南橋', sub: 'SOUTH BRIDGE' },
  fort:     { x: -40,  z: -455, name: '凱索要塞', sub: 'FORT KESSEL · 瓦塔集團總部' },
  cross:    { x: -40,  z: 30,   name: '十字路口哨站', sub: 'OUTPOST · CROSSROADS' },
  radar:    { x: -300, z: -235, name: '雷達山哨站', sub: 'OUTPOST · RADAR HILL' },
  quarry:   { x: 285,  z: -335, name: '採石場哨站', sub: 'OUTPOST · QUARRY' },
  bunker:   { x: -265, z: 415,  name: '海岸碉堡哨站', sub: 'OUTPOST · COASTAL BUNKER' },
  j1:       { x: -250, z: -95,  name: '西嶺干擾塔', sub: 'JAMMER · WEST RIDGE' },
  j2:       { x: -170, z: 120,  name: '維斯塔干擾塔', sub: 'JAMMER · VESTA' },
  j3:       { x: 315,  z: 35,   name: '東丘干擾塔', sub: 'JAMMER · EAST HILLS' },
};

// Areas that get flattened (inner radius r1 is flat, blends out to r2).
export const FLATTEN = [
  { at: 'fob', r1: 55, r2: 95 },
  { at: 'korsa', r1: 55, r2: 95 },
  { at: 'vesta', r1: 105, r2: 160 },
  { at: 'farm', r1: 50, r2: 90 },
  { at: 'cross', r1: 28, r2: 55 },
  { at: 'radar', r1: 30, r2: 60 },
  { at: 'quarry', r1: 40, r2: 75 },
  { at: 'bunker', r1: 28, r2: 55 },
  { at: 'fort', r1: 66, r2: 125 },
  { at: 'j1', r1: 16, r2: 34 },
  { at: 'j3', r1: 16, r2: 34 },
];

export const HARBOR_RECT = { x0: -472, x1: -345, z0: -15, z1: 135, h: 2.4 };

export const BRIDGES = [
  { id: 'nara', z: -60, half: 30, width: 9 },
  { id: 'south', z: 260, half: 30, width: 8 },
];

const P = (k) => [LOC[k].x, LOC[k].z];
const bw = (z) => [riverX(z) - 34, z];
const be = (z) => [riverX(z) + 34, z];

// Roads: { w: width in meters, pts: [[x,z],...] }
export const ROADS = [
  { w: 8, pts: [P('fob'), [340, 340], [290, 280], P('korsa')] },
  { w: 8, pts: [P('korsa'), [185, 248], be(260), bw(260), [40, 238], [-60, 200], P('vesta'), [-280, 110], [-345, 75], P('port')] },
  { w: 6, pts: [P('korsa'), [255, 130], P('j3'), [350, -40], P('farm')] },
  { w: 8, pts: [P('vesta'), [-110, 100], P('cross'), [10, -40], bw(-60), be(-60), [160, -82], [260, -112], P('farm')] },
  { w: 7, pts: [P('cross'), [-60, -80], [-55, -190], [-110, -262], [-15, -300], [-95, -350], [-40, -398]] },
  { w: 6, pts: [P('cross'), [-140, -60], P('j1'), [-280, -170], P('radar')] },
  { w: 6, pts: [P('vesta'), [-215, 300], P('bunker')] },
  { w: 6, pts: [P('farm'), [330, -230], P('quarry')] },
  { w: 6, pts: [P('port'), [-340, -40], P('j1')] },
];

// Named areas for the location banner (radius in meters).
export const AREAS = [
  ['fob', 70], ['korsa', 75], ['vesta', 120], ['port', 90], ['farm', 65], ['nara', 45],
  ['fort', 95], ['cross', 40], ['radar', 45], ['quarry', 55], ['bunker', 45], ['sbridge', 40],
];

export function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = ax + dx * t - px, cz = az + dz * t - pz;
  return Math.sqrt(cx * cx + cz * cz);
}

export function distToRoads(x, z) {
  let best = 1e9, w = 0;
  for (const r of ROADS) {
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1];
      const d = distToSegment(x, z, a[0], a[1], b[0], b[1]) - r.w * 0.5;
      if (d < best) { best = d; w = r.w; }
    }
  }
  return best;
}
