// Decides what a death cuts off. Data only: nothing is built here.
import { cutRateFor } from '../../config/GoreConfig.js';

// Bodies whose head is still part of the torso mesh.
const MERGED_HEAD = new Set(['orc', 'orcBrute', 'goblinWarlord']);

export function rollCut(view) {
  const s = view.soldier;
  const variant = s.bodyVariant || '';
  if (variant === 'riderlessBeast' || variant.startsWith('troll')) return null;
  // Of the mounts, only horses (flesh and bone) are cut, and only their riders.
  const mounted = !!view.horseBase;
  if (mounted && s.unitTypeDef.mountType) return null;
  if (Math.random() >= cutRateFor(s)) return null;

  const kinds = [];
  if (!s.officer && !MERGED_HEAD.has(variant)) kinds.push('head', 'head', 'head');
  if (view.weapon && !view.weaponDropped && !s.crewRole) kinds.push('hand', 'hand');
  if (!mounted) kinds.push('leg', 'leg');
  else if (!view.mountFled && !s.hideMount) kinds.push('horseHead', 'horseHead', 'horseLeg', 'horseLeg');
  if (kinds.length === 0) return null;

  return {
    kind: kinds[(Math.random() * kinds.length) | 0],
    mounted,
    side: Math.random() < 0.5 ? -1 : 1,
    // Where the piece comes to rest, all in 0..1.
    r1: Math.random(), r2: Math.random(), r3: Math.random(),
    age: 0
  };
}
