// Festival events: circuit/sprint/street/dirt/drag races, speed traps, drift zones, jump ramps and XP boards.
import * as THREE from 'three';
import { Route } from './route.js';
import { Racer } from './traffic.js';
import { CARS, carStats } from './cars.js';
import { mulberry32, clamp, lerp } from './noise.js';
import { makeBeamTexture, makeChevronTexture, makeCheckerTexture, makeBannerTexture, makeGlowTexture } from './textures.js';
import { FESTIVAL, CITY, inCity } from './terrain.js';
import { CITY_XS, CITY_ZS, AIRSTRIP, SURF } from './roads.js';

export const EVENT_TYPES = {
  circuit: { label: '公路賽', color: '#ff2d7a', icon: '🏁' },
  sprint: { label: '衝刺賽', color: '#ff5fa2', icon: '➤' },
  street: { label: '街頭賽', color: '#a35cff', icon: '★' },
  dirt: { label: '越野賽', color: '#ff8c1a', icon: '◆' },
  drag: { label: '直線加速', color: '#2ec4ff', icon: '⇉' },
};

const DRIVER_NAMES = ['小林 Haru', 'Mia 賽車手', '老王 Turbo', 'Leo_GT', '阿德 Drift', 'Nova', 'Ken 極速', 'Sora', 'Rex 越野', 'Yuna'];
const AI_COLORS = ['#ff3b3b', '#2f6bff', '#22d36b', '#ffcc1f', '#a35cff', '#ff7a00', '#f2f2f2', '#111418', '#00c2d1'];
const _p = {}, _q = {};
const _v = new THREE.Vector3();

export function fmtTime(t) {
  if (!isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(3)}`;
}

export class Events {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.net = game.net;
    this.ground = game.ground;
    this.terrain = game.terrain;
    this.races = [];
    this.traps = [];
    this.drifts = [];
    this.ramps = [];
    this.boardSpots = [];
    this.race = null;
    this.zone = null;
    this.jump = null;
    this.nearEvent = null;
  }

  // ---------- Layout (before scenery so trees avoid these spots) ----------
  plan() {
    const rand = mulberry32(2024);
    const T = this.terrain, exclusions = [];
    // Jump ramps on open, flat-ish ground away from roads
    for (let tries = 0; tries < 4000 && this.ramps.length < 5; tries++) {
      const x = (rand() - 0.5) * 2800, z = (rand() - 0.5) * 2800;
      const ang = rand() * Math.PI * 2;
      const fx = Math.sin(ang), fz = Math.cos(ang);
      let ok = true, hmin = Infinity, hmax = -Infinity;
      for (let d = -30; d <= 150 && ok; d += 10) {
        const px = x + fx * d, pz = z + fz * d;
        const h = T.heightAt(px, pz);
        if (h < 4 || h > 90 || T.edgeDistanceAt(px, pz) < 22 || inCity(px, pz, 60) || Math.hypot(px - FESTIVAL.x, pz - FESTIVAL.z) < FESTIVAL.r + 30) ok = false;
        hmin = Math.min(hmin, h); hmax = Math.max(hmax, h);
      }
      if (!ok || hmax - hmin > 7) continue;
      if (this.ramps.some((r) => Math.hypot(r.x - x, r.z - z) < 400)) continue;
      const baseH = T.heightAt(x, z) - 0.15;
      this.ramps.push({ x, z, angle: ang, len: 16, w: 9, height: 3.4, baseH, id: 'ramp' + this.ramps.length, name: `飛躍點 ${this.ramps.length + 1}`, stars: [40, 70, 100] });
      exclusions.push({ type: 'capsule', x, z, fx, fz, len: 170, back: 40, w: 36 });
    }
    // XP boards
    for (let tries = 0; tries < 8000 && this.boardSpots.length < 30; tries++) {
      const x = (rand() - 0.5) * 3000, z = (rand() - 0.5) * 3000;
      const h = T.heightAt(x, z);
      if (h < 3 || h > 260) continue;
      const e = T.edgeDistanceAt(x, z);
      if (e < 8 || e > 160 || inCity(x, z, 20) || T.slopeAt(x, z) > 0.35) continue;
      if (this.boardSpots.some((b) => Math.hypot(b.x - x, b.z - z) < 200)) continue;
      this.boardSpots.push({ x, z, ry: rand() * Math.PI * 2, id: this.boardSpots.length });
      exclusions.push({ type: 'circle', x, z, r: 9 });
    }
    // Speed traps on straight stretches
    const trapDefs = [
      ['海岸環線', 0.08], ['海岸環線', 0.55], ['中央公路', 0.3], ['西岸公路', 0.35], ['東港公路', 0.5], ['機場跑道', 0.85], ['中央公路', 0.78],
    ];
    const names = ['日落海岸', '燈塔直線', '中央大道', '麥田公路', '港口快線', '機場跑道', '南方直線'];
    trapDefs.forEach(([rn, frac], k) => {
      const road = this.net.byName(rn);
      if (!road) return;
      let best = null, bestK = Infinity;
      const c = Math.round(frac * road.count), span = Math.round(road.count * 0.08);
      for (let i = c - span; i <= c + span; i++) {
        const j = road.closed ? (i + road.count) % road.count : clamp(i, 12, road.count - 13);
        const a = road.closed ? (j - 10 + road.count) % road.count : Math.max(0, j - 10), b = road.closed ? (j + 10) % road.count : Math.min(road.count - 1, j + 10);
        const turn = Math.abs(road.tx[a] * road.tz[b] - road.tz[a] * road.tx[b]);
        if (turn < bestK) { bestK = turn; best = j; }
      }
      const i = best;
      this.traps.push({
        id: 'trap' + k, name: names[k] + '測速照相', road, x: road.px[i], z: road.pz[i], h: road.ph[i], tx: road.tx[i], tz: road.tz[i],
        halfW: road.halfW, stars: rn === '機場跑道' ? [180, 230, 280] : [140, 180, 220], last: null, cooldown: 0,
      });
    });
    // Drift zones on twisty sections
    const driftDefs = [['山巔之路', 0.32, 0.5, '山路甩尾區'], ['風車泥地道', 0.05, 0.3, '風車甩尾區'], ['山巔之路', 0.62, 0.78, '雲端甩尾區']];
    driftDefs.forEach(([rn, a, b, name], k) => {
      const road = this.net.byName(rn);
      if (!road) return;
      this.drifts.push({ id: 'drift' + k, name, road, s0: road.length * a, s1: road.length * b, stars: [15000, 35000, 60000] });
    });
    return exclusions;
  }

  // ---------- Race definitions ----------
  defineRaces() {
    const net = this.net, G = this.ground;
    const ring = net.byName('海岸環線');
    let startIdx = 0, bestD = Infinity;
    for (let i = 0; i < ring.count; i++) {
      const d = Math.hypot(ring.px[i] + 1330, ring.pz[i] - 150);
      if (d < bestD) { bestD = d; startIdx = i; }
    }
    const ringRoute = Route.rotate(Route.fromRoad(ring), (startIdx + 60) % ring.count);
    const spiral = net.byName('山巔之路');
    const central = net.byName('中央公路');
    const dirt = net.byName('風車泥地道');
    const X = CITY_XS, Z = CITY_ZS;
    const cityRoute = Route.fromPolyline([[X[1], Z[0]], [X[4], Z[0]], [X[4], Z[2]], [X[3], Z[2]], [X[3], Z[4]], [X[0], Z[4]], [X[0], Z[1]], [X[1], Z[1]]], true, G, 20);
    const dragRoute = Route.fromPolyline([[AIRSTRIP.x0 + 20, AIRSTRIP.z], [AIRSTRIP.x1 - 20, AIRSTRIP.z]], false, G);
    this.races = [
      { id: 'coast', name: '海岸環線大賽', type: 'circuit', route: ringRoute, laps: 1, halfW: ring.halfW, reward: 25000, xp: 4000, field: 7, desc: '環繞整座島嶼的海岸公路，經過燈塔、海灘與山腳。' },
      { id: 'summit', name: '山巔衝刺', type: 'sprint', route: Route.fromRoad(spiral), laps: 1, halfW: spiral.halfW, reward: 18000, xp: 3000, field: 6, desc: '從中央公路出發，沿螺旋山路一路衝上山頂。' },
      { id: 'city', name: '城市街頭賽', type: 'street', route: cityRoute, laps: 2, halfW: 8, reward: 16000, xp: 2600, field: 6, desc: '在港灣城市的街道中穿梭，兩圈直角彎決勝負。' },
      { id: 'dirt', name: '風車泥地賽', type: 'dirt', route: Route.fromRoad(dirt), laps: 2, halfW: dirt.halfW, reward: 15000, xp: 2500, field: 6, surface: 'dirt', desc: '東部丘陵的風車泥地賽道，越野車與拉力車的主場。' },
      { id: 'cross', name: '跨島公路衝刺', type: 'sprint', route: Route.fromRoad(central), laps: 1, halfW: central.halfW, reward: 15000, xp: 2400, field: 6, desc: '由北到南貫穿整座島嶼的高速衝刺。' },
      { id: 'drag', name: '機場直線加速', type: 'drag', route: dragRoute, laps: 1, halfW: AIRSTRIP.w / 2, reward: 8000, xp: 1200, field: 2, dragLen: 600, desc: '600 公尺直線加速對決，起步與換檔決定一切。' },
    ];
    for (const r of this.races) {
      r.closed = r.route.closed;
      r.startS = r.closed ? 0 : 45;
      r.finishS = r.closed ? r.route.length * r.laps : (r.dragLen ? r.startS + r.dragLen : r.route.length - 25);
      r.distance = r.closed ? r.route.length * r.laps : r.finishS - r.startS;
      r.route.at(r.startS, _p);
      r.marker = { x: _p.x + -_p.tz * 0, z: _p.z, h: _p.h, tx: _p.tx, tz: _p.tz };
    }
  }

  // ---------- Visuals ----------
  build() {
    const scene = this.scene;
    const beamTex = makeBeamTexture();
    this.markerObjs = [];
    for (const r of this.races) {
      const col = new THREE.Color(EVENT_TYPES[r.type].color);
      const g = new THREE.Group();
      g.position.set(r.marker.x, r.marker.h, r.marker.z);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 140, 20, 1, true), new THREE.MeshBasicMaterial({
        map: beamTex, color: col, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
      }));
      beam.position.y = 70;
      const ring = new THREE.Mesh(new THREE.RingGeometry(5, 6.6, 40), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.15;
      g.add(beam, ring);
      scene.add(g);
      this.markerObjs.push({ race: r, group: g, ring });
    }

    // Speed trap gantries
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2b6cff, roughness: 0.4, metalness: 0.4, emissive: 0x0a2a7a, emissiveIntensity: 0.5 });
    const camMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, emissive: 0x99ccff, emissiveIntensity: 0.6 });
    for (const t of this.traps) {
      const g = new THREE.Group();
      g.position.set(t.x, t.h, t.z);
      g.rotation.y = Math.atan2(t.tx, t.tz);
      for (const s of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6.5, 0.4), poleMat);
        p.position.set(s * (t.halfW + 1.2), 3.25, 0);
        p.castShadow = true;
        g.add(p);
        this.game.colliders.addCircle(t.x + (-t.tz) * s * (t.halfW + 1.2), t.z + t.tx * s * (t.halfW + 1.2), 0.4);
      }
      const bar = new THREE.Mesh(new THREE.BoxGeometry(t.halfW * 2 + 2.8, 0.5, 0.5), poleMat);
      bar.position.y = 6.5;
      const cam = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.7, 0.9), camMat);
      cam.position.y = 5.9;
      g.add(bar, cam);
      scene.add(g);
    }

    // Drift zone gates
    const driftBanner = new THREE.MeshStandardMaterial({ map: makeBannerTexture('DRIFT ZONE', '甩尾區', ['#ff8c1a', '#ff2d7a']), roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0.25 });
    driftBanner.emissiveMap = driftBanner.map;
    const gateMat = new THREE.MeshStandardMaterial({ color: 0x23233a, roughness: 0.5 });
    for (const z of this.drifts) {
      for (const s of [z.s0, z.s1]) {
        z.road.pointAt(s, _p);
        const g = new THREE.Group();
        g.position.set(_p.x, _p.h, _p.z);
        g.rotation.y = Math.atan2(_p.tx, _p.tz);
        const w = z.road.halfW + 1.5;
        for (const sd of [-1, 1]) {
          const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, 7, 0.6), gateMat);
          p.position.set(sd * w, 3.5, 0);
          g.add(p);
        }
        const top = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 0.6, 2.2, 0.3), [gateMat, gateMat, gateMat, gateMat, driftBanner, driftBanner]);
        top.position.y = 7.4;
        g.add(top);
        scene.add(g);
      }
    }

    // Jump ramps
    const rampMat = new THREE.MeshStandardMaterial({ map: makeChevronTexture(), roughness: 0.6 });
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: 0.8 });
    for (const r of this.ramps) {
      this.ground.addRamp(r);
      const geo = new THREE.BufferGeometry();
      const L = r.len, W = r.w, H = r.height, N = 8;
      const pos = [], uv = [], idx = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N, z = -L / 2 + t * L, y = H * Math.pow(t, 1.25);
        pos.push(-W / 2, y, z, W / 2, y, z);
        uv.push(0, t * 2, 2, t * 2);
        if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      }
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const top = new THREE.Mesh(geo, rampMat);
      const shape = new THREE.Shape();
      shape.moveTo(-L / 2, -1);
      for (let i = 0; i <= N; i++) { const t = i / N; shape.lineTo(-L / 2 + t * L, H * Math.pow(t, 1.25)); }
      shape.lineTo(L / 2, -1);
      shape.closePath();
      const side = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: W - 0.1, bevelEnabled: false }), sideMat);
      side.geometry.translate(0, -0.02, -(W - 0.1) / 2);
      side.geometry.rotateY(-Math.PI / 2);
      const g = new THREE.Group();
      g.position.set(r.x, r.baseH, r.z);
      g.rotation.y = r.angle;
      g.add(top, side);
      top.castShadow = side.castShadow = true;
      top.receiveShadow = true;
      // danger sign
      const sign = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 0.12), new THREE.MeshStandardMaterial({ map: makeBannerTexture('JUMP', '危險標誌', ['#ffcc1f', '#ff7a00']), emissive: 0xffffff, emissiveIntensity: 0.2 }));
      sign.material.emissiveMap = sign.material.map;
      sign.position.set(W / 2 + 2, 2.6, -L / 2 - 4);
      sign.rotation.y = Math.PI;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.6, 6), gateMat);
      post.position.set(W / 2 + 2, 1.3, -L / 2 - 4);
      g.add(sign, post);
      scene.add(g);
    }

    // Checkpoint gate (reused) and finish gate
    const gateGlow = new THREE.MeshStandardMaterial({ color: 0xff2d7a, emissive: 0xff2d7a, emissiveIntensity: 1.6, transparent: true, opacity: 0.9 });
    this.cpGate = new THREE.Group();
    this.cpGateMat = gateGlow;
    const arch = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 8, 40, Math.PI), gateGlow);
    this.cpArch = arch;
    this.cpGate.add(arch);
    const checker = new THREE.MeshStandardMaterial({ map: makeCheckerTexture(), emissive: 0xffffff, emissiveIntensity: 0.3 });
    checker.emissiveMap = checker.map;
    this.finishBanner = new THREE.Mesh(new THREE.BoxGeometry(1, 0.12, 0.05), checker);
    this.cpGate.add(this.finishBanner);
    this.cpGate.visible = false;
    scene.add(this.cpGate);
    this.cpGate2 = this.cpGate.clone();
    this.cpGate2.traverse((o) => { if (o.material) { o.material = o.material.clone(); o.material.opacity = 0.35; o.material.transparent = true; } });
    scene.add(this.cpGate2);

    // Driving line chevrons
    const chev = new THREE.Shape();
    chev.moveTo(-0.9, 0); chev.lineTo(0, 0.9); chev.lineTo(0.9, 0); chev.lineTo(0.9, -0.35); chev.lineTo(0, 0.5); chev.lineTo(-0.9, -0.35); chev.closePath();
    const chevGeo = new THREE.ShapeGeometry(chev);
    chevGeo.rotateX(-Math.PI / 2);
    chevGeo.rotateY(Math.PI);
    this.lineMesh = new THREE.InstancedMesh(chevGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -20, fog: true }), 60);
    this.lineMesh.frustumCulled = false;
    this.lineMesh.visible = false;
    this.lineMesh.renderOrder = 4;
    scene.add(this.lineMesh);

    // Waypoint beacon
    this.beacon = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 400, 16, 1, true), new THREE.MeshBasicMaterial({ map: beamTex, color: 0x22d3ee, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    this.beacon.visible = false;
    scene.add(this.beacon);
  }

  setWaypoint(x, z) {
    if (x == null) { this.waypoint = null; this.beacon.visible = false; return; }
    this.waypoint = { x, z };
    this.beacon.position.set(x, this.ground.height(x, z) + 200, z);
    this.beacon.visible = true;
  }

  placeGate(gate, route, s, halfW, finish) {
    route.at(s, _p);
    gate.position.set(_p.x, _p.h, _p.z);
    gate.rotation.y = Math.atan2(_p.tx, _p.tz);
    const w = halfW + 1.5;
    gate.children[0].scale.set(w, w * 0.75, w);
    gate.children[1].visible = !!finish;
    gate.children[1].scale.set(w * 2, 8, 4);
    gate.children[1].position.set(0, w * 0.75, 0);
    gate.visible = true;
  }

  // ---------- Free roam ----------
  update(dt, player, input) {
    const game = this.game;
    const t = performance.now() / 1000;
    for (const m of this.markerObjs) {
      m.ring.rotation.z = t * 0.6;
      const vis = !this.race;
      m.group.visible = vis;
    }
    if (this.waypoint) {
      const d = Math.hypot(player.pos.x - this.waypoint.x, player.pos.z - this.waypoint.z);
      if (d < 25) { this.setWaypoint(null); game.hud.toast('已抵達導航點', '', '#22d3ee'); }
    }
    if (this.race) { this.updateRace(dt, player, input); return; }

    // Proximity to event starts
    this.nearEvent = null;
    for (const r of this.races) {
      const d = Math.hypot(player.pos.x - r.marker.x, player.pos.z - r.marker.z);
      if (d < 16 && player.speed < 22) { this.nearEvent = r; break; }
    }
    game.hud.prompt(this.nearEvent ? `按 <b>Enter</b> 開始賽事：${this.nearEvent.name}` : null);
    if (this.nearEvent && (input.hit('Enter') || input.padHit(2))) game.openEventCard(this.nearEvent);

    this.updateTraps(dt, player);
    this.updateDrift(dt, player);
    this.updateJump(dt, player);
  }

  updateTraps(dt, player) {
    for (const tr of this.traps) {
      tr.cooldown -= dt;
      const dx = player.pos.x - tr.x, dz = player.pos.z - tr.z;
      if (dx * dx + dz * dz > 900) { tr.last = null; continue; }
      const along = dx * tr.tx + dz * tr.tz, lat = Math.abs(dx * -tr.tz + dz * tr.tx);
      if (tr.last != null && Math.sign(along) !== Math.sign(tr.last) && lat < tr.halfW + 3 && tr.cooldown <= 0) {
        tr.cooldown = 3;
        const kmh = Math.round(player.speed * 3.6);
        const stars = tr.stars.filter((s) => kmh >= s).length;
        const save = this.game.save;
        const best = save.traps[tr.id] || 0;
        const isBest = kmh > best;
        if (isBest) save.traps[tr.id] = kmh;
        this.game.hud.feat(tr.name, `${kmh} km/h`, stars, isBest ? '新紀錄！' : `最佳 ${best} km/h`, '#2ec4ff');
        this.game.award(Math.round(kmh * 2 + stars * 300), Math.round(kmh * 3));
        this.game.audio.chime();
      }
      tr.last = along;
    }
  }

  updateDrift(dt, player) {
    if (this.zone) {
      const z = this.zone;
      const proj = this.projectOnRoad(z.road, player.pos, z.hint);
      z.hint = proj.i;
      if (proj.d > z.road.halfW + 25) {
        this.game.hud.toast(z.name + ' 失敗', '偏離路線', '#ff3b3b');
        this.zone = null;
        return;
      }
      this.game.hud.setZone(z.name, Math.round(z.score), z.stars);
      if (proj.s >= z.s1) {
        const score = Math.round(z.score);
        const stars = z.stars.filter((s) => score >= s).length;
        const best = this.game.save.drifts[z.id] || 0;
        if (score > best) this.game.save.drifts[z.id] = score;
        this.game.hud.feat(z.name, `${score.toLocaleString()} 分`, stars, score > best ? '新紀錄！' : `最佳 ${best.toLocaleString()}`, '#ff8c1a');
        this.game.award(Math.round(score * 0.15), Math.round(score * 0.1));
        this.game.hud.setZone(null);
        this.zone = null;
      }
      return;
    }
    for (const z of this.drifts) {
      z.road.pointAt(z.s0, _p);
      const dx = player.pos.x - _p.x, dz = player.pos.z - _p.z;
      if (dx * dx + dz * dz > 400) continue;
      const along = dx * _p.tx + dz * _p.tz;
      if (along > 0 && along < 6 && player.vel.x * _p.tx + player.vel.z * _p.tz > 3) {
        this.zone = { ...z, score: 0, hint: null };
        this.game.hud.toast(z.name, '開始甩尾！', '#ff8c1a');
      }
    }
  }

  onDriftPoints(pts) { if (this.zone) this.zone.score += pts; }

  projectOnRoad(road, pos, hint) {
    let best = Infinity, bi = 0;
    const n = road.count;
    const lo = hint == null ? 0 : hint - 30, hi = hint == null ? n - 1 : hint + 30;
    for (let k = lo; k <= hi; k++) {
      const i = road.closed ? ((k % n) + n) % n : clamp(k, 0, n - 1);
      const d = (road.px[i] - pos.x) ** 2 + (road.pz[i] - pos.z) ** 2;
      if (d < best) { best = d; bi = i; }
    }
    return { i: bi, s: road.ps[bi], d: Math.sqrt(best) };
  }

  updateJump(dt, player) {
    const onRamp = player.wheels.some((w) => w.contact && w.ramp);
    if (onRamp) this.lastRamp = player.wheels.find((w) => w.ramp).ramp;
    if (!player.grounded && this.lastRamp && !this.jump) {
      this.jump = { ramp: this.lastRamp, x: player.pos.x, z: player.pos.z, t: 0 };
    }
    if (player.grounded && !onRamp && !this.jump) this.lastRamp = null;
    if (this.jump) {
      this.jump.t += dt;
      if (player.wheelsOnGround >= 2 && this.jump.t > 0.25) {
        const dist = Math.round(Math.hypot(player.pos.x - this.jump.x, player.pos.z - this.jump.z));
        const r = this.jump.ramp;
        const stars = r.stars.filter((s) => dist >= s).length;
        const best = this.game.save.jumps[r.id] || 0;
        if (dist > best) this.game.save.jumps[r.id] = dist;
        this.game.hud.feat(r.name, `${dist} 公尺`, stars, dist > best ? '新紀錄！' : `最佳 ${best} m`, '#ffcc1f');
        this.game.award(dist * 40 + stars * 400, dist * 25);
        this.jump = null;
        this.lastRamp = null;
      } else if (this.jump.t > 8) { this.jump = null; this.lastRamp = null; }
    }
  }

  // ---------- Races ----------
  startRace(ev) {
    const game = this.game, player = game.player;
    this.endRace(true);
    this.zone = null;
    game.hud.setZone(null);
    const spec = player.spec;
    const st = carStats(spec);
    const surfaceMu = ev.surface === 'dirt' ? (spec.tire === 'road' ? 0.72 : 0.9) : 1;
    const diff = [0.86, 0.93, 0.99][game.settings.difficulty] ?? 0.93;
    const race = {
      ev, route: ev.route, halfW: ev.halfW, laps: ev.laps, closed: ev.closed,
      mu: spec.grip * surfaceMu * (1 + spec.down * 0.06) * 0.98 * game.envGrip(), skill: diff,
      state: 'countdown', countdown: 3.5, time: 0, racers: [], cpDone: 0, playerS: 0, playerLat: 0, hint: null, lastCount: 4,
      finishTime: Infinity, position: 0, offTimer: 0,
    };
    race.profile = ev.route.speedProfile(race.mu, st.top / 3.6 * 0.97, race.mu * 9.81 * 0.85);
    // checkpoints
    const per = ev.type === 'drag' ? 1 : Math.max(3, Math.round(ev.route.length / 450));
    race.cps = [];
    if (ev.closed) {
      race.perLap = per;
      for (let l = 0; l < ev.laps; l++) for (let k = 1; k <= per; k++) race.cps.push(l * ev.route.length + (ev.route.length * k) / per);
    } else {
      const span = ev.finishS - ev.startS;
      for (let k = 1; k <= per; k++) race.cps.push(ev.startS + (span * k) / per);
    }
    // grid
    const field = ev.field;
    const sameClass = CARS.filter((c) => c.cls === spec.cls && c.id !== spec.id);
    const pool = sameClass.length ? sameClass : CARS.filter((c) => Math.abs(c.pi - spec.pi) < 150);
    const lane = Math.min(3.2, ev.halfW * 0.45);
    const playerSlot = field - 1;
    for (let k = 0; k < field; k++) {
      const row = Math.floor(k / 2), col = k % 2 ? 1 : -1;
      const s = ev.startS - 8 - row * 9;
      const off = ev.type === 'drag' ? col * 6 : col * lane;
      if (k === playerSlot) { race.playerGrid = { s, off }; continue; }
      const mspec = pool.length ? pool[Math.floor(Math.random() * pool.length)] : spec;
      const racer = new Racer(this.scene, mspec, AI_COLORS[k % AI_COLORS.length], 10 + k * 7);
      racer.setPerf(spec);
      racer.name = DRIVER_NAMES[(k * 3 + ev.id.length) % DRIVER_NAMES.length];
      racer.place(ev.route, s, off);
      race.racers.push(racer);
    }
    ev.route.at(race.playerGrid.s, _p);
    const px = _p.x + -_p.tz * race.playerGrid.off, pz = _p.z + _p.tx * race.playerGrid.off;
    player.reset(px, game.ground.height(px, pz) + player.dims.cgH + 0.1, pz, Math.atan2(-_p.tx, -_p.tz));
    game.cameraRig.snap(player);
    game.traffic.setVisible(false);
    game.skids.clear();
    this.race = race;
    game.rewindBuf.length = 0;
    game.hud.setRace({ name: ev.name });
    this.lineMesh.visible = game.settings.line !== 'off';
    game.audio.countdown(false);
  }

  endRace(silent) {
    const race = this.race;
    if (!race) return;
    for (const r of race.racers) r.dispose(this.scene);
    this.race = null;
    this.cpGate.visible = false;
    this.cpGate2.visible = false;
    this.lineMesh.visible = false;
    this.game.traffic.setVisible(true);
    this.game.hud.setRace(null);
    this.game.hud.countdown(null);
    this.game.hud.setOffRoute(false);
  }

  restartRace() {
    if (this.race) this.startRace(this.race.ev);
  }

  updateRace(dt, player, input) {
    const race = this.race, ev = race.ev, route = race.route, game = this.game;
    game.hud.prompt(null);
    if (race.state === 'countdown') {
      race.countdown -= dt;
      const n = Math.ceil(race.countdown);
      if (n !== race.lastCount && n <= 3) {
        race.lastCount = n;
        game.hud.countdown(n > 0 ? String(n) : 'GO!');
        game.audio.countdown(n <= 0);
      }
      if (race.countdown <= 0) {
        race.state = 'racing';
        setTimeout(() => game.hud.countdown(null), 700);
      }
    } else {
      race.time += dt;
      for (const r of race.racers) {
        r.update(dt, race, player);
        if (!r.finished && r.s >= ev.finishS) { r.finished = true; r.finishTime = race.time; }
      }
    }
    // player progress
    route.project(player.pos.x, player.pos.z, race.hint, race.hint == null ? null : 40, _q);
    if (_q.dist > 60) route.project(player.pos.x, player.pos.z, null, null, _q);
    race.hint = _q.i;
    let s = _q.s;
    if (race.closed) {
      const lapsDone = Math.floor(race.cpDone / race.perLap);
      if (race.cpDone % race.perLap === 0 && s > route.length * 0.5) s -= route.length;
      s += lapsDone * route.length;
    }
    race.playerS = s;
    race.playerLat = _q.lateral;
    race.offTimer = _q.dist > race.halfW + 45 ? race.offTimer + dt : 0;
    game.hud.setOffRoute(race.offTimer > 1.5);

    // checkpoints
    if (race.state === 'racing' && race.cpDone < race.cps.length) {
      const cpS = race.cps[race.cpDone];
      route.at(cpS, _p);
      const d = Math.hypot(player.pos.x - _p.x, player.pos.z - _p.z);
      const along = (player.pos.x - _p.x) * _p.tx + (player.pos.z - _p.z) * _p.tz;
      if (d < race.halfW + 10 || (Math.abs(along) < 6 && d < race.halfW + 22)) {
        race.cpDone++;
        game.audio.chime();
        if (race.cpDone >= race.cps.length) this.finishRace();
        else if (race.closed && race.cpDone % race.perLap === 0) game.hud.toast(`第 ${race.cpDone / race.perLap + 1} 圈`, fmtTime(race.time), '#ff2d7a');
      }
    }
    // gates
    if (race.cpDone < race.cps.length) {
      const last = race.cpDone === race.cps.length - 1;
      this.placeGate(this.cpGate, route, race.cps[race.cpDone], race.halfW, last);
      if (race.cpDone + 1 < race.cps.length) this.placeGate(this.cpGate2, route, race.cps[race.cpDone + 1], race.halfW, race.cpDone + 1 === race.cps.length - 1);
      else this.cpGate2.visible = false;
    } else { this.cpGate.visible = false; this.cpGate2.visible = false; }
    const pulse = 1.2 + Math.sin(performance.now() / 150) * 0.5;
    this.cpGateMat.emissiveIntensity = pulse;

    // positions
    const entries = race.racers.map((r) => ({ s: r.finished ? 1e9 - r.finishTime : r.s, me: false }));
    entries.push({ s: race.finishTime < Infinity ? 1e9 - race.finishTime : race.playerS, me: true });
    entries.sort((a, b) => b.s - a.s);
    race.position = entries.findIndex((e) => e.me) + 1;

    this.updateDrivingLine(player, race);
    const lap = race.closed ? Math.min(race.laps, Math.floor(race.cpDone / race.perLap) + 1) : 1;
    game.hud.setRace({
      name: ev.name, pos: race.position, total: race.racers.length + 1, lap, laps: race.laps, time: race.time,
      best: game.save.records[ev.id], cp: race.cpDone, cps: race.cps.length,
      dist: Math.max(0, (race.cps[race.cps.length - 1] - race.playerS)),
    });
    if (race.state === 'finished') {
      race.after -= dt;
      if (race.after <= 0 && !race.shown) { race.shown = true; game.showResults(this.results(race)); }
    }
  }

  updateDrivingLine(player, race) {
    const mode = this.game.settings.line;
    if (mode === 'off' || race.state === 'finished') { this.lineMesh.visible = false; return; }
    this.lineMesh.visible = true;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    const route = race.route;
    let count = 0;
    const start = race.playerS + 6;
    const speed = player.speed;
    for (let k = 0; k < 60; k++) {
      const s = start + k * 5;
      if (!race.closed && s > race.ev.finishS) break;
      route.at(s, _p);
      const target = route.profileAt(race.profile, s);
      const brakeNeed = speed - target;
      if (mode === 'brake' && brakeNeed < 2) continue;
      if (brakeNeed > 6) col.setRGB(1, 0.12, 0.1);
      else if (brakeNeed > 1) col.setRGB(1, 0.75, 0.1);
      else col.setRGB(0.15, 0.6, 1);
      q.setFromAxisAngle(up, Math.atan2(_p.tx, _p.tz));
      _v.set(_p.x, this.ground.height(_p.x, _p.z) + 0.05, _p.z);
      m4.compose(_v, q, sc);
      this.lineMesh.setMatrixAt(count, m4);
      this.lineMesh.setColorAt(count, col);
      count++;
    }
    this.lineMesh.count = count;
    this.lineMesh.instanceMatrix.needsUpdate = true;
    if (this.lineMesh.instanceColor) this.lineMesh.instanceColor.needsUpdate = true;
  }

  finishRace() {
    const race = this.race, game = this.game;
    race.finishTime = race.time;
    race.state = 'finished';
    race.after = 2.2;
    const finishedAhead = race.racers.filter((r) => r.finished).length;
    race.finalPos = finishedAhead + 1;
    game.hud.bigMessage(race.finalPos === 1 ? '冠軍！' : `第 ${race.finalPos} 名`, fmtTime(race.time), race.finalPos === 1 ? '#ffcc1f' : '#ffffff');
    game.audio.chime();
  }

  results(race) {
    const ev = race.ev;
    const rows = race.racers.map((r) => {
      let t = r.finishTime;
      if (!r.finished) {
        const remain = ev.finishS - r.s;
        t = race.time + remain / Math.max(15, r.v * 0.9);
      }
      return { name: r.name, car: r.spec.name, time: t, me: false };
    });
    rows.push({ name: '你', car: this.game.player.spec.name, time: race.finishTime, me: true });
    rows.sort((a, b) => a.time - b.time);
    const pos = rows.findIndex((r) => r.me) + 1;
    const mult = [1, 0.7, 0.55, 0.45, 0.38, 0.32, 0.28][pos - 1] ?? 0.25;
    const credits = Math.round(ev.reward * mult);
    const xp = Math.round(ev.xp * mult);
    const prev = this.game.save.records[ev.id];
    const record = !prev || race.finishTime < prev;
    if (record) this.game.save.records[ev.id] = race.finishTime;
    return { ev, rows, pos, credits, xp, record, prev };
  }

  // Rewind support
  snapshot() {
    const r = this.race;
    if (!r) return null;
    return { time: r.time, cpDone: r.cpDone, racers: r.racers.map((a) => [a.s, a.v, a.offset, a.finished, a.finishTime]), hint: r.hint, state: r.state };
  }

  restore(snap) {
    const r = this.race;
    if (!r || !snap) return;
    r.time = snap.time;
    r.cpDone = snap.cpDone;
    r.hint = snap.hint;
    if (r.state === 'finished' && snap.state !== 'finished') { r.state = snap.state; r.finishTime = Infinity; r.shown = false; }
    snap.racers.forEach((v, i) => {
      const a = r.racers[i];
      if (!a) return;
      [a.s, a.v, a.offset, a.finished, a.finishTime] = v;
      a.apply(r.route, 0);
    });
  }

  respawnOnRoute() {
    const race = this.race;
    if (!race) return false;
    const s = race.cpDone > 0 ? race.cps[race.cpDone - 1] : race.playerGrid.s;
    race.route.at(s + 5, _p);
    const p = this.game.player;
    p.reset(_p.x, this.ground.height(_p.x, _p.z) + p.dims.cgH + 0.3, _p.z, Math.atan2(-_p.tx, -_p.tz));
    race.hint = null;
    return true;
  }
}
