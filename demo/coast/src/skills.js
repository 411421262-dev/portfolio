// Skill chain: drift, air, speed, near miss, wreckage — multiplier builds until banked or crashed.

export class Skills {
  constructor(game) {
    this.game = game;
    this.chain = [];
    this.count = 0;
    this.mult = 1;
    this.idle = 0;
    this.drift = null;
    this.air = 0;
    this.speedT = 0;
    this.lifetime = 0;
  }

  get points() { return this.chain.reduce((a, s) => a + s.pts, 0) + (this.drift ? this.drift.pts : 0); }

  add(name, pts) {
    pts = Math.round(pts);
    if (pts <= 0) return;
    const last = this.chain[this.chain.length - 1];
    if (last && last.name === name && last.age < 1.2 && name !== '甩尾') { last.pts += pts; last.n++; last.age = 0; }
    else this.chain.push({ name, pts, n: 1, age: 0 });
    this.count++;
    this.mult = Math.min(10, 1 + Math.floor(this.count / 2));
    this.idle = 0;
    this.game.audio.ping(600 + Math.min(this.count, 12) * 60, 0.08, 'triangle', 0.08);
  }

  update(dt, car, enabled = true) {
    for (const s of this.chain) s.age += dt;
    if (!enabled) { this.drift = null; this.air = 0; this.speedT = 0; }
    else {
      const drifting = car.grounded && car.speed > 9 && Math.abs(car.slipAngle) > 0.21 && car.vF > 4;
      if (drifting) {
        if (!this.drift) this.drift = { pts: 0, t: 0, off: 0 };
        const pts = dt * car.speed * Math.abs(car.slipAngle) * 34;
        this.drift.pts += pts;
        this.drift.t += dt;
        this.drift.off = 0;
        this.idle = 0;
        this.game.events.onDriftPoints(pts);
      } else if (this.drift) {
        this.drift.off += dt;
        if (this.drift.off > 0.4) {
          this.add(this.drift.t > 4 ? '甩尾大師' : this.drift.t > 2 ? '大甩尾' : '甩尾', this.drift.pts);
          this.drift = null;
        }
      }
      if (!car.grounded) this.air += dt;
      else {
        if (this.air > 0.6) this.add(this.air > 2 ? '飛越天際' : '飛躍', this.air * Math.max(car.speed, 10) * 22);
        this.air = 0;
      }
      if (car.speed > 55) {
        this.speedT += dt;
        if (this.speedT > 1.5) { this.add('極速', 220); this.speedT = 0.5; }
      } else this.speedT = 0;
    }
    if (this.chain.length && !this.drift && this.air === 0) {
      this.idle += dt;
      if (this.idle > 3.5) this.bank();
    }
    this.game.hud.setSkill(this.chain.length || this.drift ? {
      items: this.chain.slice(-4), live: this.drift ? { name: '甩尾', pts: Math.round(this.drift.pts) } : null,
      mult: this.mult, total: Math.round(this.points), banking: this.idle / 3.5,
    } : null);
  }

  nearMiss(n) { for (let i = 0; i < n; i++) this.add('擦身而過', 450); }
  wreck(name, pts) { this.add('破壞王', pts || 150); }

  crash() {
    if (!this.chain.length && !this.drift) return;
    this.chain = [];
    this.drift = null;
    this.count = 0;
    this.mult = 1;
    this.game.hud.toast('連擊中斷！', '撞擊損失技能分數', '#ff3b3b');
  }

  bank() {
    const total = Math.round(this.points * this.mult);
    this.chain = [];
    this.count = 0;
    this.mult = 1;
    this.idle = 0;
    if (total <= 0) return;
    this.lifetime += total;
    this.game.save.skillTotal = (this.game.save.skillTotal || 0) + total;
    this.game.hud.toast(`+${total.toLocaleString()} 技能分數`, '已存入', '#ff2d7a');
    this.game.award(Math.round(total * 0.3), Math.round(total * 0.35));
  }

  reset() {
    this.chain = [];
    this.drift = null;
    this.count = 0;
    this.mult = 1;
  }
}
