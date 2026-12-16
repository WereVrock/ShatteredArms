// Old saves marked a skeleton as a human type id plus `isUndead: true`.
// Skeletons are their own faction now (UnitTypes `skeleton*`), so loaders run
// saved data through here: every object with a `typeId` and an `isUndead`
// key becomes the matching skeleton type id and loses the flag.
// Returns how many entries were converted.
import { UnitTypes } from './UnitTypes.js';

export function legacySkeletonTypeId(typeId) {
  const id = 'skeleton' + typeId.charAt(0).toUpperCase() + typeId.slice(1);
  return UnitTypes[id] ? id : null;
}

export function migrateLegacyUndead(node) {
  let n = 0;
  const seen = new Set();
  const walk = (o) => {
    if (!o || typeof o !== 'object' || seen.has(o)) return;
    seen.add(o);
    if (!Array.isArray(o) && typeof o.typeId === 'string' && 'isUndead' in o) {
      if (o.isUndead) {
        const sk = legacySkeletonTypeId(o.typeId);
        if (sk) { o.typeId = sk; n++; }
      }
      delete o.isUndead;
    }
    for (const k of Object.keys(o)) walk(o[k]);
  };
  walk(node);
  return n;
}
