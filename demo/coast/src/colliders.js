// Static 2D colliders (circles and oriented boxes on the XZ plane) in a spatial hash.

export class Colliders {
  constructor(cell = 16) {
    this.cell = cell;
    this.map = new Map();
    this.stamp = 0;
    this.count = 0;
  }

  key(cx, cz) { return (cx + 4096) * 8192 + (cz + 4096); }

  addCircle(x, z, r, tag = null) {
    const c = { type: 0, x, z, r, tag, stamp: 0 };
    this.insert(c, r);
    return c;
  }

  // angle follows three.js rotation.y: local +X maps to (cos a, -sin a) in world XZ.
  addBox(x, z, hx, hz, angle = 0, tag = null) {
    const c = { type: 1, x, z, hx, hz, cos: Math.cos(angle), sin: Math.sin(angle), r: Math.hypot(hx, hz), tag, stamp: 0 };
    this.insert(c, c.r);
    return c;
  }

  insert(c, r) {
    const s = this.cell;
    const cx0 = Math.floor((c.x - r) / s), cx1 = Math.floor((c.x + r) / s);
    const cz0 = Math.floor((c.z - r) / s), cz1 = Math.floor((c.z + r) / s);
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const k = this.key(cx, cz);
        let list = this.map.get(k);
        if (!list) this.map.set(k, (list = []));
        list.push(c);
      }
    }
    this.count++;
  }

  query(x, z, r, cb) {
    const s = this.cell;
    const stamp = ++this.stamp;
    const cx0 = Math.floor((x - r) / s), cx1 = Math.floor((x + r) / s);
    const cz0 = Math.floor((z - r) / s), cz1 = Math.floor((z + r) / s);
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const list = this.map.get(this.key(cx, cz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const c = list[i];
          if (c.stamp === stamp) continue;
          c.stamp = stamp;
          if (cb(c) === false) return;
        }
      }
    }
  }

  overlaps(x, z, r) {
    let hit = false;
    const out = { nx: 0, nz: 0, depth: 0 };
    this.query(x, z, r, (c) => {
      if (Colliders.circleHit(c, x, z, r, out)) { hit = true; return false; }
      return true;
    });
    return hit;
  }

  // Penetration of circle (x, z, r) into collider c. Fills out {nx, nz, depth} pointing out of c.
  static circleHit(c, x, z, r, out) {
    if (c.type === 0) {
      const dx = x - c.x, dz = z - c.z;
      const d2 = dx * dx + dz * dz, rr = r + c.r;
      if (d2 >= rr * rr) return false;
      const d = Math.sqrt(d2) || 1e-4;
      out.nx = dx / d; out.nz = dz / d; out.depth = rr - d;
      return true;
    }
    const dx = x - c.x, dz = z - c.z;
    const lx = dx * c.cos - dz * c.sin;
    const lz = dx * c.sin + dz * c.cos;
    const px = lx < -c.hx ? -c.hx : lx > c.hx ? c.hx : lx;
    const pz = lz < -c.hz ? -c.hz : lz > c.hz ? c.hz : lz;
    let nlx, nlz, depth;
    if (px === lx && pz === lz) {
      const ox = c.hx - Math.abs(lx), oz = c.hz - Math.abs(lz);
      if (ox < oz) { nlx = Math.sign(lx) || 1; nlz = 0; depth = ox + r; } else { nlx = 0; nlz = Math.sign(lz) || 1; depth = oz + r; }
    } else {
      const ex = lx - px, ez = lz - pz;
      const d = Math.hypot(ex, ez);
      if (d >= r) return false;
      nlx = ex / d; nlz = ez / d; depth = r - d;
    }
    out.nx = nlx * c.cos + nlz * c.sin;
    out.nz = -nlx * c.sin + nlz * c.cos;
    out.depth = depth;
    return true;
  }
}
