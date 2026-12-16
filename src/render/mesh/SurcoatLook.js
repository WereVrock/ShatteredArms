// ===== src/render/mesh/SurcoatLook.js =====
// Experimental (LOD 1000) look for armoured humans: a loose team-colour surcoat
// worn over the armour, belted at the waist, with a painted white emblem (castle /
// crossed swords, SurcoatEmblem.js) on the chest and an optional long cloth cloak
// (SurcoatCloak.js).
//
// SHAPE
// A full wrap from the shoulders to the hips: bulk above the belt (it blouses
// out), cinched at the belt, hanging loose below it with a few vertical folds.
// NO skirt: the hem stops at the hips, so the legs stay clear. The metal
// gorget and pauldrons stay on show; the breastplate and mail are hidden.
// Light armour wears a shorter, slimmer tunic, medium / heavy the full coat.
//
// MATERIALS
// The coat, the cloak and the castle's gate share the body's team-colour
// material (group.userData.baseMaterial), so they take the team colour and the
// hit-point tint with the torso. Belt and castle use shared template materials.
import * as THREE from 'three';
import { cachedGeometry } from './MeshCache.js';
import { mergeGeometries } from './MeshMerge.js';
import { emblemGeometry } from './SurcoatEmblem.js';
import { surcoatCloak } from './SurcoatCloak.js';
import { GAMBESON, QUILT, gambesonGeometry, gambesonKit } from './ArcherGambeson.js';
import { humanTorsoRadiusAt, templateMaterial } from './HumanLook.js';

const BELT_Y = 0.47;
const CASTLE_WHITE = 0xf2efe4;
const CASTLE_Y = 0.66;

// [y, radius added to the torso]. Bottom to top. Full coat, then the tunic.
const FULL = [
  [0.27, 0.050], [0.34, 0.040], [0.43, 0.027], [BELT_Y, 0.020],
  [0.53, 0.036], [0.64, 0.046], [0.77, 0.042], [0.86, 0.030], [0.89, 0.020]
];
const SHORT = [
  [0.34, 0.034], [0.43, 0.024], [BELT_Y, 0.018],
  [0.55, 0.028], [0.66, 0.034], [0.78, 0.030], [0.86, 0.024], [0.89, 0.016]
];

function coatRadiusAt(profile, y) {
  for (let i = 0; i < profile.length - 1; i++) {
    const [y0, e0] = profile[i];
    const [y1, e1] = profile[i + 1];
    if (y >= y0 && y <= y1) return humanTorsoRadiusAt(y) + e0 + (e1 - e0) * ((y - y0) / (y1 - y0));
  }
  return humanTorsoRadiusAt(y) + profile[profile.length - 1][1];
}

// Lathe of the profile with folds: below the belt a few vertical creases that
// deepen toward the hem, above it a soft ripple.
function coatGeometry(profile) {
  const pts = profile.map(([y, e]) => new THREE.Vector2(humanTorsoRadiusAt(y) + e, y));
  const g = new THREE.LatheGeometry(pts, 18);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-6) continue;
    const a = Math.atan2(x, z);
    const below = y < BELT_Y;
    const amp = below ? 0.012 * Math.min(1, (BELT_Y - y) / 0.2) : 0.004;
    const k = (r + amp * Math.sin((below ? 6 : 4) * a + 0.5)) / r;
    p.setXYZ(i, x * k, y, z * k);
  }
  g.computeVertexNormals();
  return g;
}

function beltGeometry(profile) {
  const r = coatRadiusAt(profile, BELT_Y) + 0.008;
  const ring = new THREE.CylinderGeometry(r, r, 0.05, 16, 1, true);
  ring.translate(0, BELT_Y, 0);
  const buckle = new THREE.BoxGeometry(0.05, 0.05, 0.02);
  buckle.translate(0, BELT_Y, r + 0.004);
  return mergeGeometries([{ geometry: ring }, { geometry: buckle }]);
}

// Coat surface radius at height Y and angle a (matches coatGeometry's ripple).
const surfaceOf = (profile) => profile === GAMBESON
  ? (Y) => coatRadiusAt(profile, Y) + QUILT   // paint rides the quilt puffs
  : (Y, a) => coatRadiusAt(profile, Y) + (Y >= BELT_Y ? 0.004 * Math.sin(4 * a + 0.5) : 0);

const isRed = (teamMat) => teamMat.color.r > teamMat.color.b;
const WHITE = () => templateMaterial(CASTLE_WHITE);

// Armoured men (heavy / medium / light) wear the surcoat, unarmoured ones (the
// archers) a quilted gambeson (ArcherGambeson.js); both carry the same emblem.
function profileFor(tier) {
  if (tier === 'cloth') return { profile: GAMBESON, key: 'gambeson' };
  return tier === 'light' ? { profile: SHORT, key: 'short' } : { profile: FULL, key: 'long' };
}

// Adds the surcoat, belt, painted emblem and (if the look rolled a mantle) the
// cloth cloak. teamMat: group.userData.baseMaterial. seed: picks the cloak phase.
export function addSurcoat(group, look, teamMat, seed = 0) {
  const tier = look.tier;
  const { profile, key } = profileFor(tier);

  const add = (geometry, material) => {
    const m = new THREE.Mesh(geometry, material);
    m.userData.noShadow = true;
    group.add(m);
    return m;
  };

  if (tier === 'cloth') {
    add(cachedGeometry('gambeson.v1.coat', () => gambesonGeometry(coatRadiusAt)), teamMat);
    const kit = () => gambesonKit(coatRadiusAt);
    add(cachedGeometry('gambeson.v1.leather', () => kit().leather), templateMaterial(look.leather));
    add(cachedGeometry('gambeson.v1.metal', () => kit().metal), templateMaterial(look.metal, true));
  } else {
    add(cachedGeometry(`surcoat.v1.${key}.coat`, () => coatGeometry(profile)), teamMat);
    add(cachedGeometry(`surcoat.v1.${key}.belt`, () => beltGeometry(profile)),
      templateMaterial(look.leather));
  }
  if (look.mantle) {
    const cloak = surcoatCloak(teamMat.color.getHex(), seed);
    group.add(cloak);
    group.userData.surcoatCloak = cloak;
  }

  const red = isRed(teamMat);
  const kind = red ? 'swords' : 'castle';
  const surface = surfaceOf(profile);
  group.userData.surcoatProfile = profile;
  group.userData.surcoatKey = key;
  add(cachedGeometry(`surcoat.v2.${key}.${kind}`,
    () => emblemGeometry(kind, 'white', surface, CASTLE_Y)), WHITE());
  if (!red) {
    add(cachedGeometry(`surcoat.v2.${key}.gate`,
      () => emblemGeometry(kind, 'gate', surface, CASTLE_Y)), teamMat);
  }
}

// What the officer kit needs to lie OVER the coat and its painted emblem: a cache
// key and the radius to clear at height y. Null for a body without a surcoat.
export function surcoatFit(group) {
  const profile = group.userData.surcoatProfile;
  if (!profile) return null;
  return {
    key: group.userData.surcoatKey,
    // coat + ripple + emblem relief, so the sash sits outside the emblem
    radius: (y) => coatRadiusAt(profile, y) + (profile === GAMBESON ? QUILT : 0) + 0.012
  };
}

// Lieutenant's emblem, large, painted on the back of a body that wears the
// surcoat (no-op without one). It replaces the cloak, which would hide it.
export function addBackEmblem(group, teamMat) {
  const profile = group.userData.surcoatProfile;
  if (!profile) return;
  const cloak = group.userData.surcoatCloak;
  if (cloak) group.remove(cloak);
  const red = isRed(teamMat);
  const kind = red ? 'swords' : 'castle';
  const surface = surfaceOf(profile);
  const scale = red ? 1.8 : 2.1;
  const k = `surcoat.v2.back.${group.userData.surcoatKey}.${kind}`;
  const add = (geometry, material) => {
    const m = new THREE.Mesh(geometry, material);
    m.userData.noShadow = true;
    group.add(m);
  };
  add(cachedGeometry(k, () => emblemGeometry(kind, 'white', surface, CASTLE_Y, scale, true)), WHITE());
  if (!red) {
    add(cachedGeometry(`${k}.gate`, () => emblemGeometry(kind, 'gate', surface, CASTLE_Y, scale, true)), teamMat);
  }
}
