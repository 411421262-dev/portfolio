// Unified drivable-surface query: terrain, roads, flat pads and jump ramps.
import { SURF } from './roads.js';
import { inCityGrid, WATER_LEVEL } from './terrain.js';

export class Ground {
  constructor(terrain, net) {
    this.terrain = terrain;
    this.net = net;
    this.pads = net.pads;
    this.ramps = [];
    this.season = 'summer';
    this._q = { road: null, i: 0, t: 0, d: 0, h: 0, edge: 0 };
    this._s = { h: 0, surface: 0, road: null, ramp: null };
  }

  addRamp(ramp) {
    ramp.fx = Math.sin(ramp.angle);
    ramp.fz = Math.cos(ramp.angle);
    ramp.reach = Math.hypot(ramp.len, ramp.w) / 2 + 1;
    this.ramps.push(ramp);
  }

  sample(x, z, out = this._s) {
    let h = this.terrain.heightAt(x, z);
    let surface;
    out.road = null;
    out.ramp = null;
    const q = this.net.query(x, z, this._q, 0);
    if (q) {
      h = q.h;
      surface = q.road.surface;
      out.road = q.road;
      out.roadI = q.i;
    } else {
      let onPad = false;
      for (let i = 0; i < this.pads.length; i++) {
        const p = this.pads[i];
        if ((x - p.x) ** 2 + (z - p.z) ** 2 < p.r * p.r) { h = p.h; onPad = true; break; }
      }
      if (onPad || inCityGrid(x, z)) surface = SURF.ASPHALT;
      else if (h < WATER_LEVEL - 0.25) surface = SURF.WATER;
      else if (h < 2.4) surface = SURF.SAND;
      else surface = this.season === 'winter' ? SURF.SNOW : SURF.GRASS;
    }
    for (let i = 0; i < this.ramps.length; i++) {
      const r = this.ramps[i];
      const dx = x - r.x, dz = z - r.z;
      if (Math.abs(dx) > r.reach || Math.abs(dz) > r.reach) continue;
      const lz = dx * r.fx + dz * r.fz;
      const lx = dx * r.fz - dz * r.fx;
      if (Math.abs(lx) > r.w / 2 || Math.abs(lz) > r.len / 2) continue;
      const t = (lz + r.len / 2) / r.len;
      const rh = r.baseH + r.height * Math.pow(t, 1.25);
      if (rh > h) { h = rh; surface = SURF.ASPHALT; out.ramp = r; }
    }
    out.h = h;
    out.surface = surface;
    return out;
  }

  height(x, z) {
    return this.sample(x, z, this._s).h;
  }

  normal(x, z, out, e = 0.6) {
    const hl = this.height(x - e, z), hr = this.height(x + e, z);
    const hd = this.height(x, z - e), hu = this.height(x, z + e);
    out.set(hl - hr, 2 * e, hd - hu).normalize();
    return out;
  }
}
