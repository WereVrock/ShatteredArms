// ===== UnitBannerIcon.js =====
// Silhouette SVG used on the world-space unit banner (ShieldIconBuilder).
//
// Deliberately separate from UnitIcon.js's detailed composite. That
// module draws a small multicolor illustration for army-bar cards and
// roster tiles. The banner lives in world space and must read as a
// single bold shape, so this module draws SILHOUETTES:
//
//   - Every silhouette is pure WHITE. The banner fill behind it is a
//     darkened, saturated team color (see ShieldIconBuilder.js), so
//     white-on-dark is a hard, unmistakable contrast that survives any
//     camera distance and any team color.
//   - Shielded units get an UNFILLED shield frame drawn BEHIND the
//     weapon/silhouette. The frame has thick stroke lines, is sized so
//     the silhouette inside never touches it, and is centered in the
//     viewBox with the silhouette. Team color shows through the gap
//     between the two, so the composite reads as
//     "silhouette sitting inside a shield frame".
//   - Cavalry get a white horse head and neck ONLY, hound units a hound
//     head, chargob units the beast's side silhouette. No weapon is drawn
//     with them. Skeleton cavalry get a white horse skull.
//   - The Goblin Warlord gets a white five-pointed star.
//   - Race is communicated by the BANNER SHAPE itself (BannerShape.js),
//     not by a corner accent.
//
// CENTERING AND SCALING
// Every non-warlord case is wrapped in an SVG <g transform="..."> that
// centers the composite in the 100x100 viewBox and scales it to a
// consistent visual size. Shielded cases scale down so the composite
// fits inside the shield frame with a visible margin (~6-9 viewBox units
// on each side). The scale is chosen per-case because the natural
// bounding boxes differ substantially (a tall spear, a small horse head,
// a wide skeleton skull).
//
// Per-composite center points and scales are stored in small lookup
// tables below. The values are hand-tuned against the actual layer
// geometry; if a layer is reshaped, its entry in WEAPON_CENTERS (or the
// constants below it) needs a matching update.
//
// Same 100x100 viewbox as UnitIcon.js, same caller signature, drop-in
// replacement for unitIconSvg when the target is the world banner.

import { isCavalry } from '../config/UnitClasses.js';
import { isUndeadType } from '../config/RaceConfig.js';
import { beastKind, beastLayer, megabowLayer, BEAST_CENTERS } from './UnitIconBeasts.js';

const VIEWBOX = '0 0 100 100';

// Silhouette fill — pure white. Contrasts hard against the dark,
// saturated team color the banner uses as its fill.
const SIL = '#ffffff';

// Internal-cut fill for the skeleton-horse skull. Reads as a hole or
// an opening in the bone shape; without it, the skull silhouette is not
// distinguishable from a living horse head at small sizes.
const CUT = '#0a0a0a';

// --- svg wrapper ----------------------------------------------------------

function svgWrapper(inner) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEWBOX}">${inner}</svg>`;
}

// --- shield frame ---------------------------------------------------------

// An UNFILLED shield frame drawn behind the weapon/silhouette on
// shielded units. Rounded rectangle with a thick white stroke; team
// color shows through the interior.
function shieldFrameLayer() {
  return `<rect x="14" y="8" width="72" height="84" rx="10"
                fill="none" stroke="${SIL}" stroke-width="4"
                stroke-linejoin="round"/>`;
}

// --- weapons --------------------------------------------------------------

function swordLayer() {
  return `
    <polygon points="36,4 44,16 44,58 28,58 28,16" fill="${SIL}"/>
    <rect x="20" y="58" width="32" height="6" fill="${SIL}"/>
    <rect x="32" y="64" width="8" height="20" fill="${SIL}"/>
    <circle cx="36" cy="86" r="5" fill="${SIL}"/>
  `;
}

// Long spear: a thin pike corner to corner with a narrow head.
function spearLayer() {
  return `
    <g transform="rotate(32 36 46)">
      <rect x="33" y="2" width="6" height="104" fill="${SIL}"/>
      <polygon points="36,-22 44,-1 36,10 28,-1" fill="${SIL}"/>
      <rect x="28" y="10" width="16" height="4" fill="${SIL}"/>
    </g>
  `;
}

function lanceLayer() {
  return `
    <rect x="34" y="16" width="4" height="76" fill="${SIL}"/>
    <polygon points="36,2 44,18 36,28 28,18" fill="${SIL}"/>
  `;
}

function bowLayer() {
  return `
    <path d="M 32 8 Q 82 50 32 92" fill="none"
          stroke="${SIL}" stroke-width="6" stroke-linecap="round"/>
    <line x1="32" y1="8" x2="32" y2="92" stroke="${SIL}" stroke-width="2"/>
    <line x1="26" y1="50" x2="86" y2="50" stroke="${SIL}" stroke-width="3"/>
    <polygon points="86,45 96,50 86,55" fill="${SIL}"/>
  `;
}

// Crude club silhouette — goblin slave. Same shape family as the 3D
// mesh and the detailed clubLayer in UnitIcon.js, just solid white.
function clubLayer() {
  return `
    <polygon points="32,92 40,92 42,42 30,42" fill="${SIL}"/>
    <ellipse cx="36" cy="26" rx="14" ry="16" fill="${SIL}"/>
  `;
}

// Short spear: stubby thick shaft under a broad winged leaf blade.
function shortSpearLayer() {
  return `
    <rect x="30" y="58" width="12" height="28" fill="${SIL}"/>
    <polygon points="36,10 56,40 43,54 29,54 16,40" fill="${SIL}"/>
    <rect x="17" y="56" width="38" height="7" rx="2" fill="${SIL}"/>
    <circle cx="36" cy="89" r="7" fill="${SIL}"/>
  `;
}

function megabowIconLayer() {
  return megabowLayer({ wood: SIL, metal: SIL, cut: CUT });
}

function crossbowLayer() {
  return `
    <rect x="32" y="24" width="8" height="66" fill="${SIL}"/>
    <path d="M 6 38 Q 36 8 66 38" fill="none" stroke="${SIL}" stroke-width="7" stroke-linecap="round"/>
    <polyline points="6,38 36,48 66,38" fill="none" stroke="${SIL}" stroke-width="2.5"/>
    <rect x="34" y="10" width="4" height="40" fill="${SIL}"/>
    <polygon points="29,10 36,-2 43,10" fill="${SIL}"/>
  `;
}

function giantClubLayer() {
  return `
    <polygon points="31,92 41,92 49,44 23,44" fill="${SIL}"/>
    <ellipse cx="36" cy="28" rx="21" ry="25" fill="${SIL}"/>
  `;
}

function battleAxeLayer() {
  return `
    <rect x="31" y="10" width="10" height="82" fill="${SIL}"/>
    <path d="M 33 22 L 8 12 Q -4 32 8 52 L 33 42 Z" fill="${SIL}"/>
    <path d="M 39 22 L 64 12 Q 76 32 64 52 L 39 42 Z" fill="${SIL}"/>
  `;
}

const WEAPON_LAYERS = {
  battleAxe: battleAxeLayer,
  giantClub: giantClubLayer,
  sword: swordLayer,
  spear: spearLayer,
  bow:   bowLayer,
  lance: lanceLayer,
  shortSpear: shortSpearLayer,
  crossbow: crossbowLayer,
  megabow: megabowIconLayer
};

// --- cavalry --------------------------------------------------------------

const BEAST_COLORS = { fill: SIL, stroke: SIL, cut: CUT, trim: SIL };
const BEAST_SCALE = 0.95;
const BEAST_SCALE_WITH_SHIELD = 0.68;

// Skeleton horse head + neck. White skull silhouette with dark
// cut-outs for the eye socket, nasal opening, and tooth line.
function skeletonHorseFaceLayer() {
  return `
    <!-- Neck: white bone column -->
    <path d="M 18 54 L 34 54 L 30 94 L 14 94 Z" fill="${SIL}"/>
    <line x1="20" y1="62" x2="32" y2="62" stroke="${CUT}" stroke-width="1.4"/>
    <line x1="19" y1="72" x2="31" y2="72" stroke="${CUT}" stroke-width="1.4"/>
    <line x1="17" y1="82" x2="29" y2="82" stroke="${CUT}" stroke-width="1.4"/>
    <!-- Skull: side profile facing right -->
    <path d="M 20 28 Q 22 20 34 18 L 44 22 Q 48 24 50 28
             L 90 40 Q 94 42 90 50 L 60 54 L 36 56 L 20 58 Z"
          fill="${SIL}"/>
    <!-- Eye orbit -->
    <ellipse cx="36" cy="34" rx="7" ry="6" fill="${CUT}"/>
    <!-- Nasal opening -->
    <ellipse cx="82" cy="43" rx="3" ry="2.5" fill="${CUT}"/>
    <!-- Tooth line -->
    <line x1="58" y1="54" x2="58" y2="60" stroke="${CUT}" stroke-width="1.6"/>
    <line x1="64" y1="52" x2="64" y2="58" stroke="${CUT}" stroke-width="1.6"/>
    <line x1="72" y1="50" x2="72" y2="56" stroke="${CUT}" stroke-width="1.6"/>
    <line x1="78" y1="47" x2="78" y2="53" stroke="${CUT}" stroke-width="1.6"/>
  `;
}

// --- Goblin Warlord star -------------------------------------------------

// A plain five-pointed star marks the commander (user's call). Centered a
// little low so it looks centered to the eye.
function goblinWarlordSilhouette() {
  return `<polygon points="50,9 60.6,38.4 91.8,39.4 67.1,58.6 75.9,88.6 50,71 24.1,88.6 32.9,58.6 8.2,39.4 39.4,38.4" fill="${SIL}"/>`;
}

// --- centering tables -----------------------------------------------------
//
// Each weapon's silhouette is drawn around its natural center rather
// than the viewBox center, so that composites can be centered by
// shifting them. If a weapon layer's geometry is reshaped, update its
// entry here.
const WEAPON_CENTERS = {
  sword: { cx: 36, cy: 47.5 },
  spear: { cx: 36, cy: 45 },
  lance: { cx: 36, cy: 47 },
  bow:   { cx: 61, cy: 50 },
  club:  { cx: 36, cy: 51 },
  giantClub:  { cx: 36, cy: 47 },
  battleAxe:  { cx: 36, cy: 51 },
  shortSpear: { cx: 36, cy: 53 },
  crossbow:   { cx: 54, cy: 50 }
};

// Skeleton horse head alone centers around (55, 56).
const SKELETON_HORSE_CENTER = { cx: 55, cy: 56 };

// Scale factors so weapon silhouettes fit inside the shield frame (inner
// edge 16-84 x, 10-90 y) with a visible margin.
const WEAPON_SCALE_WITH_SHIELD = 0.72;
const SKELETON_HORSE_SCALE_WITH_SHIELD = 0.68;

// --- helpers --------------------------------------------------------------

function weaponTypeKey(unitTypeDef) {
  if (!unitTypeDef) return 'spear';
  if (unitTypeDef.bodyVariant === 'goblinSlave' || unitTypeDef.clubWeapon === true) return 'club';
  if (unitTypeDef.id === 'goblinMegabowman') return 'megabow';
  if (unitTypeDef.rangedWeaponType === 'crossbow') return 'crossbow';
  if (WEAPON_LAYERS[unitTypeDef.weaponModel]) return unitTypeDef.weaponModel;
  return WEAPON_LAYERS[unitTypeDef.weaponType] ? unitTypeDef.weaponType : 'spear';
}

function weaponLayerFor(unitTypeDef) {
  const key = weaponTypeKey(unitTypeDef);
  if (key === 'club') return clubLayer();
  return (WEAPON_LAYERS[key] || spearLayer)();
}

// Wraps composite content in a translate that moves its natural center
// onto the viewBox center. Used where the silhouette is drawn at full
// size and just needs to be re-centered.
function centerTranslate(center) {
  const dx = 50 - center.cx;
  const dy = 50 - center.cy;
  return `<g transform="translate(${dx} ${dy})">`;
}

// Wraps composite content in a scale-about-center then translate that
// both resizes it and centers it on the viewBox center.
function centerScaleTranslate(center, scale) {
  return `<g transform="translate(50 50) scale(${scale}) translate(${-center.cx} ${-center.cy})">`;
}

// --- composer -------------------------------------------------------------

// Returns the banner silhouette SVG markup for the given unit.
// Signature matches unitIconSvg in UnitIcon.js (unitTypeDef),
// so callers can swap one for the other freely.
//
// unitTypeDef fields read: hasShield, weaponType, race, bodyVariant,
// championBodyVariant.
export function unitBannerIconSvg(unitTypeDef) {
  const isUndead = isUndeadType(unitTypeDef);
  const isCav = unitTypeDef && isCavalry(unitTypeDef);
  const isWarlord = unitTypeDef && (
    unitTypeDef.bodyVariant === 'goblinWarlord'
    || unitTypeDef.championBodyVariant === 'goblinWarlord'
  );
  const hasShield = !!(unitTypeDef && unitTypeDef.hasShield);

  // --- Warlord: star ----------------------------------------------------
  // No frame even for a shielded warlord — the star IS the identity.
  if (isWarlord) {
    return svgWrapper(goblinWarlordSilhouette());
  }

  // --- Skeleton cavalry: white horse-skull silhouette only --------------
  if (isUndead && isCav) {
    const horse = skeletonHorseFaceLayer();
    if (hasShield) {
      return svgWrapper(
        shieldFrameLayer() +
        centerScaleTranslate(SKELETON_HORSE_CENTER, SKELETON_HORSE_SCALE_WITH_SHIELD) +
        horse +
        `</g>`
      );
    }
    return svgWrapper(
      centerTranslate(SKELETON_HORSE_CENTER) + horse + `</g>`
    );
  }

  // --- Animal units: horse / hound head or chargob silhouette ------------
  const beast = beastKind(unitTypeDef);
  if (beast) {
    const framed = hasShield && beast !== 'chargob';
    return svgWrapper(
      (framed ? shieldFrameLayer() : '') +
      centerScaleTranslate(BEAST_CENTERS[beast], framed ? BEAST_SCALE_WITH_SHIELD : BEAST_SCALE) +
      beastLayer(beast, BEAST_COLORS) +
      `</g>`
    );
  }

  // --- Foot units: weapon silhouette -------------------------------------
  const weapon = weaponLayerFor(unitTypeDef);
  const center = WEAPON_CENTERS[weaponTypeKey(unitTypeDef)] || WEAPON_CENTERS.spear;

  if (hasShield) {
    return svgWrapper(
      shieldFrameLayer() +
      centerScaleTranslate(center, WEAPON_SCALE_WITH_SHIELD) +
      weapon +
      `</g>`
    );
  }
  return svgWrapper(
    centerTranslate(center) + weapon + `</g>`
  );
}