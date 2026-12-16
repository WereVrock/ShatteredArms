// AI use of the chargob charge button. A goaded beast never returns, so beasts
// are sent a few at a time, only at a victim worth it that stands ahead of the
// herd, and half the beasts the unit started with always stay in the line.
import { AIConfig } from '../config/AIConfig.js';
import { isCavalry, isRanged, isSpearmen } from '../config/UnitClasses.js';
import { unitTypeOf } from './behaviorUtils.js';
import { isCrewUnit, isLiveHerd, underBowFire } from './SpecialUnitTactics.js';

const W = AIConfig.specialUnits;

// A friendly sword/mace unit close to the victim, ready to pour into the gap.
function exploiter(enemy, teamUnits) {
  const c = enemy.getCenter();
  return teamUnits.some(f => {
    if (f.isDefeated() || f.leavingBattle || f.companionKind === 'chargob') return false;
    const t = unitTypeOf(f);
    if (!t || isSpearmen(t) || isRanged(t) || isCavalry(t)) return false;
    const fc = f.getCenter();
    return Math.hypot(fc.x - c.x, fc.z - c.z) <= W.goadExploitRange;
  });
}

// Higher is better; null = not worth a beast. The beast's job is to break a
// spear wall so friendly swordsmen get in between the spears (it pierces the
// brace), so spearmen are the best victims.
function victimValue(enemy, teamUnits) {
  const type = unitTypeOf(enemy);
  const alive = enemy.getAliveSoldiers();
  if (!type || alive.length < W.goadMinVictims) return null;
  if (isLiveHerd(enemy)) return null;
  const engaged = alive.some(s => s.isInMelee());
  const spear = isSpearmen(type);
  // A free spear block is fine only with swordsmen ready to follow in.
  if (spear && !engaged && !exploiter(enemy, teamUnits)) return null;
  if (alive.filter(s => s.isRouting).length * 2 > alive.length) return null;
  // Cavalry rides out of the way.
  if (isCavalry(type) && !engaged) return null;
  return alive.length + (spear ? W.goadSpearBonus : 0) + (isRanged(type) ? 20 : 0) + (isCrewUnit(enemy) ? 20 : 0);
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

function findVictim(unit, teamUnits, enemyUnits, fired) {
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
    // Spearmen are goaded only in the last seconds before contact (further
    // out while shot at: the herd cannot stand and wait under the arrows).
    const far = isSpearmen(unitTypeOf(enemy)) ? (fired ? W.goadSpearFireRange : W.goadSpearRange) : W.goadMaxRange;
    if (d < W.goadMinRange || d > far) continue;
    if ((dx * fx + dz * fz) / d < minCos) continue;
    const value = victimValue(enemy, teamUnits);
    if (value === null || value - d * 0.5 <= bestValue) continue;
    if (!laneClear(unit, teamUnits, from, c)) continue;
    best = enemy;
    bestValue = value - d * 0.5;
  }
  return best;
}

// Beasts ever released (goaded or loose), dead or alive: only ever grows.
function releasedCount(unit) {
  let n = 0;
  for (const b of unit.companions) if (b.beastDetached || b.chargePending) n++;
  return n;
}

// The swordsmen beside the herd run in behind a beast that has just left.
function sendFollowers(unit, victim, teamUnits, tick) {
  const c = unit.getCenter();
  for (const friend of teamUnits) {
    if (friend === unit || friend.isDefeated() || friend.leavingBattle) continue;
    const t = unitTypeOf(friend);
    if (!t || friend.companionKind === 'chargob' || isSpearmen(t) || isRanged(t) || isCavalry(t)) continue;
    const fc = friend.getCenter();
    if (Math.hypot(fc.x - c.x, fc.z - c.z) > W.goadFollowRange) continue;
    const alive = friend.getAliveSoldiers();
    if (alive.length === 0 || alive.filter(s => s.isInMelee()).length * 2 > alive.length) continue;
    friend.issueAttackOrder(victim);
    friend.setRunEnabled(true);
    friend._aiFollowVictimId = victim.id;
    friend._aiFollowUntil = tick + W.goadFollowTicks;
  }
}

export const ChargobDirector = {
  // tick: TeamAI's tick counter (followers are held until a later tick).
  update(teamUnits, enemyUnits, tick = 0) {
    for (const unit of teamUnits) {
      if (unit.companionKind !== 'chargob' || unit.isDefeated() || unit.leavingBattle) continue;
      const info = unit.chargobInfo();
      const released = releasedCount(unit);
      if (unit._aiReleased === undefined) unit._aiReleased = released;
      if (released > unit._aiReleased) {
        unit._aiReleased = released;
        const target = enemyUnits.find(e => e.id === unit._aiGoadVictimId && !e.isDefeated());
        if (target) sendFollowers(unit, target, teamUnits, tick);
      }
      if (info.available === 0) continue;
      if (unit._aiHerdSize === undefined) unit._aiHerdSize = info.available;
      const spare = info.available - Math.ceil(unit._aiHerdSize * W.goadKeepShare);
      const victim = findVictim(unit, teamUnits, enemyUnits, underBowFire(unit, enemyUnits));
      if (victim) unit._aiGoadVictimId = victim.id;
      const wanted = victim ? Math.max(0, Math.min(W.goadAtOnce, spare)) : 0;
      if (wanted !== info.wanted) unit.adjustChargeCount(wanted - info.wanted);
    }
  }
};
