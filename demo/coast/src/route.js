// A sampled path (race route / AI line) with distance lookup, projection and speed profiles.
import { clamp, lerp } from './noise.js';

const STEP = 4;

export class Route {
  constructor(xs, zs, hs, closed) {
    const n = xs.length;
    this.n = n;
    this.closed = closed;
    this.x = Float32Array.from(xs);
    this.z = Float32Array.from(zs);
    this.h = Float32Array.from(hs);
    this.s = new Float32Array(n);
    this.tx = new Float32Array(n);
    this.tz = new Float32Array(n);
    this.k = new Float32Array(n);
    let s = 0;
    for (let i = 0; i < n; i++) {
      if (i > 0) s += Math.hypot(this.x[i] - this.x[i - 1], this.z[i] - this.z[i - 1]);
      this.s[i] = s;
    }
    this.length = closed ? s + Math.hypot(this.x[0] - this.x[n - 1], this.z[0] - this.z[n - 1]) : s;
    for (let i = 0; i < n; i++) {
      const a = this.wrap(i - 1), b = this.wrap(i + 1);
      const dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a];
      const l = Math.hypot(dx, dz) || 1;
      this.tx[i] = dx / l;
      this.tz[i] = dz / l;
    }
    const raw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = this.wrap(i - 2), b = this.wrap(i + 2);
      const cross = this.tx[a] * this.tz[b] - this.tz[a] * this.tx[b];
      const dot = this.tx[a] * this.tx[b] + this.tz[a] * this.tz[b];
      const ang = Math.atan2(cross, dot);
      raw[i] = ang / (STEP * 4);
    }
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let k = -4; k <= 4; k++) sum += raw[this.wrap(i + k)];
      this.k[i] = sum / 9;
    }
  }

  wrap(i) {
    if (this.closed) return ((i % this.n) + this.n) % this.n;
    return clamp(i, 0, this.n - 1);
  }

  static fromRoad(road, { from = 0, to = 1, reverse = false } = {}) {
    const xs = [], zs = [], hs = [];
    const n = road.count;
    if (road.closed && from === 0 && to === 1) {
      for (let k = 0; k < n; k++) {
        const i = reverse ? (n - k) % n : k;
        xs.push(road.px[i]); zs.push(road.pz[i]); hs.push(road.ph[i]);
      }
      return new Route(xs, zs, hs, true);
    }
    const i0 = Math.round(from * (n - 1)), i1 = Math.round(to * (n - 1));
    for (let i = i0; i <= i1; i++) { xs.push(road.px[i]); zs.push(road.pz[i]); hs.push(road.ph[i]); }
    if (reverse) { xs.reverse(); zs.reverse(); hs.reverse(); }
    return new Route(xs, zs, hs, false);
  }

  // Closed loop rotated so that sample `start` becomes index 0.
  static rotate(route, start) {
    const xs = [], zs = [], hs = [];
    for (let k = 0; k < route.n; k++) {
      const i = (start + k) % route.n;
      xs.push(route.x[i]); zs.push(route.z[i]); hs.push(route.h[i]);
    }
    return new Route(xs, zs, hs, true);
  }

  // Polyline with rounded corners, heights taken from the ground surface.
  static fromPolyline(points, closed, ground, radius = 20) {
    const pts = [];
    const m = points.length;
    for (let k = 0; k < m; k++) {
      const p = points[k];
      const prev = points[(k - 1 + m) % m], next = points[(k + 1) % m];
      if (!closed && (k === 0 || k === m - 1)) { pts.push(p); continue; }
      const d1x = p[0] - prev[0], d1z = p[1] - prev[1], l1 = Math.hypot(d1x, d1z);
      const d2x = next[0] - p[0], d2z = next[1] - p[1], l2 = Math.hypot(d2x, d2z);
      const r = Math.min(radius, l1 * 0.45, l2 * 0.45);
      const a = [p[0] - (d1x / l1) * r, p[1] - (d1z / l1) * r];
      const b = [p[0] + (d2x / l2) * r, p[1] + (d2z / l2) * r];
      for (let t = 0; t <= 1.0001; t += 1 / 8) {
        const u = 1 - t;
        pts.push([u * u * a[0] + 2 * u * t * p[0] + t * t * b[0], u * u * a[1] + 2 * u * t * p[1] + t * t * b[1]]);
      }
    }
    const xs = [], zs = [];
    const segs = closed ? pts.length : pts.length - 1;
    for (let k = 0; k < segs; k++) {
      const a = pts[k], b = pts[(k + 1) % pts.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const cnt = Math.max(1, Math.round(len / STEP));
      for (let i = 0; i < cnt; i++) { xs.push(lerp(a[0], b[0], i / cnt)); zs.push(lerp(a[1], b[1], i / cnt)); }
    }
    if (!closed) { xs.push(pts[pts.length - 1][0]); zs.push(pts[pts.length - 1][1]); }
    const hs = xs.map((x, i) => ground.height(x, zs[i]));
    return new Route(xs, zs, hs, closed);
  }

  // Interpolated sample at distance s.
  at(s, out) {
    const L = this.length;
    if (this.closed) s = ((s % L) + L) % L;
    else s = clamp(s, 0, this.s[this.n - 1]);
    let lo = 0, hi = this.n - 1;
    if (this.closed && s >= this.s[this.n - 1]) lo = this.n - 1;
    else {
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (this.s[mid] <= s) lo = mid; else hi = mid;
      }
    }
    const i = lo, j = this.wrap(i + 1);
    const seg = (this.closed && j === 0 ? L : this.s[j]) - this.s[i];
    const t = seg > 0 ? clamp((s - this.s[i]) / seg, 0, 1) : 0;
    out.x = lerp(this.x[i], this.x[j], t);
    out.z = lerp(this.z[i], this.z[j], t);
    out.h = lerp(this.h[i], this.h[j], t);
    let tx = lerp(this.tx[i], this.tx[j], t), tz = lerp(this.tz[i], this.tz[j], t);
    const l = Math.hypot(tx, tz) || 1;
    out.tx = tx / l; out.tz = tz / l;
    out.k = lerp(this.k[i], this.k[j], t);
    out.i = i;
    return out;
  }

  // Project a point near sample `hint` (±window samples). Returns {i, s, lateral, dist}.
  project(x, z, hint, window, out) {
    let best = Infinity, bi = 0;
    const n = this.n;
    const lo = hint == null ? 0 : hint - window, hi = hint == null ? n - 1 : hint + window;
    for (let k = lo; k <= hi; k++) {
      const i = this.wrap(k);
      const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
      if (d < best) { best = d; bi = i; }
    }
    const dx = x - this.x[bi], dz = z - this.z[bi];
    const along = dx * this.tx[bi] + dz * this.tz[bi];
    let s = this.s[bi] + along;
    if (this.closed) s = ((s % this.length) + this.length) % this.length;
    out.i = bi;
    out.s = s;
    out.lateral = dx * -this.tz[bi] + dz * this.tx[bi];
    out.dist = Math.sqrt(best);
    return out;
  }

  // Maximum cornering speed per sample, with braking zones propagated backwards.
  speedProfile(mu, vmax, brake) {
    const n = this.n, v = new Float32Array(n);
    for (let i = 0; i < n; i++) v[i] = Math.min(vmax, Math.sqrt((mu * 9.81) / Math.max(Math.abs(this.k[i]), 1e-4)));
    const passes = this.closed ? 2 : 1;
    for (let p = 0; p < passes; p++) {
      for (let k = n - 2 + (this.closed ? 1 : 0); k >= 0; k--) {
        const i = k, j = this.wrap(k + 1);
        const ds = Math.max(0.5, (this.closed && j === 0 ? this.length : this.s[j]) - this.s[i]);
        v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * brake * ds));
      }
    }
    return v;
  }

  profileAt(profile, s) {
    const L = this.length;
    if (this.closed) s = ((s % L) + L) % L;
    let lo = 0, hi = this.n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.s[mid] <= s) lo = mid; else hi = mid;
    }
    return profile[lo];
  }
}
