// AI use of the chargob charge button. A goaded beast never returns, so beasts
// are sent a few at a time, only at a victim worth it that stands ahead of the
// herd, and half the beasts the unit started with always stay in the line.
import { AIConfig } from '../config/AIConfig.js';
import { isCavalry, isRanged, isSpearmen } from '../config/UnitClasses.js';
import { unitTypeOf } from './behaviorUtils.js';
import { isCrewUnit, isLiveHerd } from './SpecialUnitTactics.js';

const W = AIConfig.specialUnits;

// Higher is better; null = not worth a beast.
function victimValue(enemy) {
  const type = unitTypeOf(enemy);
  const alive = enemy.getAliveSoldiers();
  if (!type || alive.length < W.goadMinVictims) return null;
  if (isLiveHerd(enemy)) return null;
  const engaged = alive.some(s => s.isInMelee());
  // A free spear block kills the beast; a routing unit is not worth one.
  if (isSpearmen(type) && !engaged) return null;
  if (alive.filter(s => s.isRouting).length * 2 > alive.length) return null;
  // Cavalry rides out of the way.
  if (isCavalry(type) && !engaged) return null;
  return alive.length + (isRanged(type) ? 20 : 0) + (isCrewUnit(enemy) ? 20 : 0);
}

// No friendly unit may stand in the beast's path.
function laneClear(unit, teamUnits, from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const len2 = dx * dx + dz * dz || 1;
  for (const friend of teamUnits) {
    if (friend === unit || friend.isDefeated()) continue;
    const c = friend.getCenter();
    const t = ((c.x - from.x) * dx + (c.z - from.z) * dz) / len2;
    if (t <= 0.1 || t > 1.4) continue;
    if (Math.hypot(from.x + dx * t - c.x, from.z + dz * t - c.z) < W.goadLaneWidth) return false;
  }
  return true;
}

function findVictim(unit, teamUnits, enemyUnits) {
  const from = unit.getCenter();
  const facing = typeof unit._beastFacing === 'number' ? unit._beastFacing : unit.formationFacing;
  const fx = Math.sin(facing);
  const fz = Math.cos(facing);
  const minCos = Math.cos(W.goadArcDeg * Math.PI / 180);
  let best = null;
  let bestValue = 0;
  for (const enemy of enemyUnits) {
    if (enemy.isDefeated()) continue;
    const c = enemy.getCenter();
    const dx = c.x - from.x;
    const dz = c.z - from.z;
    const d = Math.hypot(dx, dz);
    if (d < W.goadMinRange || d > W.goadMaxRange) continue;
    if ((dx * fx + dz * fz) / d < minCos) continue;
    const value = victimValue(enemy);
    if (value === null || value - d * 0.5 <= bestValue) continue;
    if (!laneClear(unit, teamUnits, from, c)) continue;
    best = enemy;
    bestValue = value - d * 0.5;
  }
  return best;
}

export const ChargobDirector = {
  update(teamUnits, enemyUnits) {
    for (const unit of teamUnits) {
      if (unit.companionKind !== 'chargob' || unit.isDefeated() || unit.leavingBattle) continue;
      const info = unit.chargobInfo();
      if (info.available === 0) continue;
      if (unit._aiHerdSize === undefined) unit._aiHerdSize = info.available;
      const spare = info.available - Math.ceil(unit._aiHerdSize * W.goadKeepShare);
      const victim = findVictim(unit, teamUnits, enemyUnits);
      const wanted = victim ? Math.max(0, Math.min(W.goadAtOnce, spare)) : 0;
      if (wanted !== info.wanted) unit.adjustChargeCount(wanted - info.wanted);
    }
  }
};
