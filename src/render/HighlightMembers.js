// Which soldiers a hover highlight outlines.
//   spec = { unit, kind: 'friend' | 'enemy', part, houndsOnly, onlyTarget }
// onlyTarget (an enemy hovered while a friendly unit is selected): just what an
// attack order would hit (same rule as OrderPreviewView.flashAttackPart: one
// beast part, the hounds, or the handlers). Otherwise the whole unit, hounds
// and beasts included.
import { FocusPart } from '../sim/FocusPart.js';

export function highlightMembers(spec) {
  const unit = spec.unit;
  if (!unit) return [];
  if (spec.onlyTarget) {
    if (spec.part === null && spec.houndsOnly && unit.companionKind !== 'chargob' && unit.companions) {
      const hounds = unit.companions.filter(h => h.isAlive());
      if (hounds.length > 0) return hounds;
    } else if (spec.part !== null && spec.part !== undefined) {
      return FocusPart.members(unit, spec.part);
    }
    if (spec.part === null && unit.companionKind === 'chargob') return unit.getAliveSoldiers();
    return FocusPart.members(unit, null);
  }
  const all = unit.getAliveSoldiers().slice();
  if (unit.companions) {
    const have = new Set(all);
    for (const c of unit.companions) if (c.isAlive() && !have.has(c)) all.push(c);
  }
  return all;
}
