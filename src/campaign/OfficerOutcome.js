// ===== OfficerOutcome.js =====
// What a battle's officer losses do to a roster. Pure rules, used for the
// player (CampaignFlow, CampaignBattleResolver) and the AI survivors.

import { Officers } from '../sim/Officers.js';

// Soldiers of `unit` still on the field, officers and riderless mounts excluded.
export function aliveRankAndFile(unit) {
  return unit.getAliveSoldiers().filter(s => !s.officer && !s.isRiderlessMount).length;
}

// Escaped soldiers of an extraction record without the officers among them.
export function escapedRankAndFile(unit, escapedCount) {
  return Math.max(0, escapedCount - (unit ? Officers.report(unit).extracted : 0));
}

// Soldiers the unit keeps when `count` came through the battle. A unit that
// lost every officer is gone. Otherwise each fallen officer is replaced by one
// of the soldiers; the last soldier is never taken.
export function countAfterOfficerLosses(unit, count) {
  if (!unit) return count;
  const report = Officers.report(unit);
  if (report.leaderless) return 0;
  if (count <= 0) return 0;
  return count - Math.min(report.fallen, count - 1);
}

// Unit XP earned, scaled by the share of officers who survived.
export function officerXpShare(unit, xp) {
  const report = Officers.report(unit);
  if (report.total === 0) return xp;
  return Math.round(xp * report.survived / report.total);
}
