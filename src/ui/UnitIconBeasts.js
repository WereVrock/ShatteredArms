// Side-view animal silhouettes (facing right, 100x100 viewbox) shared by the
// card icons (UnitIcon.js) and the world banner (UnitBannerIcon.js).
// `c` = { fill, stroke, cut, trim }: body, outline, holes (eye, nostril),
// and secondary detail (mane, collar, tusks).

import { isUndeadType } from '../config/RaceConfig.js';

export function beastKind(unitTypeDef) {
  if (!unitTypeDef) return null;
  const isUndead = isUndeadType(unitTypeDef);
  if (unitTypeDef.chargob || unitTypeDef.mountType === 'chargob') return 'chargob';
  if (unitTypeDef.hounds || unitTypeDef.mountType === 'hound') return 'hound';
  if (!isUndead && (unitTypeDef.unitClasses || []).includes('cavalry')) return 'horse';
  return null;
}

// Horse head and neck, the living counterpart of the skeleton-horse icon.
function horse(c) {
  return `
    <path d="M 22 94 C 8 70 12 40 36 24 L 36 10 C 40 6 46 8 48 22
             C 64 26 78 38 90 52 C 97 60 93 70 83 70 C 76 70 72 65 64 64
             C 56 63 52 60 48 57 C 45 70 50 84 58 94 Z"
          fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M 34 22 L 19 28 L 23 34 L 11 43 L 18 47 L 8 60 L 16 62 L 9 77 L 18 77 L 20 90
             C 12 70 14 42 36 24 Z" fill="${c.trim}"/>
    <ellipse cx="53" cy="38" rx="4" ry="3.4" fill="${c.cut}"/>
    <ellipse cx="85" cy="58" rx="2.8" ry="3.6" fill="${c.cut}"/>
    <path d="M 91 64 L 72 61" fill="none" stroke="${c.cut}" stroke-width="2"/>
  `;
}

// War hound: pricked ears, blunt muzzle, open fanged jaws, spiked collar.
function hound(c) {
  return `
    <path d="M 16 92 L 22 62 C 16 48 18 36 28 28 L 24 4 L 44 22 L 52 8 L 58 28
             C 66 30 68 36 70 40 L 92 42 C 97 43 97 52 92 54 L 62 59 L 90 68
             C 90 75 84 78 76 77 C 66 77 56 74 52 71 L 58 92 Z"
          fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.6" stroke-linejoin="round"/>
    <polygon points="86,54 83,63 79,55" fill="${c.fill}"/>
    <polygon points="75,56 73,62 70,57" fill="${c.fill}"/>
    <polygon points="84,67 80,60 77,66" fill="${c.fill}"/>
    <polygon points="47,35 62,38 52,44" fill="${c.cut}"/>
    <ellipse cx="92" cy="46" rx="3.2" ry="2.8" fill="${c.cut}"/>
    <path d="M 18 76 L 55 80" fill="none" stroke="${c.cut}" stroke-width="9"/>
    <path d="M 24 72 l 4 -7 l 4 8 M 36 74 l 4 -7 l 4 8 M 26 82 l 3 8 l 5 -7 M 40 83 l 3 8 l 5 -7"
          fill="${c.trim}" stroke="none"/>
  `;
}

// Chargob: humped, spined bulk with a low horned head and tusks.
function chargob(c) {
  return `
    <path d="M 9 52 L 1 70 L 5 71 L 13 61 C 15 66 19 69 24 70 L 25 84 L 37 84 L 40 72
             L 56 72 L 59 84 L 71 84 L 70 68 C 76 66 80 68 87 68 C 93 68 96 64 96 58
             L 99 36 L 89 49 L 85 47 L 84 27 L 76 43 C 72 37 70 33 66 30
             L 62 15 L 55 25 L 49 10 L 43 24 L 34 15 L 31 28 C 19 32 11 40 9 52 Z"
          fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M 77 61 C 80 76 92 79 99 68 C 92 72 86 68 85 59 Z"
          fill="${c.trim}" stroke="${c.cut}" stroke-width="1.4"/>
    <circle cx="81" cy="52" r="2.6" fill="${c.cut}"/>
    <path d="M 66 32 C 60 44 61 58 69 67" fill="none" stroke="${c.cut}" stroke-width="2.2"/>
  `;
}

const DRAWERS = { horse, hound, chargob };

// Natural centre of each drawing, for scale-about-centre placement.
export const BEAST_CENTERS = {
  horse:   { cx: 52, cy: 51 },
  hound:   { cx: 56, cy: 48 },
  chargob: { cx: 50, cy: 48 }
};

export function beastLayer(kind, colors) {
  return DRAWERS[kind](colors);
}

// The goblin megabow seen from above: long stock, winding gear at the rear,
// two forward-curving prods and the reversed one between them and the gear.
export function megabowLayer(c) {
  return `
    <rect x="6" y="45" width="80" height="10" fill="${c.wood}"/>
    <polygon points="98,50 85,42 85,58" fill="${c.metal}"/>
    <circle cx="18" cy="50" r="11" fill="${c.metal}"/>
    <circle cx="18" cy="50" r="4" fill="${c.cut}"/>
    <rect x="15" y="26" width="6" height="14" fill="${c.wood}"/>
    <rect x="9" y="22" width="18" height="6" fill="${c.wood}"/>
    <path d="M 62 6 Q 92 50 62 94" fill="none" stroke="${c.wood}" stroke-width="6" stroke-linecap="round"/>
    <path d="M 48 14 Q 76 50 48 86" fill="none" stroke="${c.wood}" stroke-width="6" stroke-linecap="round"/>
    <path d="M 42 20 Q 24 50 42 80" fill="none" stroke="${c.wood}" stroke-width="6" stroke-linecap="round"/>
    <path d="M 62 6 L 34 50 L 62 94" fill="none" stroke="${c.metal}" stroke-width="1.6"/>
  `;
}
