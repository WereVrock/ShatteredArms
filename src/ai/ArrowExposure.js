// ===== ArrowExposure.js =====
// Experimental (tierCfg.arrowExposure / archerFlankFire). How much of an
// arrow volley from point (x, z) gets past the target unit's shields: the mean
// over its living soldiers of (1 - shield block chance). A shield facing the
// shot blocks a bow about 98% of the time, from the side about 30-60%, from
// behind never (ShieldBlockCalculator), so archers standing behind our line
// shooting a shielded front do almost nothing.
import { ShieldBlockCalculator } from '../sim/ShieldBlockCalculator.js';

export function arrowExposure(unit, x, z) {
  const men = unit.getAliveSoldiers();
  if (men.length === 0) return 0;
  const from = { x, z };
  let sum = 0;
  for (const s of men) sum += 1 - ShieldBlockCalculator.computeBlockChance(s, from, 'bow');
  return sum / men.length;
}
