import { TerrainTypes } from '../config/TerrainConfig.js';

// How deep a body sinks into soft ground (TerrainTypes[].sink, world units).
// Blended between the four nearest cell centres, so a soldier walking into
// mud goes down gradually instead of dropping at the cell border.
// Returns the depth; `out` (optional) gets the softest type touched.
export function groundSinkAt(terrain, x, z, out) {
  if (!terrain) return 0;
  const cs = terrain.cellSize;
  const b = terrain.bounds;
  const gx = (x - b.minX) / cs - 0.5;
  const gz = (z - b.minZ) / cs - 0.5;
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const tx = gx - ix;
  const tz = gz - iz;
  const x0 = b.minX + (ix + 0.5) * cs;
  const z0 = b.minZ + (iz + 0.5) * cs;
  let depth = 0;
  let strongest = 0;
  let type = -1;
  for (let k = 0; k < 4; k++) {
    const dx = k & 1;
    const dz = k >> 1;
    const t = terrain.typeAt(x0 + dx * cs, z0 + dz * cs);
    const def = TerrainTypes[t];
    if (!def || !def.sink) continue;
    const part = def.sink * (dx ? tx : 1 - tx) * (dz ? tz : 1 - tz);
    depth += part;
    if (part > strongest) {
      strongest = part;
      type = t;
    }
  }
  if (out) out.type = type;
  return depth;
}
