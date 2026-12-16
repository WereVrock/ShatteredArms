// Keeps units from standing inside each other during deployment.
//
// A drop is judged on the real soldier footprints (position + collisionRadius),
// not on the unit anchor. When a moved group overlaps another unit it is slid
// out along the deepest overlap and re-fitted into its zone; if no free spot is
// found the caller rolls the move back (snapshot / restore).
//
// Pure logic: no DOM, no rendering.
import { TerrainConfig } from '../config/TerrainConfig.js';

const GAP = 0.15;          // extra clearance between two footprints
const MAX_ITERATIONS = 60;

function radiusOf(s) {
  return s.unitTypeDef?.collisionRadius ?? TerrainConfig.defaultSoldierRadius ?? 0.4;
}

// Bounding circle of a unit's living soldiers.
function boundOf(unit) {
  // Hounds, chargob beasts and handlers (companions) take room too.
  const soldiers = unit.getAliveSoldiers().slice();
  if (soldiers.length === 0) return null;
  for (const c of unit.companions || []) {
    if (c.isAlive() && c.pos) soldiers.push(c);
  }
  let cx = 0, cz = 0;
  for (const s of soldiers) { cx += s.pos.x; cz += s.pos.z; }
  cx /= soldiers.length; cz /= soldiers.length;
  let r = 0;
  for (const s of soldiers) {
    r = Math.max(r, Math.hypot(s.pos.x - cx, s.pos.z - cz) + radiusOf(s));
  }
  return { soldiers, cx, cz, r };
}

// Deepest overlap between a group and the other units: { x, z } push that
// moves the group clear of it, or null when nothing overlaps.
function deepestPush(groupBounds, otherBounds) {
  let best = null;
  let bestPen = 0;
  for (const g of groupBounds) {
    for (const o of otherBounds) {
      if (Math.hypot(g.cx - o.cx, g.cz - o.cz) > g.r + o.r + GAP) continue;
      for (const a of g.soldiers) {
        const ra = radiusOf(a);
        for (const b of o.soldiers) {
          const need = ra + radiusOf(b) + GAP;
          let dx = a.pos.x - b.pos.x;
          let dz = a.pos.z - b.pos.z;
          const d = Math.hypot(dx, dz);
          if (d >= need) continue;
          const pen = need - d;
          if (pen <= bestPen) continue;
          // Push along the line between the two unit centres (not the soldier
          // pair's own axis): interleaved ranks otherwise make it zig-zag.
          dx = g.cx - o.cx; dz = g.cz - o.cz;
          let len = Math.hypot(dx, dz);
          if (len < 1e-4) { dx = 1; dz = 0; len = 1; }
          bestPen = pen;
          best = { x: dx / len * (pen + 0.05), z: dz / len * (pen + 0.05) };
        }
      }
    }
  }
  return best;
}

export function snapshotUnits(units) {
  return units.map(u => ({
    unit: u,
    x: u.formationMarchOrigin.x,
    z: u.formationMarchOrigin.z,
    facing: u.formationFacing,
    width: u.currentWidthUnits
  }));
}

export function restoreUnits(snaps) {
  for (const s of snaps) {
    if (s.width && s.width !== s.unit.currentWidthUnits) {
      s.unit.issueInstantFormationOrder(s.x, s.z, s.facing, s.width);
    } else {
      s.unit.issueInstantMoveOrder(s.x, s.z, s.facing);
    }
  }
}

// Slides `group` (moved as one rigid body) out of every unit in `allUnits`
// that is not part of it. `zoneOf(unit)` gives the unit's zone (or null).
// Returns true when the group ends clear of everything and inside its zones.
export function separateGroup(group, allUnits, zoneOf) {
  const inGroup = new Set(group);
  const others = allUnits.filter(u => !inGroup.has(u) && !u.isDefeated());
  const otherBounds = others.map(boundOf).filter(Boolean);
  if (otherBounds.length === 0) return true;

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const groupBounds = group.map(boundOf).filter(Boolean);
    const push = deepestPush(groupBounds, otherBounds);
    if (!push) return true;
    for (const u of group) {
      const o = u.formationMarchOrigin;
      u.issueInstantMoveOrder(o.x + push.x, o.z + push.z, u.formationFacing);
      const zone = zoneOf(u);
      if (zone) zone.fitUnit(u);
    }
  }
  return !deepestPush(group.map(boundOf).filter(Boolean), otherBounds);
}

// Auto layout: one unit at a time, nearest-to-line first, best effort.
export function separateAll(units, allUnits, zoneOf) {
  for (const u of units) separateGroup([u], allUnits, zoneOf);
}
