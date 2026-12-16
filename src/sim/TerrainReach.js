// ===== TerrainReach.js =====
// Which ground can be walked to. Blocked cells (water, lava, volcano, cliff)
// split the map into separate pieces; a plateau ringed by cliffs or an island
// in a lake is a piece of its own. Units may only be deployed on the pieces the
// armies themselves stand on (`terrain.isReachable`).

const DEFAULT_FOCUS = { a: { x: 0, z: -55 }, b: { x: 0, z: 55 } };

// Labels 4-connected walkable cells. extraBlocked (optional Uint8Array, one
// byte per cell) marks more cells as blocked. Label 0 = blocked.
export function labelComponents(terrain, extraBlocked = null) {
  const { cols, rows, types } = terrain;
  const blockedType = terrain._blockedType;
  const labels = new Int32Array(cols * rows);
  const sizes = [0];
  const queue = new Int32Array(cols * rows);
  let next = 1;
  for (let start = 0; start < labels.length; start++) {
    if (labels[start] !== 0) continue;
    if (blockedType[types[start]] === 1 || (extraBlocked && extraBlocked[start] === 1)) continue;
    let head = 0, tail = 0, size = 0;
    queue[tail++] = start;
    labels[start] = next;
    while (head < tail) {
      const c = queue[head++];
      size++;
      const cx = c % cols, cz = (c / cols) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = cx + (d === 0 ? 1 : d === 1 ? -1 : 0);
        const nz = cz + (d === 2 ? 1 : d === 3 ? -1 : 0);
        if (nx < 0 || nz < 0 || nx >= cols || nz >= rows) continue;
        const n = nz * cols + nx;
        if (labels[n] !== 0) continue;
        if (blockedType[types[n]] === 1 || (extraBlocked && extraBlocked[n] === 1)) continue;
        labels[n] = next;
        queue[tail++] = n;
      }
    }
    sizes.push(size);
    next++;
  }
  return { labels, sizes };
}

export function largestLabel(sizes) {
  let best = 0, bestSize = 0;
  for (let i = 1; i < sizes.length; i++) if (sizes[i] > bestSize) { best = i; bestSize = sizes[i]; }
  return best;
}

// Stores terrain.reach = { labels, ok: Set of labels the armies can stand on }.
// Call once the ground types are final.
export function buildReach(terrain) {
  const { labels, sizes } = labelComponents(terrain);
  const f = terrain.armyFocus || DEFAULT_FOCUS;
  const ok = new Set();
  for (const p of [f.a, f.b]) {
    const i = terrain.cellIndexAt(p.x, p.z);
    if (i >= 0 && labels[i] > 0) ok.add(labels[i]);
  }
  if (ok.size === 0) ok.add(largestLabel(sizes));
  terrain.reach = { labels, ok };
  return terrain.reach;
}
