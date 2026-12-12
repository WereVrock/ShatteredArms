// Triangles that lie exactly on the ground inside a deployment zone: the
// terrain mesh's own triangles (same grid, same diagonal as
// TerrainSurfaceView) clipped to the zone rectangle. A separately gridded
// sheet cuts into the ground on every slope; this cannot.

// Returns a flat [x, y, z, ...] triangle list. `terrain` may be null (flat).
export function buildDrapedZonePositions(zone, terrain, lift) {
  const corners = zone.getCornersWorld();
  const out = [];

  if (!terrain) {
    const [a, b, c, d] = corners.map(p => [p.x, lift, p.z]);
    out.push(...a, ...b, ...c, ...a, ...c, ...d);
    return new Float32Array(out);
  }

  const cs = terrain.cellSize;
  const { minX, minZ } = terrain.bounds;
  const xs = corners.map(p => p.x);
  const zs = corners.map(p => p.z);
  const i0 = Math.floor((Math.min(...xs) - minX) / cs);
  const i1 = Math.ceil((Math.max(...xs) - minX) / cs);
  const j0 = Math.floor((Math.min(...zs) - minZ) / cs);
  const j1 = Math.ceil((Math.max(...zs) - minZ) / cs);

  const vertex = (i, j) => {
    const x = minX + i * cs;
    const z = minZ + j * cs;
    return [x, terrain.heightAt(x, z) + lift, z];
  };

  for (let j = j0; j < j1; j++) {
    for (let i = i0; i < i1; i++) {
      const v00 = vertex(i, j), v10 = vertex(i + 1, j);
      const v01 = vertex(i, j + 1), v11 = vertex(i + 1, j + 1);
      pushClipped(out, zone, [v00, v01, v10]);
      pushClipped(out, zone, [v10, v01, v11]);
    }
  }
  return new Float32Array(out);
}

// Clips one triangle against the four zone edges and fans the result.
function pushClipped(out, zone, triangle) {
  let poly = triangle;
  // Signed distance inside each edge (negative = outside).
  const edges = [
    l => zone.halfLateral - l.lateral,
    l => zone.halfLateral + l.lateral,
    l => zone.frontDepth - l.depth,
    l => zone.backDepth + l.depth
  ];
  for (const edge of edges) {
    const dist = poly.map(p => edge(zone.toLocal(p[0], p[2])));
    const next = [];
    for (let k = 0; k < poly.length; k++) {
      const n = (k + 1) % poly.length;
      if (dist[k] >= 0) next.push(poly[k]);
      if ((dist[k] >= 0) !== (dist[n] >= 0)) {
        const t = dist[k] / (dist[k] - dist[n]);
        next.push(poly[k].map((v, axis) => v + (poly[n][axis] - v) * t));
      }
    }
    poly = next;
    if (poly.length < 3) return;
  }
  for (let k = 1; k < poly.length - 1; k++) {
    out.push(...poly[0], ...poly[k], ...poly[k + 1]);
  }
}
