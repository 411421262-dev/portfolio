// Procedural canvas textures (no image assets needed).
import * as THREE from 'three';
import { mulberry32 } from './noise.js';

const rnd = mulberry32(4242);
const R = (a, b) => a + (b - a) * rnd();

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function grain(ctx, w, h, amt, mono = true) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * amt;
    if (mono) { d[i] += n; d[i + 1] += n; d[i + 2] += n; } else { d[i] += n; d[i + 1] += (rnd() - 0.5) * amt; d[i + 2] += (rnd() - 0.5) * amt; }
  }
  ctx.putImageData(img, 0, 0);
}

function blotches(ctx, w, h, n, color, rmin, rmax, alpha) {
  ctx.fillStyle = color;
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = alpha * rnd();
    ctx.beginPath();
    ctx.ellipse(R(0, w), R(0, h), R(rmin, rmax), R(rmin, rmax) * R(0.5, 1), R(0, 3), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function tex(c, srgb = true, rep = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export function makeTextures() {
  const T = {};

  { // plaster (tinted by material color)
    const [c, x] = canvas(512);
    x.fillStyle = '#e8e2d6'; x.fillRect(0, 0, 512, 512);
    blotches(x, 512, 512, 120, '#b8ab94', 10, 60, 0.18);
    blotches(x, 512, 512, 60, '#ffffff', 10, 40, 0.15);
    // dirt streaks from the top
    for (let i = 0; i < 40; i++) {
      const g = x.createLinearGradient(0, 0, 0, R(60, 300));
      g.addColorStop(0, 'rgba(70,60,45,0.25)'); g.addColorStop(1, 'rgba(70,60,45,0)');
      x.fillStyle = g; x.fillRect(R(0, 512), 0, R(3, 18), 300);
    }
    // cracks / chipped spots
    x.strokeStyle = 'rgba(60,50,40,0.35)'; x.lineWidth = 1;
    for (let i = 0; i < 14; i++) {
      x.beginPath(); let px = R(0, 512), py = R(0, 512); x.moveTo(px, py);
      for (let k = 0; k < 6; k++) { px += R(-20, 20); py += R(-5, 25); x.lineTo(px, py); }
      x.stroke();
    }
    blotches(x, 512, 512, 25, '#8a7a66', 4, 12, 0.5);
    grain(x, 512, 512, 22);
    T.plaster = tex(c);
  }
  { // brick
    const [c, x] = canvas(512);
    x.fillStyle = '#6d6159'; x.fillRect(0, 0, 512, 512);
    const bh = 32, bw = 64;
    for (let row = 0; row < 512 / bh; row++) {
      const off = row % 2 ? bw / 2 : 0;
      for (let col = -1; col < 512 / bw + 1; col++) {
        const r = R(120, 160), g = R(62, 82), b = R(48, 62);
        x.fillStyle = `rgb(${r},${g},${b})`;
        x.fillRect(col * bw + off + 2, row * bh + 2, bw - 4, bh - 4);
      }
    }
    blotches(x, 512, 512, 80, '#3a2a20', 6, 30, 0.2);
    grain(x, 512, 512, 26);
    T.brick = tex(c);
  }
  { // concrete blocks
    const [c, x] = canvas(512);
    x.fillStyle = '#9a9890'; x.fillRect(0, 0, 512, 512);
    blotches(x, 512, 512, 150, '#7a786f', 8, 50, 0.25);
    blotches(x, 512, 512, 80, '#b8b6ae', 8, 40, 0.2);
    x.strokeStyle = 'rgba(50,50,48,0.45)'; x.lineWidth = 2;
    for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(0, i * 128); x.lineTo(512, i * 128); x.stroke(); }
    for (let i = 0; i <= 2; i++) { x.beginPath(); x.moveTo(i * 256, 0); x.lineTo(i * 256, 512); x.stroke(); }
    for (let i = 0; i < 30; i++) {
      const g = x.createLinearGradient(0, 0, 0, 200);
      g.addColorStop(0, 'rgba(40,38,30,0.22)'); g.addColorStop(1, 'rgba(40,38,30,0)');
      x.fillStyle = g; x.fillRect(R(0, 512), R(0, 4) * 128, R(2, 12), 200);
    }
    grain(x, 512, 512, 30);
    T.concrete = tex(c);
  }
  { // corrugated metal (tinted)
    const [c, x] = canvas(256);
    for (let i = 0; i < 256; i++) {
      const v = 175 + Math.sin((i / 256) * Math.PI * 2 * 16) * 45;
      x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(i, 0, 1, 256);
    }
    blotches(x, 256, 256, 60, '#6b4a2a', 4, 30, 0.35);
    blotches(x, 256, 256, 30, '#3a2a1a', 2, 10, 0.4);
    grain(x, 256, 256, 18);
    T.metal = tex(c);
  }
  { // wood planks
    const [c, x] = canvas(256);
    for (let p = 0; p < 8; p++) {
      const base = [R(105, 135), R(78, 98), R(52, 66)];
      x.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
      x.fillRect(0, p * 32, 256, 32);
      for (let k = 0; k < 30; k++) {
        x.strokeStyle = `rgba(50,35,20,${R(0.08, 0.25)})`;
        x.beginPath(); const y = p * 32 + R(2, 30); x.moveTo(0, y);
        x.bezierCurveTo(80, y + R(-3, 3), 170, y + R(-3, 3), 256, y + R(-2, 2)); x.stroke();
      }
      x.fillStyle = 'rgba(25,18,10,0.7)'; x.fillRect(0, p * 32, 256, 2);
    }
    grain(x, 256, 256, 16);
    T.wood = tex(c);
  }
  { // roof tiles
    const [c, x] = canvas(256);
    x.fillStyle = '#5a2a20'; x.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 16; row++) {
      for (let col = 0; col < 9; col++) {
        const off = row % 2 ? 16 : 0;
        const g = x.createLinearGradient(0, row * 16, 0, row * 16 + 16);
        const r = R(130, 160);
        g.addColorStop(0, `rgb(${r},${r * 0.45},${r * 0.32})`);
        g.addColorStop(1, `rgb(${r * 0.6},${r * 0.27},${r * 0.2})`);
        x.fillStyle = g;
        x.beginPath(); x.ellipse(col * 32 + off, row * 16 + 8, 15, 10, 0, 0, Math.PI); x.fill();
      }
    }
    blotches(x, 256, 256, 40, '#2a2a22', 5, 25, 0.25);
    grain(x, 256, 256, 18);
    T.roof = tex(c);
  }
  { // crate
    const [c, x] = canvas(256);
    x.fillStyle = '#8a6d45'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 6; i++) { x.fillStyle = `rgba(60,40,20,${R(0.1, 0.3)})`; x.fillRect(0, i * 43, 256, 2); }
    x.strokeStyle = '#5a4428'; x.lineWidth = 22; x.strokeRect(11, 11, 234, 234);
    x.lineWidth = 18; x.beginPath(); x.moveTo(15, 15); x.lineTo(241, 241); x.stroke();
    x.fillStyle = 'rgba(30,30,30,0.6)'; x.font = 'bold 26px monospace'; x.fillText('AMMO', 92, 140);
    grain(x, 256, 256, 22);
    T.crate = tex(c);
  }
  { // military green crate
    const [c, x] = canvas(256);
    x.fillStyle = '#4d5638'; x.fillRect(0, 0, 256, 256);
    x.strokeStyle = '#363d27'; x.lineWidth = 14; x.strokeRect(7, 7, 242, 242);
    x.fillStyle = 'rgba(230,220,180,0.75)'; x.font = 'bold 22px monospace'; x.fillText('7.62 MM', 78, 120); x.fillText('▲ ▲ ▲', 88, 150);
    blotches(x, 256, 256, 40, '#2c3020', 4, 20, 0.3);
    grain(x, 256, 256, 18);
    T.milcrate = tex(c);
  }
  { // sandbags
    const [c, x] = canvas(256);
    x.fillStyle = '#6e6248'; x.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const off = row % 2 ? 32 : 0;
        const g = x.createRadialGradient(col * 64 + off + 32, row * 64 + 26, 4, col * 64 + off + 32, row * 64 + 32, 40);
        const r = R(150, 175);
        g.addColorStop(0, `rgb(${r},${r * 0.88},${r * 0.66})`);
        g.addColorStop(1, `rgb(${r * 0.55},${r * 0.48},${r * 0.36})`);
        x.fillStyle = g;
        x.beginPath(); x.ellipse(col * 64 + off + 32, row * 64 + 32, 31, 28, 0, 0, Math.PI * 2); x.fill();
        if (col === 0) { x.beginPath(); x.ellipse(col * 64 + off - 32, row * 64 + 32, 31, 28, 0, 0, Math.PI * 2); x.fill(); }
      }
    }
    grain(x, 256, 256, 26);
    T.sandbag = tex(c);
  }
  { // shipping container (tinted)
    const [c, x] = canvas(256);
    for (let i = 0; i < 256; i++) {
      const v = 170 + (Math.floor(i / 10) % 2 ? 30 : -20);
      x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(i, 0, 1, 256);
    }
    blotches(x, 256, 256, 70, '#6a3d1c', 3, 18, 0.4);
    x.fillStyle = 'rgba(255,255,255,0.5)'; x.font = 'bold 18px monospace'; x.fillText('VNTU 402871', 20, 40);
    grain(x, 256, 256, 16);
    T.container = tex(c);
  }
  { // camo for soldiers
    const camo = (cols, seed) => {
      const [c, x] = canvas(128);
      x.fillStyle = cols[0]; x.fillRect(0, 0, 128, 128);
      for (let k = 1; k < cols.length; k++) blotches(x, 128, 128, 26, cols[k], 6, 18, 1.4);
      grain(x, 128, 128, 18);
      return tex(c);
    };
    T.camoAlly = camo(['#5d6448', '#3f4632', '#7c7656', '#2f3326'], 1);
    T.camoEnemy = camo(['#3d3f42', '#2a2b2e', '#55575a', '#1d1e20'], 2);
    T.camoBoss = camo(['#4a3a32', '#2e241f', '#6b5444', '#1e1814'], 3);
  }
  { // asphalt / helipad
    const [c, x] = canvas(256);
    x.fillStyle = '#4a4a48'; x.fillRect(0, 0, 256, 256);
    blotches(x, 256, 256, 80, '#3a3a38', 3, 20, 0.4);
    grain(x, 256, 256, 30);
    T.asphalt = tex(c);
  }
  { // tarp / tent canvas
    const [c, x] = canvas(256);
    x.fillStyle = '#6b6a4c'; x.fillRect(0, 0, 256, 256);
    blotches(x, 256, 256, 60, '#4e4d36', 10, 40, 0.3);
    for (let i = 0; i < 256; i += 4) { x.fillStyle = 'rgba(0,0,0,0.05)'; x.fillRect(i, 0, 1, 256); }
    grain(x, 256, 256, 14);
    T.tarp = tex(c);
  }
  { // bark
    const [c, x] = canvas(128);
    x.fillStyle = '#4b3a2c'; x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(20,14,8,${R(0.2, 0.5)})`; x.fillRect(R(0, 128), 0, R(1, 4), 128); }
    grain(x, 128, 128, 20);
    T.bark = tex(c);
  }
  { // foliage
    const [c, x] = canvas(128);
    x.fillStyle = '#3c5a2a'; x.fillRect(0, 0, 128, 128);
    blotches(x, 128, 128, 120, '#2a4220', 3, 10, 0.8);
    blotches(x, 128, 128, 80, '#5a7a3a', 2, 7, 0.7);
    grain(x, 128, 128, 20);
    T.foliage = tex(c);
  }

  // ---- particle / FX textures (not tiled) ----
  { // soft smoke puff
    const [c, x] = canvas(128);
    for (let i = 0; i < 18; i++) {
      const px = R(34, 94), py = R(34, 94), r = R(18, 36);
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
    }
    T.smoke = tex(c, false, false);
  }
  { // muzzle flash star
    const [c, x] = canvas(128);
    x.translate(64, 64);
    for (let k = 0; k < 7; k++) {
      x.rotate((Math.PI * 2) / 7 + R(-0.1, 0.1));
      const g = x.createLinearGradient(0, 0, 60, 0);
      g.addColorStop(0, 'rgba(255,250,220,1)'); g.addColorStop(0.4, 'rgba(255,200,90,0.8)'); g.addColorStop(1, 'rgba(255,120,30,0)');
      x.fillStyle = g;
      x.beginPath(); x.moveTo(0, -7); x.lineTo(R(40, 62), 0); x.lineTo(0, 7); x.fill();
    }
    const g = x.createRadialGradient(0, 0, 0, 0, 0, 30);
    g.addColorStop(0, 'rgba(255,255,240,1)'); g.addColorStop(1, 'rgba(255,180,60,0)');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, 30, 0, Math.PI * 2); x.fill();
    T.flash = tex(c, false, false);
  }
  { // radial glow
    const [c, x] = canvas(64);
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    T.glow = tex(c, false, false);
  }
  { // bullet hole decal
    const [c, x] = canvas(64);
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 30);
    g.addColorStop(0, 'rgba(10,8,6,1)'); g.addColorStop(0.18, 'rgba(15,12,10,0.95)'); g.addColorStop(0.35, 'rgba(40,35,30,0.5)'); g.addColorStop(1, 'rgba(40,35,30,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    T.hole = tex(c, true, false);
  }
  { // scorch
    const [c, x] = canvas(128);
    for (let i = 0; i < 30; i++) {
      const px = R(30, 98), py = R(30, 98), r = R(15, 40);
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, 'rgba(8,6,5,0.5)'); g.addColorStop(1, 'rgba(8,6,5,0)');
      x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
    }
    T.scorch = tex(c, true, false);
  }
  return T;
}
