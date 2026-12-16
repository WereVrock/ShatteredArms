// Makes a template's line respect the ground (lakes, trees, rocks, cliffs).
//
// Left alone, each unit that lands on water is slid to its own nearest dry
// spot and then pushed apart again, which tears the line to pieces. Here a
// unit whose slot is not whole on free ground looks for the nearest sensible
// slot instead, as a commander would:
//   - it keeps a safe distance from the shore (no hugging the water);
//   - it only slides a short way along the line, so a lake in the middle
//     leaves a gap and the neighbours hold it as their flank anchor;
//   - a unit the lake cuts off from its place falls back behind the water
//     (a reserve line) rather than being flung to the end of the zone;
//   - it never goes to the zone's border, and never overlaps a set unit.
// The centre of the line claims its ground first. A unit that finds nothing
// keeps the spot the normal settle gave it.
//
// Pure logic, deployment only (the cost does not matter).
import { TerrainConfig } from '../config/TerrainConfig.js';
import { TerrainPlacement } from '../sim/TerrainPlacement.js';
import { drySegment } from '../sim/TerrainBarrier.js';

const GAP = 0.15;
const LATERAL_STEP = 2;
const DEPTH_STEP = 2;
const MAX_BACK = 45;
const MAX_FRONT = 2;     // never run out in front of the line
const SHORE_MARGIN = 3;    // clear ground kept between a soldier and water/rock
const MAX_SLIDE = 22;      // furthest sideways slide: about one unit and its gap
const EDGE_FRAC = 0.7;     // stay inside this share of the zone's half-width
const BACK_COST = 0.8;     // stepping back is cheaper than stepping forward
const FRONT_COST = 1.6;

const radiusOf = s => s.unitTypeDef?.collisionRadius ?? TerrainConfig.defaultSoldierRadius ?? 0.4;

// Candidate offsets, cheapest first. Built per zone (cheap, but not per unit).
function candidateOffsets(zone) {
  const list = [];
  const maxLat = Math.min(MAX_SLIDE, zone.halfLateral * EDGE_FRAC);
  const maxBack = Math.min(MAX_BACK, zone.backDepth);
  const maxFront = Math.min(MAX_FRONT, zone.frontDepth);
  for (let lat = -maxLat; lat <= maxLat; lat += LATERAL_STEP) {
    for (let d = -maxBack; d <= maxFront; d += DEPTH_STEP) {
      const cost = Math.abs(lat) + (d < 0 ? -d * BACK_COST : d * FRONT_COST);
      list.push({ lat, d, cost });
    }
  }
  list.sort((a, b) => a.cost - b.cost || Math.abs(a.lat) - Math.abs(b.lat) || a.lat - b.lat);
  return list;
}

// Slot offsets of a unit's soldiers from its march origin. Both move together
// when the unit is translated, so these hold wherever the unit was settled.
function slotOffsets(unit) {
  const o = unit.formationMarchOrigin;
  const out = [];
  for (const s of unit.getAliveSoldiers()) {
    const sl = s.formationSlot || s.pos;
    out.push({ dx: sl.x - o.x, dz: sl.z - o.z, r: radiusOf(s) });
  }
  return out;
}

// Well inside the zone: not on its border, whatever the unit's own size.
function inside(zone, w) {
  const l = zone.toLocal(w.x, w.z);
  return Math.abs(l.lateral) <= zone.halfLateral * EDGE_FRAC &&
    l.depth >= -zone.backDepth * EDGE_FRAC && l.depth <= zone.frontDepth;
}

function boundOf(offsets, cx, cz) {
  let r = 0;
  for (const p of offsets) r = Math.max(r, Math.hypot(p.dx, p.dz) + p.r);
  return { cx, cz, r };
}

function wholeAndFree(terrain, offsets, cx, cz) {
  for (const p of offsets) {
    const x = cx + p.dx, z = cz + p.dz;
    if (!TerrainPlacement.isFree(terrain, x, z, p.r + SHORE_MARGIN)) return false;
    // A lake between a man and the unit's centre cuts the unit in two.
    if (!drySegment(terrain, x, z, cx, cz, p.r)) return false;
  }
  return true;
}

// `others`: [{ cx, cz, r, soldiers:[{x,z,r}] }] of units that are already set.
function overlaps(offsets, cx, cz, others) {
  const b = boundOf(offsets, cx, cz);
  for (const o of others) {
    if (Math.hypot(b.cx - o.cx, b.cz - o.cz) > b.r + o.r + GAP) continue;
    for (const p of offsets) {
      const x = cx + p.dx, z = cz + p.dz;
      for (const q of o.soldiers) {
        const need = p.r + q.r + GAP;
        const dx = x - q.x, dz = z - q.z;
        if (dx * dx + dz * dz < need * need) return true;
      }
    }
  }
  return false;
}

function settledBody(unit) {
  const soldiers = unit.getAliveSoldiers().map(s => ({ x: s.pos.x, z: s.pos.z, r: radiusOf(s) }));
  if (soldiers.length === 0) return null;
  let cx = 0, cz = 0;
  for (const s of soldiers) { cx += s.x; cz += s.z; }
  cx /= soldiers.length; cz /= soldiers.length;
  let r = 0;
  for (const s of soldiers) r = Math.max(r, Math.hypot(s.x - cx, s.z - cz) + s.r);
  return { cx, cz, r, soldiers };
}

// placements: [{ unit, x, z, facing }] as applied by the template (the units
// were already moved there and settled). Returns how many units were moved.
export function fitPlacementsToTerrain(placements, allUnits, zone) {
  if (!zone || placements.length === 0) return 0;
  const terrain = placements[0].unit.placementTerrain;
  if (!terrain) return 0;

  const mine = new Set(placements.map(p => p.unit));
  // Everyone not being placed now is already where they will stay.
  const others = allUnits
    .filter(u => !mine.has(u) && !u.isDefeated())
    .map(settledBody).filter(Boolean);

  const candidates = candidateOffsets(zone);
  let moved = 0;

  // Centre of the line first: its units matter most and sit furthest from
  // the zone border, so the wings adapt to them and not the other way round.
  const order = placements.slice().sort((a, b) =>
    Math.abs(zone.toLocal(a.x, a.z).lateral) - Math.abs(zone.toLocal(b.x, b.z).lateral));

  for (const p of order) {
    const unit = p.unit;
    const offsets = slotOffsets(unit);
    if (offsets.length === 0) continue;

    let pick = null;
    for (const c of candidates) {
      const w = zone.toWorld(
        zone.toLocal(p.x, p.z).lateral + c.lat,
        zone.toLocal(p.x, p.z).depth + c.d);
      // The template's own slot is always allowed; shifted ones stay off the border.
      if ((c.lat !== 0 || c.d !== 0) && !inside(zone, w)) continue;
      if (!wholeAndFree(terrain, offsets, w.x, w.z)) continue;
      if (overlaps(offsets, w.x, w.z, others)) continue;
      pick = w;
      break;
    }

    if (pick) {
      const o = unit.formationMarchOrigin;
      if (Math.hypot(o.x - pick.x, o.z - pick.z) > 0.01) {
        unit.issueInstantMoveOrder(pick.x, pick.z, p.facing);
        zone.fitUnit(unit);
        moved++;
      }
    }
    const body = settledBody(unit);
    if (body) others.push(body);
  }
  return moved;
}
