// Keyboard + gamepad input with smoothed steering.
import { clamp } from './noise.js';

export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set();
    this.steer = 0;
    this.throttle = 0;
    this.brake = 0;
    this.handbrake = 0;
    this.rewind = false;
    this.look = 0;
    this.gamepad = null;
    this.padPrev = [];
    this.mouseDrag = 0;
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  down(...codes) { return codes.some((c) => this.keys.has(c)); }

  // True once per physical key press (consumed).
  hit(code) {
    if (this.pressed.has(code)) { this.pressed.delete(code); return true; }
    return false;
  }

  padHit(i) {
    const gp = this.gamepad;
    if (!gp || !gp.buttons[i]) return false;
    return gp.buttons[i].pressed && !this.padPrev[i];
  }

  update(dt) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    this.gamepad = null;
    for (const p of pads) if (p && p.connected) { this.gamepad = p; break; }
    const gp = this.gamepad;

    const left = this.down('KeyA', 'ArrowLeft'), right = this.down('KeyD', 'ArrowRight');
    let target = (right ? 1 : 0) - (left ? 1 : 0);
    let thr = this.down('KeyW', 'ArrowUp') ? 1 : 0;
    let brk = this.down('KeyS', 'ArrowDown') ? 1 : 0;
    let hb = this.down('Space') ? 1 : 0;
    let rw = this.down('KeyR');
    let look = 0;
    let analog = false;
    if (gp) {
      const ax = gp.axes[0] || 0;
      if (Math.abs(ax) > 0.08) { target = Math.sign(ax) * ((Math.abs(ax) - 0.08) / 0.92) ** 1.4; analog = true; }
      const rt = gp.buttons[7] ? gp.buttons[7].value : 0, lt = gp.buttons[6] ? gp.buttons[6].value : 0;
      thr = Math.max(thr, rt);
      brk = Math.max(brk, lt);
      if (gp.buttons[0] && gp.buttons[0].pressed) hb = 1;
      if (gp.buttons[3] && gp.buttons[3].pressed) rw = true;
      const rx = gp.axes[2] || 0;
      if (Math.abs(rx) > 0.2) look = rx;
    }
    if (analog) this.steer = target;
    else {
      const rate = target === 0 ? 6 : Math.sign(target) !== Math.sign(this.steer) ? 9 : 3.2;
      this.steer += clamp(target - this.steer, -rate * dt, rate * dt);
    }
    this.throttle = thr;
    this.brake = brk;
    this.handbrake = hb;
    this.rewind = rw;
    this.look = look;
  }

  endFrame() {
    this.pressed.clear();
    if (this.gamepad) this.padPrev = this.gamepad.buttons.map((b) => b.pressed);
  }
}
