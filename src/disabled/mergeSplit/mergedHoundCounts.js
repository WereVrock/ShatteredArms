// ===== mergedHoundCounts.js =====
// DISABLED (merge mechanic). Hound counts of a merged handler entry.

import { HoundRoster } from '../../campaign/HoundRoster.js';

// Target's handlers first, then the source's.
export function mergedHoundCounts(target, source) {
  return [
    ...HoundRoster.normalized(target, target.aliveCount),
    ...HoundRoster.normalized(source, source.aliveCount)
  ];
}
