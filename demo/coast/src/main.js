// Game bootstrap and main loop.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Saturation boost + soft vignette, applied in linear HDR before tone mapping.
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, saturation: { value: 1.18 }, vignette: { value: 0.28 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float saturation; uniform float vignette; varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = max(mix(vec3(l), c.rgb, saturation), 0.0);
      vec2 d = vUv - 0.5;
      c.rgb *= 1.0 - vignette * dot(d, d) * 2.2;
      gl_FragColor = c;
    }`,
};
import { Terrain, FESTIVAL, FESTIVAL_H, WATER_LEVEL } from './terrain.js';
import { buildRoadNetwork, buildRoadMeshes, SURF } from './roads.js';
import { Ground } from './ground.js';
import { Colliders } from './colliders.js';
import { Atmosphere } from './sky.js';
import { Scenery } from './scenery.js';
import { Smashables } from './smashables.js';
import { CARS, carById, buildCarModel, sharedCarMaterials } from './cars.js';
import { Vehicle } from './vehicle.js';
import { Traffic } from './traffic.js';
import { Events } from './events.js';
import { Skills } from './skills.js';
import { Particles, Skidmarks, Weather } from './effects.js';
import { AudioEngine } from './audio.js';
import { CameraRig } from './camera.js';
import { Input } from './input.js';
import { HUD } from './hud.js';
import { UI } from './ui.js';
import { loadSave, writeSave, xpForLevel } from './save.js';
import { setMaxAnisotropy } from './textures.js';
import { clamp, lerp } from './noise.js';

const STEP = 1 / 120;
const SEASON_GRIP = { spring: 0.97, summer: 1, autumn: 0.95, winter: 0.82 };
const tick = () => new Promise((r) => setTimeout(r, 0));

class Game {
  constructor() {
    this.save = loadSave();
    this.settings = this.save.settings;
    this.state = 'loading';
    this.timeOfDay = this.settings.hour;
    this.rain = this.settings.weather === 'rain' ? 1 : 0;
    this.rewindBuf = [];
    this.rewinding = false;
    this.acc = 0;
    this.elapsed = 0;
    this.frames = 0;
    this.fpsTimer = 0;
    this.circles = [];
    this.autosave = 0;
  }

  async init() {
    const status = (t, p) => { document.getElementById('load-text').textContent = t; document.getElementById('load-bar').style.width = `${p}%`; };
    const canvas = document.getElementById('game');
    const renderer = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    setMaxAnisotropy(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.3, 5200);

    status('生成島嶼地形…', 5); await tick();
    this.net = buildRoadNetwork();
    this.terrain = new Terrain();
    this.terrain.generate();
    status('鋪設道路…', 18); await tick();
    this.terrain.flatten(this.net.roads, this.net.pads);
    this.ground = new Ground(this.terrain, this.net);
    this.colliders = new Colliders(16);
    this.scene.add(this.terrain.buildMesh());
    this.terrain.recolor(this.settings.season);
    this.roadMeshes = buildRoadMeshes(this.net);
    this.scene.add(this.roadMeshes);

    status('規劃嘉年華賽事…', 32); await tick();
    this.events = new Events(this);
    const exclusions = this.events.plan();
    this.events.defineRaces();

    status('種植樹木、建造城市…', 45); await tick();
    this.atmo = new Atmosphere(this.scene, renderer);
    this.scenery = new Scenery(this.scene, { terrain: this.terrain, net: this.net, colliders: this.colliders, exclusions });
    this.scenery.build();
    this.scenery.setSeason(this.settings.season);

    status('擺放道具…', 70); await tick();
    this.smash = new Smashables(this.scene, this.ground);
    this.placeProps();
    this.smash.build();
    this.events.build();

    status('準備車輛…', 82); await tick();
    this.player = new Vehicle(carById(this.save.current), this.ground);
    this.playerModel = null;
    this.setPlayerModel();
    this.traffic = new Traffic(this.scene, this.net, this.ground, 22);
    this.skills = new Skills(this);
    this.smoke = new Particles(this.scene, 900);
    this.sparks = new Particles(this.scene, 200, { additive: true });
    this.skids = new Skidmarks(this.scene, 5000);
    this.weather = new Weather(this.scene);
    this.audio = new AudioEngine();
    this.input = new Input();
    this.cameraRig = new CameraRig(this.camera, this.ground);
    this.cameraRig.mode = this.settings.camera || 0;
    this.hud = new HUD(this);
    status('繪製地圖…', 92); await tick();
    this.hud.buildBaseMap();
    this.ui = new UI(this);

    // headlight
    this.headlight = new THREE.SpotLight(0xfff1d6, 0, 90, 0.55, 0.5, 1.2);
    this.headlight.castShadow = false;
    this.scene.add(this.headlight, this.headlight.target);

    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.35, 0.5, 0.9);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new ShaderPass(GradeShader));
    this.composer.addPass(new OutputPass());

    this.spawnAtFestival();
    this.applySettings();
    this.atmo.update(0, this.timeOfDay, this.rain, this.camera, this.player.pos);
    this.atmo.refreshEnvironment();
    addEventListener('resize', () => this.resize());
    this.resize();
    this.hud.setXP(this.save);
    status('完成！', 100);
    document.getElementById('loading').classList.add('hidden');
    document.getElementById('btn-start').classList.remove('hidden');
    this.state = 'title';
    this.cameraRig.showcase = 0.001;
    window.__game = this;
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  placeProps() {
    const sm = this.smash, net = this.net, T = this.terrain;
    // Lamps along lit roads with light pools at night
    const lampPos = [];
    for (const road of net.roads) {
      if (!road.lamps) continue;
      const spacing = road.style === 'street' ? 36 : 60;
      let side = 1;
      for (let s = 10; s < road.length - 5; s += spacing) {
        const p = {};
        road.pointAt(s, p);
        const rx = -p.tz, rz = p.tx;
        side = road.style === 'street' ? -side : 1;
        const off = road.halfW + 1.3;
        const x = p.x + rx * off * side, z = p.z + rz * off * side;
        if (net.query(x, z, undefined, 0.6)) continue;
        if (lampPos.some((l) => (l.x - x) ** 2 + (l.z - z) ** 2 < 100)) continue;
        const ry = Math.atan2(-rx * side, -rz * side);
        const i = lampPos.length;
        const lp = { x: p.x + rx * (off - 2) * side, y: p.h, z: p.z + rz * (off - 2) * side };
        lampPos.push({ x, z, pool: lp });
        sm.add('lamp', x, z, ry, {
          onSmash: () => this.scenery.hideLampPool(i),
          onRespawn: () => this.scenery.showLampPool(i, lp),
        });
      }
    }
    this.scenery.buildLampPools(lampPos.map((l) => l.pool));
    // Wooden fences along countryside stretches
    for (const name of ['西岸公路', '中央公路', '泥地捷徑']) {
      for (const road of net.roads.filter((r) => r.name === name)) {
        for (let s = 30; s < road.length - 30; s += 4) {
          const p = {};
          road.pointAt(s, p);
          const rx = -p.tz, rz = p.tx;
          for (const side of [-1, 1]) {
            const off = road.halfW + 3.2;
            const x = p.x + rx * off * side, z = p.z + rz * off * side;
            const h = T.heightAt(x, z);
            if (h < 4 || Math.abs(h - p.h) > 1.5 || T.edgeDistanceAt(x, z) < 2.5) continue;
            if (Math.floor(s / 220) % 2) continue;
            sm.add('fence', x, z, Math.atan2(p.tx, p.tz) + Math.PI / 2);
          }
        }
      }
    }
    // Cones and hay bales
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2;
      sm.add('cone', FESTIVAL.x + Math.cos(a) * 30, FESTIVAL.z + Math.sin(a) * 30);
    }
    for (const r of this.events.ramps) {
      for (const s of [-1, 1]) for (let k = 0; k < 4; k++) {
        const fx = Math.sin(r.angle), fz = Math.cos(r.angle);
        sm.add('cone', r.x - fx * (12 + k * 5) + fz * s * 6, r.z - fz * (12 + k * 5) - fx * s * 6);
      }
    }
    let bales = 0;
    for (let tries = 0; tries < 3000 && bales < 160; tries++) {
      const x = (Math.random() - 0.5) * 3000, z = (Math.random() - 0.5) * 3000;
      const h = T.heightAt(x, z);
      if (h < 4 || h > 70 || T.edgeDistanceAt(x, z) < 10 || T.slopeAt(x, z) > 0.1) continue;
      if (Math.hypot(x - FESTIVAL.x, z - FESTIVAL.z) < FESTIVAL.r + 40 || this.ground.sample(x, z).surface === SURF.ASPHALT) continue;
      if (this.colliders.overlaps(x, z, 4)) continue;
      for (let k = 0; k < 3; k++) sm.add('bale', x + k * 2.2, z + (k % 2) * 1.5, Math.random() * 6);
      bales += 3;
    }
    // XP boards
    this.boardItems = this.events.boardSpots.map((b) => {
      const item = sm.add('board', b.x, b.z, b.ry, { boardId: b.id, onSmash: () => this.boardSmashed(b.id) });
      item.boardId = b.id;
      return item;
    });
  }

  afterSmashBuild() {
    for (const item of this.boardItems) if (this.save.boards.includes(item.boardId)) this.smash.hide(item);
  }

  boardSmashed(id) {
    if (this.save.boards.includes(id)) return;
    this.save.boards.push(id);
    this.hud.toast('XP 看板！', `已撞破 ${this.save.boards.length}/${this.boardItems.length}`, '#ff7a1a');
    this.award(0, 1000);
    this.audio.chime();
  }

  setPlayerModel(color) {
    const spec = this.player.spec;
    if (this.playerModel) this.scene.remove(this.playerModel.root);
    this.playerModel = buildCarModel(spec, color || this.save.colors[spec.id] || spec.color);
    this.playerModel.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.scene.add(this.playerModel.root);
  }

  // ---------- Settings ----------
  envGrip() {
    return SEASON_GRIP[this.settings.season] * (this.rain > 0.5 ? 0.86 : 1);
  }

  applySettings() {
    const s = this.settings;
    const q = s.quality;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, [0.75, 1, 1.5][q]));
    this.atmo.setShadowQuality([0, 1536, 2048][q], [0, 70, 90][q]);
    this.renderer.shadowMap.enabled = q > 0;
    this.bloom.enabled = q > 0;
    this.scenery.setQuality(q);
    if (this.seasonApplied !== s.season) {
      this.seasonApplied = s.season;
      this.terrain.recolor(s.season);
      this.scenery.setSeason(s.season);
      this.ground.season = s.season;
    }
    this.rainTarget = s.weather === 'rain' ? 1 : 0;
    this.audio.setVolume(s.volume);
    const wet = s.weather === 'rain';
    for (const m of this.roadMeshes.userData.materials) {
      m.roughness = wet ? 0.35 : 0.88;
      m.color.setScalar(wet ? 0.7 : 1);
    }
    this.terrain.material.color.setScalar(wet ? 0.82 : 1);
    if (s.timeMode === 'fixed') this.timeOfDay = s.hour;
    this.resize();
    document.getElementById('race-only').classList.toggle('hidden', !this.events.race);
    writeSave(this.save);
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
  }

  // ---------- Flow ----------
  startGame() {
    this.audio.init();
    this.afterSmashBuild();
    document.getElementById('title').classList.add('hidden');
    this.hud.setVisible(true);
    this.state = 'play';
    this.cameraRig.showcase = 0;
    this.cameraRig.snap(this.player);
    this.hud.toast('歡迎來到海岸線嘉年華！', '按 M 開啟地圖、G 進入車庫、Esc 設定', '#ff2d7a');
  }

  openMenu(id) {
    this.closeMenus(true);
    this.state = 'menu';
    this.menu = id;
    document.getElementById(id).classList.remove('hidden');
    this.audio.suspend();
  }

  closeMenus(silent) {
    for (const id of ['pause', 'map-screen', 'garage', 'event-card']) document.getElementById(id).classList.add('hidden');
    if (this.menu === 'garage') { this.cameraRig.showcase = 0; this.setPlayerModel(); this.previewSpec = null; this.hud.setVisible(true); }
    this.menu = null;
    if (!silent) { this.state = 'play'; this.audio.resume(); this.last = performance.now(); writeSave(this.save); }
  }

  openPause() {
    document.getElementById('race-only').classList.toggle('hidden', !this.events.race);
    this.openMenu('pause');
  }

  openMap() { this.openMenu('map-screen'); this.ui.openMap(); }

  openGarage() {
    if (this.events.race) { this.hud.toast('賽事中無法進入車庫', '', '#ff3b3b'); return; }
    this.openMenu('garage');
    this.state = 'garage';
    this.hud.setVisible(false);
    this.audio.resume();
    this.cameraRig.showcase = 0.001;
    this.ui.openGarage();
  }

  previewCar(id) {
    const spec = carById(id);
    if (this.playerModel) this.scene.remove(this.playerModel.root);
    this.playerModel = buildCarModel(spec, this.save.colors[id] || spec.color);
    this.scene.add(this.playerModel.root);
    this.previewSpec = spec;
  }

  selectCar(id) {
    const spec = carById(id);
    this.save.current = id;
    const { pos } = this.player;
    const heading = this.player.heading;
    this.player.setSpec(spec);
    this.player.reset(pos.x, this.ground.height(pos.x, pos.z) + this.player.dims.cgH + 0.15, pos.z, heading);
    this.setPlayerModel();
    this.previewSpec = null;
    this.hud.setXP(this.save);
    writeSave(this.save);
  }

  paintCar(id, color) {
    this.save.colors[id] = color;
    if (this.playerModel) this.playerModel.paint.color.set(color);
  }

  openEventCard(ev) {
    this.pendingEvent = ev;
    this.openMenu('event-card');
    this.ui.showEventCard(ev);
  }

  confirmEvent() {
    const ev = this.pendingEvent;
    this.closeMenus();
    if (ev) this.events.startRace(ev);
  }

  fastTravelToEvent(ev) {
    this.events.endRace(true);
    const p = this.player;
    ev.route.at(ev.closed ? ev.route.length - 30 : Math.max(0, ev.startS - 30), this._tmpP || (this._tmpP = {}));
    const t = this._tmpP;
    p.reset(t.x, this.ground.height(t.x, t.z) + p.dims.cgH + 0.3, t.z, Math.atan2(-t.tx, -t.tz));
    this.cameraRig.snap(p);
    this.rewindBuf.length = 0;
    this.openEventCard(ev);
  }

  teleportFestival() {
    this.events.endRace(true);
    this.spawnAtFestival();
    this.cameraRig.snap(this.player);
  }

  spawnAtFestival() {
    const x = FESTIVAL.x + 28, z = FESTIVAL.z - 30;
    this.player.reset(x, FESTIVAL_H + this.player.dims.cgH + 0.2, z, -0.4);
    this.rewindBuf.length = 0;
  }

  resetToRoad() {
    if (this.events.race && this.events.respawnOnRoute()) { this.cameraRig.snap(this.player); return; }
    const p = this.player;
    const near = this.net.nearestPoint(p.pos.x, p.pos.z, (r) => r.style !== 'runway' || true);
    if (!near) return;
    let hx = -near.tx, hz = -near.tz;
    if (hx * p.fwd.x + hz * p.fwd.z < 0) { hx = -hx; hz = -hz; }
    const ang = Math.atan2(hx, hz);
    p.reset(near.x, near.h + p.dims.cgH + 0.4, near.z, ang);
    this.cameraRig.snap(p);
    this.rewindBuf.length = 0;
  }

  showResults(res) {
    this.lastResults = res;
    this.award(res.credits, res.xp);
    this.state = 'results';
    this.ui.showResults(res);
    writeSave(this.save);
  }

  closeResults() {
    document.getElementById('results').classList.add('hidden');
    this.events.endRace();
    this.state = 'play';
    this.last = performance.now();
  }

  retryFromResults() {
    document.getElementById('results').classList.add('hidden');
    const ev = this.lastResults.ev;
    this.state = 'play';
    this.events.startRace(ev);
  }

  award(credits, xp) {
    const s = this.save;
    s.credits += Math.round(credits);
    s.xp += Math.round(xp);
    while (s.xp >= xpForLevel(s.level)) {
      s.xp -= xpForLevel(s.level);
      s.level++;
      const bonus = 5000 + s.level * 1000;
      s.credits += bonus;
      this.hud.bigMessage(`等級 ${s.level}`, `升級獎勵 CR ${bonus.toLocaleString()}`, '#ff2d7a');
      this.audio.chime();
    }
    this.hud.setXP(s);
  }

  // ---------- Main loop ----------
  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.elapsed += dt;
    const input = this.input;
    input.update(dt);
    const player = this.player;

    if (this.state === 'title') {
      this.syncPlayerModel(dt);
      this.cameraRig.update(player, dt);
    } else if (this.state === 'play') {
      this.handleKeys(input);
      this.simulate(dt);
    } else if (this.state === 'garage') {
      if (input.hit('Escape') || input.hit('KeyG')) this.closeMenus();
      this.cameraRig.update(player, dt);
      this.syncPlayerModel(dt);
    } else if (this.state === 'menu') {
      if (input.hit('Escape') || (this.menu === 'map-screen' && input.hit('KeyM'))) this.closeMenus();
      else if (this.menu === 'event-card' && (input.hit('Enter') || input.padHit(0))) this.confirmEvent();
    } else if (this.state === 'results') {
      if (input.hit('Enter') || input.padHit(0)) this.closeResults();
      else if (input.hit('KeyR')) this.retryFromResults();
    }

    // world/time
    if (this.settings.timeMode === 'cycle' && this.state === 'play') this.timeOfDay = (this.timeOfDay + dt / 60) % 24;
    this.rain = lerp(this.rain, this.rainTarget ?? 0, 1 - Math.exp(-dt * 0.8));
    this.atmo.update(dt, this.timeOfDay, this.rain, this.camera, player.pos);
    const night = this.atmo.night;
    this.scenery.update(dt, this.elapsed, this.camera.position, night, this.rain);
    this.smash.setNight(night);
    const shared = sharedCarMaterials();
    shared.head.emissiveIntensity = lerp(0.5, 4, night);
    if (this.playerModel) {
      this.playerModel.headMat.emissiveIntensity = lerp(0.5, 5, night);
      const braking = player.brakeIn > 0.1 && player.gear !== -1;
      this.playerModel.tailMat.emissiveIntensity = braking ? 5 : lerp(0.5, 2, night);
    }
    this.headlight.intensity = night > 0.3 ? 900 * night : 0;
    if (this.headlight.intensity > 0) {
      this.headlight.position.copy(player.pos).addScaledVector(player.fwd, 2).addScaledVector(player.up, 0.3);
      this.headlight.target.position.copy(player.pos).addScaledVector(player.fwd, 25).addScaledVector(player.up, -2);
      this.headlight.target.updateMatrixWorld();
    }
    const snow = this.settings.season === 'winter' ? Math.max(0.35, this.rain) : 0;
    this.weather.update(dt, this.camera.position, player.vel, this.settings.season === 'winter' ? 0 : this.rain, snow);
    const light = lerp(0.25, 1, this.atmo.day);
    this.smoke.update(dt, this.renderer.domElement.height, light);
    this.sparks.update(dt, this.renderer.domElement.height, 1);
    this.skids.update();
    if (this.state === 'play' || this.state === 'garage' || this.state === 'results') this.hud.update(dt, player);
    this.composer.render(dt);
    input.endFrame();

    this.fpsTimer += dt;
    this.frames++;
    if (this.fpsTimer > 1) {
      document.getElementById('fps').textContent = `${Math.round(this.frames / this.fpsTimer)} FPS`;
      this.frames = 0;
      this.fpsTimer = 0;
    }
  }

  handleKeys(input) {
    if (input.hit('Escape') || input.padHit(9)) { this.openPause(); return; }
    if (input.hit('KeyM') || input.padHit(8)) { this.openMap(); return; }
    if (input.hit('KeyG')) { this.openGarage(); return; }
    if (input.hit('KeyC') || input.padHit(11)) { this.cameraRig.cycle(); this.settings.camera = this.cameraRig.mode; }
    if (input.hit('Backspace') || input.hit('KeyF') || input.padHit(1) && !this.events.race) this.resetToRoad();
    if (input.hit('KeyE') || input.padHit(5)) this.player.shiftUp();
    if (input.hit('KeyQ') || input.padHit(4)) this.player.shiftDown();
    if (input.hit('KeyT')) { this.timeOfDay = (this.timeOfDay + 3) % 24; this.hud.toast(`時間 ${Math.floor(this.timeOfDay)}:00`, '', '#ffcc1f'); }
    this.audio.horn(input.down('KeyH'));
  }

  simulate(dt) {
    const player = this.player, input = this.input, ev = this.events;
    const race = ev.race;
    const frozen = race && race.state === 'countdown';
    const opts = { tcs: this.settings.tcs, stm: this.settings.stm, abs: this.settings.abs, manual: this.settings.manual, envGrip: this.envGrip() };

    // Rewind (hold R)
    if (input.rewind && this.rewindBuf.length > 1 && !frozen) {
      if (!this.rewinding) { this.rewinding = true; this.hud.setRewind(true); this.skills.reset(); }
      for (let k = 0; k < 2 && this.rewindBuf.length > 1; k++) this.rewindBuf.pop();
      const s = this.rewindBuf[this.rewindBuf.length - 1];
      player.pos.copy(s.pos); player.quat.copy(s.quat); player.vel.copy(s.vel); player.angVel.copy(s.ang);
      player.gear = s.gear; player.rpm = s.rpm;
      player.updateBasis();
      ev.restore(s.race);
      for (let i = 0; i < 4; i++) this.skids.cut(i);
      this.syncPlayerModel(dt);
      this.cameraRig.update(player, dt, input.look);
      this.audio.update(player, { silent: true, rain: this.rain });
      return;
    }
    if (this.rewinding) { this.rewinding = false; this.hud.setRewind(false); this.acc = 0; }

    let impact = 0;
    if (frozen) {
      player.controls(dt, { steer: 0, throttle: 0, brake: 0, handbrake: 1 }, opts);
      const thr = input.throttle;
      player.throttle = thr;
      player.rpm = lerp(player.rpm, player.spec.idle + thr * (player.spec.redline * 0.75 - player.spec.idle), 1 - Math.exp(-dt * 6));
    } else {
      this.acc += dt;
      let steps = 0;
      const inp = { steer: input.steer, throttle: input.throttle, brake: input.brake, handbrake: input.handbrake };
      while (this.acc >= STEP && steps < 8) {
        player.step(STEP, inp, opts);
        impact = Math.max(impact, player.collideStatic(this.colliders));
        if (race) for (const r of race.racers) impact = Math.max(impact, this.collideRacer(r));
        this.acc -= STEP;
        steps++;
      }
      if (steps === 8) this.acc = 0;
    }

    // Traffic & interactions
    this.traffic.update(dt, player, this.camera.position);
    const ti = this.traffic.interact(player);
    impact = Math.max(impact, ti.impact);
    if (ti.nearMiss && !race) this.skills.nearMiss(ti.nearMiss);
    if (impact > 3) {
      this.audio.impact(impact);
      this.cameraRig.shake = Math.min(0.6, impact * 0.03);
      for (let k = 0; k < Math.min(30, impact * 2); k++) {
        this.sparks.emit(player.pos.x + player.fwd.x * 2, player.pos.y, player.pos.z + player.fwd.z * 2,
          (Math.random() - 0.5) * 8, Math.random() * 5, (Math.random() - 0.5) * 8, 0.4 + Math.random() * 0.3, 0.25, 0.05, 1, 0.7, 0.3, 1, 9, 1);
      }
      if (impact > 9) this.skills.crash();
    }
    // Smashables
    if (!frozen) {
      const hits = this.smash.check(player.circles(this.circles), player.vel);
      for (const h of hits) {
        const mass = h.type.opts.mass;
        player.vel.multiplyScalar(1 - mass);
        this.audio.smash();
        if (h.type.opts.points) this.skills.wreck(h.type.opts.name, h.type.opts.points);
      }
    }
    this.smash.update(dt, player.pos);

    // Water / out of bounds
    if (player.inWater > 1.2 || Math.abs(player.pos.x) > 1990 || Math.abs(player.pos.z) > 1990) {
      this.hud.toast('落水了！', '已將你送回道路', '#2ec4ff');
      this.resetToRoad();
    }

    // Record rewind snapshots (~10 s)
    if (!frozen) {
      this.rewindBuf.push({
        pos: player.pos.clone(), quat: player.quat.clone(), vel: player.vel.clone(), ang: player.angVel.clone(),
        gear: player.gear, rpm: player.rpm, race: ev.snapshot(),
      });
      if (this.rewindBuf.length > 600) this.rewindBuf.shift();
    }

    ev.update(dt, player, input);
    this.skills.update(dt, player, !race || race.state === 'racing');
    this.emitEffects(dt);
    this.syncPlayerModel(dt);
    this.cameraRig.update(player, dt, input.look);
    this.audio.update(player, { rain: this.rain });

    this.save.distance += player.speed * dt;
    this.autosave += dt;
    if (this.autosave > 20) { this.autosave = 0; writeSave(this.save); }
  }

  collideRacer(r) {
    const fx = -Math.sin(r.heading), fz = -Math.cos(r.heading);
    const half = r.dims.L / 2 - r.dims.W / 2;
    let hit = 0;
    for (const o of [-half, half]) hit = Math.max(hit, this.player.collideMoving(r.x + fx * o, r.z + fz * o, r.dims.W / 2, r.vx, r.vz));
    if (hit > 1) r.v *= 0.9;
    return hit;
  }

  emitEffects(dt) {
    const p = this.player;
    const right = p.right;
    for (let i = 0; i < 4; i++) {
      const w = p.wheels[i];
      if (!w.contact) { this.skids.cut(i); continue; }
      const surf = w.surface;
      if (surf === SURF.ASPHALT) {
        if (w.slip > 0.25) {
          this.skids.add(i, w.cp.x, w.cp.y + 0.03, w.cp.z, right.x, right.z, p.dims.tireW * 0.5, Math.min(0.55, w.slip * 0.6));
          if (!w.front && Math.random() < w.slip * 0.9) {
            this.smoke.emit(w.cp.x, w.cp.y + 0.3, w.cp.z, p.vel.x * 0.25 + (Math.random() - 0.5), 0.6 + Math.random() * 0.8, p.vel.z * 0.25 + (Math.random() - 0.5),
              1.1 + Math.random() * 0.8, 0.8, 3.6 + Math.random() * 2, 0.9, 0.9, 0.92, 0.28, -0.2, 1.4);
          }
        } else this.skids.cut(i);
      } else if (surf === SURF.WATER || w.water > 0.05) {
        if (p.speed > 4 && Math.random() < 0.8) this.smoke.emit(w.cp.x, Math.max(w.cp.y, WATER_LEVEL) + 0.2, w.cp.z, (Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 3, 0.8, 0.6, 2.5, 0.85, 0.93, 1, 0.6, 9, 1);
      } else {
        const sp = p.speed;
        const dusty = surf === SURF.DIRT || surf === SURF.SAND || surf === SURF.SNOW;
        const amount = clamp(sp / 30, 0, 1) * (dusty ? 0.5 : 0.12) + w.slip * 0.6;
        if (sp > 5 && !w.front && Math.random() < amount) {
          const c = surf === SURF.SAND ? [0.85, 0.78, 0.6] : surf === SURF.SNOW ? [0.95, 0.96, 1] : surf === SURF.DIRT ? [0.6, 0.47, 0.33] : [0.5, 0.47, 0.36];
          this.smoke.emit(w.cp.x, w.cp.y + 0.2, w.cp.z, p.vel.x * 0.15 + (Math.random() - 0.5) * 2, 0.5 + Math.random(), p.vel.z * 0.15 + (Math.random() - 0.5) * 2,
            1 + Math.random(), 0.8, 3 + Math.random() * 2.5, c[0], c[1], c[2], dusty ? 0.35 : 0.22, -0.1, 1);
        }
        if (w.slip > 0.3 || surf === SURF.SNOW || surf === SURF.SAND) this.skids.add(i, w.cp.x, w.cp.y + 0.03, w.cp.z, right.x, right.z, p.dims.tireW * 0.5, 0.25, surf === SURF.SNOW ? 0.55 : 0.12);
        else this.skids.cut(i);
      }
    }
  }

  syncPlayerModel() {
    const p = this.player, m = this.playerModel;
    if (!m) return;
    m.root.position.copy(p.pos);
    m.root.quaternion.copy(p.quat);
    if (this.previewSpec) return;
    const R = p.dims.wheelR;
    for (let i = 0; i < m.wheels.length; i++) {
      const w = m.wheels[i], pw = p.wheels[i];
      w.pivot.position.y = -(pw.len - R);
      w.pivot.rotation.y = pw.front ? -p.steerAngle : 0;
      w.spin.rotation.x = pw.angle;
    }
  }
}

const game = new Game();
game.init().catch((err) => {
  console.error(err);
  document.getElementById('load-text').textContent = '載入失敗：' + err.message;
});
