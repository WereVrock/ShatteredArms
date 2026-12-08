// How the AI plays with and against the units whose rules differ from plain
// infantry: hound handlers, chargob herds, megabowmen (crew crossbows) and
// short spearmen. Stateless reads shared by the behaviors and directors.
import { AIConfig } from '../config/AIConfig.js';
import { isCavalry, isRanged, isSpearmen } from '../config/UnitClasses.js';
import { unitTypeOf } from './behaviorUtils.js';

const W = AIConfig.specialUnits;

export function isCrewUnit(unit) {
  return !!unitTypeOf(unit)?.crew;
}

export function isShortSpearUnit(unit) {
  const type = unitTypeOf(unit);
  return !!type && type.weaponType === 'shortSpear' && !type.chargob;
}

// A chargob unit that still has a beast in its line.
export function isLiveHerd(unit) {
  return unit.companionKind === 'chargob' &&
    unit.companions.some(b => b.isAlive() && !b.beastDetached);
}

export function isHoundUnit(unit) {
  return !!unitTypeOf(unit)?.hounds && unit.companions.some(h => h.isAlive());
}

// True while this unit has a soldier currently braced by the dwarven shield
// root (RootSystem.js): cannot walk or turn, so flanking it costs nothing
// and the front arc is the one place NOT to hit it.
export function isRootedUnit(unit) {
  return unit.getAliveSoldiers().some(s => s.rootActive);
}

function isEngaged(unit) {
  return unit.getAliveSoldiers().some(s => s.isInMelee());
}

export const SpecialUnitTactics = {
  // Multiplier on a melee unit's target score (distance based, lower is
  // preferred) for attacking `enemy`.
  targetScoreMult(unit, enemy) {
    const mine = unitTypeOf(unit);
    const theirs = unitTypeOf(enemy);
    if (!mine || !theirs) return 1;
    let m = 1;
    const longSpear = isSpearmen(mine);
    if (isLiveHerd(enemy)) m *= longSpear ? W.spearVsHerd : W.otherVsHerd;
    if (isCrewUnit(enemy)) m *= W.meleeVsCrew;
    if (longSpear && isShortSpearUnit(enemy)) m *= W.spearVsShortSpear;
    if (mine.weaponType === 'shortSpear' && !mine.chargob) {
      if (isSpearmen(theirs) && !isEngaged(enemy)) m *= W.shortSpearVsSpear;
      if (isCavalry(theirs) && isEngaged(enemy)) m *= W.shortSpearVsBoggedCavalry;
    }
    if (isLiveHerd(unit)) {
      if (isSpearmen(theirs) && !isEngaged(enemy)) m *= W.herdVsSpear;
      else if (isRanged(theirs)) m *= W.herdVsRanged;
    }
    if (mine.weaponType === 'sword' && !mine.chargob && isHoundUnit(enemy)) m *= W.swordVsHounds;
    if (isHoundUnit(unit) && isSpearmen(theirs) && !isEngaged(enemy)) m *= W.houndsVsSpear;
    if (isHoundUnit(unit) && theirs.weaponType === 'sword') m *= W.houndsVsSword;
    if (isRootedUnit(enemy)) m *= W.vsRooted;
    return m;
  },

  // Multiplier on how attractive an enemy is as the team's objective
  // (WinPlanner: lower is more attractive).
  objectiveMult(enemy) {
    if (isCrewUnit(enemy)) return W.objectiveCrew;
    if (isLiveHerd(enemy)) return W.objectiveHerd;
    return 1;
  },

  // Cavalry rules on top of FlankerBehavior's own. false = never initiate,
  // true = a fair target even while it stands free, null = no opinion.
  cavalryTarget(enemy) {
    if (isRootedUnit(enemy)) return true;
    if (isLiveHerd(enemy)) return isEngaged(enemy) ? null : false;
    if (isShortSpearUnit(enemy)) return true;
    return null;
  },

  // Distance multiplier when cavalry picks among shooters.
  cavalryShooterMult(enemy) {
    return isCrewUnit(enemy) ? W.cavalryVsCrew : 1;
  }
};
