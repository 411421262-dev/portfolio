// DOM heads-up display: ammo, health, compass, minimap, markers, subtitles, map screen.
import * as THREE from 'three';
import { LOC, AREAS, ROADS, PLAY_HALF } from './layout.js';
import { WEAPONS } from './weapons.js';

const $ = (id) => document.getElementById(id);
const MAPW = 1200; // meters covered by the map image (playable area)

export class HUD {
  constructor(G) {
    this.G = G;
    this.el = {};
    for (const id of ['hud', 'ammo-mag', 'ammo-res', 'weapon-name', 'grenades', 'secondary-name', 'health-fill', 'crosshair', 'hitmarker', 'dmg-indicators',
      'grenade-warn', 'markers', 'nametags', 'prompt', 'prompt-text', 'prompt-fill', 'hint', 'subtitles', 'toasts', 'callout', 'banner', 'banner-title', 'banner-sub',
      'intro-card', 'bigmsg', 'timer', 'vehicle-hud', 'veh-speed', 'veh-hp-fill', 'fps', 'obj-mission', 'obj-text', 'obj-sub', 'blood', 'suppress', 'flash', 'scope', 'nvg', 'ammo', 'health-bar', 'minimap-wrap', 'compass']) this.el[id] = $(id);
    this.mini = $('minimap').getContext('2d');
    this.comp = $('compass-canvas').getContext('2d');
    this.hitT = 0;
    this.dmgInds = [];
    this.suppressK = 0;
    this.flashK = 0;
    this.hintT = 0;
    this.calloutT = 0;
    this.markerEls = [];
    this.tagEls = [];
    this.frame = 0;
    this.lastAmmo = '';
    this.v = new THREE.Vector3();
  }

  show(on) { this.el.hud.classList.toggle('hidden', !on); }

  // ------------------------------------------------------------ map image
  buildMapImage() {
    const G = this.G, T = G.terrain, W = G.world;
    const S = 1024;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const x = c.getContext('2d');
    const src = T.macroCanvas;
    const off = ((T.half - PLAY_HALF - 25) / (T.half * 2)) * src.width;
    const len = ((PLAY_HALF + 25) * 2 / (T.half * 2)) * src.width;
    x.drawImage(src, off, off, len, len, 0, 0, S, S);
    // hillshade + water
    const N = 256, cell = S / N;
    const toW = (p) => -MAPW / 2 + (p / S) * MAPW;
    const n = new THREE.Vector3();
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const wx = toW((i + 0.5) * cell), wz = toW((j + 0.5) * cell);
        const h = T.heightAt(wx, wz);
        if (h < 0) {
          x.fillStyle = `rgba(28,62,84,${Math.min(1, 0.75 - h * 0.05)})`;
          x.fillRect(i * cell, j * cell, cell + 0.5, cell + 0.5);
          continue;
        }
        T.normalAt(wx, wz, n);
        const shade = n.x * -0.6 + n.z * -0.6 + n.y * 0.5;
        x.fillStyle = shade < 0.5 ? `rgba(0,0,0,${(0.5 - shade) * 0.5})` : `rgba(255,255,255,${(shade - 0.5) * 0.25})`;
        x.fillRect(i * cell, j * cell, cell + 0.5, cell + 0.5);
      }
    }
    x.fillStyle = 'rgba(10,14,12,0.18)';
    x.fillRect(0, 0, S, S);
    const s = S / MAPW, w2p = (v) => (v + MAPW / 2) * s;
    x.strokeStyle = 'rgba(214,196,150,0.85)';
    x.lineCap = 'round'; x.lineJoin = 'round';
    for (const r of ROADS) {
      x.lineWidth = Math.max(1.6, r.w * s * 0.8);
      x.beginPath();
      r.pts.forEach((p, i) => (i ? x.lineTo(w2p(p[0]), w2p(p[1])) : x.moveTo(w2p(p[0]), w2p(p[1]))));
      x.stroke();
    }
    for (const f of W.footprints) {
      x.save();
      x.translate(w2p(f.x), w2p(f.z));
      x.rotate(-f.rot);
      x.fillStyle = f.kind === 'container' ? 'rgba(120,80,60,0.9)' : f.kind === 'tent' ? 'rgba(100,100,70,0.9)' : 'rgba(40,40,38,0.92)';
      x.fillRect((-f.w / 2) * s, (-f.d / 2) * s, f.w * s, f.d * s);
      x.restore();
    }
    this.mapImg = c;
  }

  // ------------------------------------------------------------ events
  hitmarker(kill = false, armor = false, head = false) {
    const h = this.el.hitmarker;
    h.classList.toggle('kill', kill);
    h.classList.toggle('armor', armor);
    this.hitT = kill ? 0.35 : 0.18;
    void head;
  }

  damageFrom(pos, amount) {
    if (!pos) return;
    const el = document.createElement('div');
    el.className = 'dmg-ind';
    this.el['dmg-indicators'].appendChild(el);
    this.dmgInds.push({ el, pos: pos.clone(), t: 1.6 });
    this.bloodPulse = Math.min(1, (this.bloodPulse || 0) + amount / 60);
  }

  toast(text, xp = 0) {
    const d = document.createElement('div');
    d.className = 'toast';
    d.innerHTML = (xp ? `<span class="xp">+${xp}</span>` : '') + text;
    this.el.toasts.appendChild(d);
    setTimeout(() => d.remove(), 2500);
    while (this.el.toasts.children.length > 6) this.el.toasts.firstChild.remove();
  }

  hint(text, dur = 2) { this.el.hint.textContent = text; this.el.hint.classList.remove('hidden'); this.hintT = dur; }
  callout(text) { this.el.callout.textContent = text; this.el.callout.classList.remove('hidden'); this.calloutT = 1.8; }
  suppress(k) { this.suppressK = Math.min(1, this.suppressK + k); }
  flashbang(k) { this.flashK = Math.max(this.flashK, k); }

  banner(title, sub = '') {
    const b = this.el.banner;
    b.classList.add('hidden');
    void b.offsetWidth;
    this.el['banner-title'].textContent = title;
    this.el['banner-sub'].textContent = sub;
    b.classList.remove('hidden');
    clearTimeout(this._bannerTO);
    this._bannerTO = setTimeout(() => b.classList.add('hidden'), 4000);
  }

  introCard(lines) {
    const el = this.el['intro-card'];
    el.classList.remove('hidden');
    el.innerHTML = '';
    let li = 0;
    const next = () => {
      if (li >= lines.length) { setTimeout(() => el.classList.add('hidden'), 4500); return; }
      const div = document.createElement('div');
      if (li === 0) div.className = 'l1';
      el.appendChild(div);
      const text = lines[li++];
      let ci = 0;
      const type = () => {
        div.textContent = text.slice(0, ++ci);
        if (ci < text.length) setTimeout(type, 45); else setTimeout(next, 350);
        if (ci % 2 === 0) this.G.audio.mech('beep');
      };
      type();
    };
    next();
  }

  objective(mission, text, sub = '') {
    this.el['obj-mission'].textContent = mission;
    const t = this.el['obj-text'];
    if (t.textContent !== text) {
      t.textContent = text;
      t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash');
    }
    this.el['obj-sub'].textContent = sub;
  }
  objSub(sub) { this.el['obj-sub'].textContent = sub; }

  subtitle(speaker, text, cls = '', dur = 4) {
    const d = document.createElement('div');
    d.innerHTML = `<span class="sub"><b class="${cls}">${speaker}</b>${text}</span>`;
    this.el.subtitles.appendChild(d);
    while (this.el.subtitles.children.length > 3) this.el.subtitles.firstChild.remove();
    setTimeout(() => d.remove(), dur * 1000);
  }

  bigMessage(text, sub = '', dur = 3) {
    const b = this.el.bigmsg;
    b.innerHTML = text + (sub ? `<small>${sub}</small>` : '');
    b.classList.remove('hidden');
    clearTimeout(this._bigTO);
    if (dur > 0) this._bigTO = setTimeout(() => b.classList.add('hidden'), dur * 1000);
  }

  setTimer(sec) {
    const t = this.el.timer;
    if (sec == null) { t.classList.add('hidden'); return; }
    t.classList.remove('hidden');
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    t.textContent = `${m}:${String(s).padStart(2, '0')}`;
  }

  setPrompt(text, prog = 0) {
    if (!text) { this.el.prompt.classList.add('hidden'); return; }
    this.el.prompt.classList.remove('hidden');
    if (this.el['prompt-text'].textContent !== text) this.el['prompt-text'].textContent = text;
    this.el['prompt-fill'].style.width = `${prog * 100}%`;
  }

  // ------------------------------------------------------------ per frame
  update(dt) {
    const G = this.G, P = G.player, W = G.weapons, cam = G.camera;
    this.frame++;
    const inVeh = !!P.inVehicle;
    this.el.ammo.classList.toggle('hidden', inVeh);
    this.el['vehicle-hud'].classList.toggle('hidden', !inVeh);
    if (inVeh) {
      this.el['veh-speed'].textContent = Math.round(Math.abs(P.inVehicle.speed) * 3.6);
      this.el['veh-hp-fill'].style.width = `${Math.max(0, P.inVehicle.hp / P.inVehicle.maxHp) * 100}%`;
    }
    // ammo
    const w = W.weapon, d = W.def;
    if (w && d) {
      const key = `${d.name}|${w.mag}|${w.reserve}|${W.grenades}|${W.slots[1 - W.cur]?.id}`;
      if (key !== this.lastAmmo) {
        this.lastAmmo = key;
        this.el['weapon-name'].textContent = d.name;
        this.el['ammo-mag'].textContent = w.mag;
        this.el['ammo-mag'].classList.toggle('low', w.mag <= Math.ceil(d.mag * 0.25));
        this.el['ammo-res'].textContent = w.reserve;
        let g = '破片 ';
        for (let i = 0; i < W.maxGrenades; i++) g += `<i class="${i < W.grenades ? '' : 'off'}"></i>`;
        this.el.grenades.innerHTML = g;
        const other = W.slots[1 - W.cur];
        this.el['secondary-name'].textContent = other ? `[${W.cur === 0 ? 2 : 1}] ${WEAPONS[other.id].name}` : '';
      }
    }
    // health
    const hk = P.health / P.maxHealth;
    this.el['health-fill'].style.width = `${hk * 100}%`;
    this.el['health-fill'].classList.toggle('low', hk < 0.4);
    this.bloodPulse = Math.max(0, (this.bloodPulse || 0) - dt * 1.2);
    this.el.blood.style.opacity = Math.min(1, Math.max(0, (1 - hk) * 1.25 - 0.15) + this.bloodPulse * 0.4);
    // crosshair
    const ch = this.el.crosshair;
    const hideCh = W.ads > 0.6 || P.sprinting || inVeh || W.reloading && false;
    ch.style.opacity = hideCh ? 0 : 1;
    if (d && !hideCh) {
      const spread = (d.hip * (1 + P.moveAmt * 0.8) + W.bloom) * 4 + 4;
      const s = ch.children;
      s[0].style.top = `${-spread - 9}px`; s[1].style.top = `${spread}px`;
      s[2].style.left = `${-spread - 9}px`; s[3].style.left = `${spread}px`;
    }
    this.hitT -= dt;
    this.el.hitmarker.style.opacity = this.hitT > 0 ? Math.min(1, this.hitT * 8) : 0;
    // damage indicators
    const heading = -P.yaw;
    for (let i = this.dmgInds.length - 1; i >= 0; i--) {
      const di = this.dmgInds[i];
      di.t -= dt;
      if (di.t <= 0) { di.el.remove(); this.dmgInds.splice(i, 1); continue; }
      const b = Math.atan2(di.pos.x - P.pos.x, -(di.pos.z - P.pos.z));
      const rel = b - (inVeh ? -P.inVehicle.yaw : heading);
      di.el.style.transform = `rotate(${rel}rad)`;
      di.el.style.opacity = Math.min(1, di.t);
    }
    // overlays
    this.suppressK = Math.max(0, this.suppressK - dt * 0.6);
    this.el.suppress.style.opacity = this.suppressK;
    this.flashK = Math.max(0, this.flashK - dt * 2.2);
    this.el.flash.style.opacity = this.flashK;
    this.el.scope.classList.toggle('hidden', !W.scoped);
    // grenade warning
    let gw = false;
    for (const p of G.combat.projectiles) if (p.kind === 'grenade' && p.owner === 'enemy' && p.pos.distanceTo(P.pos) < 9) gw = true;
    this.el['grenade-warn'].classList.toggle('hidden', !gw);
    // timers
    if (this.hintT > 0) { this.hintT -= dt; if (this.hintT <= 0) this.el.hint.classList.add('hidden'); }
    if (this.calloutT > 0) { this.calloutT -= dt; if (this.calloutT <= 0) this.el.callout.classList.add('hidden'); }
    // compass + minimap + markers
    this.drawCompass(heading);
    if (this.frame % 2 === 0) this.drawMinimap();
    this.updateMarkers(cam);
    this.updateNametags(cam);
    if (G.settings.showFps) {
      this.fpsAcc = (this.fpsAcc || 0) + dt; this.fpsN = (this.fpsN || 0) + 1;
      if (this.fpsAcc > 0.5) { this.el.fps.textContent = `${Math.round(this.fpsN / this.fpsAcc)} FPS`; this.fpsAcc = 0; this.fpsN = 0; }
    } else this.el.fps.textContent = '';
  }

  drawCompass(headingRad) {
    const x = this.comp, W = 640, H = 44;
    x.clearRect(0, 0, W, H);
    const hd = ((headingRad * 180) / Math.PI + 360) % 360;
    const ppd = W / 180;
    const grd = x.createLinearGradient(0, 0, W, 0);
    grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(0.15, 'rgba(0,0,0,0.35)'); grd.addColorStop(0.85, 'rgba(0,0,0,0.35)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = grd; x.fillRect(0, 8, W, 22);
    x.textAlign = 'center';
    x.font = 'bold 13px Consolas, monospace';
    const names = { 0: '北', 45: '東北', 90: '東', 135: '東南', 180: '南', 225: '西南', 270: '西', 315: '西北' };
    for (let deg = Math.floor(hd - 95); deg <= hd + 95; deg++) {
      if (deg % 5) continue;
      const dd = ((deg % 360) + 360) % 360;
      const px = W / 2 + (deg - hd) * ppd;
      const fade = 1 - Math.abs(px - W / 2) / (W / 2);
      x.globalAlpha = Math.max(0, fade) * 0.95;
      if (names[dd] !== undefined) {
        x.fillStyle = dd === 0 ? '#f2c14e' : '#e8eadf';
        x.font = 'bold 14px "Microsoft JhengHei", sans-serif';
        x.fillText(names[dd], px, 25);
      } else if (dd % 15 === 0) {
        x.fillStyle = '#e8eadf'; x.fillRect(px - 0.5, 11, 1, 8);
        x.font = '10px Consolas, monospace'; x.fillText(dd, px, 30);
      } else { x.fillStyle = '#e8eadf'; x.fillRect(px - 0.5, 14, 1, 4); }
    }
    x.globalAlpha = 1;
    // markers
    const P = this.G.player;
    for (const m of this.G.markerList()) {
      const b = (Math.atan2(m.pos.x - P.pos.x, -(m.pos.z - P.pos.z)) * 180) / Math.PI;
      let rel = b - hd;
      while (rel > 180) rel -= 360;
      while (rel < -180) rel += 360;
      const px = W / 2 + THREE.MathUtils.clamp(rel, -88, 88) * ppd;
      x.fillStyle = m.kind === 'custom' ? '#7fc8ff' : m.kind === 'kill' ? '#e5483b' : '#f2c14e';
      x.beginPath(); x.moveTo(px, 40); x.lineTo(px - 6, 32); x.lineTo(px + 6, 32); x.fill();
    }
    x.fillStyle = '#fff';
    x.fillRect(W / 2 - 1, 4, 2, 6);
  }

  drawMinimap() {
    const G = this.G, P = G.player, x = this.mini;
    const S = 220, C = S / 2, R = 125;
    const sc = C / R;
    const yaw = P.inVehicle ? P.inVehicle.yaw : P.yaw;
    x.save();
    x.fillStyle = '#1a1d1a'; x.fillRect(0, 0, S, S);
    x.translate(C, C);
    x.rotate(yaw);
    x.scale(sc, sc);
    x.translate(-P.pos.x, -P.pos.z);
    if (this.mapImg) x.drawImage(this.mapImg, -MAPW / 2, -MAPW / 2, MAPW, MAPW);
    x.restore();
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const toM = (wx, wz) => {
      const dx = wx - P.pos.x, dz = wz - P.pos.z;
      return [C + (dx * cy - dz * sy) * sc, C + (dx * sy + dz * cy) * sc];
    };
    // enemies (firing or UAV)
    const uav = G.state.uav;
    for (const s of G.soldiers) {
      if (!s.alive) continue;
      const d = Math.hypot(s.pos.x - P.pos.x, s.pos.z - P.pos.z);
      if (d > R * 1.1) continue;
      const [mx, my] = toM(s.pos.x, s.pos.z);
      if (s.team === 'ally') { x.fillStyle = '#6fd38a'; x.beginPath(); x.arc(mx, my, 4, 0, 6.28); x.fill(); continue; }
      if (s.type === 'civilian') { x.fillStyle = '#7fc8ff'; x.beginPath(); x.arc(mx, my, 4, 0, 6.28); x.fill(); continue; }
      const recent = G.time - (s.lastFired || -99) < 2.5;
      if (!recent && !(uav && (s.state === 'combat' || d < 90))) continue;
      x.fillStyle = recent ? '#ff4a3a' : 'rgba(229,72,59,0.75)';
      x.beginPath(); x.arc(mx, my, recent ? 4.5 : 3.5, 0, 6.28); x.fill();
    }
    for (const v of G.vehicles) {
      if (!v.alive || v === P.inVehicle) continue;
      const [mx, my] = toM(v.pos.x, v.pos.z);
      if ((mx - C) ** 2 + (my - C) ** 2 > C * C) continue;
      x.fillStyle = v.team === 'enemy' ? '#e5483b' : '#cfd2c6';
      x.fillRect(mx - 4, my - 3, 8, 6);
    }
    // objective markers (clamped to edge)
    for (const m of G.markerList()) {
      let [mx, my] = toM(m.pos.x, m.pos.z);
      const dx = mx - C, dy = my - C, dd = Math.hypot(dx, dy);
      if (dd > C - 10) { mx = C + (dx / dd) * (C - 10); my = C + (dy / dd) * (C - 10); }
      x.fillStyle = m.kind === 'custom' ? '#7fc8ff' : m.kind === 'kill' ? '#e5483b' : '#f2c14e';
      x.save(); x.translate(mx, my); x.rotate(Math.PI / 4); x.fillRect(-5, -5, 10, 10); x.restore();
    }
    // player arrow
    x.fillStyle = '#fff';
    x.beginPath(); x.moveTo(C, C - 8); x.lineTo(C - 6, C + 6); x.lineTo(C, C + 3); x.lineTo(C + 6, C + 6); x.closePath(); x.fill();
    // view cone
    x.fillStyle = 'rgba(255,255,255,0.06)';
    x.beginPath(); x.moveTo(C, C); x.arc(C, C, C, -Math.PI / 2 - 0.6, -Math.PI / 2 + 0.6); x.closePath(); x.fill();
  }

  updateMarkers(cam) {
    const G = this.G, P = G.player;
    const list = G.markerList();
    const W = window.innerWidth, H = window.innerHeight;
    while (this.markerEls.length < list.length) {
      const e = document.createElement('div');
      e.className = 'marker';
      e.innerHTML = '<div class="dia"></div><div class="dist"></div><div class="lbl"></div>';
      this.el.markers.appendChild(e);
      this.markerEls.push(e);
    }
    this.markerEls.forEach((e, i) => {
      const m = list[i];
      if (!m) { e.style.display = 'none'; return; }
      e.style.display = '';
      e.className = 'marker ' + (m.kind || '');
      const v = this.v.copy(m.pos);
      v.y += m.h ?? 1.5;
      v.project(cam);
      let sx = (v.x + 1) / 2 * W, sy = (1 - v.y) / 2 * H;
      if (v.z > 1) { sx = W - sx; sy = H - 40; }
      const pad = 40;
      sx = THREE.MathUtils.clamp(sx, pad, W - pad); sy = THREE.MathUtils.clamp(sy, pad + 40, H - pad);
      e.style.left = `${sx}px`; e.style.top = `${sy}px`;
      const dist = Math.round(m.pos.distanceTo(P.pos));
      e.children[1].textContent = `${dist}m`;
      e.children[2].textContent = m.label || '';
      const nearCenter = Math.abs(sx - W / 2) < 60 && Math.abs(sy - H / 2) < 60 && G.weapons.ads > 0.5;
      e.style.opacity = nearCenter ? 0.25 : 1;
    });
  }

  updateNametags(cam) {
    const G = this.G;
    const list = G.soldiers.filter((s) => (s.team === 'ally' || s.type === 'civilian') && s.name && s.alive && s.model.root.visible);
    const W = window.innerWidth, H = window.innerHeight;
    while (this.tagEls.length < list.length) {
      const e = document.createElement('div');
      e.className = 'nametag';
      this.el.nametags.appendChild(e);
      this.tagEls.push(e);
    }
    this.tagEls.forEach((e, i) => {
      const s = list[i];
      if (!s) { e.style.display = 'none'; return; }
      const d = s.pos.distanceTo(cam.position);
      const v = this.v.copy(s.pos); v.y += 2.15;
      v.project(cam);
      if (v.z > 1 || d > 60 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) { e.style.display = 'none'; return; }
      e.style.display = '';
      e.style.left = `${(v.x + 1) / 2 * W}px`; e.style.top = `${(1 - v.y) / 2 * H}px`;
      const txt = s.down > 0 ? `${s.name}（倒地）` : s.name;
      if (e.textContent !== txt) e.textContent = txt;
      e.classList.toggle('down', s.down > 0);
      e.style.opacity = Math.max(0.3, 1 - d / 60);
    });
  }

  // ------------------------------------------------------------ full map
  drawFullMap(canvas) {
    const G = this.G, P = G.player;
    const x = canvas.getContext('2d');
    const S = canvas.width;
    x.drawImage(this.mapImg, 0, 0, S, S);
    const s = S / MAPW, w2p = (v) => (v + MAPW / 2) * s;
    // grid
    x.strokeStyle = 'rgba(255,255,255,0.07)'; x.lineWidth = 1;
    for (let g = -600; g <= 600; g += 100) { x.beginPath(); x.moveTo(w2p(g), 0); x.lineTo(w2p(g), S); x.stroke(); x.beginPath(); x.moveTo(0, w2p(g)); x.lineTo(S, w2p(g)); x.stroke(); }
    // labels
    x.textAlign = 'center';
    for (const [k] of AREAS) {
      const l = LOC[k];
      const o = G.world.outposts && G.world.outposts[k];
      const cleared = o && G.state.outposts[k];
      x.font = 'bold 13px "Microsoft JhengHei", sans-serif';
      x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillText(l.name, w2p(l.x) + 1, w2p(l.z) - 13);
      x.fillStyle = o ? (cleared ? '#6fd38a' : '#ff7a6a') : '#f4f1e4';
      x.fillText(l.name, w2p(l.x), w2p(l.z) - 14);
    }
    // intel
    for (const it of G.world.intel) {
      if (it.taken) continue;
      if (!G.state.intelHints) continue;
      x.fillStyle = '#5ab4ff'; x.fillRect(w2p(it.pos.x) - 2, w2p(it.pos.z) - 2, 4, 4);
    }
    // vehicles
    for (const v of G.vehicles) {
      if (!v.alive) continue;
      x.fillStyle = v.team === 'enemy' ? '#e5483b' : '#e8eadf';
      x.fillRect(w2p(v.pos.x) - 4, w2p(v.pos.z) - 3, 8, 6);
    }
    for (const m of G.markerList()) {
      x.save(); x.translate(w2p(m.pos.x), w2p(m.pos.z)); x.rotate(Math.PI / 4);
      x.fillStyle = m.kind === 'custom' ? '#7fc8ff' : '#f2c14e';
      x.fillRect(-7, -7, 14, 14); x.restore();
      if (m.label) { x.fillStyle = '#f2c14e'; x.font = '12px "Microsoft JhengHei", sans-serif'; x.fillText(m.label, w2p(m.pos.x), w2p(m.pos.z) + 22); }
    }
    for (const a of G.soldiers) {
      if (!a.alive || a.team !== 'ally') continue;
      x.fillStyle = '#6fd38a'; x.beginPath(); x.arc(w2p(a.pos.x), w2p(a.pos.z), 3, 0, 6.28); x.fill();
    }
    // player
    const yaw = P.inVehicle ? P.inVehicle.yaw : P.yaw;
    x.save(); x.translate(w2p(P.pos.x), w2p(P.pos.z)); x.rotate(-yaw);
    x.fillStyle = '#fff'; x.strokeStyle = '#000'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(0, -11); x.lineTo(-8, 8); x.lineTo(0, 4); x.lineTo(8, 8); x.closePath(); x.stroke(); x.fill();
    x.restore();
    // scale bar
    x.fillStyle = '#fff'; x.fillRect(20, S - 24, 100 * s, 3);
    x.font = '11px Consolas, monospace'; x.textAlign = 'left'; x.fillText('100 m', 20, S - 30);
  }

  mapToWorld(canvas, ev) {
    const r = canvas.getBoundingClientRect();
    const px = (ev.clientX - r.left) / r.width, py = (ev.clientY - r.top) / r.height;
    return [-MAPW / 2 + px * MAPW, -MAPW / 2 + py * MAPW];
  }
}
