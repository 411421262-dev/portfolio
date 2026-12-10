// Game bootstrap, main loop, mission flow, menus, save data.
import * as THREE from 'three';
import { Terrain, makeWater, makeDetailTexture } from './terrain.js';
import { CollisionWorld, NavGrid } from './collision.js';
import { World } from './world.js';
import { Atmosphere } from './sky.js';
import { Input } from './input.js';
import { GameAudio } from './audio.js';
import { Effects } from './effects.js';
import { makeTextures } from './textures.js';
import { Player } from './player.js';
import { PlayerWeapons, WEAPONS } from './weapons.js';
import { Soldier, Encounter } from './soldiers.js';
import { Combat } from './combat.js';
import { Jeep, Armored, Heli } from './vehicles.js';
import { HUD } from './hud.js';
import { MISSIONS, SPEAKERS, outpostSpecs, DEATH_QUOTES } from './missions.js';
import { LOC, AREAS } from './layout.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const $ = (id) => document.getElementById(id);
const nextFrame = () => new Promise((r) => setTimeout(r, 20));
const SAVE_KEY = 'daybreak-save-v1';
const SET_KEY = 'daybreak-settings-v1';

const DIFFS = [
  { name: '新兵', dmg: 0.5, acc: 0.65, enemyHp: 0.85, detect: 0.7, pause: 1.35, tokens: 2 },
  { name: '正規', dmg: 0.9, acc: 0.9, enemyHp: 1.0, detect: 1.0, pause: 1.0, tokens: 3 },
  { name: '老兵', dmg: 1.5, acc: 1.2, enemyHp: 1.1, detect: 1.3, pause: 0.75, tokens: 4 },
];

class Game {
  constructor() {
    this.canvas = $('game');
    this.time = 0;
    this.soldiers = [];
    this.vehicles = [];
    this.interactables = [];
    this.markers = [];
    this.customMarker = null;
    this.mode = 'loading';
    this.paused = false;
    this.deaths = 0;
    this.shakeK = 0;
    this.pathBudget = 3;
    this.enemyGrenadeT = 0;
    this.dialog = [];
    this.dialogT = 0;
    this.runner = null;
    this.missionIdx = -1;
    this.encounters = {};
    this.stats = { kills: 0, headshots: 0, shots: 0, hits: 0, xp: 0 };
    this.mStats = null;
    this.settings = Object.assign({ sens: 1, fov: 74, vol: 0.8, diff: 1, quality: 2, voice: true, invertY: false, showFps: false }, JSON.parse(localStorage.getItem(SET_KEY) || '{}'));
    this.state = this.loadSave() || this.freshState();
  }

  freshState() { return { mission: 0, outposts: {}, intel: [], uav: false, finished: false, xp: 0, kills: 0 }; }
  loadSave() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { return null; } }
  save() {
    this.state.xp = this.stats.xp; this.state.kills = this.stats.kills;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.state)); } catch { /* ignore */ }
  }
  saveSettings() { try { localStorage.setItem(SET_KEY, JSON.stringify(this.settings)); } catch { /* ignore */ } }
  get diff() { return DIFFS[this.settings.diff] || DIFFS[1]; }

  async progress(text, k) { $('load-text').textContent = text; $('load-fill').style.width = `${k * 100}%`; await nextFrame(); }

  // ------------------------------------------------------------ init
  async init() {
    const R = (this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' }));
    R.outputColorSpace = THREE.SRGBColorSpace;
    R.toneMapping = THREE.ACESFilmicToneMapping;
    R.toneMappingExposure = 1.0;
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, 1, 0.08, 3500);
    this.camera.rotation.order = 'YXZ';
    this.resize();
    window.addEventListener('resize', () => this.resize());

    await this.progress('產生材質…', 0.05);
    this.T = makeTextures();
    await this.progress('建立地形…', 0.12);
    this.terrain = new Terrain();
    await this.progress('繪製地表…', 0.25);
    this.scene.add(this.terrain.buildMesh(makeDetailTexture()));
    this.water = makeWater();
    this.scene.add(this.water);
    this.atmo = new Atmosphere(this.scene, R);
    const pm = new THREE.PMREMGenerator(R);
    this.envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTex;
    await this.progress('建造城鎮、港口與要塞…', 0.42);
    this.coll = new CollisionWorld(this.terrain);
    this.world = new World(this.scene, this.terrain, this.coll, this.T);
    this.world.build();
    this.interactables.push(...this.world.interactables);
    await this.progress('計算導航網格…', 0.62);
    this.nav = new NavGrid(this.coll);
    this.nav.build();
    await this.progress('準備武器與音效…', 0.75);
    this.input = new Input(this.canvas);
    this.audio = new GameAudio();
    this.audio.setVolume(this.settings.vol);
    this.atmo.onThunder = () => this.audio.thunder();
    this.fx = new Effects(this.scene, this.T, this.terrain, this.audio);
    this.player = new Player(this);
    this.weapons = new PlayerWeapons(this);
    this.weapons.vm.scene.environment = this.envTex;
    this.combat = new Combat(this);
    this.hud = new HUD(this);
    const G = this;
    this.playerEntity = {
      isPlayer: true,
      get pos() { return G.player.pos; },
      get alive() { return !G.player.dead; },
      get firing() { return G.time - (G.lastPlayerShot || -9) < 1.5; },
      aimPoint(out) { return G.player.chestPos(out); },
    };
    await this.progress('繪製戰術地圖…', 0.84);
    this.hud.buildMapImage();
    await this.progress('部署部隊與車輛…', 0.9);
    for (const s of this.world.vehicleSpawns) new Jeep(this, s);
    for (const [x, z, r] of [[-120, 212, 0.4], [-330, -30, 1.2], [-15, 55, 2.0], [318, -55, -0.5], [-70, -175, 3.0], [-250, 400, 0.8], [270, -300, 1.0]]) new Jeep(this, { x, z, yaw: r });
    const sp = this.world.spots.fobSpawn;
    this.player.spawn(sp.x, sp.z, 0.77);
    this.allies = [
      new Soldier(this, { type: 'ally', team: 'ally', name: '霍克上尉', x: sp.x + 3, z: sp.z + 2, slot: 0 }),
      new Soldier(this, { type: 'allySniper', team: 'ally', name: '莫羅下士', x: sp.x - 3, z: sp.z + 2, slot: 1 }),
    ];
    this.soldiers.push(...this.allies);
    this.fobGuards = this.world.spots.fobGuards.map(([x, z]) => {
      const s = new Soldier(this, { type: 'guard', team: 'ally', x, z, static: true, yaw: Math.random() * 6 });
      s.state = 'guard';
      this.soldiers.push(s);
      return s;
    });
    this.applyOutpostState();
    this.applySettings();
    this.weapons.give(0, 'k4');
    this.weapons.give(1, 'p17');
    this.weapons.equip(0, true);
    this.atmo.setTime(17.4);
    this.world.setNight(this.atmo.night);
    await this.progress('編譯著色器…', 0.96);
    this.camera.position.set(-170, 120, 400);
    this.camera.lookAt(-170, 20, 170);
    R.compile(this.scene, this.camera);
    R.render(this.scene, this.camera);
    this.bindUI();
    this.input.onLockChange = (locked) => this.onLockChange(locked);
    $('loading').classList.add('hidden');
    this.showTitle();
    this.last = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio, this.settings.quality >= 2 ? 1.5 : this.settings.quality === 1 ? 1 : 0.8);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  applySettings() {
    const s = this.settings;
    this.audio.setVolume(s.vol);
    const shadows = s.quality > 0;
    this.renderer.shadowMap.enabled = shadows;
    this.atmo.sun.castShadow = shadows;
    const ms = s.quality >= 2 ? 2048 : 1024;
    if (this.atmo.sun.shadow.mapSize.x !== ms) {
      this.atmo.sun.shadow.mapSize.set(ms, ms);
      if (this.atmo.sun.shadow.map) { this.atmo.sun.shadow.map.dispose(); this.atmo.sun.shadow.map = null; }
    }
    this.scene.traverse((o) => { if (o.material && o.material.needsUpdate !== undefined && o.isMesh) o.material.needsUpdate = true; });
    this.resize();
  }

  applyOutpostState() {
    this.outpostEnc = {};
    for (const k of Object.keys(this.world.outposts)) {
      if (this.state.outposts[k]) this.world.flags[k].setTeam('ally');
    }
  }

  // ------------------------------------------------------------ UI binding
  bindUI() {
    const click = (id, fn) => $(id).addEventListener('click', () => { this.audio.init(); this.audio.ui('click'); fn(); });
    click('btn-new', () => {
      if (this.state.mission > 0 && !confirm('開始新戰役會覆蓋目前進度，確定嗎？')) return;
      const keepSettings = this.state;
      this.state = this.freshState();
      void keepSettings;
      this.resetWorldProgress();
      this.save();
      this.showBriefing(0);
    });
    click('btn-continue', () => {
      if (this.state.mission >= MISSIONS.length) { this.enterFreeRoam(true); return; }
      this.showBriefing(this.state.mission);
    });
    click('btn-select', () => this.toggleMissionSelect());
    click('btn-settings', () => this.openPanel('settings', 'title-screen'));
    click('btn-controls', () => this.openPanel('controls', 'title-screen'));
    click('btn-deploy', () => this.beginMission(this.briefIdx, true));
    click('btn-freeroam', () => this.beginFreeRoamToMission(this.briefIdx));
    click('btn-resume', () => this.resume());
    click('btn-checkpoint', () => { $('pause').classList.add('hidden'); this.respawn(); });
    click('btn-p-settings', () => this.openPanel('settings', 'pause'));
    click('btn-p-controls', () => this.openPanel('controls', 'pause'));
    click('btn-quit', () => { this.save(); this.showTitle(); });
    click('btn-respawn', () => this.respawn());
    click('btn-complete-next', () => this.afterComplete());
    click('btn-settings-close', () => { this.saveSettings(); this.applySettings(); this.closePanel('settings'); });
    click('btn-controls-close', () => this.closePanel('controls'));
    $('click-resume').addEventListener('click', () => { this.audio.init(); this.input.lock(); });
    // settings inputs
    const bindRange = (id, key, fmt) => {
      const el = $(id), v = $(id + '-v');
      el.value = this.settings[key];
      v.textContent = fmt(this.settings[key]);
      el.addEventListener('input', () => { this.settings[key] = Number(el.value); v.textContent = fmt(this.settings[key]); if (key === 'vol') this.audio.setVolume(this.settings.vol); if (key === 'fov') this.camera.fov = this.settings.fov; });
    };
    bindRange('set-sens', 'sens', (v) => v.toFixed(2));
    bindRange('set-fov', 'fov', (v) => `${v}°`);
    bindRange('set-vol', 'vol', (v) => `${Math.round(v * 100)}%`);
    const sel = (id, key) => { const el = $(id); el.value = String(this.settings[key]); el.addEventListener('change', () => { this.settings[key] = Number(el.value); }); };
    sel('set-diff', 'diff'); sel('set-quality', 'quality');
    const chk = (id, key) => { const el = $(id); el.checked = !!this.settings[key]; el.addEventListener('change', () => { this.settings[key] = el.checked; }); };
    chk('set-voice', 'voice'); chk('set-invert', 'invertY'); chk('set-fps', 'showFps');
    // map
    const mc = $('map-canvas');
    mc.addEventListener('mousedown', (e) => {
      if (e.button === 0) { const [x, z] = this.hud.mapToWorld(mc, e); this.customMarker = { pos: new THREE.Vector3(x, this.terrain.heightAt(x, z), z), label: '路標', kind: 'custom' }; }
      else if (e.button === 2) this.customMarker = null;
      this.hud.drawFullMap(mc);
    });
    window.addEventListener('keydown', (e) => {
      if (this.mode === 'map' && (e.code === 'KeyM' || e.code === 'Escape')) { e.preventDefault(); this.closeMap(); }
    });
  }

  openPanel(id, from) { this.panelFrom = from; $(from).classList.add('hidden'); $(id).classList.remove('hidden'); }
  closePanel(id) { $(id).classList.add('hidden'); $(this.panelFrom).classList.remove('hidden'); }

  toggleMissionSelect() {
    const box = $('mission-select');
    if (!box.classList.contains('hidden')) { box.classList.add('hidden'); return; }
    box.innerHTML = '';
    MISSIONS.forEach((m, i) => {
      const b = document.createElement('button');
      b.textContent = `${m.num} · ${m.title}　${m.en}`;
      b.addEventListener('click', () => { this.audio.init(); this.showBriefing(i); });
      box.appendChild(b);
    });
    box.classList.remove('hidden');
  }

  // ------------------------------------------------------------ screens & modes
  hideScreens() { for (const id of ['title-screen', 'briefing', 'pause', 'settings', 'controls', 'map-screen', 'death-screen', 'complete-screen', 'credits', 'click-resume']) $(id).classList.add('hidden'); }

  showTitle() {
    this.mode = 'title';
    this.input.unlock();
    this.hideScreens();
    this.hud.show(false);
    $('title-screen').classList.remove('hidden');
    $('btn-continue').classList.toggle('hidden', !(this.state.mission > 0));
    $('btn-continue').textContent = this.state.mission >= MISSIONS.length ? '繼續（自由探索）' : `繼續戰役：${MISSIONS[this.state.mission].num} ${MISSIONS[this.state.mission].title}`;
    $('mission-select').classList.add('hidden');
    this.runner = null;
    this.atmo.overcast = 0.1; this.atmo.rain = 0;
    this.atmo.setTime(17.4);
    this.world.setNight(this.atmo.night);
    this.titleT = 0;
  }

  showBriefing(i) {
    this.briefIdx = i;
    const m = MISSIONS[i];
    this.hideScreens();
    this.mode = 'briefing';
    this.input.unlock();
    $('brief-num').textContent = `${m.num} · ${m.en}`;
    $('brief-title').textContent = m.title;
    $('brief-meta').textContent = `${m.date}　|　${m.place}`;
    $('brief-text').textContent = m.brief;
    $('brief-objs').innerHTML = m.objs.map((o) => `<li>${o}</li>`).join('');
    this.chosenPrimary = m.loadout[0];
    const box = $('brief-primary');
    const renderLoadout = () => {
      box.innerHTML = '';
      for (const id of ['k4', 'k4s', 'v9', 'm12', 'l60', 'r338', 'm7']) {
        const b = document.createElement('button');
        b.textContent = WEAPONS[id].name + (id === m.loadout[0] ? '（建議）' : '');
        b.classList.toggle('sel', id === this.chosenPrimary);
        b.addEventListener('click', () => { this.audio.init(); this.audio.ui('click'); this.chosenPrimary = id; renderLoadout(); });
        box.appendChild(b);
      }
      $('brief-loadout').innerHTML = [this.chosenPrimary, m.loadout[1]].map((id) => WEAPONS[id].name).join('<br>') + '<br>破片手榴彈 ×4';
    };
    renderLoadout();
    $('briefing').classList.remove('hidden');
    $('btn-freeroam').classList.toggle('hidden', this.missionIdx === -2);
  }

  fade(on) { $('fade').style.opacity = on ? 1 : 0; }

  beginMission(i, deploy) {
    const m = MISSIONS[i];
    this.hideScreens();
    this.fade(true);
    this.audio.init();
    this.input.lock();
    this.pendingMission = null;
    setTimeout(() => {
      this.clearMissionStuff();
      this.missionIdx = i;
      this.state.mission = Math.max(this.state.mission, i);
      if (deploy || this.mode !== 'play') {
        this.player.inVehicle = null;
        this.player.spawn(m.insert.x, m.insert.z, m.insert.yaw);
        for (const a of this.allies) { a.teleportNear(); a.model.root.visible = true; }
        if (!this.vehicles.some((v) => v instanceof Jeep && v.alive && v.pos.distanceTo(this.player.pos) < 90)) {
          const a = m.insert.yaw + Math.PI / 2;
          const x = m.insert.x + Math.sin(a) * 8, z = m.insert.z + Math.cos(a) * 8;
          const w = this.nav.nearestWalkable(x, z, 10) || [x, z];
          new Jeep(this, { x: w[0], z: w[1], yaw: m.insert.yaw });
        }
      }
      this.atmo.overcast = m.overcast; this.atmo.rain = m.rain;
      this.atmo.setTime(m.time);
      this.world.setNight(this.atmo.night);
      this.state.uav = this.state.uav || i >= 2;
      this.weapons.give(0, this.chosenPrimary || m.loadout[0]);
      this.weapons.give(1, m.loadout[1]);
      this.weapons.grenades = this.weapons.maxGrenades;
      this.weapons.equip(0, true);
      this.player.health = this.player.maxHealth;
      this.mStats = { kills: 0, headshots: 0, shots: this.stats.shots, hits: this.stats.hits, t0: this.time, deaths: this.deaths };
      this.mode = 'play';
      this.hud.show(true);
      this.runner = m.script(this);
      this.runner.next();
      this.hud.banner(m.title, `${m.num} · ${m.en}`);
      this.fade(false);
    }, 850);
  }

  beginFreeRoamToMission(i) {
    this.hideScreens();
    this.audio.init();
    this.input.lock();
    if (this.mode !== 'play') {
      const sp = this.world.spots.fobSpawn;
      this.player.spawn(sp.x, sp.z, 0.77);
      for (const a of this.allies) a.teleportNear();
      this.atmo.overcast = 0.15; this.atmo.rain = 0;
      this.atmo.setTime(MISSIONS[i].time);
      this.world.setNight(this.atmo.night);
    }
    this.mode = 'play';
    this.hud.show(true);
    this.pendingMission = i;
    this.missionIdx = -1;
    const m = MISSIONS[i];
    this.setObjective(`自由行動 · 前往任務地點開始「${m.title}」`);
    this.objSub('解放敵軍哨站、收集情報，或直接前往任務標記');
  }

  enterFreeRoam(fromTitle = false) {
    this.hideScreens();
    this.audio.init();
    this.input.lock();
    if (fromTitle) {
      const sp = this.world.spots.fobSpawn;
      this.player.spawn(sp.x, sp.z, 0.77);
      for (const a of this.allies) a.teleportNear();
      this.atmo.overcast = 0.2; this.atmo.rain = 0; this.atmo.setTime(10);
      this.world.setNight(this.atmo.night);
    }
    this.mode = 'play';
    this.hud.show(true);
    this.pendingMission = null;
    this.missionIdx = -1;
    this.setObjective('自由探索 · 解放半島上的敵軍哨站');
    this.objSub(`哨站 ${Object.keys(this.state.outposts).length}/4 · 情報 ${this.state.intel.length}/${this.world.intel.length}`);
  }

  clearMissionStuff() {
    this.markers = [];
    this.dialog = [];
    this.timers = [];
    this.hud.setTimer(null);
    for (const it of this.interactables.filter((q) => q.mission)) this.removeInteract(it);
  }

  missionComplete(i) {
    const m = MISSIONS[i];
    this.runner = null;
    this.missionIdx = -1;
    this.state.mission = Math.max(this.state.mission, i + 1);
    this.addXP(1000, false);
    this.save();
    const ms = this.mStats;
    const shots = this.stats.shots - ms.shots, hits = this.stats.hits - ms.hits;
    const dur = this.time - ms.t0;
    $('complete-title').textContent = `${m.num} · ${m.title}`;
    $('complete-stats').innerHTML = [
      ['擊殺', ms.kills], ['爆頭', ms.headshots], ['命中率', shots ? `${Math.round((hits / shots) * 100)}%` : '—'],
      ['陣亡次數', this.deaths - ms.deaths], ['任務時間', `${Math.floor(dur / 60)}:${String(Math.floor(dur % 60)).padStart(2, '0')}`], ['難度', this.diff.name],
    ].map(([a, b]) => `<div><span>${a}</span><span>${b}</span></div>`).join('');
    this.audio.ui('obj');
    setTimeout(() => {
      this.input.unlock();
      this.mode = 'complete';
      $('complete-screen').classList.remove('hidden');
    }, 1500);
    this.hud.bigMessage('任務完成', m.title, 2.5);
  }

  afterComplete() {
    $('complete-screen').classList.add('hidden');
    if (this.state.finale && this.state.mission >= MISSIONS.length && !this.state.finished) { this.state.finished = true; this.save(); this.rollCredits(); return; }
    if (this.state.mission < MISSIONS.length) this.showBriefing(this.state.mission);
    else this.enterFreeRoam(false);
  }

  rollCredits() {
    this.mode = 'credits';
    this.hideScreens();
    const el = $('credits-roll');
    el.innerHTML = `<h1>破曉行動</h1>
「雷鳴」被成功解除。瓦塔集團在卡瓦爾半島的指揮體系隨之瓦解，殘部在數日內陸續投降。

三天後，第一批救援物資抵達維斯塔鎮。
米拉・科瓦奇博士協助聯軍拆解了其餘的彈頭原型。

官方紀錄中，這場行動從未發生。
但半島上的人們記得那個黎明。

<h3>聯合特遣隊「渡鴉」</h3>葛蘭特・霍克 上尉
薇拉・莫羅 下士
「渡鴉-3」 中士
<h3>指揮</h3>瞭望塔 · 飛鷹-6
<h3>特別感謝</h3>你——玩家
<h3>技術</h3>Three.js · Web Audio · 程序生成地形 · 純本機執行

本作所有人物、組織、地點皆為虛構。
\n\n\n<small>戰役完成。你可以繼續在半島上自由探索、解放剩餘的哨站。</small>`;
    $('credits').classList.remove('hidden');
    let y = window.innerHeight;
    const step = () => {
      if (this.mode !== 'credits') return;
      y -= 0.9;
      el.style.top = `${y}px`;
      if (y < -el.offsetHeight) { this.enterFreeRoam(false); return; }
      requestAnimationFrame(step);
    };
    step();
    $('credits').onclick = () => { this.enterFreeRoam(false); };
  }

  resetWorldProgress() {
    for (const k of Object.keys(this.world.outposts)) this.world.flags[k].setTeam('enemy');
    for (const it of this.world.intel) { it.taken = false; it.mesh.visible = true; if (!this.interactables.includes(it)) this.interactables.push(it); }
  }

  // ------------------------------------------------------------ pause / lock
  onLockChange(locked) {
    if (locked) {
      $('click-resume').classList.add('hidden');
      if (this.mode === 'play') this.paused = false;
      return;
    }
    if (this.mode === 'play' && !this.player.dead && !this._mapOpen) this.pause();
  }

  pause() {
    this.paused = true;
    this.mode = 'paused';
    this.hideScreens();
    $('pause').classList.remove('hidden');
    $('pause-obj').textContent = $('obj-text').textContent;
    $('pause-stats').textContent = `擊殺 ${this.stats.kills} · 爆頭 ${this.stats.headshots} · XP ${this.stats.xp} · 哨站 ${Object.keys(this.state.outposts).length}/4 · 情報 ${this.state.intel.length}/${this.world.intel.length}`;
    if (window.speechSynthesis) speechSynthesis.pause();
  }

  resume() {
    this.hideScreens();
    this.mode = 'play';
    this.paused = false;
    this.input.lock();
    if (window.speechSynthesis) speechSynthesis.resume();
    setTimeout(() => { if (!this.input.locked && this.mode === 'play') $('click-resume').classList.remove('hidden'); }, 400);
  }

  openMap() {
    this._mapOpen = true;
    this.mode = 'map';
    this.input.unlock();
    $('map-screen').classList.remove('hidden');
    $('map-legend').innerHTML = [
      ['#f2c14e', '任務目標'], ['#7fc8ff', '自訂路標'], ['#6fd38a', '友軍 / 已解放哨站'], ['#ff7a6a', '敵軍哨站'], ['#e8eadf', '可駕駛車輛'],
    ].map(([c, t]) => `<div><i style="background:${c}"></i>${t}</div>`).join('') +
      `<div style="margin-top:14px;color:#aaa">哨站 ${Object.keys(this.state.outposts).length}/4 · 情報 ${this.state.intel.length}/${this.world.intel.length}</div>`;
    this.hud.drawFullMap($('map-canvas'));
  }
  closeMap() {
    $('map-screen').classList.add('hidden');
    this.mode = 'play';
    this._mapOpen = false;
    this.input.lock();
    setTimeout(() => { if (!this.input.locked && this.mode === 'play') $('click-resume').classList.remove('hidden'); }, 400);
  }

  // ------------------------------------------------------------ game API (used by missions)
  setObjective(text) { this.hud.objective(this.missionIdx >= 0 ? `${MISSIONS[this.missionIdx].num} · ${MISSIONS[this.missionIdx].title}` : '自由行動', text); }
  objSub(t) { this.hud.objSub(t); }
  setMarkers(list) { this.markers = list; }
  markerList() {
    const out = this.markers.slice();
    if (this.pendingMission != null) { const m = MISSIONS[this.pendingMission]; out.push({ pos: new THREE.Vector3(m.insert.x, this.terrain.heightAt(m.insert.x, m.insert.z), m.insert.z), label: `${m.num} ${m.title}` }); }
    if (this.customMarker) out.push(this.customMarker);
    return out;
  }

  queueLines(lines) { for (const [who, text] of lines) this.dialog.push({ who, text }); }
  say(who, text) { this.dialog.push({ who, text }); }
  talking() { return this.dialog.length > 0 || this.dialogT > 0; }
  updateDialog(dt) {
    if (this.dialogT > 0) { this.dialogT -= dt; return; }
    const d = this.dialog.shift();
    if (!d) return;
    const sp = SPEAKERS[d.who] || { name: d.who, cls: '' };
    const dur = Math.max(2.2, d.text.length * 0.145 + 0.7);
    this.dialogT = dur;
    this.hud.subtitle(sp.name, d.text, sp.cls, dur + 0.4);
    this.audio.radio();
    if (this.settings.voice && window.speechSynthesis) {
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(d.text);
        const voices = speechSynthesis.getVoices();
        const v = voices.find((q) => /zh[-_]TW/i.test(q.lang)) || voices.find((q) => /zh/i.test(q.lang));
        if (v) u.voice = v;
        u.lang = v ? v.lang : 'zh-TW';
        u.pitch = sp.pitch ?? 1; u.rate = (sp.rate ?? 1) * 1.15; u.volume = this.settings.vol;
        speechSynthesis.speak(u);
      } catch { /* ignore */ }
    }
  }

  introCard(lines) { this.hud.introCard(lines); }

  addInteract(o) {
    const it = { id: o.id || 'm' + Math.random(), pos: o.pos.clone(), radius: o.radius || 2.4, text: o.text, hold: o.hold ?? 1, kind: 'mission', onUse: o.onUse, repeat: !!o.repeat, mission: true };
    this.interactables.push(it);
    return it;
  }
  removeInteract(it) { const i = this.interactables.indexOf(it); if (i >= 0) this.interactables.splice(i, 1); }

  fixSpawn(s) {
    if (s.static) return s;
    const w = this.nav.nearestWalkable(s.x, s.z, 8);
    if (w) { s.x = w[0]; s.z = w[1]; }
    return s;
  }
  encounter(id, specs) {
    const e = new Encounter(this, id, specs.map((s) => this.fixSpawn({ ...s })));
    this.encounters[id] = e;
    return e;
  }

  spawnWave(center, n, types) {
    const specs = [];
    const cam = this.camera.position;
    for (let i = 0; i < n; i++) {
      let best = null;
      for (let k = 0; k < 10; k++) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * 14;
        const x = center.x + Math.cos(a) * r, z = center.z + Math.sin(a) * r;
        if (!this.nav.walkable(x, z)) continue;
        best = [x, z];
        const y = this.terrain.heightAt(x, z) + 1.5;
        if (!this.coll.lineOfSight(cam.x, cam.y, cam.z, x, y, z)) break;
      }
      if (best) specs.push({ x: best[0], z: best[1], type: types[i % types.length] });
    }
    const e = this.encounter('wave' + Math.random(), specs).spawn();
    for (const s of e.soldiers) { s.enterCombat(this.playerEntity, this.player.pos.clone()); s.repositionT = 0; }
    return e;
  }

  spawnCivilian(pos, name) {
    const s = new Soldier(this, { type: 'civilian', team: 'civ', name, x: pos.x, z: pos.z, y: pos.y, static: true, invuln: true });
    s.state = 'civ';
    this.soldiers.push(s);
    return s;
  }

  spawnCrate(pos, label) {
    const g = this.coll.groundAt(pos.x, pos.z, pos.y + 50);
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 1.0), new THREE.MeshStandardMaterial({ map: this.T.milcrate, roughness: 0.8 }));
    m.position.set(pos.x, g + 0.45, pos.z);
    m.castShadow = m.receiveShadow = true;
    this.scene.add(m);
    const smoke = { t: 0 };
    this.coll.addBox(pos.x, g + 0.45, pos.z, 0.8, 0.45, 0.5, 0, 'solid').surf = 'wood';
    this.world.animated.push((t, dt) => { smoke.t -= dt; if (smoke.t < 0) { smoke.t = 0.15; this.fx.smoke.spawn(pos.x + 1.2, g + 0.3, pos.z, 0.2, 1.6, 0.1, 3.5, 0.4, 2.2, 0.85, 0.35, 0.3, 0.55, -0.2, 0.3); } });
    return { pos: new THREE.Vector3(pos.x, g + 0.9, pos.z), mesh: m, label };
  }

  spawnArmored(opts) { return new Armored(this, opts); }
  spawnHeli(opts) { return new Heli(this, opts); }

  spawnWarhead(pos) {
    const g = new THREE.Group();
    g.position.copy(pos);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.6, 16), new THREE.MeshStandardMaterial({ color: 0x5a6068, roughness: 0.4, metalness: 0.7 }));
    body.rotation.z = Math.PI / 2; body.position.y = 0.75; g.add(body);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.8, 16), body.material);
    cone.rotation.z = -Math.PI / 2; cone.position.set(1.2, 0.75, 0); g.add(cone);
    const cradle = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, 1.0), new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.7 }));
    cradle.position.y = 0.15; g.add(cradle);
    const lightMat = new THREE.MeshBasicMaterial({ color: 0xff2a1a, toneMapped: false });
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.05), lightMat);
    panel.position.set(0, 0.9, 0.46); g.add(panel);
    this.scene.add(g);
    this.coll.addBox(pos.x, pos.y + 0.6, pos.z, 1.2, 0.6, 0.5, 0, 'solid').surf = 'metal';
    let t = 0;
    return {
      update: (dt, left) => {
        t += dt;
        const rate = left < 30 ? 10 : left < 60 ? 6 : 3;
        lightMat.color.setHex(Math.sin(t * rate) > 0 ? 0xff2a1a : 0x330a08);
        if (Math.sin(t * rate) > 0.95 && Math.random() < 0.3) this.audio.mech('beep');
      },
      disarm: () => { lightMat.color.setHex(0x22ff66); },
    };
  }

  checkpoint() {
    const P = this.player;
    const pos = (P.inVehicle ? P.inVehicle.pos : P.pos).clone();
    this.cp = { pos, yaw: P.yaw, slots: this.weapons.slots.map((w) => w && { ...w }), grenades: this.weapons.grenades };
    this.hud.toast('檢查點');
    this.save();
  }

  playerDied(text = null, sub = null) {
    const P = this.player;
    if (P.dead) return;
    P.dead = true;
    this.deaths++;
    if (P.inVehicle) this.exitVehicle(true);
    this.shake(0.5);
    this.audio.ui('fail');
    const q = DEATH_QUOTES[Math.floor(Math.random() * DEATH_QUOTES.length)];
    $('death-quote').innerHTML = text ? `${text}<small>${sub || ''}</small>` : `「${q[0]}」<small>${q[1]}</small>`;
    setTimeout(() => {
      this.input.unlock();
      this.mode = 'dead';
      $('death-screen').classList.remove('hidden');
    }, 1600);
  }

  failMission(text, sub) {
    this.combat.explode(this.player.pos.clone(), 1, 0, null, 3);
    this.hud.flashbang(1);
    this.player.health = 0;
    this.playerDied(text, sub);
  }

  respawn() {
    this.hideScreens();
    const P = this.player;
    const cp = this.cp;
    if (cp) {
      P.spawn(cp.pos.x, cp.pos.z, cp.yaw, this.coll.groundAt(cp.pos.x, cp.pos.z, cp.pos.y + 1.5));
      this.weapons.slots = cp.slots.map((w) => w && { ...w });
      this.weapons.grenades = cp.grenades;
      this.weapons.equip(0, true);
    } else {
      const sp = this.world.spots.fobSpawn;
      P.spawn(sp.x, sp.z, 0.77);
    }
    for (const p of this.combat.projectiles) this.scene.remove(p.mesh);
    this.combat.projectiles.length = 0;
    for (const s of this.soldiers) {
      if (!s.alive || s.team !== 'enemy') continue;
      if (s.pos.distanceTo(P.pos) < 45) { s.state = 'alert'; s.alertT = 6; s.awareness = 0.4; s.visible = false; s.target = null; s.seenTime = 0; }
    }
    for (const a of this.allies) a.teleportNear();
    this.mode = 'play';
    this.paused = false;
    this.input.lock();
    setTimeout(() => { if (!this.input.locked && this.mode === 'play') $('click-resume').classList.remove('hidden'); }, 400);
  }

  enterVehicle(v) {
    const P = this.player;
    P.inVehicle = v;
    P.crouched = false;
    this.weapons.ads = 0;
    this.weapons.reloading = false;
    this.hud.hint('W/S 油門/倒車 · A/D 轉向 · 空白鍵 手煞車 · E 下車', 4);
    this.audio.mech('swap');
  }

  exitVehicle(force = false) {
    const P = this.player, v = P.inVehicle;
    if (!v) return;
    if (!force && Math.abs(v.speed) > 6) { this.hud.hint('車速太快，無法下車', 1.5); return; }
    P.inVehicle = null;
    this.audio.setEngine(false);
    const side = new THREE.Vector3(Math.cos(v.yaw), 0, -Math.sin(v.yaw));
    let spot = null;
    for (const s of [-1, 1]) {
      const x = v.pos.x + side.x * 2.2 * s, z = v.pos.z + side.z * 2.2 * s;
      if (this.nav.walkable(x, z)) { spot = [x, z]; break; }
    }
    if (!spot) spot = this.nav.nearestWalkable(v.pos.x, v.pos.z, 8) || [v.pos.x + 3, v.pos.z];
    P.pos.set(spot[0], this.coll.groundAt(spot[0], spot[1], v.pos.y + 2), spot[1]);
    P.yaw = v.yaw;
    P.vel.set(0, 0, 0);
    for (const a of this.allies) a.teleportNear();
  }

  enemyTargets() {
    const out = [];
    if (!this.player.dead && this.mode === 'play') out.push(this.playerEntity);
    for (const a of this.soldiers) if (a.alive && a.team === 'ally' && a.down <= 0 && a.model.root.visible) out.push(a);
    return out;
  }
  allyTargets(s) {
    const out = [];
    for (const e of this.soldiers) if (e.alive && e.team === 'enemy' && e.model.root.visible && Math.abs(e.pos.x - s.pos.x) < 160 && Math.abs(e.pos.z - s.pos.z) < 160) out.push(e);
    return out;
  }

  alertNoise(pos, radius) {
    if (pos === this.player.pos) this.lastPlayerShot = this.time;
    for (const s of this.soldiers) if (s.alive && s.team === 'enemy') s.hearNoise(pos, radius);
  }
  markFiring(s) { s.lastFired = this.time; }
  // game-time timer (pauses with the game)
  after(sec, fn) { (this.timers || (this.timers = [])).push({ t: this.time + sec, fn }); }
  runTimers() {
    if (!this.timers || !this.timers.length) return;
    const due = this.timers.filter((q) => q.t <= this.time);
    if (!due.length) return;
    this.timers = this.timers.filter((q) => q.t > this.time);
    for (const q of due) q.fn();
  }
  shake(k) { this.shakeK = Math.min(1.5, this.shakeK + k); }

  onSoldierDeath(s) {
    if (s.team === 'enemy') this.combat.dropWeapon(s);
  }
  onPlayerKill(s, head, dist, melee = false, explosive = false) {
    this.stats.kills++;
    if (this.mStats) this.mStats.kills++;
    let xp = 100, label = '擊殺';
    if (head) { this.stats.headshots++; if (this.mStats) this.mStats.headshots++; xp += 50; label = '爆頭擊殺'; }
    if (melee) { xp += 50; label = '近戰擊殺'; }
    if (explosive) label = '爆炸擊殺';
    if (dist > 100) { xp += 50; label += ' · 遠距離'; }
    if (s.type === 'boss') { xp += 1000; label = '擊斃康拉德・瓦爾'; }
    this.addXP(xp, false);
    this.hud.toast(label, xp);
  }
  addXP(n, toast = false) { this.stats.xp += n; if (toast) this.hud.toast('', n); }

  // ------------------------------------------------------------ free roam systems
  updateOutposts() {
    if (this.frameN % 30 !== 0) return;
    const P = this.player.pos;
    for (const k of Object.keys(this.world.outposts)) {
      if (this.state.outposts[k]) continue;
      const o = this.world.outposts[k];
      const d = Math.hypot(o.center.x - P.x, o.center.z - P.z);
      let e = this.outpostEnc[k];
      if (!e && d < 280) {
        e = this.outpostEnc[k] = this.encounter('op-' + k, outpostSpecs(this, k)).spawn();
        e.onClear = () => {
          this.state.outposts[k] = true;
          this.world.flags[k].setTeam('ally');
          this.hud.banner('哨站已解放', LOC[k].name);
          this.addXP(500);
          this.hud.toast(`${LOC[k].name} 已解放`, 500);
          this.audio.ui('obj');
          this.save();
          if (this.missionIdx < 0 && this.pendingMission == null) this.objSub(`哨站 ${Object.keys(this.state.outposts).length}/4 · 情報 ${this.state.intel.length}/${this.world.intel.length}`);
        };
      }
    }
  }

  updateArea() {
    if (this.frameN % 20 !== 0) return;
    const P = this.player.pos;
    let cur = null;
    for (const [k, r] of AREAS) { const l = LOC[k]; if (Math.hypot(l.x - P.x, l.z - P.z) < r) { cur = k; break; } }
    if (cur !== this.area) {
      this.area = cur;
      if (cur && this.mode === 'play') this.hud.banner(LOC[cur].name, LOC[cur].sub);
    }
  }

  updatePatrols(dt) {
    if (this.missionIdx >= 0) return;
    this.patrolT = (this.patrolT ?? 60) - dt;
    if (this.patrolT > 0) return;
    this.patrolT = 100 + Math.random() * 80;
    const alive = this.soldiers.filter((s) => s.alive && s.team === 'enemy' && s.enc && s.enc.id.startsWith('patrol')).length;
    if (alive > 4) return;
    const P = this.player.pos;
    for (let k = 0; k < 20; k++) {
      const a = Math.random() * Math.PI * 2, r = 170 + Math.random() * 60;
      const x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r;
      if (Math.abs(x) > 540 || Math.abs(z) > 540 || !this.nav.walkable(x, z)) continue;
      if (Math.hypot(x - LOC.fob.x, z - LOC.fob.z) < 150) continue;
      const tx = P.x + (Math.random() - 0.5) * 60, tz = P.z + (Math.random() - 0.5) * 60;
      const specs = [0, 1, 2].map((i) => ({ x: x + i * 2, z: z + i * 1.5, type: ['rifleman', 'smg', 'rifleman'][i], patrol: [[tx, tz], [x, z]] }));
      this.encounter('patrol' + Math.random(), specs).spawn();
      return;
    }
  }

  // ------------------------------------------------------------ interaction
  updateInteract(dt) {
    const P = this.player, I = this.input;
    if (P.dead) { this.hud.setPrompt(null); return; }
    if (P.inVehicle) {
      this.hud.setPrompt(null);
      if (I.pressed('KeyE')) this.exitVehicle();
      return;
    }
    const cam = this.camera;
    const fwd = cam.getWorldDirection(new THREE.Vector3());
    let best = null, bestS = -1e9;
    for (const it of this.interactables) {
      if (it.taken) continue;
      const d = it.pos.distanceTo(P.pos.clone().setY(it.pos.y));
      const dy = Math.abs(it.pos.y - (P.pos.y + 1));
      if (d > it.radius || dy > 2.2) continue;
      const to = it.pos.clone().sub(cam.position).normalize();
      const dot = to.dot(fwd);
      if (dot < 0.25 && d > 1.4) continue;
      const s = dot * 2 - d * 0.3;
      if (s > bestS) { bestS = s; best = it; }
    }
    let pk = null;
    if (!best) pk = this.combat.nearestPickup(P.pos);
    if (!best && pk) {
      const d = WEAPONS[pk.id];
      this.hud.setPrompt(`按住 E 拾取 ${d.name}`, this.holdT / 0.5);
      if (I.down('KeyE')) { this.holdT += dt; if (this.holdT >= 0.5) { this.combat.takePickup(pk); this.holdT = 0; } } else this.holdT = 0;
      return;
    }
    if (!best) { this.hud.setPrompt(null); this.holdT = 0; this.holdIt = null; return; }
    if (this.holdIt !== best) { this.holdT = 0; this.holdIt = best; }
    const holdTxt = best.hold > 0 ? '按住 E：' : '按 E：';
    this.hud.setPrompt(holdTxt + best.text, best.hold > 0 ? this.holdT / best.hold : 0);
    const go = best.hold > 0 ? I.down('KeyE') : I.pressed('KeyE');
    if (go) {
      this.holdT += dt;
      if (this.holdT >= best.hold) { this.holdT = 0; this.useInteract(best); }
    } else this.holdT = 0;
  }

  useInteract(it) {
    if (it.kind === 'weapon') {
      const slot = WEAPONS[it.weapon].secondary ? 1 : 0;
      this.weapons.give(slot, it.weapon);
      this.weapons.equip(slot);
      this.audio.mech('pickup');
      this.hud.toast(`已裝備 ${WEAPONS[it.weapon].name}`);
      return;
    }
    if (it.kind === 'ammo') { this.weapons.refill(); this.audio.mech('pickup'); this.hud.toast('彈藥與手榴彈已補滿'); return; }
    if (it.kind === 'vehicle') { if (it.vehicle.alive) this.enterVehicle(it.vehicle); return; }
    if (it.kind === 'intel') {
      it.taken = true; it.mesh.visible = false;
      this.removeInteract(it);
      if (!this.state.intel.includes(it.id)) this.state.intel.push(it.id);
      this.addXP(200);
      this.hud.toast(`取得敵軍情報（${this.state.intel.length}/${this.world.intel.length}）`, 200);
      this.audio.mech('pickup');
      this.save();
      return;
    }
    if (it.onUse) { it.onUse(); if (!it.repeat) this.removeInteract(it); }
  }

  // ------------------------------------------------------------ main loop
  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    let dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000));
    this.last = Math.max(now, this.last);
    this.frameN = (this.frameN || 0) + 1;
    if (this.mode === 'title' || this.mode === 'briefing' || this.mode === 'complete' || this.mode === 'credits') { this.titleUpdate(dt); this.input.endFrame(); return; }
    if (this.mode === 'loading') return;
    const live = this.mode === 'play' && !this.paused;
    if (!live && this.mode !== 'dead') { this.render(); this.input.endFrame(); return; }
    this.time += dt;
    this.pathBudget = 3;
    this.enemyGrenadeT -= dt;
    const I = this.input;
    const P = this.player;
    // hotkeys
    if (this.mode === 'play') {
      if (I.pressed('KeyM')) { this.openMap(); I.endFrame(); return; }
      if (I.pressed('KeyN')) { this.atmo.nvg = !this.atmo.nvg; this.atmo.apply(); this.audio.mech('beep'); }
      if (I.pressed('Digit1')) this.weapons.swap(0);
      if (I.pressed('Digit2')) this.weapons.swap(1);
      if (I.mouse.wheel) this.weapons.swap(1 - this.weapons.cur);
      $('tabinfo').classList.toggle('hidden', !I.down('Tab'));
      if (I.down('Tab')) this.drawTabInfo();
      if (P.inVehicle === null && I.pressed('KeyE')) { /* handled by interact */ }
    }
    if (!P.dead) {
      P.update(dt, I);
      if (!P.inVehicle) this.weapons.update(dt, I);
    }
    for (const v of this.vehicles) v.update(dt, I);
    // soldiers (freeze far ones)
    const pp = P.pos;
    for (const s of this.soldiers) {
      if (s.removed) continue;
      const d = Math.abs(s.pos.x - pp.x) + Math.abs(s.pos.z - pp.z);
      const far = d > 420 && s.state !== 'combat' && s.team !== 'ally';
      if (s.team !== 'ally' || !P.inVehicle) s.model.root.visible = !far;
      if (far) continue;
      if (s.state === 'guard') { s.animate(dt, 0, 0); continue; }
      s.update(dt);
    }
    if (this.frameN % 300 === 0) this.soldiers = this.soldiers.filter((s) => !s.removed);
    this.runTimers();
    this.combat.update(dt);
    this.updateInteract(dt);
    this.updateDialog(dt);
    // mission runner
    if (this.runner && !P.dead) {
      const r = this.runner.next(dt);
      if (r.done) { const i = this.missionIdx; this.runner = null; this.missionComplete(i); }
    }
    if (this.pendingMission != null && !P.dead) {
      const m = MISSIONS[this.pendingMission];
      if (Math.hypot(pp.x - m.insert.x, pp.z - m.insert.z) < 30) { const i = this.pendingMission; this.pendingMission = null; if (P.inVehicle) this.exitVehicle(true); this.beginMission(i, false); }
    }
    this.updateOutposts();
    this.updateArea();
    this.updatePatrols(dt);
    this.world.update(this.time, dt);
    this.fx.update(dt, this.scene.fog);
    this.atmo.update(dt, this.camera.position, this.water, this.time);
    this.audio.updateAmbient(dt, this.atmo.night, this.atmo.rain, P.indoor);
    // camera
    this.shakeK = Math.max(0, this.shakeK - dt * 2.5);
    const W = this.weapons;
    const baseFov = this.settings.fov;
    const targetFov = P.inVehicle ? baseFov : THREE.MathUtils.lerp(baseFov, W.def ? W.def.adsFov : baseFov, W.ads) + (P.sprinting ? 6 : 0);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 14);
    this.camera.updateProjectionMatrix();
    P.applyCamera(this.camera, dt, this.shakeK);
    this.audio.setListener(this.camera.position, P.inVehicle ? P.inVehicle.yaw : P.yaw);
    if (!P.inVehicle) W.pose(dt, I, this.camera);
    this.canvas.style.filter = this.atmo.nvg ? 'brightness(1.5) contrast(1.15) sepia(1) hue-rotate(65deg) saturate(2.4)' : '';
    $('nvg').classList.toggle('hidden', !this.atmo.nvg);
    this.hud.update(dt);
    this.render();
    I.endFrame();
  }

  drawTabInfo() {
    if (this.frameN % 10) return;
    const m = this.missionIdx >= 0 ? MISSIONS[this.missionIdx] : null;
    $('tabinfo').innerHTML = `<h3>${m ? `${m.num} · ${m.title}` : '自由行動'}</h3>
      <div>${$('obj-text').textContent}</div>
      <h3 style="margin-top:14px">戰役進度</h3>
      <div>已完成任務：${Math.min(this.state.mission, MISSIONS.length)} / ${MISSIONS.length}</div>
      <div>解放哨站：${Object.keys(this.state.outposts).length} / 4　·　情報：${this.state.intel.length} / ${this.world.intel.length}</div>
      <h3 style="margin-top:14px">戰績</h3>
      <div>擊殺 ${this.stats.kills}　·　爆頭 ${this.stats.headshots}　·　XP ${this.stats.xp}　·　難度 ${this.diff.name}</div>`;
  }

  titleUpdate(dt) {
    this.titleT = (this.titleT || 0) + dt;
    const t = this.titleT * 0.035;
    const c = LOC.vesta;
    const r = 210;
    const x = c.x + Math.cos(t) * r, z = c.z + Math.sin(t) * r;
    const y = Math.max(this.terrain.heightAt(x, z), 0) + 55;
    this.camera.position.set(x, y, z);
    this.camera.fov = 60; this.camera.updateProjectionMatrix();
    this.camera.lookAt(c.x, this.terrain.heightAt(c.x, c.z) + 8, c.z);
    this.world.update(this.titleT, dt);
    this.atmo.update(dt, this.camera.position, this.water, this.titleT);
    this.fx.update(dt, this.scene.fog);
    for (const v of this.vehicles) if (v instanceof Heli) v.update(dt);
    this.scene.environmentIntensity = 0.05 + 0.28 * (1 - this.atmo.night);
    this.renderer.autoClear = true;
    this.renderer.render(this.scene, this.camera);
  }

  render() {
    const R = this.renderer;
    R.autoClear = true;
    R.render(this.scene, this.camera);
    const P = this.player;
    const day = 1 - this.atmo.night;
    this.scene.environmentIntensity = (0.05 + 0.28 * day * (1 - this.atmo.overcast * 0.4)) * (this.atmo.nvg ? 4 : 1);
    if (!P.inVehicle && !P.dead && !this.weapons.scoped) {
      this.weapons.vm.syncLights(this.atmo.sun, this.atmo.hemi, this.camera.quaternion, (0.12 + 0.45 * day) * (this.atmo.nvg ? 3 : 1));
      if (this.atmo.nvg) this.weapons.vm.hemi.intensity += 1.5;
      R.autoClear = false;
      R.clearDepth();
      R.render(this.weapons.vm.scene, this.weapons.vm.camera);
      R.autoClear = true;
    }
  }
}

const game = new Game();
window.__game = game;
game.init().catch((e) => {
  console.error(e);
  $('load-text').textContent = '載入失敗：' + e.message;
});
