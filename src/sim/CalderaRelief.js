import { TerrainType } from '../config/TerrainConfig.js';

// Hills are raised before lava is carved; dry basins are cut afterwards,
// since the water pass otherwise lifts every low dry vertex back up.
export function addCalderaRelief(terrain, rng, waterLevel) {
  const { bounds: b, cellSize: cs, height: h, cols, rows } = terrain;
  const features = [];
  for (let i = 0; i < 9; i++) {
    features.push({ x: (rng() - 0.5) * 650, z: (rng() - 0.5) * 650,
      radius: 45 + rng() * 45, amplitude: 18 + rng() * 18 });
  }
  terrain.calderaBasinCandidates = Array.from({ length: 60 }, () => ({
    x: (rng() - 0.5) * 680, z: (rng() - 0.5) * 680,
    radius: 38 + rng() * 28, depth: 14 + rng() * 12
  }));
  for (const f of features) {
    const x0 = Math.max(0, Math.floor((f.x - f.radius - b.minX) / cs));
    const x1 = Math.min(cols, Math.ceil((f.x + f.radius - b.minX) / cs));
    const z0 = Math.max(0, Math.floor((f.z - f.radius - b.minZ) / cs));
    const z1 = Math.min(rows, Math.ceil((f.z + f.radius - b.minZ) / cs));
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const d = Math.hypot(b.minX + ix * cs - f.x, b.minZ + iz * cs - f.z) / f.radius;
      if (d >= 1) continue;
      const t = 1 - d * d;
      h.setVertex(ix, iz, Math.max(waterLevel + 0.2, h.getVertex(ix, iz) + f.amplitude * t * t));
    }
  }
}

// Reject an entire basin if its rim approaches any water or the volcano.
// This keeps the opaque lava and its carved shores above the dry crater floor.
export function cutCalderaBasins(terrain) {
  const { bounds: b, cellSize: cs, height: h, cols, rows, types } = terrain;
  const placed = [];
  for (const f of terrain.calderaBasinCandidates || []) {
    if (placed.length >= 6) break;
    if (placed.some(p => Math.hypot(p.x - f.x, p.z - f.z) < p.radius + f.radius + 12)) continue;
    if (terrain.volcano && Math.hypot(f.x - terrain.volcano.x, f.z - terrain.volcano.z) < f.radius + terrain.volcano.radius + 15) continue;
    const r = f.radius + 14;
    const x0 = Math.max(0, Math.floor((f.x - r - b.minX) / cs));
    const x1 = Math.min(cols - 1, Math.ceil((f.x + r - b.minX) / cs));
    const z0 = Math.max(0, Math.floor((f.z - r - b.minZ) / cs));
    const z1 = Math.min(rows - 1, Math.ceil((f.z + r - b.minZ) / cs));
    let wet = false;
    for (let iz = z0; iz <= z1 && !wet; iz++) for (let ix = x0; ix <= x1; ix++) {
      const t = types[iz * cols + ix];
      if (t === TerrainType.SHALLOW_WATER || t === TerrainType.DEEP_WATER || t === TerrainType.VOLCANO) { wet = true; break; }
    }
    if (wet) continue;
    placed.push(f);
    for (let iz = z0; iz <= z1 + 1; iz++) for (let ix = x0; ix <= x1 + 1; ix++) {
      const d = Math.hypot(b.minX + ix * cs - f.x, b.minZ + iz * cs - f.z) / f.radius;
      if (d >= 1) continue;
      const t = 1 - d * d;
      h.setVertex(ix, iz, h.getVertex(ix, iz) - f.depth * t * t);
    }
  }
  delete terrain.calderaBasinCandidates;
}
