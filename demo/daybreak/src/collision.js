// Collision world: yaw-rotated boxes + vertical cylinders on a uniform grid,
// ray casting, capsule push-out and a coarse navigation grid with A*.
import { clamp } from './noise.js';

const GRID_CELL = 16;

export class CollisionWorld {
  constructor(terrain, half = 800) {
    this.terrain = terrain;
    this.half = half;
    this.gn = Math.ceil((half * 2) / GRID_CELL);
    this.cells = new Array(this.gn * this.gn);
    for (let i = 0; i < this.cells.length; i++) this.cells[i] = [];
    this.stamp = 1;
    this.count = 0;
    this.dynamic = [];
  }

  // Moving box (vehicles): not stored in the grid, always tested.
  addDynamic(x, y, z, hx, hy, hz, rot, tag, data) {
    const b = { kind: 'box', x, y, z, hx, hy, hz, rot: 0, c: 1, s: 0, ex: 0, ez: 0, minY: 0, maxY: 0, tag, data, removed: false, _s: 0, surf: 'metal' };
    this.moveBox(b, x, y, z, rot);
    this.dynamic.push(b);
    return b;
  }
  moveBox(b, x, y, z, rot) {
    b.x = x; b.y = y; b.z = z; b.rot = rot;
    b.c = Math.cos(rot); b.s = Math.sin(rot);
    b.ex = Math.abs(b.c) * b.hx + Math.abs(b.s) * b.hz;
    b.ez = Math.abs(b.s) * b.hx + Math.abs(b.c) * b.hz;
    b.minY = y - b.hy; b.maxY = y + b.hy;
  }

  _cellRange(minX, minZ, maxX, maxZ) {
    const g = this.gn;
    return [
      clamp(Math.floor((minX + this.half) / GRID_CELL), 0, g - 1),
      clamp(Math.floor((minZ + this.half) / GRID_CELL), 0, g - 1),
      clamp(Math.floor((maxX + this.half) / GRID_CELL), 0, g - 1),
      clamp(Math.floor((maxZ + this.half) / GRID_CELL), 0, g - 1),
    ];
  }

  // Box centered at (x, y, z) with half extents, rotated by rot around Y.
  addBox(x, y, z, hx, hy, hz, rot = 0, tag = 'solid', data = null) {
    const c = Math.cos(rot), s = Math.sin(rot);
    const ex = Math.abs(c) * hx + Math.abs(s) * hz;
    const ez = Math.abs(s) * hx + Math.abs(c) * hz;
    const b = {
      kind: 'box', x, y, z, hx, hy, hz, rot, c, s, ex, ez,
      minY: y - hy, maxY: y + hy, tag, data, removed: false, _s: 0,
    };
    const [i0, j0, i1, j1] = this._cellRange(x - ex, z - ez, x + ex, z + ez);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.cells[j * this.gn + i].push(b);
    this.count++;
    return b;
  }

  addCylinder(x, z, r, y0, y1, tag = 'tree', data = null) {
    const b = { kind: 'cyl', x, z, r, minY: y0, maxY: y1, y: (y0 + y1) / 2, tag, data, removed: false, _s: 0, ex: r, ez: r };
    const [i0, j0, i1, j1] = this._cellRange(x - r, z - r, x + r, z + r);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.cells[j * this.gn + i].push(b);
    this.count++;
    return b;
  }

  remove(b) { b.removed = true; }

  query(minX, minZ, maxX, maxZ, out = []) {
    out.length = 0;
    const st = ++this.stamp;
    const [i0, j0, i1, j1] = this._cellRange(minX, minZ, maxX, maxZ);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const arr = this.cells[j * this.gn + i];
        for (let k = 0; k < arr.length; k++) {
          const b = arr[k];
          if (b._s === st || b.removed) continue;
          b._s = st;
          out.push(b);
        }
      }
    }
    for (const b of this.dynamic) {
      if (b.removed) continue;
      if (b.x + b.ex < minX || b.x - b.ex > maxX || b.z + b.ez < minZ || b.z - b.ez > maxZ) continue;
      out.push(b);
    }
    return out;
  }

  // Ray vs. single shape; returns t or -1 and writes normal into nrm.
  rayShape(b, ox, oy, oz, dx, dy, dz, maxT, nrm) {
    if (b.kind === 'box') {
      // to local frame (inverse rotation)
      const px = ox - b.x, pz = oz - b.z;
      const lox = px * b.c - pz * b.s, loz = px * b.s + pz * b.c, loy = oy - b.y;
      const ldx = dx * b.c - dz * b.s, ldz = dx * b.s + dz * b.c, ldy = dy;
      let tmin = 0, tmax = maxT, axis = -1, sign = 0;
      const o = [lox, loy, loz], d = [ldx, ldy, ldz], h = [b.hx, b.hy, b.hz];
      for (let a = 0; a < 3; a++) {
        if (Math.abs(d[a]) < 1e-9) {
          if (o[a] < -h[a] || o[a] > h[a]) return -1;
        } else {
          const inv = 1 / d[a];
          let t1 = (-h[a] - o[a]) * inv, t2 = (h[a] - o[a]) * inv;
          let sg = -1;
          if (t1 > t2) { const t = t1; t1 = t2; t2 = t; sg = 1; }
          if (t1 > tmin) { tmin = t1; axis = a; sign = sg; }
          if (t2 < tmax) tmax = t2;
          if (tmin > tmax) return -1;
        }
      }
      if (axis < 0) return -1; // origin inside box
      if (nrm) {
        let nx = 0, ny = 0, nz = 0;
        if (axis === 0) nx = sign; else if (axis === 1) ny = sign; else nz = sign;
        // back to world
        nrm.x = nx * b.c + nz * b.s;
        nrm.y = ny;
        nrm.z = -nx * b.s + nz * b.c;
      }
      return tmin;
    }
    // vertical cylinder
    const px = ox - b.x, pz = oz - b.z;
    const a = dx * dx + dz * dz;
    if (a < 1e-9) return -1;
    const bb = 2 * (px * dx + pz * dz);
    const c = px * px + pz * pz - b.r * b.r;
    const disc = bb * bb - 4 * a * c;
    if (disc < 0) return -1;
    const t = (-bb - Math.sqrt(disc)) / (2 * a);
    if (t < 0 || t > maxT) return -1;
    const y = oy + dy * t;
    if (y < b.minY || y > b.maxY) return -1;
    if (nrm) {
      const hx = px + dx * t, hz = pz + dz * t, l = Math.hypot(hx, hz) || 1;
      nrm.x = hx / l; nrm.y = 0; nrm.z = hz / l;
    }
    return t;
  }

  // Ray cast against boxes, cylinders and terrain.
  // Returns { t, shape|null, terrain:bool, nx,ny,nz } or null.
  raycast(ox, oy, oz, dx, dy, dz, maxT, opts = null) {
    const skip = opts && opts.skip;
    const noTerrain = opts && opts.noTerrain;
    let best = maxT, bestShape = null;
    const nrm = { x: 0, y: 1, z: 0 }, tmpN = { x: 0, y: 0, z: 0 };
    // DDA through grid cells
    const g = this.gn, half = this.half;
    let cx = Math.floor((ox + half) / GRID_CELL), cz = Math.floor((oz + half) / GRID_CELL);
    const stepX = dx > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
    const tDeltaX = Math.abs(dx) > 1e-9 ? GRID_CELL / Math.abs(dx) : 1e9;
    const tDeltaZ = Math.abs(dz) > 1e-9 ? GRID_CELL / Math.abs(dz) : 1e9;
    const bx = (cx + (dx > 0 ? 1 : 0)) * GRID_CELL - half, bz = (cz + (dz > 0 ? 1 : 0)) * GRID_CELL - half;
    let tMaxX = Math.abs(dx) > 1e-9 ? (bx - ox) / dx : 1e9;
    let tMaxZ = Math.abs(dz) > 1e-9 ? (bz - oz) / dz : 1e9;
    const st = ++this.stamp;
    let tCell = 0;
    for (let iter = 0; iter < 400; iter++) {
      if (cx >= 0 && cz >= 0 && cx < g && cz < g) {
        const arr = this.cells[cz * g + cx];
        for (let k = 0; k < arr.length; k++) {
          const b = arr[k];
          if (b._s === st || b.removed) continue;
          b._s = st;
          if (skip && skip(b)) continue;
          const t = this.rayShape(b, ox, oy, oz, dx, dy, dz, best, tmpN);
          if (t >= 0 && t < best) { best = t; bestShape = b; nrm.x = tmpN.x; nrm.y = tmpN.y; nrm.z = tmpN.z; }
        }
      }
      const next = Math.min(tMaxX, tMaxZ);
      if (next > best || tCell > maxT) break;
      tCell = next;
      if (tMaxX < tMaxZ) { cx += stepX; tMaxX += tDeltaX; } else { cz += stepZ; tMaxZ += tDeltaZ; }
    }
    for (const b of this.dynamic) {
      if (b.removed || (skip && skip(b))) continue;
      const t = this.rayShape(b, ox, oy, oz, dx, dy, dz, best, tmpN);
      if (t >= 0 && t < best) { best = t; bestShape = b; nrm.x = tmpN.x; nrm.y = tmpN.y; nrm.z = tmpN.z; }
    }
    if (!noTerrain) {
      const tt = this.terrain.raycast(ox, oy, oz, dx, dy, dz, best);
      if (tt >= 0 && tt < best) {
        best = tt; bestShape = null;
        const n = this.terrain.normalAt(ox + dx * tt, oz + dz * tt);
        return { t: tt, shape: null, terrain: true, nx: n.x, ny: n.y, nz: n.z };
      }
    }
    if (!bestShape) return null;
    return { t: best, shape: bestShape, terrain: false, nx: nrm.x, ny: nrm.y, nz: nrm.z };
  }

  // True if the segment between two points is unobstructed.
  lineOfSight(ax, ay, az, bx, by, bz, skip) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 0.01) return true;
    const h = this.raycast(ax, ay, az, dx / len, dy / len, dz / len, len - 0.05, skip ? { skip } : null);
    return !h;
  }

  // Highest walkable surface under (x,z) that is not above feetY + step.
  groundAt(x, z, feetY, step = 0.55, out = null, ignore = null) {
    let g = this.terrain.heightAt(x, z);
    let support = null;
    const arr = this.query(x - 0.3, z - 0.3, x + 0.3, z + 0.3, this._tmp || (this._tmp = []));
    for (const b of arr) {
      if (b.maxY > feetY + step || b.maxY <= g) continue;
      if (b.tag === 'nowalk' || b === ignore || (ignore && ignore.tag === 'vehicle' && b.tag === 'vehicle')) continue;
      if (b.kind === 'box') {
        const px = x - b.x, pz = z - b.z;
        const lx = px * b.c - pz * b.s, lz = px * b.s + pz * b.c;
        if (Math.abs(lx) <= b.hx + 0.05 && Math.abs(lz) <= b.hz + 0.05) { g = b.maxY; support = b; }
      } else {
        const dx = x - b.x, dz = z - b.z;
        if (dx * dx + dz * dz < b.r * b.r) { g = b.maxY; support = b; }
      }
    }
    if (out) out.support = support;
    return g;
  }

  // Lowest ceiling above head (for jumping into roofs).
  ceilingAt(x, z, y, r) {
    let c = 1e9;
    const arr = this.query(x - r, z - r, x + r, z + r, this._tmp2 || (this._tmp2 = []));
    for (const b of arr) {
      if (b.minY < y - 0.1) continue;
      if (b.kind === 'box') {
        const px = x - b.x, pz = z - b.z;
        const lx = px * b.c - pz * b.s, lz = px * b.s + pz * b.c;
        if (Math.abs(lx) <= b.hx + r * 0.5 && Math.abs(lz) <= b.hz + r * 0.5) c = Math.min(c, b.minY);
      }
    }
    return c;
  }

  // Push a vertical capsule (feet at pos.y) out of shapes horizontally.
  resolve(pos, radius, height, step = 0.55, skip = null) {
    let hit = false;
    const arr = this.query(pos.x - radius - 1, pos.z - radius - 1, pos.x + radius + 1, pos.z + radius + 1, this._tmp3 || (this._tmp3 = []));
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (const b of arr) {
        if (b.maxY <= pos.y + step || b.minY >= pos.y + height) continue;
        if (skip && skip(b)) continue;
        if (b.kind === 'box') {
          const px = pos.x - b.x, pz = pos.z - b.z;
          const lx = px * b.c - pz * b.s, lz = px * b.s + pz * b.c;
          const qx = clamp(lx, -b.hx, b.hx), qz = clamp(lz, -b.hz, b.hz);
          let ddx = lx - qx, ddz = lz - qz;
          const d2 = ddx * ddx + ddz * ddz;
          let nlx, nlz;
          if (d2 > 1e-8) {
            if (d2 >= radius * radius) continue;
            const d = Math.sqrt(d2);
            const push = radius - d;
            nlx = lx + (ddx / d) * push; nlz = lz + (ddz / d) * push;
          } else {
            // center inside: push along min axis
            const px1 = b.hx - Math.abs(lx), pz1 = b.hz - Math.abs(lz);
            if (px1 < pz1) { nlx = Math.sign(lx || 1) * (b.hx + radius); nlz = lz; } else { nlz = Math.sign(lz || 1) * (b.hz + radius); nlx = lx; }
          }
          // back to world
          pos.x = b.x + nlx * b.c + nlz * b.s;
          pos.z = b.z - nlx * b.s + nlz * b.c;
          moved = hit = true;
        } else {
          const dx = pos.x - b.x, dz = pos.z - b.z;
          const rr = b.r + radius;
          const d2 = dx * dx + dz * dz;
          if (d2 >= rr * rr) continue;
          const d = Math.sqrt(d2) || 0.001;
          pos.x = b.x + (dx / d) * rr; pos.z = b.z + (dz / d) * rr;
          moved = hit = true;
        }
      }
      if (!moved) break;
    }
    return hit;
  }
}

// ---------------------------------------------------------------------------
// Navigation grid (1 cell = NAV m). Blocked cells are walls/trees/deep water.
export const NAV = 1;

export class NavGrid {
  constructor(world, half = 580) {
    this.world = world;
    this.half = half;
    this.n = Math.round((half * 2) / NAV);
    this.blocked = new Uint8Array(this.n * this.n);
  }

  idx(x, z) {
    const i = Math.floor((x + this.half) / NAV), j = Math.floor((z + this.half) / NAV);
    if (i < 0 || j < 0 || i >= this.n || j >= this.n) return -1;
    return j * this.n + i;
  }

  build() {
    const n = this.n, half = this.half, T = this.world.terrain;
    // terrain: deep water + steep slopes
    for (let j = 0; j < n; j += 1) {
      for (let i = 0; i < n; i += 1) {
        const x = -half + (i + 0.5) * NAV, z = -half + (j + 0.5) * NAV;
        const h = T.heightAt(x, z);
        if (h < -1.3 || T.slopeAt(x, z) < 0.62) this.blocked[j * n + i] = 1;
      }
    }
    const pad = 0.35;
    const seen = new Set();
    for (const cell of this.world.cells) {
      for (const b of cell) {
        if (seen.has(b)) continue;
        seen.add(b);
        if (b.tag === 'nonav') continue;
        const gh = T.heightAt(b.x, b.z);
        if (b.maxY - gh < 0.6 || b.minY - gh > 1.7) continue;
        if (b.kind === 'cyl') {
          const r = b.r + pad;
          for (let z = b.z - r; z <= b.z + r; z += NAV * 0.5) {
            for (let x = b.x - r; x <= b.x + r; x += NAV * 0.5) {
              if ((x - b.x) ** 2 + (z - b.z) ** 2 <= r * r) { const k = this.idx(x, z); if (k >= 0) this.blocked[k] = 1; }
            }
          }
          continue;
        }
        const hx = b.hx + pad, hz = b.hz + pad;
        for (let lz = -hz; lz <= hz + 0.001; lz += NAV * 0.5) {
          for (let lx = -hx; lx <= hx + 0.001; lx += NAV * 0.5) {
            const x = b.x + lx * b.c + lz * b.s, z = b.z - lx * b.s + lz * b.c;
            const k = this.idx(x, z);
            if (k >= 0) this.blocked[k] = 1;
          }
        }
      }
    }
  }

  walkable(x, z) {
    const k = this.idx(x, z);
    return k >= 0 && !this.blocked[k];
  }

  // Straight-line walkability check on the grid.
  clearLine(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az);
    const steps = Math.ceil(d / (NAV * 0.5));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      if (!this.walkable(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
    }
    return true;
  }

  nearestWalkable(x, z, maxR = 6) {
    if (this.walkable(x, z)) return [x, z];
    for (let r = 1; r <= maxR; r++) {
      for (let a = 0; a < 16; a++) {
        const px = x + Math.cos((a / 16) * Math.PI * 2) * r, pz = z + Math.sin((a / 16) * Math.PI * 2) * r;
        if (this.walkable(px, pz)) return [px, pz];
      }
    }
    return null;
  }

  // A* limited search. Returns array of [x,z] waypoints or null.
  findPath(ax, az, bx, bz, maxNodes = 5000) {
    const s = this.nearestWalkable(ax, az, 3), e = this.nearestWalkable(bx, bz, 6);
    if (!s || !e) return null;
    const n = this.n, half = this.half;
    const si = Math.floor((s[0] + half) / NAV), sj = Math.floor((s[1] + half) / NAV);
    const ei = Math.floor((e[0] + half) / NAV), ej = Math.floor((e[1] + half) / NAV);
    const start = sj * n + si, goal = ej * n + ei;
    if (start === goal) return [e];
    const gScore = new Map(), came = new Map(), closed = new Set();
    const heap = [];
    const push = (node, f) => {
      heap.push([f, node]);
      let i = heap.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1, r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
        }
      }
      return top[1];
    };
    const hfn = (k) => { const i = k % n, j = (k / n) | 0; const dx = Math.abs(i - ei), dz = Math.abs(j - ej); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    gScore.set(start, 0);
    push(start, hfn(start));
    let expanded = 0, found = false, bestNode = start, bestH = hfn(start);
    const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    while (heap.length && expanded < maxNodes) {
      const cur = pop();
      if (closed.has(cur)) continue;
      closed.add(cur);
      expanded++;
      if (cur === goal) { found = true; break; }
      const ci = cur % n, cj = (cur / n) | 0;
      const gc = gScore.get(cur);
      for (const [di, dj, cost] of DIRS) {
        const ni = ci + di, nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
        const nk = nj * n + ni;
        if (this.blocked[nk] || closed.has(nk)) continue;
        if (di && dj && (this.blocked[cj * n + ni] || this.blocked[nj * n + ci])) continue;
        const ng = gc + cost;
        const old = gScore.get(nk);
        if (old === undefined || ng < old) {
          gScore.set(nk, ng);
          came.set(nk, cur);
          const hh = hfn(nk);
          if (hh < bestH) { bestH = hh; bestNode = nk; }
          push(nk, ng + hh * 1.15);
        }
      }
    }
    let node = found ? goal : bestNode;
    if (node === start) return null;
    const cells = [];
    while (node !== undefined && node !== start) { cells.push(node); node = came.get(node); }
    cells.reverse();
    const pts = cells.map((k) => [-half + ((k % n) + 0.5) * NAV, -half + (((k / n) | 0) + 0.5) * NAV]);
    // string pulling
    const out = [];
    let ax0 = s[0], az0 = s[1], i = 0;
    while (i < pts.length) {
      let j = Math.min(pts.length - 1, i + 30);
      while (j > i && !this.clearLine(ax0, az0, pts[j][0], pts[j][1])) j--;
      out.push(pts[j]);
      ax0 = pts[j][0]; az0 = pts[j][1];
      i = j + 1;
    }
    return out;
  }
}
