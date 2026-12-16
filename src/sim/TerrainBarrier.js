// Shared shoreline constraint for deployment and live movement. Test the
// footprint, not just its centre; sweep the whole stride to prevent tunnelling.
export function drySegment(t, ax, az, bx, bz, radius = 0) {
  if (!Number.isFinite(ax) || !Number.isFinite(az) || !Number.isFinite(bx) || !Number.isFinite(bz)) return false;
  const cs = t.cellSize, b = t.bounds;
  const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - radius - b.minX) / cs));
  const x1 = Math.min(t.cols - 1, Math.floor((Math.max(ax, bx) + radius - b.minX) / cs));
  const z0 = Math.max(0, Math.floor((Math.min(az, bz) - radius - b.minZ) / cs));
  const z1 = Math.min(t.rows - 1, Math.floor((Math.max(az, bz) + radius - b.minZ) / cs));
  for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
    if (!t.isBlocked(t.cellCenterX(ix), t.cellCenterZ(iz))) continue;
    const minX = b.minX + ix * cs - radius, maxX = minX + cs + radius * 2;
    const minZ = b.minZ + iz * cs - radius, maxZ = minZ + cs + radius * 2;
    let lo = 0, hi = 1;
    const dx = bx - ax, dz = bz - az;
    if (dx === 0) { if (ax < minX || ax > maxX) continue; }
    else {
      const a = (minX - ax) / dx, c = (maxX - ax) / dx;
      lo = Math.max(lo, Math.min(a, c)); hi = Math.min(hi, Math.max(a, c));
    }
    if (dz === 0) { if (az < minZ || az > maxZ) continue; }
    else {
      const a = (minZ - az) / dz, c = (maxZ - az) / dz;
      lo = Math.max(lo, Math.min(a, c)); hi = Math.min(hi, Math.max(a, c));
    }
    if (lo <= hi) return false;
  }
  return true;
}

export function dryFootprint(t, x, z, radius = 0) {
  return drySegment(t, x, z, x, z, radius);
}

// Recovery for a spawn in water or a stale safe point. Search to the edge of
// the map, not a fixed nudge distance (seaside water can be hundreds wide).
export function nearestDry(t, x, z, radius = 0, accept = null) {
  const ix = Math.max(0, Math.min(t.cols - 1, Math.floor((x - t.bounds.minX) / t.cellSize)));
  const iz = Math.max(0, Math.min(t.rows - 1, Math.floor((z - t.bounds.minZ) / t.cellSize)));
  for (let ring = 0; ring < Math.max(t.cols, t.rows); ring++) {
    let best = null, distance = Infinity;
    const check = (cx, cz) => {
      if (cx < 0 || cz < 0 || cx >= t.cols || cz >= t.rows) return;
      const px = t.cellCenterX(cx), pz = t.cellCenterZ(cz);
      const d = (px - x) ** 2 + (pz - z) ** 2;
      if (d >= distance || !dryFootprint(t, px, pz, radius) || (accept && !accept(px, pz))) return;
      best = { x: px, z: pz }; distance = d;
    };
    for (let dx = -ring; dx <= ring; dx++) { check(ix + dx, iz - ring); if (ring) check(ix + dx, iz + ring); }
    for (let dz = -ring + 1; dz < ring; dz++) { check(ix - ring, iz + dz); check(ix + ring, iz + dz); }
    if (best) return best;
  }
  return null;
}
