// ===== Bannerman.js =====
// A Human unit's extra, unarmed soldiers who carry the unit's banners:
// x1 and x2 have 1 bannerman, x3 has 2. Built
// the same way as Officers.js builds officers: extra soldiers on top of
// the requested size, slotted into the formation by rules of its own, then
// flagged on the live Soldier. Formation placement never changes after
// attach — losing a carrier hands that banner to a nearby soldier, not a
// different formation slot.
//
// Morale: each soldier keeps its own morale (see MoraleSystem) and a
// separate bannerEffect. Routing and every other threshold read
// activeMorale = morale + bannerEffect (see Soldier.activeMorale).
//   carried (at least one banner in the unit) -> bannerEffect = +10 (one
//                                                live banner), +15 (two), flat
//   no banner carried                         -> bannerEffect = -1, then
//                                                drains at a rising rate
// Picking a banner up sets the effect back to +10 flat.
//
// Placement (see OfficerSeats.js):
//   1st banner: front row, centre (row behind it when the front row is 3 or
//               fewer wide; 4th from the front in a single file)
//   2nd banner (x3 only): beside the captain
// A banner whose carrier falls is picked up by the nearest living non-officer
// within pickupRadius of where it fell; with nobody there, or once the unit
// routs, it is LOST for good, and the other banner becomes the first.
//
// Runs AFTER Officers.attach, so it can step around officer indices that
// landed on the same slot (see pickSlots()).
import { BannerConfig } from '../config/BannerConfig.js';
import { raceOf } from '../config/RaceConfig.js';
import { upgradeLevel } from '../campaign/UnitSize.js';
import { bannerPrimaryIndex, captainSeat, firstFree, fanOut } from './OfficerSeats.js';

// Flat morale bonus for a unit with `count` banners (see BannerConfig).
function carriedBonus(count) {
  const table = BannerConfig.carriedMoraleBonusByCount;
  const top = Math.max(...Object.keys(table).map(Number));
  return table[Math.min(Math.max(1, count), top)];
}

// Picks `count` distinct non-officer soldier indices. The first banner takes
// the primary slot (fanning out to its neighbours when an officer sits there);
// the others stand beside the captain (captain's seat when he is missing).
function pickSlots(unit, cols, count) {
  const soldiers = unit.soldiers;
  const total = soldiers.length;
  const picked = [];
  const taken = (i) => soldiers[i].officer || picked.includes(i);
  const pick = (wants) => {
    const i = firstFree(wants, total, taken);
    if (i >= 0) picked.push(i);
  };
  pick(fanOut(bannerPrimaryIndex(total, cols), total));
  const cap = soldiers.findIndex((s) => s.officer && s.officer.rank === 'captain');
  const seat = cap >= 0 ? cap : captainSeat(total, cols);
  for (let k = 1; k < count; k++) {
    const wants = [];
    for (let d = 1; d < total; d++) wants.push(seat + d, seat - d);
    pick(wants);
  }
  return picked;
}

export const Bannerman = {
  // True when `unitTypeDef` should get banner-carrier seats.
  // Crew-served weapons pair every soldier into a shooter/carrier cell
  // with no room for a third role, so they're excluded outright.
  // Skeletons are not the banner race, so they never qualify.
  eligible(unitTypeDef, size) {
    if (!unitTypeDef || unitTypeDef.crew || unitTypeDef.noBanner) return false;
    if (size < BannerConfig.minUnitSize) return false;
    return raceOf(unitTypeDef).id === BannerConfig.race;
  },

  // Number of bannermen for a unit: x1 = 1, x2 = 1, x3 = 2. `level` is the campaign upgrade level when the caller has it;
  // otherwise it is derived from the soldier count, as Officers does.
  countFor(unitTypeDef, size, level) {
    const lvl = level ?? upgradeLevel({ typeId: unitTypeDef.id, maxCount: size });
    return Math.max(1, Math.min(2, lvl));
  },

  // Call once, right after Officers.attach, on a unit whose soldiers
  // already include the extra seats `eligible` + `countFor` asked for.
  attach(unit, count = 1) {
    const picked = pickSlots(unit, unit.formationCols || 1, count);
    unit.hasBanner = true;
    unit.bannerSlots = [];
    for (let i = 0; i < count; i++) {
      const s = picked[i] !== undefined ? unit.soldiers[picked[i]] : null;
      if (s) s.bannerman = true;
      unit.bannerSlots.push({ carrierId: s ? s.id : null, downTicks: 0, lost: false, x: s ? s.pos.x : 0, z: s ? s.pos.z : 0 });
    }
    unit.bannerCount = count;
    unit.bannerDown = false;
    unit.bannerDownTicks = 0;
    unit.bannerEffect = carriedBonus(count);
  },

  // Per-tick upkeep for every unit that has banners. Notices carriers that
  // fall (dead, extracted, or their unit shattering under them), hands each
  // lost banner to the nearest free soldier once the pickup delay elapses,
  // and updates the unit's banner effect (see the header).
  update(units, soldiersById) {
    for (const unit of units) {
      if (!unit.hasBanner) continue;

      const routed = this._unitRouted(unit);
      for (const slot of unit.bannerSlots) {
        if (slot.lost) continue;
        const carrier = slot.carrierId != null ? soldiersById.get(slot.carrierId) : null;
        if (slot.carrierId != null) {
          const lost = !carrier || !carrier.isAlive() || carrier.state === 'shattered';
          if (!lost) {
            slot.x = carrier.pos.x; // where it falls if he does
            slot.z = carrier.pos.z;
            continue;
          }
          if (carrier) { carrier.bannerman = false; slot.x = carrier.pos.x; slot.z = carrier.pos.z; }
          slot.carrierId = null;
          slot.downTicks = 0;
        }
        if (routed) { slot.lost = true; continue; }
        slot.downTicks++;
        if (slot.downTicks < BannerConfig.pickupDelayTicks) continue;
        const next = this._nearestFreeSoldier(unit, slot);
        if (!next) { slot.lost = true; continue; } // nobody close enough
        next.bannerman = true;
        slot.carrierId = next.id;
        slot.downTicks = 0;
      }
      // The first banner is gone for good: the other one takes its place.
      if (unit.bannerSlots[0].lost) {
        const alt = unit.bannerSlots.findIndex((sl) => !sl.lost);
        if (alt > 0) [unit.bannerSlots[0], unit.bannerSlots[alt]] = [unit.bannerSlots[alt], unit.bannerSlots[0]];
      }
      const live = unit.bannerSlots.filter((slot) => !slot.lost).length;

      const carried = unit.bannerSlots.some((slot) => slot.carrierId != null);
      if (carried) {
        // Any banner in the unit: flat bonus, and the drain stops.
        unit.bannerEffect = carriedBonus(live);
        unit.bannerDown = false;
        unit.bannerDownTicks = 0;
      } else if (!unit.bannerDown) {
        // Just lost the last banner: effect starts at -1.
        unit.bannerDown = true;
        unit.bannerDownTicks = 0;
        unit.bannerEffect = BannerConfig.downMoraleStart;
      } else {
        this._drain(unit);
      }

      for (const s of unit.soldiers) {
        s.bannerEffect = unit.bannerEffect;
      }
    }
  },

  // Drains the unit's banner effect while no banner is carried. The rate
  // starts at moraleDrainStartPerSecond and rises with time down, capped
  // per second. Applied to the effect, not to soldier.morale.
  _drain(unit) {
    unit.bannerDownTicks++;
    const seconds = unit.bannerDownTicks / 15; // CombatConfig.tickRateHz
    const perSecond = Math.min(
      BannerConfig.moraleDrainStartPerSecond + seconds * BannerConfig.moraleDrainRampPerSecond,
      BannerConfig.moraleDrainCapPerSecond
    );
    unit.bannerEffect -= perSecond / 15;
  },

  // True when more than half of the unit's living soldiers are routing.
  _unitRouted(unit) {
    let alive = 0;
    let routing = 0;
    for (const s of unit.soldiers) {
      if (!s.isAlive()) continue;
      alive++;
      if (s.state === 'routing' || s.isRouting) routing++;
    }
    return alive === 0 || routing * 2 > alive;
  },

  // Nearest living, non-officer, non-bannerman soldier within pickupRadius of
  // where the banner lies (slot.x/z) — the one who "drops his weapon and
  // grabs the banner". Null when nobody of the unit is that close.
  _nearestFreeSoldier(unit, slot) {
    const limitSq = BannerConfig.pickupRadius * BannerConfig.pickupRadius;
    let best = null;
    let bestSq = limitSq;
    for (const s of unit.soldiers) {
      if (!s.isAlive() || s.officer || s.bannerman) continue;
      if (s.state === 'routing' || s.state === 'shattered' || s.isRouting) continue;
      const dx = s.pos.x - slot.x;
      const dz = s.pos.z - slot.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestSq) {
        bestSq = dSq;
        best = s;
      }
    }
    return best;
  }
};
