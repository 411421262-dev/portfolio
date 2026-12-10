(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;

  const scoreEl = document.getElementById('score');
  const livesEl = document.getElementById('lives');
  const bestEl = document.getElementById('best');
  const overlay = document.getElementById('overlay');
  const overlayTitle = document.getElementById('overlay-title');
  const overlayText = document.getElementById('overlay-text');
  const startBtn = document.getElementById('start-btn');

  const MAX_LIVES = 3;
  const BEST_KEY = 'starSwatterBest';

  let state = 'menu'; // menu | playing | paused | over
  let player, bullets, enemies, particles, powerups;
  let score = 0, lives = MAX_LIVES, time = 0, spawnTimer = 0;
  let best = loadBest();

  const keys = new Set();
  const touch = { active: false, x: 0, y: 0 };

  const stars = Array.from({ length: 80 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    s: Math.random() * 1.8 + 0.4,
    v: Math.random() * 40 + 20,
  }));

  function loadBest() {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; }
  }
  function saveBest() {
    try { localStorage.setItem(BEST_KEY, String(best)); } catch { /* storage unavailable */ }
  }

  function reset() {
    player = { x: W / 2, y: H - 70, r: 16, speed: 300, cooldown: 0, invuln: 0, triple: 0 };
    bullets = [];
    enemies = [];
    particles = [];
    powerups = [];
    score = 0;
    lives = MAX_LIVES;
    time = 0;
    spawnTimer = 0.8;
    updateHud();
  }

  function updateHud() {
    scoreEl.textContent = score;
    livesEl.textContent = '♥'.repeat(lives) + '♡'.repeat(MAX_LIVES - lives);
    bestEl.textContent = best;
  }

  function showOverlay(title, text, button) {
    overlayTitle.textContent = title;
    overlayText.innerHTML = text;
    startBtn.textContent = button;
    overlay.classList.remove('hidden');
  }

  function start() {
    reset();
    state = 'playing';
    overlay.classList.add('hidden');
  }

  function togglePause() {
    if (state === 'playing') {
      state = 'paused';
      showOverlay('Paused', 'Take a breather.', 'Resume');
    } else if (state === 'paused') {
      state = 'playing';
      overlay.classList.add('hidden');
    }
  }

  function gameOver() {
    state = 'over';
    const newBest = score > best;
    if (newBest) { best = score; saveBest(); }
    updateHud();
    showOverlay('Game over', `You scored <b>${score}</b>${newBest ? ' — a new best!' : '.'}`, 'Play again');
  }

  startBtn.addEventListener('click', () => {
    if (state === 'paused') togglePause();
    else start();
  });

  // ---- Input ----
  const GAME_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'];
  addEventListener('keydown', (e) => {
    if (state === 'playing' && GAME_KEYS.includes(e.code)) e.preventDefault();
    keys.add(e.code);
    if (e.code === 'KeyP') togglePause();
    if (e.code === 'Enter' && (state === 'menu' || state === 'over')) start();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); touch.active = false; if (state === 'playing') togglePause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'playing') togglePause(); });

  function toCanvas(e) {
    const rect = canvas.getBoundingClientRect();
    touch.x = (e.clientX - rect.left) * (W / rect.width);
    // On touch, keep the ship a little above the finger so it stays visible.
    const lift = e.pointerType === 'touch' ? 60 : 0;
    touch.y = (e.clientY - rect.top) * (H / rect.height) - lift;
  }
  canvas.addEventListener('pointerdown', (e) => { touch.active = true; toCanvas(e); canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (touch.active) toCanvas(e); });
  const endTouch = () => { touch.active = false; };
  canvas.addEventListener('pointerup', endTouch);
  canvas.addEventListener('pointercancel', endTouch);

  // ---- Spawning ----
  function spawnEnemy() {
    const big = time > 25 && Math.random() < 0.25;
    const r = big ? 22 : 13 + Math.random() * 5;
    const amp = Math.random() * 40;
    const baseX = amp + r + Math.random() * (W - 2 * (amp + r));
    enemies.push({
      baseX, x: baseX, y: -r, r, amp,
      phase: Math.random() * Math.PI * 2,
      vy: (big ? 50 : 70) + Math.random() * 40 + Math.min(time, 120) * 0.8,
      hp: big ? 2 : 1,
      maxHp: big ? 2 : 1,
      hit: 0,
      color: big ? '#ff7b72' : '#7ee787',
    });
  }

  function fire() {
    const y = player.y - 18;
    bullets.push({ x: player.x, y, vx: 0, vy: -560 });
    if (player.triple > 0) {
      bullets.push({ x: player.x - 8, y, vx: -140, vy: -540 });
      bullets.push({ x: player.x + 8, y, vx: 140, vy: -540 });
    }
  }

  function explode(x, y, color, n = 14) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 160;
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.5 + Math.random() * 0.4, color });
    }
  }

  function dropPowerup(x, y) {
    const roll = Math.random();
    if (roll < 0.08) powerups.push({ x, y, type: 'triple', r: 10 });
    else if (roll < 0.11 && lives < MAX_LIVES) powerups.push({ x, y, type: 'heart', r: 10 });
  }

  // ---- Update ----
  function update(dt) {
    time += dt;

    // Movement
    let dx = 0, dy = 0;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) dx -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) dx += 1;
    if (keys.has('ArrowUp') || keys.has('KeyW')) dy -= 1;
    if (keys.has('ArrowDown') || keys.has('KeyS')) dy += 1;
    if (dx && dy) { dx *= Math.SQRT1_2; dy *= Math.SQRT1_2; }
    player.x += dx * player.speed * dt;
    player.y += dy * player.speed * dt;

    if (touch.active) {
      const tx = touch.x - player.x, ty = touch.y - player.y;
      const dist = Math.hypot(tx, ty);
      const step = player.speed * 1.6 * dt;
      if (dist <= step) { player.x = touch.x; player.y = touch.y; }
      else { player.x += (tx / dist) * step; player.y += (ty / dist) * step; }
    }

    player.x = Math.max(player.r, Math.min(W - player.r, player.x));
    player.y = Math.max(H * 0.45, Math.min(H - player.r - 4, player.y));

    // Shooting
    player.cooldown -= dt;
    player.invuln = Math.max(0, player.invuln - dt);
    player.triple = Math.max(0, player.triple - dt);
    if ((keys.has('Space') || touch.active) && player.cooldown <= 0) {
      fire();
      player.cooldown = 0.18;
    }

    for (const b of bullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
    bullets = bullets.filter((b) => b.y > -10 && b.x > -10 && b.x < W + 10 && !b.dead);

    // Enemies
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnEnemy();
      spawnTimer = Math.max(0.4, 1.2 - time * 0.012);
    }

    for (const e of enemies) {
      e.y += e.vy * dt;
      e.x = e.baseX + Math.sin(time * 2 + e.phase) * e.amp;
      e.hit = Math.max(0, e.hit - dt);

      for (const b of bullets) {
        if (b.dead) continue;
        if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + 3) {
          b.dead = true;
          e.hp -= 1;
          e.hit = 0.1;
          if (e.hp <= 0) {
            e.dead = true;
            score += 10 * e.maxHp;
            explode(e.x, e.y, e.color);
            dropPowerup(e.x, e.y);
            break;
          }
        }
      }

      if (!e.dead && player.invuln <= 0 && Math.hypot(player.x - e.x, player.y - e.y) < e.r + player.r * 0.7) {
        e.dead = true;
        explode(e.x, e.y, e.color);
        explode(player.x, player.y, '#58a6ff', 20);
        lives -= 1;
        player.invuln = 2;
        if (lives <= 0) { updateHud(); gameOver(); return; }
      }
    }
    // Bugs that slip past are simply gone — no penalty, to keep it easy.
    enemies = enemies.filter((e) => !e.dead && e.y < H + e.r);
    bullets = bullets.filter((b) => !b.dead);

    // Power-ups
    for (const p of powerups) {
      p.y += 90 * dt;
      if (Math.hypot(player.x - p.x, player.y - p.y) < player.r + p.r) {
        p.dead = true;
        if (p.type === 'triple') player.triple = 8;
        else lives = Math.min(MAX_LIVES, lives + 1);
        explode(p.x, p.y, p.type === 'triple' ? '#ffd33d' : '#ff8fd1', 10);
      }
    }
    powerups = powerups.filter((p) => !p.dead && p.y < H + 20);

    // Particles
    for (const p of particles) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.96; p.vy *= 0.96;
      p.life -= dt;
    }
    particles = particles.filter((p) => p.life > 0);

    updateHud();
  }

  function updateStars(dt) {
    for (const s of stars) {
      s.y += s.v * dt;
      if (s.y > H) { s.y = 0; s.x = Math.random() * W; }
    }
  }

  // ---- Drawing ----
  function drawShip() {
    if (player.invuln > 0 && Math.floor(player.invuln * 10) % 2 === 0) return;
    const { x, y } = player;
    // Flame
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.moveTo(x - 6, y + 12);
    ctx.lineTo(x, y + 20 + Math.random() * 8);
    ctx.lineTo(x + 6, y + 12);
    ctx.fill();
    // Body
    ctx.fillStyle = player.triple > 0 ? '#ffd33d' : '#58a6ff';
    ctx.beginPath();
    ctx.moveTo(x, y - 18);
    ctx.lineTo(x + 16, y + 14);
    ctx.lineTo(x, y + 8);
    ctx.lineTo(x - 16, y + 14);
    ctx.closePath();
    ctx.fill();
    // Cockpit
    ctx.fillStyle = '#e8ecff';
    ctx.beginPath();
    ctx.arc(x, y - 2, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawEnemy(e) {
    ctx.fillStyle = e.hit > 0 ? '#ffffff' : e.color;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
    ctx.fill();
    // Antennae
    ctx.strokeStyle = e.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(e.x - e.r * 0.4, e.y - e.r * 0.8);
    ctx.lineTo(e.x - e.r * 0.7, e.y - e.r * 1.3);
    ctx.moveTo(e.x + e.r * 0.4, e.y - e.r * 0.8);
    ctx.lineTo(e.x + e.r * 0.7, e.y - e.r * 1.3);
    ctx.stroke();
    // Eyes
    ctx.fillStyle = '#0b1020';
    ctx.beginPath();
    ctx.arc(e.x - e.r * 0.35, e.y - e.r * 0.1, e.r * 0.18, 0, Math.PI * 2);
    ctx.arc(e.x + e.r * 0.35, e.y - e.r * 0.1, e.r * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawPowerup(p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(time * 2);
    ctx.fillStyle = p.type === 'triple' ? '#ffd33d' : '#ff8fd1';
    if (p.type === 'triple') {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 === 0 ? p.r : p.r * 0.45;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.rotate(-time * 2);
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('♥', 0, 1);
    }
    ctx.restore();
  }

  function draw() {
    ctx.fillStyle = '#050814';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#ffffff';
    for (const s of stars) {
      ctx.globalAlpha = 0.3 + s.s * 0.3;
      ctx.fillRect(s.x, s.y, s.s, s.s);
    }
    ctx.globalAlpha = 1;

    if (state === 'menu') return;

    powerups.forEach(drawPowerup);

    ctx.fillStyle = '#ffd33d';
    for (const b of bullets) ctx.fillRect(b.x - 2, b.y - 7, 4, 14);

    enemies.forEach(drawEnemy);
    drawShip();

    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life * 1.5);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
    ctx.globalAlpha = 1;

    if (player.triple > 0) {
      ctx.fillStyle = '#ffd33d';
      ctx.font = '14px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`Triple shot ${player.triple.toFixed(1)}s`, 10, 22);
    }
  }

  // ---- Loop ----
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (state !== 'paused') updateStars(dt);
    if (state === 'playing') update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  reset();
  requestAnimationFrame(frame);
})();
