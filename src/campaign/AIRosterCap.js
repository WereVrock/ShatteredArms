// ===== AIRosterCap.js =====
// Adds a purchased unit to an AI roster while honouring the unit cap.
//
// Under the cap the unit is simply appended. At the cap the purchase turns
// into an upgrade of the smallest same-type entry (see UnitSize). If none can
// be upgraded the purchase is refused and the caller must not spend gold.
//
// Pure data. AI entries are { id, typeId, aliveCount, maxCount, isUndead }.

import { canUpgrade, upgrade } from './UnitSize.js';

export const AIRosterCap = {
  // Returns true when the candidate was placed (appended or upgraded into).
  tryAdd(entries, candidate, cap) {
    if (entries.length < cap) {
      entries.push(candidate);
      return true;
    }
    let target = null;
    for (const e of entries) {
      if (e.typeId !== candidate.typeId || !!e.isUndead !== !!candidate.isUndead) continue;
      if (!canUpgrade(e)) continue;
      if (!target || e.maxCount < target.maxCount) target = e;
    }
    return !!target && upgrade(target) > 0;
  }
};
