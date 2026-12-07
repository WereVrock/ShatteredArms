// ===== src/render/mesh/RaceBodies.js =====
// Elf, dwarf and orc soldiers.
//
// Elf and dwarf are the human body of each LOD tier, reshaped by a RACE_LOOKS
// record. Orcs have their own half-naked body (below).
//
//   scale - uniform size of the whole rider (SoldierModelComposer applies it
//           to `rider`, so shield, weapon and officer kit follow).
//   torso - width (x) stretch of everything below the head; depth the same in z.
//   head  - x/z stretch of head, hair, features AND helmet. One number for all
//           of them, so a helmet fits as it does on a human.
//   legR / hips - leg thickness and spacing.
//   reach - how much further out (+) or in (-) than a human the weapon sits.
//
// Same seed => same soldier at every tier. Only the race ids below use this
// file; Soldier.bodyVariant equals the race id (see UnitTypes.customRaceOf).
import * as THREE from 'three';
import { facetModel } from './Facet.js';
import { HelmetFactory } from '../HelmetFactory.js';
import { createBlobBody } from './BlobBodyBuilder.js';
import { createMediumHumanBody } from './MediumHumanBody.js';
import { createSimpleHumanBody, createUltraHumanBody } from './LowHumanBodies.js';
import { createSimpleHelmet } from './SimpleModels.js';
import { addLegs } from './LegBuilder.js';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeGeometries, partMatrix } from './MeshMerge.js';
import { templateMaterial } from './HumanLook.js';
import { HUMAN_BLOCKY_FACE_SCALE_X } from './BlockyHead.js';
import { createTrollBody } from './TrollBody.js';

const HEAD_Y = 1.02;

export const RACE_LOOKS = {
  elf: {
    scale: 1.1, torso: 0.7, depth: 0.72, head: 0.84, legR: 0.023, hips: 0.75, reach: -0.075,
    skin: [0xf6e2c8, 0xefd5b4, 0xf2e6d8, 0xe6cba6, 0xdcc3a0],
    hair: [0xe8d9a0, 0xd8d8d8, 0xc8a050, 0x7a5430, 0x2a2a34, 0xb8c8d8]
  },
  dwarf: {
    scale: 0.69, torso: 1.58, depth: 1.15, head: 1.24, legR: 0.062, hips: 1.6, reach: 0.105,
    skin: [0xe6b08e, 0xdc9f7c, 0xcf906c, 0xe9bd9c, 0xc98064],
    hair: [0x8c3c1a, 0x3a2a1a, 0xa4a4a4, 0xc4702c, 0x181410, 0xd6c27a, 0x5a3a20]
  },
  orc: {
    scale: 1.2, head: 1.12, legR: 0.068, hips: 1.55, reach: 0.12,
    skin: [0x6a8a42, 0x5a7a38, 0x7b9648, 0x6b7e58, 0x58703a, 0x84944f],
    hair: [0x14100c, 0x2a1a10, 0x1c1c1c]
  }
};

// Trolls have their own hunched, armless body (TrollBody.js), one build per
// age. `grip` moves an upright weapon (spear) forward under the shoulder.
const TROLL_LOOK = { reach: 0, grip: { x: 0.03, y: -0.07, z: 0.12 } };
RACE_LOOKS.troll = { ...TROLL_LOOK, scale: 2.3 };
RACE_LOOKS.trollJuvenile = { ...TROLL_LOOK, scale: 1.42 };
RACE_LOOKS.trollYoungling = { ...TROLL_LOOK, scale: 1.18 };

const TROLL_AGE = { troll: 'grown', trollJuvenile: 'juvenile', trollYoungling: 'young' };

export function isRaceBodyVariant(variant) {
  return Object.prototype.hasOwnProperty.call(RACE_LOOKS, variant);
}

// Small deterministic roller: independent picks from one seed.
function rollFrom(seed) {
  let h = ((seed === undefined || seed === null)
    ? Math.floor(Math.random() * 0x7fffffff)
    : seed | 0) >>> 0;
  h = Math.imul(h ^ 0x9e3779b9, 2654435761) >>> 0;
  return (n) => {
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
    return h % n;
  };
}

function ellipsoid(rx, ry, rz, w = 8, h = 6) {
  const g = new THREE.SphereGeometry(1, w, h);
  g.scale(rx, ry, rz);
  return g;
}

function cone(r, h, seg = 5) {
  return new THREE.ConeGeometry(r, h, seg);
}

function part(geometry, x, y, z, rx = 0, ry = 0, rz = 0) {
  return { geometry, matrix: partMatrix(x, y, z, rx, ry, rz) };
}

// A tapered limb from point a to point b.
function limb(a, b, ra, rb, seg = 7) {
  const from = new THREE.Vector3(...a);
  const to = new THREE.Vector3(...b);
  const dir = to.clone().sub(from);
  const geometry = new THREE.CylinderGeometry(rb, ra, dir.length(), seg);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const mid = from.add(to).multiplyScalar(0.5);
  return { geometry, matrix: new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)) };
}

// ---------------------------------------------------------------------------
// head features. Relative to the head centre; +Z is the face.
// ---------------------------------------------------------------------------

// A pointed ear. side = +1 right, -1 left. Under a helmet or hood it sits
// below the rim and lies flatter, so it never cuts through the metal.
function earEntry(side, len, radius, helmeted, y = 0.025) {
  const reach = 0.135 + len * 0.45;
  const tilt = 0.5;
  const base = helmeted ? -0.065 : y;
  return part(cone(radius, len),
    side * reach, base + len * 0.2, -0.015, -0.25, 0, -side * (Math.PI / 2 - tilt));
}

function elfEars(helmeted) {
  return mergeGeometries([earEntry(1, 0.17, 0.03, helmeted), earEntry(-1, 0.17, 0.03, helmeted)]);
}

// Big dwarf beard: full chin beard, moustache, sideburns, two braids.
// masked: under a full-face helm only the part hanging below it exists.
function dwarfBeard(masked) {
  const braid = (x) => part(ellipsoid(0.026, 0.085, 0.026), x, -0.34, 0.14, -0.1);
  if (masked) {
    return mergeGeometries([
      part(ellipsoid(0.115, 0.1, 0.065), 0, -0.275, 0.115, -0.08),
      braid(0.06),
      braid(-0.06)
    ]);
  }
  return mergeGeometries([
    part(ellipsoid(0.125, 0.175, 0.075), 0, -0.15, 0.105, -0.08),
    part(ellipsoid(0.105, 0.032, 0.045), 0, -0.072, 0.15),
    part(ellipsoid(0.04, 0.09, 0.09), 0.125, -0.07, 0.02),
    part(ellipsoid(0.04, 0.09, 0.09), -0.125, -0.07, 0.02),
    braid(0.06),
    braid(-0.06)
  ]);
}

function featureMesh(geometry, material) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = HEAD_Y;
  mesh.userData.noShadow = true;
  return mesh;
}

// ---------------------------------------------------------------------------
// elf and dwarf: reshaped human
// ---------------------------------------------------------------------------

function buildHuman(tier, color, helmetType, seed) {
  switch (tier) {
    case 0: return createBlobBody(color, helmetType, seed, true);
    case 2: return createMediumHumanBody(color, helmetType, seed);
    case 3: return createSimpleHumanBody(color, helmetType, seed);
    case 4: return createUltraHumanBody(color, helmetType, seed);
    default: return createBlobBody(color, helmetType, seed, false);
  }
}

// Swaps the leg meshes' geometry for thicker or thinner ones. The walk poses
// are baked from these, so they follow.
function reshapeLegs(body, look) {
  for (const hip of [body.userData.legLeftPivot, body.userData.legRightPivot]) {
    if (!hip) continue;
    hip.position.x *= look.hips;
    hip.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const height = mesh.geometry.parameters.height;
      mesh.geometry = legGeometry(look.legR, height);
    });
  }
}

function legGeometry(radius, height) {
  return cachedGeometry(`race.leg.${radius}.${height}`, () =>
    new THREE.CylinderGeometry(radius, radius, height, 6));
}

function createReshapedHuman(race, color, helmetType, seed, tier) {
  const look = RACE_LOOKS[race];
  const body = buildHuman(tier, color, helmetType, seed);
  const roll = rollFrom(seed);
  const skinHex = look.skin[roll(look.skin.length)];
  const hairHex = look.hair[roll(look.hair.length)];

  // Skin. Tier 4 has no skin material of its own: swap the head's template.
  let skinMat = body.userData.skinMaterial || null;
  if (skinMat) {
    skinMat.color.setHex(skinHex);
  } else {
    skinMat = templateMaterial(skinHex);
    if (body.children[1]) body.children[1].material = skinMat;
  }
  // Hair (and any beard that shares its material).
  const hairMat = body.userData.hairMaterial || null;
  if (hairMat) hairMat.color.setHex(hairHex);

  // Elves grow no beards; a full-face helm hides a dwarf's short one.
  if (race === 'elf' || helmetType === 'bandedHelm') {
    for (const child of [...body.children]) {
      if (child.userData.facialHair) body.remove(child);
    }
  }

  if (tier <= 2) {
    const helmeted = !!helmetType;
    if (race === 'elf') {
      if (helmetType !== 'bandedHelm') {
        body.add(featureMesh(cachedGeometry(`race.elf.ears.${helmeted}`, () => elfEars(helmeted)), skinMat));
      }
    } else {
      const blocky = tier === 0;
      const masked = helmetType === 'bandedHelm';
      const beard = cachedGeometry(`race.dwarf.beard.${blocky}.${masked}`, () => {
        const g = dwarfBeard(masked);
        g.translate(0, 0, 0.03);          // rests ON the barrel chest
        if (blocky) g.scale(HUMAN_BLOCKY_FACE_SCALE_X, 1, 1);
        return g;
      });
      body.add(featureMesh(beard, hairMat || templateMaterial(hairHex)));
    }
  }

  // Widths. Child 1 is the head on every tier; hair, beard, eyes and helmet
  // meshes sit at the head centre; helmet groups are the only other groups.
  const hips = [body.userData.legLeftPivot, body.userData.legRightPivot];
  body.children.forEach((child, i) => {
    if (hips.includes(child)) return;
    const onHead = i === 1 || child.isGroup || Math.abs(child.position.y - HEAD_Y) < 0.01;
    child.scale.x *= onHead ? look.head : look.torso;
    child.scale.z *= onHead ? look.head : look.depth;
  });
  reshapeLegs(body, look);
  return body;
}

// ---------------------------------------------------------------------------
// orc: half-naked, very broad, one piece of scavenged armour each
// ---------------------------------------------------------------------------

const ORC_DEPTH = 0.74;                 // chest depth / chest width
const ORC_HELMETS = ['roundCap', 'nasalHelm', 'conicalHelm'];
const ORC_ARMOR = ['helmet', 'pauldron', 'plate'];
const ORC_IRON = [0x6e6a66, 0x585048, 0x7a6248, 0x4c4c52];
const ORC_LEGS = [0x3a2c1c, 0x4a3a26, 0x2c241a, 0x554530];

// [radius, y] of the bare trunk: narrow waist, huge shoulders.
const ORC_TRUNK = [
  [0.165, 0.30], [0.172, 0.46], [0.205, 0.60], [0.268, 0.74],
  [0.280, 0.84], [0.225, 0.90], [0.130, 0.96], [0.095, 1.04]
];

function orcTrunk(segments) {
  const points = [new THREE.Vector2(0, ORC_TRUNK[0][1])];
  for (const [r, y] of ORC_TRUNK) points.push(new THREE.Vector2(r, y));
  points.push(new THREE.Vector2(0, 1.05));
  const g = new THREE.LatheGeometry(points, segments);
  g.scale(1, 1, ORC_DEPTH);
  return g;
}

function orcArms(entries, w, h) {
  for (const side of [-1, 1]) {
    const shoulder = [side * 0.285, 0.81, 0];
    const elbow = [side * 0.355, 0.63, -0.02];
    const fist = [side * 0.34, 0.58, 0.10];
    entries.push(part(ellipsoid(0.11, 0.105, 0.11, w, h), ...shoulder));
    entries.push(limb(shoulder, elbow, 0.082, 0.062, w));
    entries.push(limb(elbow, fist, 0.066, 0.045, w));
    entries.push(part(ellipsoid(0.062, 0.062, 0.062, w, h), ...fist));
  }
}

// Trunk, arms, head and face in one mesh, so the skin tints as one.
function orcSkinGeometry(helmetType) {
  const helmeted = !!helmetType;
  const head = RACE_LOOKS.orc.head;
  return cachedGeometry(`race.orc.skin.${helmetType || 'bare'}`, () => {
    const entries = [
      { geometry: orcTrunk(14) },
      part(ellipsoid(0.115, 0.085, 0.055), 0.095, 0.765, 0.158),   // chest
      part(ellipsoid(0.115, 0.085, 0.055), -0.095, 0.765, 0.158),
      part(ellipsoid(0.16 * head, 0.16, 0.16 * head, 12, 9), 0, HEAD_Y, 0),
      part(ellipsoid(0.115, 0.052, 0.095), 0, HEAD_Y - 0.1, 0.085)  // jaw
    ];
    if (!helmeted) entries.push(part(ellipsoid(0.135, 0.032, 0.05), 0, HEAD_Y + 0.05, 0.135));
    if (helmetType !== 'nasalHelm') entries.push(part(ellipsoid(0.04, 0.034, 0.035), 0, HEAD_Y - 0.015, 0.175));
    for (const side of [-1, 1]) {
      const ear = earEntry(side, 0.1, 0.032, helmeted, -0.01);
      ear.matrix.premultiply(new THREE.Matrix4().makeTranslation(side * 0.022, HEAD_Y, 0));
      entries.push(ear);
    }
    orcArms(entries, 7, 6);
    return mergeGeometries(entries);
  });
}

// Team colour: loincloth, chest strap, arm bands. The body's base material.
function orcTeamGeometry() {
  return cachedGeometry('race.orc.team', () => {
    const wrap = new THREE.CylinderGeometry(0.182, 0.192, 0.17, 14, 1, true);
    wrap.scale(1, 1, ORC_DEPTH + 0.04);
    const tilt = 0.55;
    const strap = new THREE.TorusGeometry(0.262, 0.026, 5, 20);
    strap.rotateX(Math.PI / 2);
    strap.scale(1 / Math.cos(tilt), 1, 0.84);
    const entries = [
      part(wrap, 0, 0.385, 0),
      part(new THREE.BoxGeometry(0.15, 0.17, 0.025), 0, 0.245, 0.148, -0.08),
      part(new THREE.BoxGeometry(0.18, 0.15, 0.025), 0, 0.255, -0.15, 0.08),
      part(strap, 0, 0.70, 0, 0, 0, tilt)
    ];
    for (const side of [-1, 1]) {
      entries.push(limb([side * 0.31, 0.74, -0.007], [side * 0.333, 0.68, -0.014], 0.092, 0.084, 9));
    }
    return mergeGeometries(entries);
  });
}

function orcBeltGeometry() {
  return cachedGeometry('race.orc.belt', () => {
    const g = new THREE.CylinderGeometry(0.188, 0.188, 0.055, 14, 1, true);
    g.scale(1, 1, ORC_DEPTH + 0.04);
    g.translate(0, 0.47, 0);
    return g;
  });
}

// Under a helmet the eyes sit lower, or the rim covers them.
function orcFaceDetails(body, helmeted) {
  const y = helmeted ? -0.022 : 0.018;
  const eyes = cachedGeometry(`race.orc.eyes.${helmeted}`, () => mergeGeometries([
    part(ellipsoid(0.019, 0.014, 0.012), 0.06, y, 0.174),
    part(ellipsoid(0.019, 0.014, 0.012), -0.06, y, 0.174)
  ]));
  body.add(featureMesh(eyes, cachedMaterial('race.orc.eye', () =>
    new THREE.MeshLambertMaterial({ color: 0x1c0c04 }))));
  const tusks = cachedGeometry('race.orc.tusks2', () => mergeGeometries([
    part(cone(0.022, 0.09), 0.062, -0.072, 0.178, 0.3, 0, -0.12),
    part(cone(0.022, 0.09), -0.062, -0.072, 0.178, 0.3, 0, 0.12)
  ]));
  body.add(featureMesh(tusks, cachedMaterial('race.orc.ivory', () =>
    new THREE.MeshLambertMaterial({ color: 0xe9e1c4 }))));
}

// style 0 bald, 1 topknot, 2-3 mohawk.
function orcHairGeometry(style) {
  return cachedGeometry(`race.orc.hair.${Math.min(style, 2)}`, () => {
    if (style === 1) {
      return mergeGeometries([
        part(new THREE.CylinderGeometry(0.03, 0.05, 0.07, 7), 0, 0.175, -0.03, -0.2),
        part(ellipsoid(0.055, 0.05, 0.055), 0, 0.23, -0.045),
        part(cone(0.045, 0.16, 6), 0, 0.17, -0.13, -2.1)
      ]);
    }
    const ridge = [];
    for (let i = 0; i < 6; i++) {
      const a = -0.75 + i * 0.38;       // from brow to nape
      ridge.push(part(new THREE.BoxGeometry(0.035, 0.075, 0.062),
        0, Math.cos(a) * 0.172, -Math.sin(a) * 0.185, -a));
    }
    return mergeGeometries(ridge);
  });
}

function orcPauldron(side) {
  return cachedGeometry(`race.orc.pauldron.${side}`, () => mergeGeometries([
    part(new THREE.SphereGeometry(0.14, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.6),
      side * 0.29, 0.815, 0, 0, 0, -side * 0.55),
    part(cone(0.03, 0.11, 6), side * 0.375, 0.945, 0, 0, 0, -side * 0.55),
    part(new THREE.TorusGeometry(0.135, 0.016, 5, 14),
      side * 0.305, 0.79, 0, Math.PI / 2, side * 0.55, 0)
  ]));
}

function orcBreastplate() {
  return cachedGeometry('race.orc.plate', () => {
    const profile = [[0.215, 0.52], [0.232, 0.60], [0.296, 0.74], [0.308, 0.82], [0.255, 0.89]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    const g = new THREE.LatheGeometry(profile, 10, -Math.PI * 0.33, Math.PI * 0.66);
    g.scale(1, 1, ORC_DEPTH + 0.05);
    return g;
  });
}

// What this orc wears: { piece, helmetType, side, iron }. Officers wear the
// officer kit instead (it brings its own helmet and plate).
function rollOrc(roll, officer) {
  const look = RACE_LOOKS.orc;
  const piece = ORC_ARMOR[roll(ORC_ARMOR.length)];
  const helmetType = ORC_HELMETS[roll(ORC_HELMETS.length)];
  const side = roll(2) ? 1 : -1;
  return {
    skin: look.skin[roll(look.skin.length)],
    hair: look.hair[roll(look.hair.length)],
    hairStyle: roll(4),
    legs: ORC_LEGS[roll(ORC_LEGS.length)],
    iron: ORC_IRON[roll(ORC_IRON.length)],
    piece: officer ? null : piece,
    helmetType: !officer && piece === 'helmet' ? helmetType : null,
    side,
    officer
  };
}

function noShadow(mesh) {
  mesh.userData.noShadow = true;
  return mesh;
}

function createOrcBody(color, seed, tier, officer) {
  const look = RACE_LOOKS.orc;
  if (tier === 4) return createUltraOrcBody(color, seed, officer);
  const orc = rollOrc(rollFrom(seed), officer);
  const body = new THREE.Group();
  const low = tier === 3;

  // Team mesh FIRST: the instancer treats the first mesh as the body origin.
  const teamMat = new THREE.MeshLambertMaterial({ color });
  body.add(new THREE.Mesh(orcTeamGeometry(), teamMat));

  const skinMat = new THREE.MeshLambertMaterial({ color: orc.skin });
  const helmetFor = orc.helmetType || (officer ? 'roundCap' : null);
  const skinGeo = low
    ? cachedGeometry('race.orc.skin.low', () => {
      const entries = [
        { geometry: orcTrunk(7) },
        part(ellipsoid(0.18, 0.16, 0.18, 6, 5), 0, HEAD_Y, 0)
      ];
      orcArms(entries, 5, 4);
      return mergeGeometries(entries);
    })
    : orcSkinGeometry(helmetFor);
  body.add(new THREE.Mesh(skinGeo, skinMat));
  body.add(noShadow(new THREE.Mesh(orcBeltGeometry(), templateMaterial(0x2a1a0e))));

  const legMat = templateMaterial(orc.legs);
  const leg = legGeometry(look.legR, 0.15);
  addLegs(body, legMat, leg, leg);
  body.userData.legLeftPivot.position.x *= look.hips;
  body.userData.legRightPivot.position.x *= look.hips;

  if (!low) {
    orcFaceDetails(body, !!helmetFor);
    if (!helmetFor && orc.hairStyle > 0) {
      const hairMat = new THREE.MeshLambertMaterial({ color: orc.hair });
      body.add(featureMesh(orcHairGeometry(orc.hairStyle), hairMat));
      body.userData.hairMaterial = hairMat;
    }
  }

  if (orc.piece === 'pauldron') {
    body.add(new THREE.Mesh(orcPauldron(orc.side), templateMaterial(orc.iron, true)));
  } else if (orc.piece === 'plate') {
    body.add(noShadow(new THREE.Mesh(orcBreastplate(), templateMaterial(orc.iron, true))));
  } else if (orc.helmetType) {
    const helmet = low
      ? createSimpleHelmet(color)
      : HelmetFactory.createForType(orc.helmetType, color);
    helmet.scale.x *= look.head;
    helmet.scale.z *= look.head;
    body.add(helmet);
  }

  // Tier 0: the same orc cut into flat facets (the chiselled close-up style
  // of the trolls and beasts).
  if (tier === 0) facetModel(body);

  body.userData.baseMaterial = teamMat;
  body.userData.skinMaterial = skinMat;
  body.userData.legMaterial = legMat;
  return body;
}

// Far tier: team loincloth, one skin block (chest and head), legs block.
function createUltraOrcBody(color, seed, officer) {
  const orc = rollOrc(rollFrom(seed), officer);
  const body = new THREE.Group();
  const teamMat = cachedMaterial(`ultraOrc.team.${color}`, () =>
    new THREE.MeshLambertMaterial({ color }));
  body.add(new THREE.Mesh(cachedGeometry('ultraOrc.wrap', () => {
    const g = new THREE.BoxGeometry(0.38, 0.22, 0.28);
    g.translate(0, 0.45, 0);
    return g;
  }), teamMat));
  body.add(new THREE.Mesh(cachedGeometry('ultraOrc.skin', () => mergeGeometries([
    part(new THREE.BoxGeometry(0.56, 0.38, 0.30), 0, 0.74, 0),
    part(new THREE.BoxGeometry(0.28, 0.24, 0.26), 0, 1.05, 0)
  ])), templateMaterial(orc.skin)));
  body.add(noShadow(new THREE.Mesh(cachedGeometry('ultraOrc.legs', () => {
    const g = new THREE.BoxGeometry(0.36, 0.34, 0.2);
    g.translate(0, 0.17, 0);
    return g;
  }), templateMaterial(orc.legs))));
  body.userData.baseMaterial = teamMat;
  return body;
}

// race: 'elf' | 'dwarf' | 'orc' | 'troll' | 'trollJuvenile' | 'trollYoungling'. seed: soldier id (or undefined for a random
// look). tier: the SoldierMeshFactory LOD tier (0 close-up .. 4 ultra).
// officer: the officer kit brings its own helmet, so none is built here.
export function createRaceBody(race, color, helmetType, seed, tier = 1, officer = false) {
  if (race === 'orc') return createOrcBody(color, seed, tier, officer);
  if (race.startsWith('troll')) return createTrollBody(color, rollFrom(seed), tier, TROLL_AGE[race]);
  return createReshapedHuman(race, color, officer ? null : helmetType, seed, tier);
}
