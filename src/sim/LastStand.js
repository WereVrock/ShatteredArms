// ===== LastStand.js =====
// Property.LAST_STAND (orcs): a blow that would kill a soldier whose unit is
// not routing leaves him on 1 HP and untouchable for a second. After that he
// is an ordinary man on 1 HP. Once per soldier per battle.
//
// Every place that kills by damage asks holdsOn() first;
// CombatResolutionSystem counts lastStandTicks down.
import { CombatConfig } from '../config/CombatConfig.js';
import { Property } from '../config/Properties.js';
import { soldierHasProperty } from '../config/RaceConfig.js';

const SECONDS = 1;

// soldier.hp has just dropped to 0 or below. True: he does not die.
export function holdsOn(soldier) {
  if (!(soldier.lastStandTicks > 0)) {
    if (soldier.lastStandUsed || !soldierHasProperty(soldier, Property.LAST_STAND)) return false;
    if (soldier.isUndead || soldier.isThrall) return false;
    if (soldier.isRouting || soldier.state === 'routing' || soldier.state === 'shattered') return false;
    soldier.lastStandUsed = true;
    soldier.lastStandTicks = Math.round(SECONDS * CombatConfig.tickRateHz);
  }
  soldier.hp = 1;
  return true;
}
