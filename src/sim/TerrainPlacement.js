import { TerrainConfig, ObstacleKind } from '../config/TerrainConfig.js';
import { obstacleSignedDistance, closestOnSegment } from './TerrainGeometry.js';
import { dryFootprint, drySegment, nearestDry } from './TerrainBarrier.js';

// Puts units on valid ground AFTER the terrain exists (nothing is cleared
// for them). A soldier is blocked when he stands in a blocked cell (deep
// water), inside a tree, rock or wall, or outside the map.
//
// settleUnit, in order:
//   1. Nothing blocked -> untouched.
//   2. Shift the WHOLE formation (soldiers, slots, anchors) to the nearest
//      offset where every soldier is free. Shape and facing are kept.
//   3. Still blocked soldiers (no such offset within maxShift) are nudged
//      individually to the nearest free spot.
// Deterministic, so multiplayer peers settle identically.

const _buf = [];

function radiusOf(soldier) {
  return soldier.unitTypeDef.collisionRadius ?? TerrainConfig.defaultSoldierRadius;
}

function isFree(terrain, x, z, radius) {
  if (terrain.cellIndexAt(x, z) < 0) return false;
  // A plateau no ramp reaches, or a lake island: nobody is set down there.
  if (!terrain.isReachable(x, z)) return false;
  if (!dryFootprint(terrain, x, z, radius)) return false;
  if (terrain.obstacles.length === 0) return true;
  const clearance = radius + TerrainConfig.placement.margin;
  terrain.queryObstacles(x, z, clearance, _buf);
  for (let k = 0; k < _buf.length; k++) {
    if (obstacleSignedDistance(_buf[k], x, z) < clearance) return false;
  }
  return true;
}

// A wall can stand between two soldiers who both stand on free ground, so
// "everyone is free" is not enough: half a unit on each side of a wall is
// split. The test is whether the line from a soldier to the unit's centre
// crosses a wall. Deployment only, so the cost does not matter.
const _wallBuf = [];
const _cpt = { x: 0, z: 0 };

function segmentsCross(ax, az, bx, bz, cx, cz, dx, dz) {
  const d1x = bx - ax, d1z = bz - az, d2x = dx - cx, d2z = dz - cz;
  const den = d1x * d2z - d1z * d2x;
  if (Math.abs(den) < 1e-9) return false;
  const t = ((cx - ax) * d2z - (cz - az) * d2x) / den;
  const u = ((cx - ax) * d1z - (cz - az) * d1x) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

function lineCrossesWall(terrain, ax, az, bx, bz) {
  const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
  terrain.queryObstacles(mx, mz, Math.hypot(bx - ax, bz - az) * 0.5 + 2, _wallBuf);
  for (let k = 0; k < _wallBuf.length; k++) {
    const o = _wallBuf[k];
    if (o.kind !== ObstacleKind.WALL) continue;
    if (segmentsCross(ax, az, bx, bz, o.x1, o.z1, o.x2, o.z2)) return true;
    const half = o.thickness * 0.5;
    closestOnSegment(ax, az, o.x1, o.z1, o.x2, o.z2, _cpt);
    if (Math.hypot(ax - _cpt.x, az - _cpt.z) < half) return true;
    closestOnSegment(bx, bz, o.x1, o.z1, o.x2, o.z2, _cpt);
    if (Math.hypot(bx - _cpt.x, bz - _cpt.z) < half) return true;
  }
  return false;
}

function hasWalls(terrain) {
  if (terrain._wallCount !== terrain.obstacles.length) {
    terrain._wallCount = terrain.obstacles.length;
    terrain._hasWalls = terrain.obstacles.some(o => o.kind === ObstacleKind.WALL);
  }
  return terrain._hasWalls;
}

// True when some soldier (moved by dx, dz) is cut off from the unit's centre
// by a wall.
function splitByWall(soldiers, terrain, dx = 0, dz = 0, water = false) {
  let cx = 0, cz = 0;
  for (const s of soldiers) { cx += s.pos.x; cz += s.pos.z; }
  cx = cx / soldiers.length + dx;
  cz = cz / soldiers.length + dz;
  for (const s of soldiers) {
    if (lineCrossesWall(terrain, s.pos.x + dx, s.pos.z + dz, cx, cz)) return true;
    // Deployment: a lake (or its shore bend) between a man and the unit's
    // centre also cuts the unit in two.
    if (water && !drySegment(terrain, s.pos.x + dx, s.pos.z + dz, cx, cz, 0)) return true;
  }
  return false;
}

function anyBlocked(soldiers, radii, terrain) {
  for (let i = 0; i < soldiers.length; i++) {
    const p = soldiers[i].pos;
    if (!isFree(terrain, p.x, p.z, radii[i])) return true;
  }
  return false;
}

function allFreeAt(soldiers, radii, terrain, dx, dz, noSplit, water) {
  for (let i = 0; i < soldiers.length; i++) {
    const p = soldiers[i].pos;
    if (!isFree(terrain, p.x + dx, p.z + dz, radii[i])) return false;
  }
  return !noSplit || !splitByWall(soldiers, terrain, dx, dz, water);
}

// True when a soldier that is not free stands in or against a wall (as
// opposed to a lake or a tree): those are the cases where nudging him
// alone throws him across to the far side.
function blockedByWall(soldiers, radii, terrain) {
  for (let i = 0; i < soldiers.length; i++) {
    const p = soldiers[i].pos;
    if (isFree(terrain, p.x, p.z, radii[i])) continue;
    const clearance = radii[i] + TerrainConfig.placement.margin;
    terrain.queryObstacles(p.x, p.z, clearance, _buf);
    for (let k = 0; k < _buf.length; k++) {
      if (_buf[k].kind === ObstacleKind.WALL && obstacleSignedDistance(_buf[k], p.x, p.z) < clearance) return true;
    }
  }
  return false;
}

// Smallest-distance offset (searched in square rings) that frees everyone.
// noSplit also demands that no wall cuts the unit in two at that offset.
function findShift(soldiers, radii, terrain, noSplit, water) {
  const cfg = TerrainConfig.placement;
  const step = cfg.shiftStep;
  const maxRing = Math.floor(cfg.maxShift / step);

  for (let k = 1; k <= maxRing; k++) {
    let best = null;
    let bestD = Infinity;
    for (let i = -k; i <= k; i++) {
      for (let j = -k; j <= k; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== k) continue;
        const dx = i * step;
        const dz = j * step;
        const d = dx * dx + dz * dz;
        if (d >= bestD) continue;
        if (allFreeAt(soldiers, radii, terrain, dx, dz, noSplit, water)) {
          best = { x: dx, z: dz };
          bestD = d;
        }
      }
    }
    if (best) return best;
  }
  return null;
}

function translateUnit(unit, dx, dz) {
  for (const s of unit.soldiers) {
    if (!s.isAlive()) continue;
    s.pos.x += dx;
    s.pos.z += dz;
    s.formationSlot = { x: s.formationSlot.x + dx, z: s.formationSlot.z + dz };
  }
  unit.formationOrigin = { x: unit.formationOrigin.x + dx, z: unit.formationOrigin.z + dz };
  unit.formationMarchOrigin = {
    x: unit.formationMarchOrigin.x + dx,
    z: unit.formationMarchOrigin.z + dz
  };
}

// True when (x, z) would stand inside a comrade (one free soldier or an
// already-nudged one). Keeps men pushed off a lakeshore from piling up on
// the same few shore spots.
function crowded(soldiers, radii, skip, x, z, radius) {
  for (let j = 0; j < soldiers.length; j++) {
    if (j === skip) continue;
    const q = soldiers[j].pos;
    const need = radius + radii[j];
    if ((q.x - x) * (q.x - x) + (q.z - z) * (q.z - z) < need * need) return true;
  }
  return false;
}

function nearestFree(terrain, x, z, radius, soldiers, radii, skip) {
  const cfg = TerrainConfig.placement;
  const step = cfg.nudgeStep;
  const fits = (nx, nz) => isFree(terrain, nx, nz, radius) &&
    !(soldiers && crowded(soldiers, radii, skip, nx, nz, radius));
  for (let r = step; r <= cfg.maxNudge; r += step) {
    const n = Math.max(8, Math.ceil((2 * Math.PI * r) / step));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 2 * Math.PI;
      const nx = x + Math.cos(a) * r;
      const nz = z + Math.sin(a) * r;
      if (fits(nx, nz)) return { x: nx, z: nz };
    }
  }
  if (soldiers) {
    const lone = nearestFree(terrain, x, z, radius);
    if (lone) return lone;
  }
  return nearestDry(terrain, x, z, radius, (px, pz) => isFree(terrain, px, pz, radius));
}

export const TerrainPlacement = {
  isFree,

  // Returns true when the unit was moved.
  settleUnit(unit, terrain, opts = {}) {
    const soldiers = unit.getAliveSoldiers();
    if (soldiers.length === 0) return false;
    const radii = soldiers.map(radiusOf);
    const walls = hasWalls(terrain);
    // opts.deploy (player placing a unit): the unit always moves as ONE body
    // to the nearest spot where it stands whole on dry ground; it is never
    // split by a lake or wall, nor spread along a shore.
    const deploy = opts.deploy === true;
    const split = (walls || deploy) && splitByWall(soldiers, terrain, 0, 0, deploy);
    if (!split && !anyBlocked(soldiers, radii, terrain)) {
      for (const s of soldiers) { s.terrainSafeX = s.pos.x; s.terrainSafeZ = s.pos.z; }
      return false;
    }

    // A wall through the unit means the whole formation moves to the nearest
    // spot where it stands on one side; nudging soldiers one by one would
    // leave half of them on each side.
    const wallTrouble = split || (walls && blockedByWall(soldiers, radii, terrain));
    const shift = (TerrainConfig.placement.shiftFormation || wallTrouble || deploy)
      ? findShift(soldiers, radii, terrain, walls || deploy, deploy)
      : null;
    if (shift) translateUnit(unit, shift.x, shift.z);

    // Stragglers (no whole-formation spot, or a spot that was not exact).
    for (let i = 0; i < soldiers.length; i++) {
      const s = soldiers[i];
      if (isFree(terrain, s.pos.x, s.pos.z, radii[i])) continue;
      const spot = nearestFree(terrain, s.pos.x, s.pos.z, radii[i], soldiers, radii, i);
      if (spot) {
        s.pos.x = spot.x;
        s.pos.z = spot.z;
      }
    }

    // TerrainCollisionSystem reverts soldiers in blocked cells to this.
    for (const s of soldiers) {
      s.terrainSafeX = s.pos.x;
      s.terrainSafeZ = s.pos.z;
    }
    return true;
  },

  settleUnits(units, terrain) {
    for (let i = 0; i < units.length; i++) {
      TerrainPlacement.settleUnit(units[i], terrain);
      TerrainPlacement.settleCompanions(units[i], terrain);
    }
  },

  settleCompanions(unit, terrain) {
    for (const s of unit.companions) {
      if (!s.isAlive()) continue;
      const r = radiusOf(s);
      if (!isFree(terrain, s.pos.x, s.pos.z, r)) {
        const spot = nearestFree(terrain, s.pos.x, s.pos.z, r);
        if (spot) { s.pos.x = spot.x; s.pos.z = spot.z; }
      }
      s.terrainSafeX = s.pos.x; s.terrainSafeZ = s.pos.z;
    }
  }
};
