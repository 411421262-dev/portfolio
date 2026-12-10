// In-game HUD: speedometer, minimap, race panel, skill chain, notifications; plus the world map renderer.
import { HALF, WORLD, CITY, FESTIVAL, WATER_LEVEL } from './terrain.js';
import { EVENT_TYPES, fmtTime } from './events.js';
import { xpForLevel } from './save.js';
import { CLASS_COLORS } from './cars.js';
import { clamp } from './noise.js';

const $ = (id) => document.getElementById(id);
const MAP_SIZE = 1024;
const MPP = MAP_SIZE / WORLD;

export class HUD {
  constructor(game) {
    this.game = game;
    this.root = $('hud');
    this.speedo = $('speedo');
    this.sctx = this.speedo.getContext('2d');
    this.mini = $('minimap');
    this.mctx = this.mini.getContext('2d');
    this.toastBox = $('toasts');
    this.lastSkill = '';
    this.featTimer = 0;
    this.bigTimer = 0;
  }

  setVisible(v) { this.root.classList.toggle('hidden', !v); }

  // ---------- Base map ----------
  buildBaseMap() {
    const { terrain, net } = this.game;
    const c = document.createElement('canvas');
    c.width = c.height = MAP_SIZE;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(MAP_SIZE, MAP_SIZE);
    const step = WORLD / MAP_SIZE;
    for (let py = 0; py < MAP_SIZE; py++) {
      const z = -HALF + (py + 0.5) * step;
      for (let px = 0; px < MAP_SIZE; px++) {
        const x = -HALF + (px + 0.5) * step;
        const h = terrain.heightAt(x, z);
        const hx = terrain.heightAt(x + step, z) - h, hz = terrain.heightAt(x, z + step) - h;
        const shade = clamp(1 - (hx * 0.6 + hz * 0.9) * 0.25, 0.55, 1.35);
        let r, g, b;
        if (h < WATER_LEVEL) {
          const dpt = clamp(-h / 25, 0, 1);
          r = 40 - dpt * 25; g = 140 - dpt * 70; b = 175 - dpt * 50;
        } else if (h < 2.5) { r = 214; g = 200; b = 150; }
        else if (h > 240) { r = 235; g = 238; b = 242; }
        else if (h > 150) { r = 128; g = 124; b = 116; }
        else { const t = clamp(h / 150, 0, 1); r = 92 + t * 40; g = 128 - t * 10; b = 70 + t * 20; }
        if (Math.abs(x - CITY.x) < 312 && Math.abs(z - CITY.z) < 312) { r = 120; g = 122; b = 128; }
        const o = (py * MAP_SIZE + px) * 4;
        img.data[o] = clamp(r * shade, 0, 255);
        img.data[o + 1] = clamp(g * shade, 0, 255);
        img.data[o + 2] = clamp(b * shade, 0, 255);
        img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const colors = { highway: '#f7f3e8', street: '#e2e2e2', dirt: '#d39a5c', runway: '#cfcfcf' };
    for (const pass of [0, 1]) {
      for (const road of net.roads) {
        ctx.beginPath();
        for (let i = 0; i < road.count; i += 2) {
          const mx = (road.px[i] + HALF) * MPP, mz = (road.pz[i] + HALF) * MPP;
          if (i === 0) ctx.moveTo(mx, mz); else ctx.lineTo(mx, mz);
        }
        if (road.closed) ctx.closePath();
        else ctx.lineTo((road.px[road.count - 1] + HALF) * MPP, (road.pz[road.count - 1] + HALF) * MPP);
        const w = Math.max(2.2, road.halfW * 2 * MPP * 1.4);
        ctx.lineWidth = pass === 0 ? w + 2.5 : w;
        ctx.strokeStyle = pass === 0 ? 'rgba(20,20,25,0.55)' : colors[road.style] || '#fff';
        ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(255,45,122,0.85)';
    ctx.beginPath();
    ctx.arc((FESTIVAL.x + HALF) * MPP, (FESTIVAL.z + HALF) * MPP, FESTIVAL.r * MPP, 0, Math.PI * 2);
    ctx.fill();
    this.base = c;
  }

  // ---------- Per-frame ----------
  update(dt, car) {
    this.drawSpeedo(car);
    this.drawMinimap(car);
    if (this.featTimer > 0) { this.featTimer -= dt; if (this.featTimer <= 0) $('feat').classList.add('hidden'); }
    if (this.bigTimer > 0) { this.bigTimer -= dt; if (this.bigTimer <= 0) $('bigmsg').classList.add('hidden'); }
  }

  drawSpeedo(car) {
    const ctx = this.sctx, S = 520, cx = S / 2, cy = S / 2, R = 205;
    ctx.clearRect(0, 0, S, S);
    const spec = car.spec;
    const red = spec.redline;
    const maxR = Math.ceil(red / 1000) * 1000 + (spec.ev ? 0 : 1000);
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
    const ang = (r) => a0 + (a1 - a0) * clamp(r / maxR, 0, 1);
    ctx.fillStyle = 'rgba(8,10,18,0.55)';
    ctx.beginPath(); ctx.arc(cx, cy, R + 22, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 16;
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.arc(cx, cy, R, a0, a1); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,40,70,0.75)';
    ctx.beginPath(); ctx.arc(cx, cy, R, ang(red * 0.92), a1); ctx.stroke();
    const rpm = clamp(car.rpm, 0, maxR);
    const grad = ctx.createLinearGradient(0, S, S, 0);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, rpm > red * 0.92 ? '#ff2d55' : '#ff5fa2');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 16;
    ctx.beginPath(); ctx.arc(cx, cy, R, a0, ang(rpm)); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 26px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const stepK = spec.ev ? 2000 : 1000;
    for (let r = 0; r <= maxR; r += stepK) {
      const a = ang(r);
      ctx.strokeStyle = r >= red * 0.92 ? '#ff4060' : 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (R - 26), cy + Math.sin(a) * (R - 26));
      ctx.lineTo(cx + Math.cos(a) * (R - 44), cy + Math.sin(a) * (R - 44));
      ctx.stroke();
      ctx.fillStyle = r >= red * 0.92 ? '#ff6070' : 'rgba(255,255,255,0.85)';
      ctx.fillText(String(r / 1000), cx + Math.cos(a) * (R - 68), cy + Math.sin(a) * (R - 68));
    }
    const na = ang(rpm);
    ctx.strokeStyle = '#ff2d7a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(na) * 40, cy + Math.sin(na) * 40);
    ctx.lineTo(cx + Math.cos(na) * (R - 10), cy + Math.sin(na) * (R - 10));
    ctx.stroke();
    const kmh = Math.round(Math.abs(car.vF) * 3.6);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 118px "Segoe UI", sans-serif';
    ctx.fillText(String(kmh), cx, cy + 10);
    ctx.font = 'bold 26px "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText('KM/H', cx, cy + 82);
    const gear = car.gear === -1 ? 'R' : spec.ev ? 'D' : String(car.gear);
    ctx.fillStyle = car.limiter ? '#ff2d55' : '#ff2d7a';
    ctx.fillRect(cx - 34, cy + 112, 68, 62);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 50px "Segoe UI", sans-serif';
    ctx.fillText(gear, cx, cy + 145);
    ctx.font = 'bold 22px "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText('RPM x1000', cx, cy - 92);
  }

  drawMinimap(car) {
    const ctx = this.mctx, S = 440, c = S / 2, Rr = 205;
    const game = this.game;
    ctx.clearRect(0, 0, S, S);
    ctx.save();
    ctx.beginPath(); ctx.arc(c, c, Rr, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#123b4e';
    ctx.fillRect(0, 0, S, S);
    const viewR = 260 + clamp(car.speed * 4, 0, 260);
    const k = Rr / viewR;
    const fx = car.fwd.x, fz = car.fwd.z;
    const theta = -Math.PI / 2 - Math.atan2(fz, fx);
    ctx.translate(c, c);
    ctx.rotate(theta);
    ctx.scale(k / MPP, k / MPP);
    ctx.translate(-(car.pos.x + HALF) * MPP, -(car.pos.z + HALF) * MPP);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.base, 0, 0);
    const race = game.events.race;
    if (race) {
      ctx.strokeStyle = '#ff2d7a';
      ctx.lineWidth = 5 / k * MPP;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      const r = race.route;
      for (let i = 0; i < r.n; i += 2) {
        const mx = (r.x[i] + HALF) * MPP, mz = (r.z[i] + HALF) * MPP;
        if (i === 0) ctx.moveTo(mx, mz); else ctx.lineTo(mx, mz);
      }
      if (r.closed) ctx.closePath();
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    const cosT = Math.cos(theta), sinT = Math.sin(theta);
    const toScreen = (x, z) => {
      const dx = (x - car.pos.x) * k, dz = (z - car.pos.z) * k;
      return [c + dx * cosT - dz * sinT, c + dx * sinT + dz * cosT];
    };
    const icon = (x, z, color, label, clampEdge = false, size = 13) => {
      let [sx, sy] = toScreen(x, z);
      const dx = sx - c, dy = sy - c, d = Math.hypot(dx, dy);
      if (d > Rr - 14) { if (!clampEdge) return; sx = c + (dx / d) * (Rr - 14); sy = c + (dy / d) * (Rr - 14); }
      ctx.fillStyle = color;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(sx, sy, size, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (label) {
        ctx.fillStyle = '#fff';
        ctx.font = `bold ${size + 2}px "Segoe UI Symbol", "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, sx, sy + 1);
      }
    };
    const ev = game.events;
    if (!race) {
      for (const r of ev.races) icon(r.marker.x, r.marker.z, EVENT_TYPES[r.type].color, EVENT_TYPES[r.type].icon, false, 15);
      for (const t of ev.traps) icon(t.x, t.z, '#2b6cff', '', false, 8);
      for (const r of ev.ramps) icon(r.x, r.z, '#ffcc1f', '', false, 8);
      icon(FESTIVAL.x, FESTIVAL.z, '#ff2d7a', '★', true, 15);
    } else {
      for (const r of race.racers) icon(r.x, r.z, '#ffffff', '', false, 7);
      if (race.cpDone < race.cps.length) {
        const p = {};
        race.route.at(race.cps[race.cpDone], p);
        icon(p.x, p.z, '#ff2d7a', '', true, 11);
      }
    }
    if (ev.waypoint) icon(ev.waypoint.x, ev.waypoint.z, '#22d3ee', '◎', true, 14);
    // player arrow
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ff2d7a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(c, c - 20); ctx.lineTo(c + 13, c + 14); ctx.lineTo(c, c + 6); ctx.lineTo(c - 13, c + 14); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(c, c, Rr, 0, Math.PI * 2); ctx.stroke();
    // north marker
    const [nx, ny] = (() => { const a = theta - Math.PI / 2; return [c + Math.cos(a) * (Rr - 2), c + Math.sin(a) * (Rr - 2)]; })();
    ctx.fillStyle = '#ff2d7a';
    ctx.beginPath(); ctx.arc(nx, ny, 15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px "Segoe UI", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 1);
  }

  // ---------- Big map ----------
  drawWorldMap(canvas, view, hover) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.fillStyle = '#0f467d';
    ctx.fillRect(0, 0, W, H);
    const scale = view.scale;
    const ox = view.ox, oy = view.oy;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.base, ox, oy, MAP_SIZE * scale, MAP_SIZE * scale);
    const toS = (x, z) => [ox + (x + HALF) * MPP * scale, oy + (z + HALF) * MPP * scale];
    const items = [];
    const ev = this.game.events, save = this.game.save;
    const dot = (x, z, color, label, r, kind, data) => {
      const [sx, sy] = toS(x, z);
      ctx.fillStyle = color;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (label) {
        ctx.fillStyle = '#fff';
        ctx.font = `bold ${Math.round(r * 1.05)}px "Segoe UI Symbol", "Segoe UI", sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(label, sx, sy + 1);
      }
      items.push({ sx, sy, r, kind, data });
    };
    for (const b of this.game.boardItems || []) dot(b.x, b.z, save.boards.includes(b.boardId) ? '#666' : '#ff7a1a', '', 5, 'board', b);
    for (const t of ev.traps) dot(t.x, t.z, '#2b6cff', '', 7, 'trap', t);
    for (const z of ev.drifts) { const p = {}; z.road.pointAt(z.s0, p); dot(p.x, p.z, '#ff8c1a', '', 7, 'drift', z); }
    for (const r of ev.ramps) dot(r.x, r.z, '#ffcc1f', '', 7, 'ramp', r);
    dot(FESTIVAL.x, FESTIVAL.z, '#ff2d7a', '★', 14, 'festival', null);
    for (const r of ev.races) dot(r.marker.x, r.marker.z, EVENT_TYPES[r.type].color, EVENT_TYPES[r.type].icon, 15, 'race', r);
    if (ev.waypoint) dot(ev.waypoint.x, ev.waypoint.z, '#22d3ee', '◎', 12, 'waypoint', null);
    const car = this.game.player;
    const [px, py] = toS(car.pos.x, car.pos.z);
    const a = Math.atan2(car.fwd.z, car.fwd.x);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#ff2d7a';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(11, 12); ctx.lineTo(0, 5); ctx.lineTo(-11, 12); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
    if (hover) {
      const it = items.slice().reverse().find((i) => Math.hypot(i.sx - hover.x, i.sy - hover.y) < i.r + 6);
      if (it) {
        let text = '';
        if (it.kind === 'race') text = `${EVENT_TYPES[it.data.type].label}｜${it.data.name}　（點擊快速旅行）`;
        else if (it.kind === 'trap') text = `${it.data.name}　最佳 ${save.traps[it.data.id] || 0} km/h`;
        else if (it.kind === 'drift') text = `${it.data.name}　最佳 ${(save.drifts[it.data.id] || 0).toLocaleString()} 分`;
        else if (it.kind === 'ramp') text = `${it.data.name}　最佳 ${save.jumps[it.data.id] || 0} m`;
        else if (it.kind === 'board') text = save.boards.includes(it.data.boardId) ? 'XP 看板（已撞破）' : 'XP 看板';
        else if (it.kind === 'festival') text = '海岸線嘉年華會場（點擊快速旅行）';
        if (text) {
          ctx.font = 'bold 16px "Microsoft JhengHei", "Segoe UI", sans-serif';
          const w = ctx.measureText(text).width + 20;
          ctx.fillStyle = 'rgba(10,10,20,0.85)';
          ctx.fillRect(it.sx + 14, it.sy - 16, w, 32);
          ctx.fillStyle = '#fff';
          ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          ctx.fillText(text, it.sx + 24, it.sy);
        }
      }
    }
    return { items, toWorld: (sx, sy) => [(sx - ox) / (MPP * scale) - HALF, (sy - oy) / (MPP * scale) - HALF] };
  }

  // ---------- Panels ----------
  setXP(save) {
    $('lvl-num').textContent = save.level;
    $('xp-bar').style.width = `${clamp(save.xp / xpForLevel(save.level), 0, 1) * 100}%`;
    $('credits').textContent = `CR ${save.credits.toLocaleString()}`;
    const spec = this.game.player.spec;
    const cls = $('car-badge');
    cls.innerHTML = `<span class="cls" style="background:${CLASS_COLORS[spec.cls]}">${spec.cls}</span><span class="pi">${spec.pi}</span> ${spec.name}`;
  }

  toast(title, sub, color = '#ff2d7a') {
    const el = document.createElement('div');
    el.className = 'toast';
    el.style.borderLeftColor = color;
    el.innerHTML = `<div class="t">${title}</div>${sub ? `<div class="s">${sub}</div>` : ''}`;
    this.toastBox.prepend(el);
    while (this.toastBox.children.length > 4) this.toastBox.lastChild.remove();
    setTimeout(() => el.classList.add('out'), 3200);
    setTimeout(() => el.remove(), 3700);
  }

  feat(title, value, stars, sub, color) {
    const el = $('feat');
    el.style.setProperty('--c', color);
    el.innerHTML = `<div class="ft">${title}</div><div class="fv">${value}</div><div class="fs">${'★'.repeat(stars)}<span>${'★'.repeat(3 - stars)}</span></div><div class="fsub">${sub}</div>`;
    el.classList.remove('hidden');
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    this.featTimer = 3.5;
  }

  bigMessage(text, sub, color = '#fff') {
    const el = $('bigmsg');
    el.innerHTML = `<div style="color:${color}">${text}</div>${sub ? `<small>${sub}</small>` : ''}`;
    el.classList.remove('hidden');
    this.bigTimer = 3;
  }

  prompt(html) {
    const el = $('prompt');
    if (!html) { el.classList.add('hidden'); return; }
    if (el.innerHTML !== html) el.innerHTML = html;
    el.classList.remove('hidden');
  }

  countdown(text) {
    const el = $('countdown');
    if (!text) { el.classList.add('hidden'); return; }
    el.textContent = text;
    el.classList.remove('hidden');
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  }

  setRace(info) {
    const el = $('race-panel');
    if (!info) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    if (info.pos == null) { el.innerHTML = `<div class="rname">${info.name}</div>`; return; }
    el.innerHTML = `
      <div class="rname">${info.name}</div>
      <div class="rrow">
        <div class="rpos">${info.pos}<small>/${info.total}</small></div>
        <div class="rcol"><label>時間</label><b>${fmtTime(info.time)}</b><label>最佳 ${info.best ? fmtTime(info.best) : '--'}</label></div>
        <div class="rcol"><label>${info.laps > 1 ? '圈數' : '檢查點'}</label><b>${info.laps > 1 ? `${info.lap}/${info.laps}` : `${info.cp}/${info.cps}`}</b><label>剩餘 ${(info.dist / 1000).toFixed(2)} km</label></div>
      </div>`;
  }

  setZone(name, score, stars) {
    const el = $('zone-panel');
    if (!name) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const s = stars.filter((x) => score >= x).length;
    el.innerHTML = `<div class="zn">${name}</div><div class="zs">${score.toLocaleString()}</div><div class="zst">${'★'.repeat(s)}<span>${'★'.repeat(3 - s)}</span></div>`;
  }

  setSkill(data) {
    const el = $('skill-panel');
    if (!data) { if (this.lastSkill) { el.classList.add('hidden'); this.lastSkill = ''; } return; }
    const items = data.items.map((i) => `<div class="sk">${i.name}${i.n > 1 ? ` x${i.n}` : ''} <b>+${i.pts.toLocaleString()}</b></div>`).join('');
    const live = data.live ? `<div class="sk live">${data.live.name} <b>+${data.live.pts.toLocaleString()}</b></div>` : '';
    const html = `<div class="smult">x${data.mult}</div><div class="stotal">${data.total.toLocaleString()}</div><div class="sbar"><i style="width:${(1 - clamp(data.banking, 0, 1)) * 100}%"></i></div>${items}${live}`;
    if (html !== this.lastSkill) { el.innerHTML = html; this.lastSkill = html; }
    el.classList.remove('hidden');
  }

  setOffRoute(v) { $('offroute').classList.toggle('hidden', !v); }
  setRewind(v) { $('rewind-fx').classList.toggle('hidden', !v); document.getElementById('game').classList.toggle('rewinding', v); }
}
