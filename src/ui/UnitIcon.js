// ===== UnitIcon.js =====
// Composes an SVG unit icon: a weapon as the main element, with optional
// supporting elements layered around it —
//   shield behind the weapon (if the unit type carries one)
//   (cavalry, hound and chargob units show the animal instead of a weapon)
//   race portrait in the bottom-right corner (undead uses a skull)
//
// SPECIAL CASES
//   - Goblin Warlord (bodyVariant or championBodyVariant ===
//     'goblinWarlord'): the main image is the hooded warlord bust. No
//     weapon, no shield, no horse. The cowl + green face is
//     the character's whole identity at icon scale, and it is drawn to
//     fill most of the viewbox.
//
//   - Skeleton horsemen (undead + cavalry): the icon is the skeleton
//     horse's HEAD AND NECK (skull + vertebrae), with an optional shield
//     behind it. No weapon — the horse skull IS
//     the identity.
//
// Rendered as inline SVG rather than a rasterised 3D capture so the icons
// are crisp at any size, cost nothing at scenario start, and can be tuned
// by editing path data instead of repositioning meshes and re-rendering.
//
// Viewbox is 100x100 for round numbers; all shape coordinates are in that
// space and the SVG element is sized by CSS.

import { raceBadge } from './UnitIconRaces.js';
import { isCavalry } from '../config/UnitClasses.js';
import { isUndeadType } from '../config/RaceConfig.js';
import { beastKind, beastLayer, megabowLayer, BEAST_CENTERS } from './UnitIconBeasts.js';

const VIEWBOX = '0 0 100 100';

// Gold star in the top-left corner of the new commander units (commander* ids).
const COMMANDER_STAR = '<polygon points="16,3 19.5,11.5 28.5,12 21.5,17.8 23.8,26.5 16,21.7 8.2,26.5 10.5,17.8 3.5,12 12.5,11.5" '
  + 'fill="#f2c230" stroke="#5a3d00" stroke-width="1.6" stroke-linejoin="round"/>';
const hasCommanderStar = def => !!def && typeof def.id === 'string' && def.id.startsWith('commander');

// --- shield ----------------------------------------------------------------

// Big round wooden shield with a central boss.
function shieldLayer() {
  return `
    <circle cx="36" cy="52" r="34" fill="#8b5a2b" stroke="#5a3d20" stroke-width="3"/>
    <circle cx="36" cy="52" r="10" fill="#e8d98a" stroke="#a89858" stroke-width="1.5"/>
  `;
}

// --- weapons ---------------------------------------------------------------

function swordLayer() {
  return `
    <polygon points="36,4 41,14 41,58 31,58 31,14" fill="#bbb"/>
    <polygon points="36,7 39,14 39,56 33,56 33,14" fill="#ddd"/>
    <rect x="25" y="58" width="22" height="5" fill="#4a3018"/>
    <rect x="33" y="63" width="6" height="18" fill="#4a3018"/>
    <circle cx="36" cy="84" r="4" fill="#4a3018"/>
  `;
}

// Long spear: a thin pike corner to corner with a narrow head.
function spearLayer() {
  return `
    <g transform="rotate(32 50 50)">
      <rect x="47" y="2" width="6" height="108" fill="#8a6238"/>
      <polygon points="50,-20 56,-2 50,8 44,-2" fill="#c0c0c0"/>
      <rect x="45" y="8" width="10" height="3" fill="#c0c0c0"/>
    </g>
  `;
}

function lanceLayer() {
  return `
    <rect x="35" y="16" width="2" height="76" fill="#5a3d20"/>
    <polygon points="36,2 41,16 36,24 31,16" fill="#c0c0c0"/>
  `;
}

function bowLayer() {
  return `
    <line x1="35" y1="10" x2="35" y2="90" stroke="#ddd" stroke-width="1.5"/>
    <path d="M 35 10 Q 75 50 35 90" fill="none" stroke="#5a3d20" stroke-width="4"/>
    <line x1="30" y1="50" x2="78" y2="50" stroke="#8a5a24" stroke-width="2"/>
    <polygon points="78,46 88,50 78,54" fill="#c0c0c0"/>
    <polygon points="30,50 24,46 24,54" fill="#ddd"/>
  `;
}

// Crude wooden club. Used by the goblin slave, whose sim weaponType is
// still 'sword' (sword combat tables, sword-arm swing animation, sword
// damage numbers) but whose body model carries a club rather than a
// blade. The icon mirrors the model so the card reads as "club" without
// touching the sim classification. Tapered haft widening into a
// weighted bulbous head — see src/render/mesh/ClubBuilder.js for the
// matching 3D mesh.
function clubLayer() {
  return `
    <polygon points="33,90 39,90 41,42 31,42" fill="#5a3d20"/>
    <ellipse cx="36" cy="27" rx="12" ry="14" fill="#3a2414"/>
    <ellipse cx="32" cy="22" rx="4" ry="5" fill="#5a3d20" opacity="0.55"/>
  `;
}

// Short spear: stubby thick shaft under a broad winged leaf blade.
function shortSpearLayer() {
  return `
    <rect x="32" y="56" width="8" height="30" fill="#5a3d20"/>
    <polygon points="36,12 52,38 41,52 31,52 20,38" fill="#c0c0c0"/>
    <rect x="21" y="52" width="30" height="5" rx="2" fill="#c0c0c0"/>
    <circle cx="36" cy="89" r="5" fill="#4a3018"/>
  `;
}

// Crew-served goblin megabow (Megabowman only).
function megabowIconLayer() {
  return megabowLayer({ wood: '#9a7044', metal: '#d4d4d4', cut: '#1a1408' });
}

// Handheld crossbow: wooden stock, steel prod across the front, cocked bolt.
function crossbowLayer() {
  return `
    <rect x="33" y="24" width="6" height="64" rx="2" fill="#7a5230"/>
    <polygon points="31,80 41,80 43,92 29,92" fill="#5a3d20"/>
    <path d="M 6 36 Q 36 10 66 36" fill="none" stroke="#c0c0c0" stroke-width="5" stroke-linecap="round"/>
    <polyline points="6,36 36,46 66,36" fill="none" stroke="#ddd" stroke-width="1.5"/>
    <rect x="35" y="10" width="2" height="38" fill="#8a5a24"/>
    <polygon points="31,10 36,0 41,10" fill="#d4d4d4"/>
    <rect x="30" y="46" width="12" height="5" fill="#6a6a70"/>
  `;
}

// Adult troll's giant club: thick trunk, huge studded head.
function giantClubLayer() {
  return `
    <polygon points="31,92 41,92 49,44 23,44" fill="#5a3d20"/>
    <ellipse cx="36" cy="28" rx="21" ry="25" fill="#3a2414"/>
    <circle cx="25" cy="18" r="4.5" fill="#8a8478"/>
    <circle cx="47" cy="25" r="4.5" fill="#8a8478"/>
    <circle cx="30" cy="39" r="4.5" fill="#8a8478"/>
  `;
}

// Orc Brute's double-bitted battle axe.
function battleAxeLayer() {
  return `
    <rect x="32" y="12" width="8" height="80" fill="#4a3018"/>
    <path d="M 33 22 L 8 12 Q -2 32 8 52 L 33 42 Z" fill="#c0c0c0"/>
    <path d="M 39 22 L 64 12 Q 74 32 64 52 L 39 42 Z" fill="#c0c0c0"/>
    <rect x="30" y="20" width="12" height="24" fill="#6a6a70"/>
  `;
}

// Troll portraits replace both equipment and the small race badge. Drawn from
// the models (mesh/TrollBody.js): grey skin, hunched hump behind a low head, big
// pointed ear, drooping nose, tusks, orange eyes. Younglings: flat wedge head,
// no nose, pin eye, needle teeth, bare saw-back, paler skin.
function trollHeadLayer(typeDef) {
  const young = typeDef.bodyVariant === 'trollYoungling';
  const juvenile = typeDef.bodyVariant === 'trollJuvenile';
  const skin = young ? '#b6ab9c' : juvenile ? '#a19e8f' : '#8a8f82';
  const shade = young ? '#9a9082' : juvenile ? '#868374' : '#6f7a70';
  const line = '#2c3328';
  const hump = young
    ? 'M10 86 Q8 66 20 56 Q30 50 40 56 L44 72 Z'
    : juvenile
      ? 'M6 88 Q2 60 18 46 Q32 36 46 46 L50 74 Z'
      : 'M2 90 Q-2 54 16 36 Q34 22 50 36 L54 72 Z';
  const spikes = young
    ? '<path d="M16 58 L12 48 L21 54 L22 43 L29 52 L33 43 L37 54" fill="#6d6657"/>'
    : juvenile
      ? '<path d="M12 50 L10 38 L19 45 L22 33 L29 42 L35 34 L38 44" fill="#7a7260"/>'
      : '<path d="M8 44 L5 30 L16 38 L18 22 L28 32 L34 20 L40 32" fill="#6e6552"/>';
  const head = young
    ? 'M30 62 Q42 52 60 56 L88 66 Q90 72 84 74 L64 80 Q46 84 34 78 Z'
    : juvenile
      ? 'M32 56 Q44 44 62 48 Q72 51 78 62 L90 72 Q88 78 80 76 L72 82 Q56 90 38 84 Q28 72 32 56 Z'
      : 'M32 52 Q44 40 62 44 Q72 48 76 58 L86 84 Q82 92 74 86 L70 90 Q52 96 38 88 Q26 70 32 52 Z';
  const ear = young
    ? '<path d="M40 62 L30 54 L38 72Z" fill="${shade}" stroke="'+line+'" stroke-width="2" stroke-linejoin="round"/>'
    : '<path d="M42 54 L22 34 L30 66Z" fill="${shade}" stroke="'+line+'" stroke-width="2" stroke-linejoin="round"/>';
  const eye = young
    ? '<circle cx="62" cy="62" r="1.6" fill="#0c0806"/>'
    : '<path d="M52 56 Q62 50 70 56" fill="none" stroke="#4d5547" stroke-width="4" stroke-linecap="round"/><ellipse cx="62" cy="59" rx="3" ry="2.2" fill="#e8741c" stroke="#2a1404" stroke-width="1"/>';
  const mouth = young
    ? '<path d="M64 74 L88 68" stroke="#2a1410" stroke-width="2"/><path d="M68 73 L69 78 L72 72 L74 77 L77 70 L79 75 L82 69" fill="#e6dfc3"/>'
    : '<path d="M60 80 Q72 84 82 78" stroke="#2a1410" stroke-width="2.5" fill="none"/><path d="M66 80 L66 ' + (juvenile ? 66 : 62) + ' L72 80Z M78 79 L80 ' + (juvenile ? 68 : 64) + ' L84 77Z" fill="#e6dfc3" stroke="#615c4c" stroke-width="1"/>';
  const nose = young ? '' : juvenile
    ? '<path d="M76 58 Q86 60 90 70 Q86 70 80 66Z" fill="${shade}" stroke="' + line + '" stroke-width="1.5"/>'
    : '<path d="M72 52 Q88 56 92 80 Q86 82 82 74 Q78 62 70 62Z" fill="${shade}" stroke="' + line + '" stroke-width="2"/><circle cx="88" cy="74" r="1.6" fill="#1a1a14"/>';
  const out = `${spikes}<path d="${hump}" fill="${skin}" stroke="${line}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="${head}" fill="${skin}" stroke="${line}" stroke-width="2.5" stroke-linejoin="round"/>
    ${ear}${nose}${eye}${mouth}`;
  return out.replace(/\$\{shade\}/g, shade);
}

const WEAPON_LAYERS = {
  battleAxe: battleAxeLayer,
  giantClub: giantClubLayer,
  sword: swordLayer,
  spear: spearLayer,
  bow:   bowLayer,
  lance: lanceLayer,
  shortSpear: shortSpearLayer
};

// --- accents ---------------------------------------------------------------

const BEAST_COLORS = {
  horse:   { fill: '#8a5a32', stroke: '#2a1a0e', cut: '#1a1408', trim: '#2f1d10' },
  hound:   { fill: '#8d7a66', stroke: '#2e241a', cut: '#1a1408', trim: '#d8d8d8' },
  chargob: { fill: '#7a6a5c', stroke: '#2e241a', cut: '#1a1408', trim: '#e8dfc4' }
};

// Skeleton-horse HEAD AND NECK, drawn side-on facing right. Replaces the
// whole composite for undead cavalry: no weapon.
// The skull reads the identity; the neck (a tapered bone with vertebra
// segment marks) makes it unambiguously a horse and not just a skull.
//
// Colour matches the skeleton body palette (0xd8d0b8 against a darker
// stroke) so the icon reads as bone against the army-bar card's backing.
function skeletonHorseFaceLayer() {
  return `
    <!-- Neck: bone column at the back, with vertebra segment marks.
         Tops connect flush to the skull's bottom-left corner. -->
    <path d="M 20 55 L 32 55 L 30 92 L 16 92 Z"
          fill="#d8d0b8" stroke="#a89c80" stroke-width="1.2"
          stroke-linejoin="round"/>
    <line x1="20" y1="64" x2="31" y2="64" stroke="#a89c80" stroke-width="1"/>
    <line x1="19" y1="73" x2="30" y2="73" stroke="#a89c80" stroke-width="1"/>
    <line x1="18" y1="82" x2="29" y2="82" stroke="#a89c80" stroke-width="1"/>

    <!-- Skull: side profile facing right. Long tapering muzzle at the
         front, tall narrow cranium at the back — the two features that
         read as "horse" rather than "generic animal skull". -->
    <path d="M 20 30
             Q 22 22 34 21
             L 42 23
             Q 46 24 48 27
             L 88 41
             Q 92 43 88 49
             L 60 53
             L 36 55
             L 20 56
             Z"
          fill="#d8d0b8" stroke="#a89c80" stroke-width="1.3"
          stroke-linejoin="round"/>

    <!-- Eye orbit: LARGE round hole. A horse's eye is huge relative to
         its skull — this is the single strongest identifier. -->
    <ellipse cx="36" cy="35" rx="6" ry="5.5" fill="#1a1408"/>

    <!-- Nasal opening at the muzzle tip -->
    <ellipse cx="82" cy="43" rx="2.5" ry="2" fill="#1a1408"/>

    <!-- Teeth: short vertical stubs descending from the bottom edge of
         the muzzle, from the eye forward to the nose. -->
    <line x1="60" y1="53" x2="60" y2="58" stroke="#8a7c60" stroke-width="1.1"/>
    <line x1="66" y1="51" x2="66" y2="56" stroke="#8a7c60" stroke-width="1.1"/>
    <line x1="72" y1="49" x2="72" y2="54" stroke="#8a7c60" stroke-width="1.1"/>
    <line x1="78" y1="46" x2="78" y2="51" stroke="#8a7c60" stroke-width="1.1"/>
  `;
}

// Goblin Warlord bust, drawn to fill the viewbox. Used as the WHOLE icon
// when the unit's body variant is 'goblinWarlord': no weapon, no shield,
// plus the shared race badge. Black cowl, spiked pauldrons, no crown.
function goblinWarlordFaceLayer() {
  return `
    <!-- Pauldrons with bone spikes and gold rivets -->
    <path d="M 4 98 Q 4 74 24 70 Q 36 70 40 80 L 40 98 Z" fill="#5a5a68" stroke="#15151c" stroke-width="2"/>
    <path d="M 96 98 Q 96 74 76 70 Q 64 70 60 80 L 60 98 Z" fill="#5a5a68" stroke="#15151c" stroke-width="2"/>
    <polygon points="12,76 9,62 20,71" fill="#d8d0b8" stroke="#15151c" stroke-width="1.2"/>
    <polygon points="88,76 91,62 80,71" fill="#d8d0b8" stroke="#15151c" stroke-width="1.2"/>
    <circle cx="17" cy="84" r="2.6" fill="#d4af37"/>
    <circle cx="83" cy="84" r="2.6" fill="#d4af37"/>
    <!-- Hood: peaked black cowl, pale rim so it reads on dark cards -->
    <path d="M 50 12 Q 74 14 83 34 Q 90 52 80 70 L 70 90 L 50 98 L 30 90 L 20 70 Q 10 52 17 34 Q 26 14 50 12 Z" fill="#14141c" stroke="#6a6a82" stroke-width="2.2"/>
    <!-- Face, with the brow in the shadow of the hood -->
    <path d="M 50 31 Q 70 32 73 48 Q 75 62 67 74 Q 59 88 50 90 Q 41 88 33 74 Q 25 62 27 48 Q 30 32 50 31 Z" fill="#6f8c3a" stroke="#050508" stroke-width="2.4"/>
    <path d="M 28 48 Q 31 33 50 32 Q 69 33 72 48 L 50 54 Z" fill="#47602a"/>
    <!-- Angry brows over slit-pupilled yellow eyes -->
    <polygon points="29,43 48,52 47,55.5 30,49" fill="#15170c"/>
    <polygon points="71,43 52,52 53,55.5 70,49" fill="#15170c"/>
    <polygon points="32,50.5 46,56 43,60 35,58" fill="#ffc928" stroke="#15170c" stroke-width="1.4"/>
    <polygon points="68,50.5 54,56 57,60 65,58" fill="#ffc928" stroke="#15170c" stroke-width="1.4"/>
    <ellipse cx="40.5" cy="56.6" rx="1.2" ry="2.8" fill="#15170c"/>
    <ellipse cx="59.5" cy="56.6" rx="1.2" ry="2.8" fill="#15170c"/>
    <!-- Long hooked nose -->
    <path d="M 47.5 54 L 52.5 54 L 57 67 Q 56 72 50 74 Q 44 72 43 67 Z" fill="#87a648" stroke="#34461a" stroke-width="1.4"/>
    <!-- Snarling mouth with teeth and two big tusks -->
    <path d="M 35 73 Q 42 77 50 77 Q 58 77 65 73 Q 61 85 50 85 Q 39 85 35 73 Z" fill="#1c0e0a"/>
    <polygon points="43,76.5 45.5,80 48,77" fill="#e8dfc4"/>
    <polygon points="52,77 54.5,80 57,76.5" fill="#e8dfc4"/>
    <polygon points="37.5,83 37,70 44,81.5" fill="#f2ead0" stroke="#4a3a20" stroke-width="1"/>
    <polygon points="62.5,83 63,70 56,81.5" fill="#f2ead0" stroke="#4a3a20" stroke-width="1"/>  `;
}

// --- composer --------------------------------------------------------------

// Returns a complete SVG markup string for the given unit. Caller sets it
// as innerHTML on a container element — see ArmyBarView._installIcon.
//
// unitTypeDef fields read: hasShield, weaponType, race, bodyVariant,
// championBodyVariant.
export function unitIconSvg(unitTypeDef) {
  const parts = [];
  const isUndead = isUndeadType(unitTypeDef);
  const isTroll = !isUndead && unitTypeDef?.bodyVariant?.startsWith('troll');
  const compose = () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEWBOX}">${parts.join('')}${hasCommanderStar(unitTypeDef) ? COMMANDER_STAR : ''}${isTroll || unitTypeDef?.bodyVariant === 'goblinWarlord' || unitTypeDef?.championBodyVariant === 'goblinWarlord' ? '' : raceBadge(unitTypeDef)}</svg>`;

  if (isTroll) {
    parts.push(trollHeadLayer(unitTypeDef));
    return compose();
  }

  const isCav = unitTypeDef && isCavalry(unitTypeDef);
  const isWarlord = unitTypeDef && (
    unitTypeDef.bodyVariant === 'goblinWarlord'
    || unitTypeDef.championBodyVariant === 'goblinWarlord'
  );

  // --- Goblin Warlord: face only ----------------------------------------
  // The hooded face IS the identity. No weapon or shield —
  // anything else would fight the cowl silhouette at icon scale.
  if (isWarlord) {
    parts.push(goblinWarlordFaceLayer());
    return compose();
  }

  // --- Skeleton horsemen: skeleton horse head+neck (+ optional shield) ---
  // No weapon — the horse skull is the read.
  if (isUndead && isCav) {
    if (unitTypeDef && unitTypeDef.hasShield) parts.push(shieldLayer());
    parts.push(skeletonHorseFaceLayer());
    return compose();
  }

  // --- Animal units: the animal head or silhouette fills the icon ---------
  if (unitTypeDef?.horseHerd) {
    const horse = beastLayer('horse', BEAST_COLORS.horse);
    parts.push(`<g transform="translate(100 0) scale(-1 1)"><g transform="translate(0 12) scale(0.55)">${horse}</g>`
      + `<g transform="translate(43 32) scale(0.55)">${horse}</g></g>`);
    return compose();
  }
  const beast = beastKind(unitTypeDef);
  if (beast) {
    if (unitTypeDef.hasShield && beast !== 'chargob') parts.push(shieldLayer());
    const c = BEAST_CENTERS[beast];
    const scale = beast === 'chargob' ? 1 : 0.9;
    const scaleX = beast === 'chargob' ? -scale : scale;
    parts.push(`<g transform="translate(52 52) scale(${scaleX} ${scale}) translate(${-c.cx} ${-c.cy})">`
      + beastLayer(beast, BEAST_COLORS[beast]) + '</g>');
    return compose();
  }

  // --- Standard composition ----------------------------------------------
  if (unitTypeDef && unitTypeDef.hasShield) parts.push(shieldLayer());

  const weaponType = unitTypeDef ? unitTypeDef.weaponType : null;
  // Goblin slave carries a club in the body model even though the SIM
  // still classifies it as a sword (weaponType 'sword' drives the AI
  // targeting, the sword combat tables, and the sword-arm swing). The
  // icon should show the weapon the soldier actually holds; bodyVariant
  // is the render-side selector already used for that purpose (see
  // WeaponViewFactory routing bodyVariant === 'goblinSlave' to the
  // club mesh), so it is the correct key here too.
  const isSlaveClub = !!unitTypeDef
    && weaponType === 'sword'
    && (unitTypeDef.bodyVariant === 'goblinSlave' || unitTypeDef.clubWeapon === true);
  const weaponBuilder = isSlaveClub
    ? clubLayer
    : ((unitTypeDef && unitTypeDef.id === 'goblinMegabowman')
      ? megabowIconLayer
      : (unitTypeDef && unitTypeDef.rangedWeaponType === 'crossbow')
        ? crossbowLayer
        : (WEAPON_LAYERS[unitTypeDef?.weaponModel || weaponType] || spearLayer));
  if (unitTypeDef?.dualSwords) {
    parts.push(`<g transform="translate(-10 2) rotate(-18 36 50)">${swordLayer()}</g>`);
    parts.push(`<g transform="translate(28 2) rotate(18 36 50)">${swordLayer()}</g>`);
  } else {
    parts.push(weaponBuilder());
  }

  return compose();
}
