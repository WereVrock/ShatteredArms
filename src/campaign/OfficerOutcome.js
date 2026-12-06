// ===== OfficerOutcome.js =====
// What a battle's officer losses do to a roster. Pure rules, used for the
// player (CampaignFlow, CampaignBattleResolver) and the AI survivors.

import { Officers } from '../sim/Officers.js';
import { baseSizeOf } from './UnitSize.js';

// Soldiers of `unit` still on the field, officers and riderless mounts excluded.
export function aliveRankAndFile(unit) {
  return unit.getAliveSoldiers().filter(s => !s.officer && !s.isRiderlessMount).length;
}

// Escaped soldiers of an extraction record without the officers among them.
export function escapedRankAndFile(unit, escapedCount) {
  return Math.max(0, escapedCount - (unit ? Officers.report(unit).extracted : 0));
}

// Soldiers the roster entry keeps when `count` came through the battle. A unit
// that lost every officer is gone. Each fallen officer is replaced by one of
// the soldiers, but only while that leaves the unit at its base size or more;
// below that nobody is promoted and no soldier is taken: the place stays empty
// (entry.officersLost) until a refill brings the unit back to base size.
export function countAfterOfficerLosses(unit, count, entry) {
  if (!unit) return count;
  const report = Officers.report(unit);
  if (report.leaderless) return 0;
  if (count <= 0) return 0;
  // Empty places by rank, captains first: they are filled first.
  const needed = [...report.fallenRanks, ...((entry && entry.officersLost) || [])]
    .sort((a, b) => (a === 'captain' ? 0 : 1) - (b === 'captain' ? 0 : 1));
  const base = entry ? baseSizeOf(entry) : 1;
  const promoted = Math.min(needed.length, Math.max(0, count - base), count - 1);
  if (entry) entry.officersLost = needed.slice(promoted);
  return count - promoted;
}

// Unit XP earned, scaled by the share of officers who survived.
export function officerXpShare(unit, xp) {
  const report = Officers.report(unit);
  if (report.total === 0) return xp;
  return Math.round(xp * report.survived / report.total);
}
