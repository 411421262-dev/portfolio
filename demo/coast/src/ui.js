// Menu screens: title, pause/settings, world map, garage (autoshow), event card and race results.
import { CARS, CLASS_COLORS, carStats } from './cars.js';
import { EVENT_TYPES, fmtTime } from './events.js';
import { resetSave } from './save.js';

const $ = (id) => document.getElementById(id);
const PAINTS = ['#e8eef4', '#111418', '#c81d25', '#ff7a00', '#ffcc1f', '#22c55e', '#1e5bd8', '#00b8d9', '#a35cff', '#ff2d7a', '#8a8f98', '#3f6b3a', '#6b3b1f', '#f5f0e1'];

export class UI {
  constructor(game) {
    this.game = game;
    this.mapView = null;
    this.mapHover = null;
    this.garageSel = null;
    this.bind();
  }

  show(id, v = true) { $(id).classList.toggle('hidden', !v); }

  bind() {
    const g = this.game;
    $('btn-start').addEventListener('click', () => g.startGame());
    // pause menu
    $('btn-resume').addEventListener('click', () => g.closeMenus());
    $('btn-garage').addEventListener('click', () => g.openGarage());
    $('btn-map').addEventListener('click', () => g.openMap());
    $('btn-festival').addEventListener('click', () => { g.closeMenus(); g.teleportFestival(); });
    $('btn-road').addEventListener('click', () => { g.closeMenus(); g.resetToRoad(); });
    $('btn-restart').addEventListener('click', () => { g.closeMenus(); g.events.restartRace(); });
    $('btn-quit-race').addEventListener('click', () => { g.events.endRace(); g.closeMenus(); g.hud.toast('已放棄賽事', '', '#888'); });
    $('btn-reset-save').addEventListener('click', () => {
      if (confirm('確定要清除所有進度（車輛、金錢、紀錄）嗎？')) { resetSave(); location.reload(); }
    });
    const s = g.settings;
    const bindSelect = (id, key, parse = (v) => v) => {
      const el = $(id);
      el.value = String(s[key]);
      el.addEventListener('change', () => { s[key] = parse(el.value); g.applySettings(); });
    };
    bindSelect('set-quality', 'quality', Number);
    bindSelect('set-season', 'season');
    bindSelect('set-weather', 'weather');
    bindSelect('set-time-mode', 'timeMode');
    bindSelect('set-trans', 'manual', (v) => v === 'true');
    bindSelect('set-diff', 'difficulty', Number);
    bindSelect('set-line', 'line');
    for (const key of ['tcs', 'stm', 'abs']) {
      const el = $('set-' + key);
      el.checked = s[key];
      el.addEventListener('change', () => { s[key] = el.checked; g.applySettings(); });
    }
    const hour = $('set-hour');
    hour.value = s.hour;
    hour.addEventListener('input', () => { s.hour = Number(hour.value); g.timeOfDay = s.hour; g.applySettings(); });
    const vol = $('set-volume');
    vol.value = s.volume;
    vol.addEventListener('input', () => { s.volume = Number(vol.value); g.applySettings(); });

    // map
    const cv = $('bigmap');
    cv.addEventListener('mousemove', (e) => {
      const r = cv.getBoundingClientRect();
      this.mapHover = { x: (e.clientX - r.left) * (cv.width / r.width), y: (e.clientY - r.top) * (cv.height / r.height) };
      this.drawMap();
    });
    cv.addEventListener('mouseleave', () => { this.mapHover = null; this.drawMap(); });
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const v = this.mapView;
      const r = cv.getBoundingClientRect();
      const mx = (e.clientX - r.left) * (cv.width / r.width), my = (e.clientY - r.top) * (cv.height / r.height);
      const f = e.deltaY < 0 ? 1.2 : 1 / 1.2;
      const ns = Math.min(Math.max(v.scale * f, v.minScale), v.minScale * 6);
      v.ox = mx - (mx - v.ox) * (ns / v.scale);
      v.oy = my - (my - v.oy) * (ns / v.scale);
      v.scale = ns;
      this.drawMap();
    }, { passive: false });
    let drag = null;
    cv.addEventListener('mousedown', (e) => { drag = { x: e.clientX, y: e.clientY, ox: this.mapView.ox, oy: this.mapView.oy, moved: false }; });
    window.addEventListener('mousemove', (e) => {
      if (!drag) return;
      const r = cv.getBoundingClientRect(), k = cv.width / r.width;
      const dx = (e.clientX - drag.x) * k, dy = (e.clientY - drag.y) * k;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      this.mapView.ox = drag.ox + dx;
      this.mapView.oy = drag.oy + dy;
      this.drawMap();
    });
    window.addEventListener('mouseup', (e) => {
      if (!drag) return;
      const wasDrag = drag.moved;
      drag = null;
      if (wasDrag || $('map-screen').classList.contains('hidden')) return;
      const r = cv.getBoundingClientRect();
      const x = (e.clientX - r.left) * (cv.width / r.width), y = (e.clientY - r.top) * (cv.height / r.height);
      if (x < 0 || y < 0 || x > cv.width || y > cv.height) return;
      this.mapClick(x, y);
    });
    cv.addEventListener('contextmenu', (e) => { e.preventDefault(); g.events.setWaypoint(null); this.drawMap(); });
    $('btn-map-close').addEventListener('click', () => g.closeMenus());
    $('btn-map-fest').addEventListener('click', () => { g.closeMenus(); g.teleportFestival(); });
    $('btn-map-clear').addEventListener('click', () => { g.events.setWaypoint(null); this.drawMap(); });

    // garage
    $('btn-garage-close').addEventListener('click', () => g.closeMenus());
    $('btn-garage-action').addEventListener('click', () => this.garageAction());

    // event card
    $('btn-ev-start').addEventListener('click', () => g.confirmEvent());
    $('btn-ev-cancel').addEventListener('click', () => g.closeMenus());
    // results
    $('btn-res-continue').addEventListener('click', () => g.closeResults());
    $('btn-res-retry').addEventListener('click', () => g.retryFromResults());
  }

  // ---------- Map ----------
  openMap() {
    const cv = $('bigmap');
    const w = window.innerWidth, h = window.innerHeight;
    cv.width = Math.round(w * Math.min(devicePixelRatio, 2));
    cv.height = Math.round(h * Math.min(devicePixelRatio, 2));
    const fit = Math.min(cv.width, cv.height) / 1024 * 0.98;
    const car = this.game.player.pos;
    this.mapView = { scale: fit * 1.6, minScale: fit * 0.9, ox: 0, oy: 0 };
    const mpp = 1024 / 4000;
    this.mapView.ox = cv.width / 2 - (car.x + 2000) * mpp * this.mapView.scale;
    this.mapView.oy = cv.height / 2 - (car.z + 2000) * mpp * this.mapView.scale;
    this.drawMap();
  }

  drawMap() {
    if (!this.mapView) return;
    this.mapInfo = this.game.hud.drawWorldMap($('bigmap'), this.mapView, this.mapHover);
  }

  mapClick(x, y) {
    const g = this.game;
    const it = this.mapInfo.items.slice().reverse().find((i) => Math.hypot(i.sx - x, i.sy - y) < i.r + 6);
    if (it && it.kind === 'race') { g.closeMenus(); g.fastTravelToEvent(it.data); return; }
    if (it && it.kind === 'festival') { g.closeMenus(); g.teleportFestival(); return; }
    const [wx, wz] = this.mapInfo.toWorld(x, y);
    if (Math.abs(wx) < 2000 && Math.abs(wz) < 2000) {
      g.events.setWaypoint(wx, wz);
      g.hud.toast('已設定導航點', '跟隨青色光柱前進', '#22d3ee');
      this.drawMap();
    }
  }

  // ---------- Garage ----------
  openGarage() {
    this.garageSel = this.game.player.spec.id;
    this.renderGarage();
  }

  renderGarage() {
    const g = this.game, save = g.save;
    const list = $('garage-list');
    list.innerHTML = '';
    for (const car of CARS) {
      const owned = save.owned.includes(car.id);
      const el = document.createElement('div');
      el.className = 'gcard' + (car.id === this.garageSel ? ' sel' : '') + (car.id === g.player.spec.id ? ' cur' : '');
      el.innerHTML = `<span class="cls" style="background:${CLASS_COLORS[car.cls]}">${car.cls}</span><span class="pi">${car.pi}</span>
        <div class="gname">${car.name}</div><div class="gprice">${owned ? (car.id === g.player.spec.id ? '駕駛中' : '已擁有') : 'CR ' + car.price.toLocaleString()}</div>`;
      el.addEventListener('click', () => { this.garageSel = car.id; g.previewCar(car.id); this.renderGarage(); });
      list.appendChild(el);
    }
    const car = CARS.find((c) => c.id === this.garageSel);
    const st = carStats(car);
    const owned = save.owned.includes(car.id);
    const bar = (label, v) => `<div class="stat"><label>${label}</label><div class="bar"><i style="width:${Math.max(4, v * 10)}%"></i></div><span>${v.toFixed(1)}</span></div>`;
    $('garage-detail').innerHTML = `
      <div class="gd-head"><span class="cls big" style="background:${CLASS_COLORS[car.cls]}">${car.cls}</span><span class="pi big">${car.pi}</span><h2>${car.name}</h2></div>
      <p class="gdesc">${car.desc}</p>
      <div class="gspecs"><div><b>${st.hp}</b><small>匹馬力</small></div><div><b>${car.mass}</b><small>公斤</small></div><div><b>${st.top}</b><small>km/h 極速</small></div><div><b>${car.drive}</b><small>驅動</small></div></div>
      ${bar('速度', st.speed)}${bar('操控', st.handling)}${bar('加速', st.accel)}${bar('起步', st.launch)}${bar('煞車', st.braking)}${bar('越野', st.offroad)}
      <div class="paints">${owned ? PAINTS.map((p) => `<button class="swatch" data-c="${p}" style="background:${p}"></button>`).join('') : ''}</div>`;
    for (const b of document.querySelectorAll('.swatch')) b.addEventListener('click', () => g.paintCar(car.id, b.dataset.c));
    const btn = $('btn-garage-action');
    if (car.id === g.player.spec.id) { btn.textContent = '駕駛中'; btn.disabled = true; }
    else if (owned) { btn.textContent = '選擇這台車'; btn.disabled = false; }
    else { btn.textContent = `購買 CR ${car.price.toLocaleString()}`; btn.disabled = save.credits < car.price; }
    $('garage-credits').textContent = `CR ${save.credits.toLocaleString()}`;
  }

  garageAction() {
    const g = this.game, save = g.save;
    const car = CARS.find((c) => c.id === this.garageSel);
    if (!save.owned.includes(car.id)) {
      if (save.credits < car.price) return;
      if (!confirm(`以 CR ${car.price.toLocaleString()} 購買 ${car.name}？`)) return;
      save.credits -= car.price;
      save.owned.push(car.id);
      g.audio.chime();
      g.hud.toast('購入新車！', car.name, '#22d36b');
    }
    g.selectCar(car.id);
    this.renderGarage();
  }

  // ---------- Event card / results ----------
  showEventCard(ev) {
    const t = EVENT_TYPES[ev.type];
    const best = this.game.save.records[ev.id];
    $('event-card-body').innerHTML = `
      <div class="ev-type" style="background:${t.color}">${t.icon} ${t.label}</div>
      <h2>${ev.name}</h2>
      <p>${ev.desc}</p>
      <div class="ev-grid">
        <div><small>距離</small><b>${(ev.distance / 1000).toFixed(2)} km</b></div>
        <div><small>圈數</small><b>${ev.laps}</b></div>
        <div><small>參賽者</small><b>${ev.field}</b></div>
        <div><small>最佳成績</small><b>${best ? fmtTime(best) : '--'}</b></div>
        <div><small>冠軍獎金</small><b>CR ${ev.reward.toLocaleString()}</b></div>
        <div><small>你的車</small><b>${this.game.player.spec.name}</b></div>
      </div>
      <p class="hint">對手會使用與你同級距的車輛性能。按 Enter 開始，Esc 取消。</p>`;
    this.show('event-card');
  }

  showResults(res) {
    const rows = res.rows.map((r, i) => `<tr class="${r.me ? 'me' : ''}"><td>${i + 1}</td><td>${r.name}</td><td>${r.car}</td><td>${fmtTime(r.time)}</td></tr>`).join('');
    $('results-body').innerHTML = `
      <h2>${res.ev.name}</h2>
      <div class="res-pos">${res.pos === 1 ? '🏆 冠軍' : `第 ${res.pos} 名`}</div>
      ${res.record ? `<div class="res-rec">新個人紀錄！${res.prev ? `（舊 ${fmtTime(res.prev)}）` : ''}</div>` : ''}
      <table><thead><tr><th>#</th><th>車手</th><th>車輛</th><th>時間</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="res-reward">獎勵：<b>CR ${res.credits.toLocaleString()}</b>　<b>${res.xp.toLocaleString()} XP</b></div>`;
    this.show('results');
  }
}
