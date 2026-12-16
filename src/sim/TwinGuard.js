// ===== TwinGuard.js =====
// Two-shield dwarf (UnitTypes.twinShield). Each man carries a FRONT shield and
// a SIDE shield (his right, the SIDE_YAW direction). soldier.twinFront says how
// they are held this tick:
//   false: front shield ahead, side shield out to the right. Two-sided cover.
//   true : both shields turned to the front. Used while the unit is in melee
//          and no enemy shooter has it on its right; also forced while rooted
//          (both are planted in front of him).
// ShieldBlockCalculator reads the flag for arcs and the "both face the blow"
// halving. Pure sim state, written only here (and by the snapshot decoder).
import { CombatConfig } from '../config/CombatConfig.js';
import { isRanged, getRangedRange } from '../config/UnitClasses.js';

// The side shield's yaw relative to the man's facing (see SoldierView: the
// carried shield sits on the -X side at facing 0, so it looks along -X).
export const TWIN_SIDE_YAW = -Math.PI / 2;

function wrapPi(a) {
  a = a % (2 * Math.PI);
  if (a > Math.PI) a -= 2 * Math.PI;
  if (a <= -Math.PI) a += 2 * Math.PI;
  return a;
}

// True when an enemy shooter in range stands on the unit's side-shield flank.
function shooterOnSide(unit, units) {
  const cfg = CombatConfig.twinShield;
  const c = unit.getCenter();
  for (const e of units) {
    if (e.teamId === unit.teamId || e.isDefeated()) continue;
    const t = e.getAliveSoldiers()[0]?.unitTypeDef;
    if (!t || !isRanged(t)) continue;
    const ec = e.getCenter();
    const dx = ec.x - c.x;
    const dz = ec.z - c.z;
    if (Math.hypot(dx, dz) > getRangedRange(t) + cfg.sideThreatMargin) continue;
    const rel = wrapPi(Math.atan2(dx, dz) - unit.formationFacing);
    if (Math.abs(wrapPi(rel - TWIN_SIDE_YAW)) <= cfg.sideThreatArcRad) return true;
  }
  return false;
}

export function updateTwinGuard(units, tick) {
  const cfg = CombatConfig.twinShield;
  for (const unit of units) {
    const alive = unit.getAliveSoldiers();
    if (alive.length === 0 || alive[0].unitTypeDef.twinShield !== true) continue;
    // The threat scan walks every enemy unit: refresh it a few times a second,
    // staggered by unit so the cost spreads out. The melee flag is cheap.
    if (unit._twinThreat === undefined || (tick + (unit.id | 0)) % cfg.threatScanTicks === 0) {
      unit._twinThreat = shooterOnSide(unit, units);
    }
    const inMelee = alive.some(s => s.isInMelee());
    const front = inMelee && !unit._twinThreat;
    for (const s of alive) s.twinFront = front || s.rootActive === true;
  }
}
