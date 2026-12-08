// ===== src/render/mesh/OfficerInsignia.js =====
// Officer kit (see config/OfficerConfig). It is real armour, not a badge: each
// officer gets his own helmet, breastplate, pauldrons and (captain) gorget and
// cloak over the unit's body.
//   Captain:    polished steel with gold trim, a big gold fan crest that trails
//               down the back of the neck, a purple cloak, a gold gorget.
//   Lieutenant: plain steel, a low silver ridge crest, an ivory sash.
// Goblins (common and elite) look exactly like a normal soldier of their unit
// except for: a skull-pole rank marker (OfficerSkullPole.js — strapped to the
// back if the unit carries a shield, held in the free hand otherwise), and,
// for a captain only, a metal body plate. No helmet, crest, gorget, cloak or
// sash. A shielded goblin officer's shield also carries a varied emblem
// (ShieldBuilder.js createGoblinShield) instead of a plain disc.
// Both fight with a sword whatever the unit carries (officerDefOf), so the
// weapon never hides the rank. Colours avoid the team reds and blues.
//
// Each kit is ONE merged mesh with vertex colours on one shared material, built
// once per (rank, body variant) and cached.
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeColoredGeometries, paint, partMatrix } from './MeshMerge.js';
import { addSash } from './OfficerSash.js';
import { addSkullPole } from './OfficerSkullPole.js';

const STEEL = 0xa4a6b2;
const STEEL_DARK = 0x7c7e8a;
const GOLD = 0xd8b030;
const SILVER = 0xdfe3e8;
const CLOAK = 0x5a2a6e;
const CREST_LIGHT = 0xf0cf50;

// Body-space fit per body variant. Chest points are [radius, y] BEFORE the
// chest tilt; tilt rotates the upper body about the waist like the body does.
const FITS = {
  human: {
    k: 1.0, headY: 1.02, headZ: 0.0, domeR: 0.205,
    chest: [[0.19, 0.47], [0.20, 0.58], [0.196, 0.72], [0.178, 0.84], [0.13, 0.89]],
    shoulderX: 0.20, shoulderY: 0.85, pauldronR: 0.09, collarY: 0.905, collarR: 0.125,
    tilt: 0, waistY: 0.46, backZ: -0.205, frontZ: 0.20
  },
  // Elite goblins already wear their own pauldrons and collar: the officer only
  // adds a pole and a cloak or sash on top (addon), so the two kits never fight
  // over the same space.
  elite: {
    addon: true, skullPole: true,
    k: 0.66, headY: 0.72, headZ: 0.125, domeR: 0.185,
    // Slimmer than the goblin plate: the sash lies on the elite's own shirt.
    chest: [[0.114, 0.40], [0.112, 0.46], [0.105, 0.52], [0.096, 0.59], [0.09, 0.62]],
    shoulderX: 0.145, shoulderY: 0.60, pauldronR: 0.06, collarY: 0.66, collarR: 0.09,
    tilt: 0.40, waistY: 0.40, backZ: -0.15, frontZ: 0.14
  },
  goblin: {
    skullPole: true,
    k: 0.66, headY: 0.72, headZ: 0.125, domeR: 0.185,
    chest: [[0.135, 0.40], [0.145, 0.50], [0.135, 0.60], [0.105, 0.66]],
    shoulderX: 0.145, shoulderY: 0.60, pauldronR: 0.06, collarY: 0.66, collarR: 0.09,
    tilt: 0.40, waistY: 0.40, backZ: -0.15, frontZ: 0.14
  },
  hobgoblin: {
    k: 0.92, headY: 1.008, headZ: 0.077, domeR: 0.21,
    chest: [[0.165, 0.57], [0.172, 0.65], [0.162, 0.76], [0.142, 0.866], [0.11, 0.91]],
    shoulderX: 0.155, shoulderY: 0.86, pauldronR: 0.092, collarY: 0.915, collarR: 0.105,
    tilt: 0.16, waistY: 0.56, backZ: -0.19, frontZ: 0.19
  }
};

// Elves, dwarves and orcs: the human fit stretched to their trunk and head
// (see RaceBodies.RACE_LOOKS). depth flattens the chest parts front to back.
function raceFit(torso, head, depth = 1) {
  const h = FITS.human;
  return {
    ...h,
    domeR: h.domeR * head,
    chest: h.chest.map(([r, y]) => [r * torso, y]),
    shoulderX: h.shoulderX * torso,
    collarR: h.collarR * torso,
    backZ: h.backZ * torso * depth,
    frontZ: h.frontZ * torso * depth,
    depth
  };
}
FITS.elf = raceFit(0.74, 0.9);
FITS.dwarf = raceFit(1.55, 1.16, 0.83);
// Orc officers stay half-naked like their men: crest, cloak or sash, no plate.
FITS.orc = {
  ...raceFit(1, 1.06),
  chest: [[0.17, 0.47], [0.205, 0.60], [0.268, 0.74], [0.28, 0.83], [0.2, 0.92]],
  shoulderX: 0.31, shoulderY: 0.86, backZ: -0.23, frontZ: 0.21, depth: 0.82,
  bare: true
};

// The dwarf officer's plate, for the beard that has to lie on it (DwarfBeard.js).
export const DWARF_OFFICER_CHEST = { profile: FITS.dwarf.chest, depth: FITS.dwarf.depth };

function fitFor(bodyVariant) {
  if (bodyVariant === 'elf' || bodyVariant === 'dwarf' || bodyVariant === 'orc') return FITS[bodyVariant];
  if (bodyVariant === 'hobgoblin') return FITS.hobgoblin;
  if (bodyVariant === 'goblinElite') return FITS.elite;
  if (bodyVariant === 'goblin' || bodyVariant === 'goblinSlave') return FITS.goblin;
  return FITS.human;
}

function buildKit(rank, f, heldInHand) {
  const captain = rank === 'captain';
  const entries = [];
  const tiltM = new THREE.Matrix4()
    .makeTranslation(0, f.waistY, 0)
    .multiply(new THREE.Matrix4().makeRotationX(f.tilt))
    .multiply(new THREE.Matrix4().makeScale(1, 1, f.depth || 1))
    .multiply(new THREE.Matrix4().makeTranslation(0, -f.waistY, 0));
  // add(geometry, colour, [x,y,z,rx,ry,rz], onChest). Chest parts follow the tilt.
  const add = (geo, hex, p = [0, 0, 0, 0, 0, 0], onChest = false) => {
    const m = partMatrix(...p);
    entries.push({ geometry: paint(geo, hex), matrix: onChest ? tiltM.clone().multiply(m) : m });
  };

  if (f.skullPole) {
    addSkullPole(add, captain, heldInHand);
    // Goblin and goblin-elite commanders otherwise look exactly like a
    // normal soldier: no helmet crest, gorget, cloak or sash. The only
    // other mark of rank is a captain's own metal body armour.
    if (captain) addPlate(add, f, captain);
    return mergeColoredGeometries(entries);
  }
  addHelm(add, f, captain);

  // ---- breastplate and shoulders (not for an addon kit) -------------------
  if (!f.addon && !f.bare) addPlate(add, f, captain);

  if (captain) {
    // Gold gorget (a body with its own collar keeps it) and a purple cloak.
    if (!f.addon && !f.bare) {
      add(new THREE.TorusGeometry(f.collarR, 0.026 * f.k + 0.008, 6, 14), GOLD,
        [0, f.collarY, 0, Math.PI / 2, 0, 0], true);
    }
    addCloak(add, f);
    for (const side of [-1, 1]) {   // gold clasps where the cloak is pinned at the shoulders
      add(new THREE.SphereGeometry(0.022 * f.k + 0.008, 8, 6), GOLD,
        [side * (f.shoulderX + 0.02), f.shoulderY + 0.02, 0], true);
    }
  } else {
    addSash(add, f);   // ivory, right shoulder to left hip, over the plate
  }

  return mergeColoredGeometries(entries);
}

// Helmet and crest, for every officer without a skull pole.
function addHelm(add, f, captain) {
  const domeR = f.domeR * (captain ? 1.04 : 1.0);
  const theta = Math.PI * 0.42;
  const domeY = f.headY - 0.02;
  const rimY = domeY + domeR * Math.cos(theta);
  const rimR = domeR * Math.sin(theta);
  const topY = domeY + domeR;
  add(new THREE.SphereGeometry(domeR, 12, 8, 0, Math.PI * 2, 0, theta),
    captain ? STEEL : STEEL_DARK, [0, domeY, f.headZ]);
  add(new THREE.CylinderGeometry(rimR * 1.02, rimR * 1.02, 0.034 * f.k + 0.01, 12, 1, true),
    captain ? GOLD : STEEL, [0, rimY - 0.005, f.headZ]);
  for (const side of [-1, 1]) {   // cheek guards
    add(new THREE.BoxGeometry(0.03 * f.k + 0.01, 0.10 * f.k, 0.10 * f.k),
      captain ? STEEL : STEEL_DARK, [side * rimR * 0.97, rimY - 0.05 * f.k, f.headZ + 0.035 * f.k]);
  }

  if (captain) {
    // Big gold fan crest from brow to nape, then a plume down the back of the neck.
    const steps = 9;
    const len = 0.44 * f.k;
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      const h = (0.07 + 0.30 * Math.pow(Math.sin(Math.PI * (0.08 + 0.84 * t)), 0.8)) * f.k;
      add(new THREE.BoxGeometry(0.05 * f.k + 0.01, h, len / steps * 1.15),
        i % 2 ? GOLD : CREST_LIGHT,
        [0, topY + h / 2 - 0.02 * f.k, f.headZ + len / 2 - t * len, -0.18 + 0.36 * t * 0]);
    }
    add(new THREE.BoxGeometry(0.07 * f.k, 0.04 * f.k, len * 0.8), STEEL, [0, topY - 0.005, f.headZ]);
    for (let i = 0; i < 4; i++) {
      add(new THREE.BoxGeometry(0.05 * f.k, 0.09 * f.k, 0.045 * f.k),
        i % 2 ? GOLD : CREST_LIGHT,
        [0, topY - (0.06 + i * 0.085) * f.k, f.headZ - len / 2 - 0.03 * f.k - i * 0.012 * f.k]);
    }
  } else {
    // Low silver ridge.
    const steps = 5;
    const len = 0.26 * f.k;
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      const h = (0.04 + 0.05 * Math.sin(Math.PI * t)) * f.k;
      add(new THREE.BoxGeometry(0.035 * f.k + 0.008, h, len / steps * 1.1),
        SILVER, [0, topY + h / 2 - 0.015 * f.k, f.headZ + len / 2 - t * len]);
    }
  }
}

// A draped cape: a curved sheet pinned at the shoulders, wrapped round the back,
// flaring toward a wavy gold hem and rippled in folds (alternating shades).
// Built in the chest frame as strips so every fold has its own shade.
function cloakPoint(f, u, v) {
  const L = 0.72 * f.k;
  const R0 = f.shoulderX + 0.035;
  const fold = Math.sin(u * Math.PI * 4 + v * 1.5);
  const R = R0 + 0.07 * f.k * v + 0.014 * f.k * fold * Math.min(1, v * 2);
  const theta = u * (1.45 - 0.35 * v);
  const hem = 0.018 * f.k * Math.sin(u * Math.PI * 4 + 1.2) * v * v;
  return [R * Math.sin(theta), f.shoulderY + 0.03 - v * L + hem, -R * Math.cos(theta) - 0.02 * f.k * v];
}

function cloakStrip(f, u0, u1, v0, v1, cols, rows) {
  const pos = [];
  const idx = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      pos.push(...cloakPoint(f, u0 + (u1 - u0) * i / cols, v0 + (v1 - v0) * j / rows));
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function addCloak(add, f) {
  const folds = 10;
  for (let i = 0; i < folds; i++) {
    const u0 = -1 + 2 * i / folds, u1 = -1 + 2 * (i + 1) / folds;
    add(cloakStrip(f, u0, u1, 0, 0.94, 2, 6), i % 2 ? CLOAK : 0x44205a, [0, 0, 0, 0, 0, 0], true);
    add(cloakStrip(f, u0, u1, 0.94, 1, 2, 1), GOLD, [0, 0, 0, 0, 0, 0], true);
  }
}

function addPlate(add, f, captain) {
  const profile = f.chest.map(([r, y]) => new THREE.Vector2(r * (captain ? 1.02 : 1), y));
  add(new THREE.LatheGeometry(profile, 14), captain ? STEEL : STEEL_DARK, [0, 0, 0], true);
  const bottom = f.chest[0];
  // Hem band: gold on a captain, steel on a lieutenant.
  add(new THREE.CylinderGeometry(bottom[0] * 1.03, bottom[0] * 1.03, 0.04 * f.k + 0.01, 14, 1, true),
    captain ? GOLD : STEEL, [0, bottom[1] + 0.012, 0], true);
  if (captain) {
    // Centre ridge down the front.
    const mid = f.chest[Math.floor(f.chest.length / 2)];
    add(new THREE.BoxGeometry(0.035 * f.k + 0.01, 0.26 * f.k, 0.03), GOLD,
      [0, mid[1], mid[0] + 0.005], true);
  }

  // ---- shoulders ---------------------------------------------------------
  const pr = f.pauldronR * (captain ? 1.18 : 0.92);
  for (const side of [-1, 1]) {
    add(new THREE.SphereGeometry(pr, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.62),
      captain ? STEEL : STEEL_DARK,
      [side * f.shoulderX, f.shoulderY + 0.01, 0, 0, 0, side * -0.55], true);
    if (captain) {
      add(new THREE.ConeGeometry(0.02 * f.k + 0.008, 0.06 * f.k, 6), GOLD,
        [side * (f.shoulderX + 0.045), f.shoulderY + pr * 0.85, 0, 0, 0, side * -0.55], true);
      add(new THREE.TorusGeometry(pr * 0.98, 0.012 * f.k + 0.004, 5, 14), GOLD,
        [side * (f.shoulderX + 0.03), f.shoulderY - pr * 0.18, 0, Math.PI / 2, 0, side * -0.55], true);
    }
  }
}

// Insignia group in body space for `rank` ('captain' | 'lieutenant').
// `hasShield` only matters for a goblin/goblin-elite kit (f.skullPole): with
// a shield the off-hand is busy, so the trophy pole stays strapped to the
// back as before; without one it moves into the free hand.
export function createOfficerInsignia(rank, bodyVariant, hasShield = false) {
  const f = fitFor(bodyVariant);
  const variantKey = Object.keys(FITS).find(k => FITS[k] === f);
  const heldInHand = !!f.skullPole && !hasShield;
  const geo = cachedGeometry(`officer.kit.${rank}.${variantKey}.${heldInHand}`, () => buildKit(rank, f, heldInHand));
  const material = cachedMaterial('officer.kitMat', () =>
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const group = new THREE.Group();
  group.name = `insignia.${rank}`;
  group.add(new THREE.Mesh(geo, material));
  return group;
}

// An officer fights with a sword. Derived defs are memoised so every officer
// of a type shares one object. Only what the model and animation read changes.
const _officerDefs = new WeakMap();
export function officerDefOf(typeDef) {
  if (!typeDef || (typeDef.weaponType === 'sword' && !typeDef.clubWeapon && !typeDef.weaponModel && !typeDef.rangedWeaponType)) {
    return typeDef;
  }
  let def = _officerDefs.get(typeDef);
  if (!def) {
    def = { ...typeDef, weaponType: 'sword', clubWeapon: false, weaponModel: undefined, rangedWeaponType: undefined };
    _officerDefs.set(typeDef, def);
  }
  return def;
}
