// ===== Bannerman.js =====
// A Human unit's extra, unarmed soldier who carries the unit's banner. Built
// the same way as Officers.js builds officers: one extra soldier on top of
// the requested size, slotted into the formation by rules of its own, then
// flagged on the live Soldier. Formation placement never changes again
// after attach — losing the carrier reassigns the FLAG to a nearby soldier
// (see reassign), not the formation slot.
//
// Placement (see index()):
//   front row > 3 soldiers wide  -> front row, centre
//   front row is 2 or 3 soldiers -> the row behind it, centre
//   a single-file column (1 col) -> 4th soldier from the front
//
// Runs AFTER Officers.attach, so it can step around an officer index that
// landed on the same slot (see index()'s officer-avoidance loop).
import { BannerConfig } from '../config/BannerConfig.js';
import { raceOf } from '../config/RaceConfig.js';

// Row lengths from back (index 0) to front, mirroring FormationGrid's own
// "incomplete row goes to the back" rule (see FormationGrid.js, and
// Officers.js's officerIndices for the same small duplicated calc).
function rowLayout(count, cols) {
  const safeCols = Math.max(1, Math.min(cols, count));
  const fullRows = Math.floor(count / safeCols);
  const remainder = count % safeCols;
  const rowLengths = [];
  if (remainder > 0) rowLengths.push(remainder);
  for (let i = 0; i < fullRows; i++) rowLengths.push(safeCols);
  return rowLengths;
}

// Soldier index (0 = back-most) that should carry the banner, before
// officer-collision avoidance.
function rawIndex(totalSize, cols) {
  if (cols <= 1) {
    // 4th soldier from the FRONT of a single-file column. Indices run
    // back-to-front, so the front soldier is totalSize - 1.
    return Math.max(0, totalSize - 4);
  }
  const rowLengths = rowLayout(totalSize, cols);
  const frontRowLen = rowLengths[rowLengths.length - 1];
  let rowIdx = frontRowLen > 3
    ? rowLengths.length - 1
    : rowLengths.length - 2;
  if (rowIdx < 0) rowIdx = rowLengths.length - 1;

  let start = 0;
  for (let i = 0; i < rowIdx; i++) start += rowLengths[i];
  const rowLen = rowLengths[rowIdx];
  return start + Math.floor((rowLen - 1) / 2);
}

// Picks the soldier index for the banner, stepping to the nearest free
// (non-officer) neighbour if the computed slot is already an officer's.
function index(soldiers, cols) {
  const total = soldiers.length;
  const want = rawIndex(total, cols);
  if (!soldiers[want]?.officer) return want;
  for (let d = 1; d < total; d++) {
    if (want - d >= 0 && !soldiers[want - d].officer) return want - d;
    if (want + d < total && !soldiers[want + d].officer) return want + d;
  }
  return want; // every slot taken (shouldn't happen — banner is an extra seat)
}

export const Bannerman = {
  // True when `unitTypeDef` should get the extra banner-carrier seat.
  // Crew-served weapons pair every soldier into a shooter/carrier cell
  // with no room for a third role, so they're excluded outright.
  // Skeletons are not the banner race, so they never qualify.
  eligible(unitTypeDef, size) {
    if (!unitTypeDef || unitTypeDef.crew || unitTypeDef.noBanner) return false;
    if (size < BannerConfig.minUnitSize) return false;
    return raceOf(unitTypeDef).id === BannerConfig.race;
  },

  // Call once, right after Officers.attach, on a unit whose soldiers
  // already include the +1 extra seat `eligible` asked the builder to add.
  attach(unit) {
    const idx = index(unit.soldiers, unit.formationCols || 1);
    const s = unit.soldiers[idx];
    if (!s) return;
    s.bannerman = true;
    unit.bannerCarrierId = s.id;
    unit.hasBanner = true;
    unit.bannerDown = false;
    unit.bannerDownTicks = 0;
  },

  // Per-tick upkeep for every unit that has a banner: notices the carrier
  // falling (dead, extracted, or his unit shattering under him — a
  // shattered banner is abandoned even if the soldier is technically still
  // standing), ramps the "banner down" morale malus, and hands the banner
  // to the nearest surviving soldier once the pickup delay elapses.
  update(units, soldiersById) {
    for (const unit of units) {
      if (!unit.hasBanner) continue;

      const carrier = unit.bannerCarrierId != null ? soldiersById.get(unit.bannerCarrierId) : null;
      const carrierLost = !carrier || !carrier.isAlive() || carrier.state === 'shattered';

      if (!unit.bannerDown) {
        if (carrierLost) {
          unit.bannerDown = true;
          unit.bannerDownTicks = 0;
          if (carrier) carrier.bannerman = false;
          unit.bannerCarrierId = null;
        }
        continue;
      }

      // Already down. Apply the escalating malus, then either keep
      // waiting out the pickup delay or hand the banner off.
      this._applyMalus(unit);
      unit.bannerDownTicks++;
      if (unit.bannerDownTicks < BannerConfig.pickupDelayTicks) continue;

      const next = this._nearestFreeSoldier(unit);
      if (!next) continue; // no one left to carry it — keeps ramping
      next.bannerman = true;
      unit.bannerCarrierId = next.id;
      unit.bannerDown = false;
      unit.bannerDownTicks = 0;
    }
  },

  _applyMalus(unit) {
    const seconds = unit.bannerDownTicks / 15; // CombatConfig.tickRateHz
    const malusPerSecond =
      BannerConfig.moraleMalusStartPerSecond + seconds * BannerConfig.moraleMalusRampPerSecond;
    for (const s of unit.soldiers) {
      if (!s.isAlive() || s.isThrall || s.unitTypeDef.noMorale === true) continue;
      // Capped per soldier — the ramp grows without bound, but never costs
      // more than half of this soldier's own morale ceiling per second.
      const cappedPerSecond = Math.min(malusPerSecond, s.maxMorale / 2);
      s.morale -= cappedPerSecond / 15;
    }
  },

  // Nearest living, non-officer, non-bannerman soldier of the unit — the
  // one who "drops his weapon and grabs the banner".
  _nearestFreeSoldier(unit) {
    const carrier = unit.soldiers.find((s) => s.bannerman);
    const ox = carrier ? carrier.pos.x : unit.formationOrigin?.x ?? 0;
    const oz = carrier ? carrier.pos.z : unit.formationOrigin?.z ?? 0;
    let best = null;
    let bestSq = Infinity;
    for (const s of unit.soldiers) {
      if (!s.isAlive() || s.officer || s.bannerman) continue;
      if (s.state === 'routing' || s.state === 'shattered') continue;
      const dx = s.pos.x - ox;
      const dz = s.pos.z - oz;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestSq) {
        bestSq = dSq;
        best = s;
      }
    }
    return best;
  }
};
