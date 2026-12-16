// ===== ShieldStance.js =====
// Shielded long spearmen (UnitTypes.shieldStance) carry the shield out to the
// side while walking or running, because the spear clips through a shield held
// in front of the front-rank man. soldier.shieldFront says it comes round to
// the front: in melee, or while an enemy shooter is within reach (walking or
// standing; only while a shooter is actually firing). Render only reads it; blocking maths already assume a front shield.
import { CombatConfig } from '../config/CombatConfig.js';
import { isRanged, getRangedRange } from '../config/UnitClasses.js';

function shooterNear(unit, units, margin) {
  const c = unit.getCenter();
  for (const e of units) {
    if (e.teamId === unit.teamId || e.isDefeated()) continue;
    const t = e.getAliveSoldiers()[0]?.unitTypeDef;
    if (!t || !isRanged(t)) continue;
    const ec = e.getCenter();
    if (Math.hypot(ec.x - c.x, ec.z - c.z) > getRangedRange(t) + margin) continue;
    // Only a shooter that is actually loosing arrows counts.
    if (e.getAliveSoldiers().some(s => s.state === 'ranged')) return true;
  }
  return false;
}

export function updateShieldStance(units, tick) {
  const cfg = CombatConfig.shieldStance;
  for (const unit of units) {
    const alive = unit.getAliveSoldiers();
    if (alive.length === 0 || alive[0].unitTypeDef.shieldStance !== true) continue;
    if (unit._shieldThreat === undefined || (tick + (unit.id | 0)) % cfg.threatScanTicks === 0) {
      unit._shieldThreat = shooterNear(unit, units, cfg.threatMargin);
    }
    for (const s of alive) s.shieldFront = unit._shieldThreat || s.isInMelee() || s.rootActive === true;
  }
}
