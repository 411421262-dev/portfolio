// Procedural canvas textures (no external image files needed).
import * as THREE from 'three';
import { mulberry32 } from './noise.js';

let maxAniso = 4;
export function setMaxAnisotropy(n) { maxAniso = n; }

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function tex(c, { repeat = true, srgb = true, aniso = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (aniso) t.anisotropy = maxAniso;
  t.needsUpdate = true;
  return t;
}

function speckle(ctx, w, h, count, colors, rand, minS = 1, maxS = 2) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
    const s = minS + rand() * (maxS - minS);
    ctx.fillRect(rand() * w, rand() * h, s, s);
  }
}

export function makeDetailTexture() {
  const [c, ctx] = canvas(256, 256);
  const rand = mulberry32(7);
  ctx.fillStyle = '#e4e4e4';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const v = 190 + Math.floor(rand() * 65);
    ctx.fillStyle = `rgba(${v},${v},${v},0.55)`;
    const x = rand() * 256, y = rand() * 256;
    ctx.beginPath();
    ctx.ellipse(x, y, 1 + rand() * 3, 1 + rand() * 6, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  speckle(ctx, 256, 256, 1500, ['#ffffff', '#cfcfcf', '#bdbdbd'], rand);
  return tex(c);
}

export function makeRoadTexture(style) {
  const [c, ctx] = canvas(256, 512);
  const rand = mulberry32(style.length * 97 + 3);
  const base = { highway: '#3d3f43', street: '#36383b', dirt: '#8a6a48', runway: '#6c6d6c' }[style] || '#3d3f43';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 512);
  if (style === 'dirt') {
    speckle(ctx, 256, 512, 9000, ['#7a5c3d', '#9c7a55', '#6c4f33', '#a98a62'], rand, 1, 3);
    ctx.fillStyle = 'rgba(70,50,32,0.35)';
    ctx.fillRect(56, 0, 34, 512);
    ctx.fillRect(166, 0, 34, 512);
    ctx.fillStyle = 'rgba(120,150,70,0.35)';
    for (let i = 0; i < 300; i++) ctx.fillRect(rand() < 0.5 ? rand() * 14 : 242 + rand() * 14, rand() * 512, 2, 4);
    return tex(c);
  }
  speckle(ctx, 256, 512, 9000, ['#2f3134', '#4a4c50', '#45474a', '#55575b'], rand, 1, 2);
  // patches and cracks
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = `rgba(20,20,22,${0.08 + rand() * 0.08})`;
    ctx.fillRect(rand() * 200, rand() * 480, 20 + rand() * 60, 20 + rand() * 80);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(60, 0, 40, 512);
  ctx.fillRect(156, 0, 40, 512);
  const line = (x, w, color, dash) => {
    ctx.fillStyle = color;
    if (!dash) ctx.fillRect(x, 0, w, 512);
    else ctx.fillRect(x, 0, w, 512 * dash);
  };
  if (style === 'highway') {
    line(8, 6, '#e8e8e2');
    line(242, 6, '#e8e8e2');
    line(125, 6, '#e8e8e2', 0.38);
  } else if (style === 'street') {
    line(4, 3, '#9a9a94');
    line(249, 3, '#9a9a94');
    line(126, 5, '#dcdcd4', 0.3);
  } else if (style === 'runway') {
    line(6, 8, '#ececec');
    line(242, 8, '#ececec');
    line(122, 12, '#f0f0f0', 0.5);
  }
  return tex(c);
}

export function makeWindowTextures() {
  const size = 512, cells = 8, cw = size / cells;
  const [c1, a] = canvas(size, size);
  const [c2, b] = canvas(size, size);
  const rand = mulberry32(42);
  a.fillStyle = '#d8d8d8';
  a.fillRect(0, 0, size, size);
  b.fillStyle = '#000';
  b.fillRect(0, 0, size, size);
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const px = x * cw + 6, py = y * cw + 8, w = cw - 12, h = cw - 18;
      const g = a.createLinearGradient(px, py, px + w, py + h);
      g.addColorStop(0, '#5e7c96');
      g.addColorStop(1, '#2a3d52');
      a.fillStyle = g;
      a.fillRect(px, py, w, h);
      a.fillStyle = 'rgba(255,255,255,0.12)';
      a.fillRect(px, py, w * 0.4, h);
      if (rand() < 0.38) {
        const warm = rand();
        b.fillStyle = warm < 0.7 ? '#ffd38a' : warm < 0.9 ? '#fff1d6' : '#9fd0ff';
        b.globalAlpha = 0.55 + rand() * 0.45;
        b.fillRect(px, py, w, h);
        b.globalAlpha = 1;
      }
    }
  }
  return { map: tex(c1), emissive: tex(c2) };
}

export function makeBannerTexture(title, subtitle, colors = ['#ff2d7a', '#ff9a2e']) {
  const [c, ctx] = canvas(1024, 256);
  const g = ctx.createLinearGradient(0, 0, 1024, 0);
  g.addColorStop(0, colors[0]);
  g.addColorStop(1, colors[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 256);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  for (let i = 0; i < 12; i++) ctx.fillRect(i * 90 - 40, 0, 30, 256);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 110px "Segoe UI", "Microsoft JhengHei", sans-serif';
  ctx.fillText(title, 512, 140);
  if (subtitle) {
    ctx.font = 'bold 54px "Microsoft JhengHei", "Segoe UI", sans-serif';
    ctx.fillText(subtitle, 512, 220);
  }
  return tex(c, { repeat: false });
}

export function makeBoardTexture() {
  const [c, ctx] = canvas(512, 256);
  const g = ctx.createLinearGradient(0, 0, 512, 256);
  g.addColorStop(0, '#ff7a1a');
  g.addColorStop(1, '#ff2d7a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 14;
  ctx.strokeRect(14, 14, 484, 228);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 120px "Segoe UI", sans-serif';
  ctx.fillText('XP', 256, 150);
  ctx.font = 'bold 40px "Microsoft JhengHei", sans-serif';
  ctx.fillText('撞破我！+1000', 256, 215);
  return tex(c, { repeat: false });
}

export function makeSoftSprite() {
  const [c, ctx] = canvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return tex(c, { repeat: false, srgb: false, aniso: false });
}

export function makeGlowTexture(color = '255,220,160') {
  const [c, ctx] = canvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, `rgba(${color},0.9)`);
  g.addColorStop(0.5, `rgba(${color},0.25)`);
  g.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return tex(c, { repeat: false, aniso: false });
}

export function makeBeamTexture() {
  const [c, ctx] = canvas(8, 256);
  const g = ctx.createLinearGradient(0, 256, 0, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 8, 256);
  return tex(c, { repeat: false, aniso: false });
}

export function makeChevronTexture() {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = '#f2c230';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#1b1b1b';
  for (let i = -2; i < 4; i++) {
    ctx.beginPath();
    const y = i * 90;
    ctx.moveTo(0, y + 60); ctx.lineTo(128, y); ctx.lineTo(256, y + 60);
    ctx.lineTo(256, y + 100); ctx.lineTo(128, y + 40); ctx.lineTo(0, y + 100);
    ctx.closePath();
    ctx.fill();
  }
  return tex(c);
}

export function makeCheckerTexture() {
  const [c, ctx] = canvas(256, 64);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) {
    ctx.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f4';
    ctx.fillRect(x * 16, y * 16, 16, 16);
  }
  return tex(c);
}

// Tileable normal map built from integer-frequency waves.
export function makeWaterNormal() {
  const S = 256;
  const [c, ctx] = canvas(S, S);
  const img = ctx.createImageData(S, S);
  const rand = mulberry32(11);
  const waves = [];
  for (let i = 0; i < 14; i++) {
    const fx = Math.floor(rand() * 9) - 4, fy = Math.floor(rand() * 9) - 4;
    if (!fx && !fy) continue;
    waves.push({ fx, fy, a: 0.6 / Math.hypot(fx, fy), p: rand() * Math.PI * 2 });
  }
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let dx = 0, dy = 0;
      const u = x / S, v = y / S;
      for (const w of waves) {
        const k = 2 * Math.PI * (w.fx * u + w.fy * v) + w.p;
        const cs = Math.cos(k) * w.a;
        dx += cs * w.fx;
        dy += cs * w.fy;
      }
      let nx = -dx * 0.35, ny = -dy * 0.35, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l; ny /= l; nz /= l;
      const o = (y * S + x) * 4;
      img.data[o] = (nx * 0.5 + 0.5) * 255;
      img.data[o + 1] = (ny * 0.5 + 0.5) * 255;
      img.data[o + 2] = (nz * 0.5 + 0.5) * 255;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, { srgb: false });
}

export function makeNumberTexture(text, bg = '#ffffff', fg = '#111111') {
  const [c, ctx] = canvas(128, 128);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(64, 64, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 70px "Segoe UI", sans-serif';
  ctx.fillText(text, 64, 68);
  return tex(c, { repeat: false });
}

export function makeTentTexture(a, b) {
  const [c, ctx] = canvas(256, 64);
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? a : b;
    ctx.fillRect(i * 32, 0, 32, 64);
  }
  return tex(c);
}

export function makeScreenTexture() {
  const [c, ctx] = canvas(512, 256);
  const g = ctx.createLinearGradient(0, 0, 512, 256);
  g.addColorStop(0, '#2b0f4a');
  g.addColorStop(0.5, '#c2185b');
  g.addColorStop(1, '#ff8f00');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 64px "Segoe UI", sans-serif';
  ctx.fillText('COASTLINE', 256, 110);
  ctx.font = 'bold 44px "Microsoft JhengHei", sans-serif';
  ctx.fillText('嘉 年 華', 256, 180);
  return tex(c, { repeat: false });
}
