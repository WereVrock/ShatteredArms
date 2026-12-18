// ===== CommanderBannerWave.js =====
// Render side of the commander (sim/Commander.js): the captain's insignia on
// the commander himself, and the bannerman waving his banner while an order
// is being given (soldier.bannerWaveTicks > 0).
import { GraphicsMode } from './GraphicsMode.js';

// Bodies that already read as a leader without the captain's fit: the Warlord
// has his own armour and cape, the necromancer his robe, goblins would need
// the skull-pole kit.
const NO_INSIGNIA = new Set(['goblinWarlord', 'animator', 'goblin', 'goblinElite', 'goblinSlave', 'hobgoblin']);

export function commanderRank(soldier) {
  return soldier.isCommander && !NO_INSIGNIA.has(soldier.bodyVariant) ? 'captain' : null;
}

// True while the swing still has to be drawn (also while it eases out).
export function bannerWaving(view, s) {
  const sw = view.banner && view.banner.swing;
  return !!sw && (s.bannerWaveTicks > 0 || view._waveK > 0);
}

export function applyBannerWave(view, s) {
  const sw = view.banner && view.banner.swing;
  if (!sw) return;
  const on = s.bannerWaveTicks > 0 && s.state !== 'dead' && !GraphicsMode.disableAnimations;
  let k = view._waveK || 0;
  k += ((on ? 1 : 0) - k) * 0.25;
  if (k < 0.01) k = 0;
  view._waveK = k;
  if (k === 0) {
    sw.rotation.set(0, 0, 0);
    return;
  }
  const t = performance.now() / 1000;
  sw.rotation.z = Math.sin(t * 11) * 0.75 * k;
  sw.rotation.x = Math.cos(t * 11) * 0.25 * k;
}
