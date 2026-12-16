// ===== TerrainCliffs.js =====
// Turns the steep faces of mountains into impassable cliff cells and makes some
// of the plateaus they enclose reachable.
//
//   1. Every cell steeper than BLOCK_SLOPE becomes a CLIFF cell (blocked), so a
//      soldier can neither walk nor be deployed on a mountain wall.
//   2. The walkable ground then falls into separate pieces. Each big piece the
//      armies are not standing on is a plateau. Most get a ramp carved from the
//      plateau edge down to the main ground (gentle, fixed slope, the cheapest of
//      many tries); the rest stay out of reach (and out of the deployment area,
//      see TerrainReach). The piece holding the second army is always joined.
//
// Runs once the terrain is otherwise final (after roads, obstacles, crossings).
import { TerrainType, ObstacleKind } from '../config/TerrainConfig.js';
import { hash2 } from './TerrainNoise.js';
import { labelComponents, largestLabel } from './TerrainReach.js';
import { TerrainMountains } from './TerrainMountains.js';

const BLOCK_SLOPE = 0.75;   // rise / run (about 37 degrees) above which a cell is a cliff
const RAMP_SLOPE = 0.3;     // grade of a carved ramp
const RAMP_HALF = 3;        // walkable half width of a ramp
const RAMP_FADE = 4;        // blend out to the old ground beside it
const RAMP_MAX_LEN = 110;
const RAMP_CHANCE = 0.65;   // share of plateaus that get a ramp
const MAX_RAMPS = 6;
const RAMP_TRIES = 4;       // cheapest plans tried per plateau
// The plateau holding the second army must be joined: steeper, longer, more tries.
const MUST = { slope: 0.4, maxLen: 200, tries: 24 };
const MIN_PLATEAU_CELLS = 30;
const DIRS = 16;
const DEFAULT_FOCUS = { a: { x: 0, z: -55 }, b: { x: 0, z: 55 } };

function smoothstep(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

// Only ground the mountains lifted can be a cliff; ordinary hills stay walkable
// however steep they come out (they are the deployment ground).
const MOUNTAIN_MIN = 2.5;

function markSteep(terrain, steep, ix0, ix1, iz0, iz1, mtn) {
  const { cols, rows } = terrain;
  const H = terrain.height;
  for (let iz = Math.max(0, iz0); iz <= Math.min(rows - 1, iz1); iz++) {
    for (let ix = Math.max(0, ix0); ix <= Math.min(cols - 1, ix1); ix++) {
      const x = terrain.cellCenterX(ix), z = terrain.cellCenterZ(iz);
      const s = H.sample(x, z);
      steep[iz * cols + ix] = Math.hypot(s.gx, s.gz) > BLOCK_SLOPE && mtn(x, z) > MOUNTAIN_MIN ? 1 : 0;
    }
  }
}

// Cheapest ramp from any edge cell of the plateau to the main ground, or null.
function planRamp(terrain, labels, plateau, mainSet, bound, slope, maxLen, tries) {
  const { cols, rows } = terrain;
  const H = terrain.height;
  const edges = [];
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] !== plateau) continue;
    const ix = i % cols, iz = (i / cols) | 0;
    if (ix === 0 || iz === 0 || ix === cols - 1 || iz === rows - 1) continue;
    if (labels[i - 1] !== plateau || labels[i + 1] !== plateau ||
        labels[i - cols] !== plateau || labels[i + cols] !== plateau) edges.push(i);
  }
  if (!edges.length) return [];
  const stride = Math.max(1, Math.floor(edges.length / 48));
  const found = [];
  for (let k = 0; k < edges.length; k += stride) {
    const ex = terrain.cellCenterX(edges[k] % cols);
    const ez = terrain.cellCenterZ((edges[k] / cols) | 0);
    const hE = H.heightAt(ex, ez);
    for (let a = 0; a < DIRS; a++) {
      const dx = Math.cos((a / DIRS) * Math.PI * 2), dz = Math.sin((a / DIRS) * Math.PI * 2);
      // The ramp must leave the plateau, not cut across it.
      const first = terrain.cellIndexAt(ex + dx * 3, ez + dz * 3);
      if (first < 0 || labels[first] === plateau) continue;
      let cost = 0, len = 0;
      for (let t = 1; t <= maxLen; t += 1) {
        const x = ex + dx * t, z = ez + dz * t;
        if (Math.abs(x) > bound || Math.abs(z) > bound) break;
        const hr = hE - slope * t;
        const ht = H.heightAt(x, z);
        cost += Math.abs(hr - ht);
        const idx = terrain.cellIndexAt(x, z);
        if (t > 4 && idx >= 0 && mainSet.has(labels[idx]) && hr <= ht + 0.4) { len = t; break; }
      }
      if (len) found.push({ cost, ex, ez, dx, dz, len, hE, slope });
    }
  }
  found.sort((p, q) => p.cost - q.cost);
  return found.slice(0, tries);
}

function applyRamp(terrain, r) {
  const H = terrain.height;
  const cs = terrain.cellSize;
  const b = H.bounds;
  const R = RAMP_HALF + RAMP_FADE;
  const x1 = r.ex + r.dx * r.len, z1 = r.ez + r.dz * r.len;
  const ix0 = Math.max(0, Math.floor((Math.min(r.ex, x1) - R - b.minX) / cs));
  const ix1 = Math.min(H.vertCols - 1, Math.ceil((Math.max(r.ex, x1) + R - b.minX) / cs));
  const iz0 = Math.max(0, Math.floor((Math.min(r.ez, z1) - R - b.minZ) / cs));
  const iz1 = Math.min(H.vertRows - 1, Math.ceil((Math.max(r.ez, z1) + R - b.minZ) / cs));
  for (let iz = iz0; iz <= iz1; iz++) {
    for (let ix = ix0; ix <= ix1; ix++) {
      const x = b.minX + ix * cs, z = b.minZ + iz * cs;
      const t = Math.min(r.len, Math.max(0, (x - r.ex) * r.dx + (z - r.ez) * r.dz));
      const d = Math.hypot(x - (r.ex + r.dx * t), z - (r.ez + r.dz * t));
      if (d >= R) continue;
      const w = d <= RAMP_HALF ? 1 : 1 - smoothstep(RAMP_HALF, R, d);
      const hr = r.hE - r.slope * t;
      const old = H.getVertex(ix, iz);
      H.setVertex(ix, iz, old + (hr - old) * w);
    }
  }
  return { ix0: ix0 - 2, ix1: ix1 + 2, iz0: iz0 - 2, iz1: iz1 + 2 };
}

// Nothing solid may stand on a ramp that stayed.
function clearRamp(terrain, r) {
  terrain.removeObstaclesWhere(o => {
    const t = Math.min(r.len, Math.max(0, (o.x - r.ex) * r.dx + (o.z - r.ez) * r.dz));
    return Math.hypot(o.x - (r.ex + r.dx * t), o.z - (r.ez + r.dz * t)) < RAMP_HALF + 1.5;
  });
}

export const TerrainCliffs = {
  place(terrain, { seed, region, mountains, mountainScale }) {
    const { cols, rows, types } = terrain;
    terrain.height.refreshFlatFlag();
    if (!terrain.height.nonFlat) return;
    const cs = terrain.cellSize;
    const b = terrain.bounds;
    const steep = new Uint8Array(cols * rows);
    const mtn = (x, z) => TerrainMountains.heightAt(x, z, seed, mountains, mountainScale, terrain.armyFocus);
    const cx0 = Math.floor((region.minX - b.minX) / cs), cx1 = Math.ceil((region.maxX - b.minX) / cs);
    const cz0 = Math.floor((region.minZ - b.minZ) / cs), cz1 = Math.ceil((region.maxZ - b.minZ) / cs);
    markSteep(terrain, steep, cx0, cx1, cz0, cz1, mtn);

    const f = terrain.armyFocus || DEFAULT_FOCUS;
    const bound = Math.min(region.maxX, region.maxZ, -region.minX, -region.minZ) - 6;
    let comps = labelComponents(terrain, steep);
    const labelAt = (p) => { const i = terrain.cellIndexAt(p.x, p.z); return i < 0 ? 0 : comps.labels[i]; };
    const mainOf = () => labelAt(f.a) || largestLabel(comps.sizes);

    let ramps = 0;
    const tried = new Set();
    const failed = new Set();   // first cells of plateaus no plan could join
    for (let guard = 0; guard < MAX_RAMPS * 2 && ramps < MAX_RAMPS; guard++) {
      const main = mainOf();
      const mustJoin = labelAt(f.b);
      // The second army's piece first, then the biggest untried plateau.
      let plateau = (mustJoin && mustJoin !== main && !tried.has(mustJoin)) ? mustJoin : 0;
      for (let l = 1; l < comps.sizes.length && !plateau; l++) {
        if (l === main || tried.has(l) || comps.sizes[l] < MIN_PLATEAU_CELLS) continue;
        if (!plateau || comps.sizes[l] > comps.sizes[plateau]) plateau = l;
      }
      if (!plateau) break;
      tried.add(plateau);
      const first = comps.labels.indexOf(plateau);
      if (failed.has(first)) continue;
      const wanted = plateau === mustJoin ||
        hash2(first % cols, (first / cols) | 0, seed * 3 + 1) < RAMP_CHANCE;
      if (!wanted) continue;
      // Try the cheapest plans in turn; a ramp that does not really join the
      // plateau to the main ground is taken back.
      let done = false;
      const must = plateau === mustJoin;
      const plans = planRamp(terrain, comps.labels, plateau, new Set([main]), bound,
        must ? MUST.slope : RAMP_SLOPE, must ? MUST.maxLen : RAMP_MAX_LEN, must ? MUST.tries : RAMP_TRIES);
      for (const plan of plans) {
        const heights = terrain.height.data.slice();
        const steepWas = steep.slice();
        const box = applyRamp(terrain, plan);
        markSteep(terrain, steep, box.ix0, box.ix1, box.iz0, box.iz1, mtn);
        const after = labelComponents(terrain, steep);
        const startI = terrain.cellIndexAt(plan.ex, plan.ez);
        const joined = after.labels[startI] > 0 &&
          after.labels[startI] === (after.labels[terrain.cellIndexAt(f.a.x, f.a.z)] || largestLabel(after.sizes));
        if (!joined) {
          terrain.height.data.set(heights);
          steep.set(steepWas);
          continue;
        }
        clearRamp(terrain, plan);
        comps = after;
        done = true;
        break;
      }
      if (!done) { failed.add(first); continue; }
      ramps++;
      // Labels were renumbered. Refused plateaus are refused again the same way
      // (the dice are rolled on the plateau's first cell), so starting over is safe.
      tried.clear();
    }

    // Steep cells become cliff ground (blocked). Ridge boulders stay.
    for (let i = 0; i < steep.length; i++) {
      if (steep[i] === 1 && !terrain._blockedType[types[i]]) types[i] = TerrainType.CLIFF;
    }
    terrain.removeObstaclesWhere(o => {
      if (o.ridge || o.kind === ObstacleKind.WALL) return false;
      const i = terrain.cellIndexAt(o.x, o.z);
      return i >= 0 && types[i] === TerrainType.CLIFF;
    });
    terrain.rampCount = ramps;
  }
};
