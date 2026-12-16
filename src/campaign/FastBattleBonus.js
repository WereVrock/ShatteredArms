import { CombatConfig } from '../config/CombatConfig.js';

// The first seven minutes cost ten gold each; thereafter each complete
// ten seconds costs one. Deployment and pauses do not advance sim ticks.
export function fastBattleBonus(ticks) {
  const seconds = Math.max(0, ticks || 0) / CombatConfig.tickRateHz;
  const penalty = Math.min(7, Math.floor(seconds / 60)) * 10
    + Math.floor(Math.max(0, seconds - 420) / 10);
  return Math.max(0, 100 - penalty);
}
