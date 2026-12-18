// ===== src/render/mesh/OrcBodyBuilder.js =====
// Half-naked orc bodies. Orcs are armless: weapons float at the hand anchor
// (SoldierModelComposer.SWORD_ARM_ANCHORS), the same scheme as the trolls.
//
// Two builds share the trunk, armour and roll helpers:
//   orc       the rank-and-file hulk: bare chest with one piece of scavenged
//             armour, the head sitting straight on the shoulders.
//   orcBrute  the Orc Brute: noticeably bigger and far wider across the
//             shoulders, a hunched back, the head pushed forward out of the
//             chest and an undershot jaw with oversized tusks. Only the
//             orcBrute unit type (and its officers) wear this build. Armless
//             like every orc: the huge sculpted deltoids carry the silhouette,
//             the weapon floats at the hand anchor.
//
// Chest and belly are built from soft muscle masses (flattened ellipsoids
// sunk into the trunk) rather than flat box plates: the boxes read as armour
// bolted onto the chest at close-up range. Every attached mass is pushed INTO
// the surface it sits on, so the joins are overlap, not seams.
// The team baldric is fitted to the trunk surface (baldricGeometry) instead
// of being a tilted torus, so it lies on the chest and back in both builds.
// Orc headgear is mesh/OrcHelm.js (crude iron caps, orc officer helms).
//
// Body-local space: feet at y = 0, +Z is the face, origin between the feet.
// RACE_LOOKS (RaceBodies.js) scales and reaches the whole rider.
import * as THREE from 'three';
import { addLegs } from './LegBuilder.js';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeGeometries } from './MeshMerge.js';
import { templateMaterial } from './HumanLook.js';
import { rollFrom } from './LookRoll.js';
import { HEAD_Y, ellipsoid, cone, part, limb, earEntry, featureMesh, legGeometry } from './RaceBodyParts.js';
import { createOrcHelm } from './OrcHelm.js';
import { profileRadius } from './OfficerSash.js';
import { createTrunkGeometry, smoothRadius } from './TrunkSculpt.js';
import { orcMuscle, bruteMuscle } from './OrcMuscle.js';
import { orcHairGeometry, HAIR_ROLL_POOL, ORC_HAIR_COLORS } from './OrcHair.js';

// Look records for the orc builds, merged into RACE_LOOKS by RaceBodies.js.
//   scale - uniform size of the whole rider (weapon and insignia follow).
//   head  - x/z stretch of the skull; the brute authors its own head shape.
//   legR / hips - leg thickness and stance width.
//   reach - how much further out than a human the weapon floats.
export const ORC_LOOKS = {
  orc: {
    scale: 1.2, head: 1.12, legR: 0.068, hips: 1.55, reach: 0.12,
    skin: [
      0x6a8a42, 0x5a7a38, 0x7b9648, 0x6b7e58, 0x58703a, 0x84944f,
      0x72883c, 0x62804a, 0x7a8a4a, 0x587a44, 0x6e8e50, 0x80903e,
      0x66783a, 0x74924a
    ],
    hair: [0x14100c, 0x2a1a10, 0x1c1c1c]
  },
  // The brute: heavier and darker than the rank orc, with a champion's huge
  // shoulders and a lower, forward head.
  orcBrute: {
    scale: 1.35, head: 1, legR: 0.082, hips: 1.7, reach: 0.17,
    skin: [
      0x5f7d3e, 0x54713a, 0x6d8a46, 0x5a6c46, 0x4a6432, 0x76864c,
      0x66783a, 0x587844, 0x6a7a42, 0x4f6c40, 0x62824c, 0x70803c,
      0x5a6a38, 0x68864a
    ],
    hair: [0x14100c, 0x241608, 0x1c1c1c]
  }
};

// ---------------------------------------------------------------------------
// shared trunk / outfit pieces
// ---------------------------------------------------------------------------

const ORC_DEPTH = 0.74;                 // chest depth / chest width
const ORC_HELMETS = ['roundCap', 'nasalHelm', 'conicalHelm'];
const ORC_ARMOR = ['helmet', 'pauldron', 'plate'];
// The brute never wears a helmet: his face is the point of the model. His one
// piece of armour is optional, and often nothing at all (bare champion).
const BRUTE_ARMOR = ['bare', 'pauldron', 'plate', 'bare'];
const ORC_IRON = [0x6e6a66, 0x585048, 0x7a6248, 0x4c4c52];
const ORC_LEGS = [0x3a2c1c, 0x4a3a26, 0x2c241a, 0x554530];

// A closed trunk of revolution: narrow waist, huge shoulders.
function trunkGeometry(profile, segments, depth, capY) {
  const points = [new THREE.Vector2(0, profile[0][1])];
  for (const [r, y] of profile) points.push(new THREE.Vector2(r, y));
  points.push(new THREE.Vector2(0, capY));
  const g = new THREE.LatheGeometry(points, segments);
  g.scale(1, 1, depth);
  return g;
}


// [radius, y] of the rank orc's bare trunk: narrow waist, huge shoulders.
const ORC_TRUNK = [
  [0.165, 0.30], [0.172, 0.46], [0.205, 0.60], [0.268, 0.74],
  [0.280, 0.84], [0.225, 0.90], [0.130, 0.96], [0.095, 1.04]
];

function orcTrunk(segments) {
  return trunkGeometry(ORC_TRUNK, segments, ORC_DEPTH, 1.05);
}

// A baldric that follows the trunk instead of a tilted torus. Its centre line
// climbs diagonally round the body; at every angle the radius comes from the
// trunk profile at that height, squashed front-to-back by the body's depth,
// so it lies on the chest and on the back instead of floating off them and
// biting into the body where the profile bulges. `frontLift` adds clearance
// where the band crosses the chest muscles.
function baldricGeometry(profile, depth, midY, climb, width, lift, frontLift, muscle = null, plate = false) {
  if (muscle) return sculptedBaldric(profile, depth, midY, climb, width, lift, muscle, plate);
  const N = 56;
  const THICK = 0.012;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= N; i++) {
    const theta = (i / N) * Math.PI * 2;
    const yc = midY - Math.sin(theta) * climb;
    const bump = frontLift * Math.max(0, Math.cos(theta)) ** 2;
    const rails = [
      [width / 2, lift + bump],
      [-width / 2, lift + bump],
      [width / 2, lift + bump - THICK],
      [-width / 2, lift + bump - THICK]
    ];
    for (const [dy, dr] of rails) {
      const y = yc + dy;
      const r = profileRadius(profile, y) + dr;
      pos.push(r * Math.sin(theta), y, r * Math.cos(theta) * (depth + 0.02));
    }
  }
  for (let i = 0; i < N; i++) {
    const a = i * 4;
    const b = a + 4;
    idx.push(a, a + 1, b, a + 1, b + 1, b);              // outer face
    idx.push(a + 2, b + 2, a + 3, a + 3, b + 2, b + 3);  // inner face
    idx.push(a, b, a + 2, b, b + 2, a + 2);              // top edge
    idx.push(a + 1, a + 3, b + 1, b + 1, a + 3, b + 3);  // bottom edge
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geometry: g };
}

// Subdivide across the width as well as around the body: a straight quad
// between the edges would cut through the brute's rounded deltoid.
function sculptedBaldric(profile, depth, midY, climb, width, lift, muscle, plate) {
  const around = 144, across = 8;
  const positions = [], indices = [];
  for (let i = 0; i <= around; i++) {
    const theta = i / around * Math.PI * 2;
    const centre = midY - Math.sin(theta) * climb;
    for (let j = 0; j <= across; j++) {
      const y = centre + width * (0.5 - j / across);
      // The plate spans +/-0.98 radians. Start lifting just outside its edge
      // so the whole strap crosses above the metal without an abrupt step.
      const frontAngle = Math.abs(Math.atan2(Math.sin(theta), Math.cos(theta)));
      const plateLift = plate ? 0.035 * Math.min(1, Math.max(0, (1.18 - frontAngle) / 0.2)) : 0;
      const r = smoothRadius(profile, y) + muscle(y, theta) + lift + plateLift;
      positions.push(r * Math.sin(theta), y, r * Math.cos(theta) * depth);
    }
  }
  for (let i = 0; i < around; i++) {
    for (let j = 0; j < across; j++) {
      const a = i * (across + 1) + j, b = a + across + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return { geometry };
}

// Breastplate: a sheet laid over the chest that follows the trunk
// (profile + muscle swell + a stand-off) and has a real neckline - higher over
// the shoulders, dipping at the middle - instead of the flat lathe ring that
// read as a bib. The plate reaches round to just past the pecs; the back stays
// open, as orc kit is.
function fittedPlate(profile, depth, muscle, yBottom, yTopCentre, yTopEdge, lift) {
  const COLS = 18;
  const ROWS = 8;
  const THETA = 0.98;
  const pos = [];
  const idx = [];
  for (let r = 0; r <= ROWS; r++) {
    const v = r / ROWS;
    for (let c = 0; c <= COLS; c++) {
      const u = c / COLS;
      const theta = -THETA + u * 2 * THETA;
      const edge = Math.abs(theta) / THETA;
      const yTop = yTopCentre + (yTopEdge - yTopCentre) * edge * edge;
      const y = yBottom + (yTop - yBottom) * v;
      const swell = muscle ? Math.max(0, muscle(y, theta)) : 0;
      const rad = profileRadius(profile, y) + swell + lift;
      pos.push(rad * Math.sin(theta), y, rad * Math.cos(theta) * depth);
    }
  }
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const a = r * (COLS + 1) + c;
      const b = a + 1;
      const d = a + COLS + 1;
      const e = d + 1;
      idx.push(a, b, d, b, e, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Trunk, head and face in one mesh, so the skin tints as one.
function orcSkinGeometry() {
  return cachedGeometry('race.orc.skin', () => {
    const entries = [
      { geometry: createTrunkGeometry(ORC_TRUNK, ORC_DEPTH, 1.05, orcMuscle) },
      { geometry: bruteHeadGeometry(), matrix: new THREE.Matrix4().makeTranslation(0, HEAD_Y - BRUTE.headY, -BRUTE.headZ) }
    ];
    return mergeGeometries(entries);
  });
}

// Team colour: loincloth, chest baldric, arm bands. The body's base material.
function orcTeamGeometry(plate) {
  return cachedGeometry(`race.orc.team.${plate ? 'plate' : 'bare'}`, () => {
    const wrap = new THREE.CylinderGeometry(0.182, 0.192, 0.17, 14, 1, true);
    wrap.scale(1, 1, ORC_DEPTH + 0.04);
    const entries = [
      part(wrap, 0, 0.385, 0),
      part(new THREE.BoxGeometry(0.15, 0.17, 0.025), 0, 0.245, 0.148, -0.08),
      part(new THREE.BoxGeometry(0.18, 0.15, 0.025), 0, 0.255, -0.15, 0.08),
      baldricGeometry(ORC_TRUNK, ORC_DEPTH, 0.70, 0.115, 0.05, 0.025, 0, orcMuscle, plate)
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

function orcFaceDetails(body) {
  const y = 0.018;
  const eyes = cachedGeometry('race.orc.eyes', () => mergeGeometries([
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

function orcPauldron(side) {
  return cachedGeometry(`race.orc.pauldron.${side}`, () => mergeGeometries([
    part(new THREE.SphereGeometry(0.148, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.6),
      side * 0.3, 0.825, 0, 0, 0, -side * 0.55),
    part(cone(0.03, 0.11, 6), side * 0.39, 0.955, 0, 0, 0, -side * 0.55),
    part(new THREE.TorusGeometry(0.14, 0.016, 5, 14),
      side * 0.318, 0.80, 0, Math.PI / 2, side * 0.55, 0)
  ]));
}

function orcBreastplate() {
  return cachedGeometry('race.orc.plate', () =>
    fittedPlate(ORC_TRUNK, ORC_DEPTH, orcMuscle, 0.53, 0.855, 0.9, 0.022));
}

// ---------------------------------------------------------------------------
// orc brute: hunched, top-heavy, head thrust out front
// ---------------------------------------------------------------------------

// Body-local anchors of the brute's head. The skull centre sits a little LOWER
// than the trap line and well FORWARD of the body axis: the chest's front is
// z 0.27 at the shoulders, the face's is z 0.30, and the jaw juts another 0.06
// past that, so the head reads as pushed out of the shoulders rather than
// stacked on top of them.
const BRUTE = { headY: 1.0, headZ: 0.135, depth: 0.78 };

// [radius, y] of the brute trunk. The waist stays narrow while the chest and
// the shoulder girdle swell far past it, and the top narrows sharply into the
// neck so the trap slopes have somewhere to land.
const BRUTE_TRUNK = [
  [0.185, 0.30], [0.192, 0.46], [0.235, 0.60], [0.30, 0.72],
  [0.35, 0.82], [0.315, 0.89], [0.235, 0.95], [0.175, 1.00]
];

function bruteHeadGeometry() {
  return cachedGeometry('race.orcBrute.head', () => {
    const entries = [
      // Skull: smaller than the rank orc's relative to the body.
      part(ellipsoid(0.148, 0.142, 0.16, 14, 10), 0, BRUTE.headY, BRUTE.headZ),
      // Heavy brow: one smooth shelf over both eyes, sunk into the skull.
      part(ellipsoid(0.115, 0.03, 0.04, 14, 9), 0, 1.028, 0.258, -0.16),
      // Flat, wide nose.
      part(ellipsoid(0.048, 0.03, 0.036), 0, 0.965, 0.285),
      // Cheekbone mass, tying the skull to the jaw from the side.
      part(ellipsoid(0.045, 0.038, 0.045), 0.098, 0.95, 0.21),
      part(ellipsoid(0.045, 0.038, 0.045), -0.098, 0.95, 0.21),
      // Undershot jaw: a separate mass in front of the skull, not part of it,
      // so the chin juts clear of the brow line.
      part(ellipsoid(0.125, 0.06, 0.11), 0, 0.915, 0.205),
      part(ellipsoid(0.08, 0.045, 0.055), 0, 0.895, 0.295)
    ];
    for (const side of [-1, 1]) {
      // Bigger, swept-back ears.
      entries.push(part(cone(0.032, 0.12, 6), side * 0.146, 0.995, 0.09,
        -0.15, side * 0.35, -side * 1.1));
    }
    return mergeGeometries(entries);
  });
}

function bruteSkinGeometry() {
  return cachedGeometry('race.orcBrute.skin', () => {
    const entries = [
      // The chest and belly relief is sculpted into the trunk surface
      // (bruteMuscle): one continuous skin, no glued-on muscle lumps.
      { geometry: createTrunkGeometry(BRUTE_TRUNK, BRUTE.depth, 1.02, bruteMuscle) },
      // Thick neck carrying the head out over the chest, sunk into the traps.
      limb([0, 0.84, 0.02], [0, BRUTE.headY - 0.035, BRUTE.headZ - 0.02], 0.135, 0.105, 10),
      { geometry: bruteHeadGeometry() }
    ];
    return mergeGeometries(entries);
  });
}

// Far tier: same silhouette as boxes, the head block pushed forward.
function bruteLowSkinGeometry() {
  return cachedGeometry('race.orcBrute.skin.low', () => {
    const entries = [
      { geometry: trunkGeometry(BRUTE_TRUNK, 8, BRUTE.depth, 1.02) },
      // Skull and jaw read as one forward-leaning mass at this distance.
      part(ellipsoid(0.15, 0.135, 0.16, 8, 6), 0, BRUTE.headY, BRUTE.headZ),
      part(ellipsoid(0.12, 0.07, 0.115), 0, 0.91, 0.185)
    ];
    return mergeGeometries(entries);
  });
}

function bruteTeamGeometry(plate) {
  return cachedGeometry(`race.orcBrute.team.${plate ? 'plate' : 'bare'}`, () => {
    const wrap = new THREE.CylinderGeometry(0.205, 0.225, 0.19, 16, 1, true);
    wrap.scale(1, 1, BRUTE.depth + 0.05);
    const entries = [
      part(wrap, 0, 0.40, 0),
      part(new THREE.BoxGeometry(0.17, 0.19, 0.03), 0, 0.245, 0.175, -0.1),
      part(new THREE.BoxGeometry(0.2, 0.17, 0.03), 0, 0.255, -0.175, 0.1),
      baldricGeometry(BRUTE_TRUNK, BRUTE.depth, 0.70, 0.14, 0.072, 0.035, 0.0, bruteMuscle, plate)
    ];
    return mergeGeometries(entries);
  });
}

function bruteBeltGeometry() {
  return cachedGeometry('race.orcBrute.belt', () => {
    const g = new THREE.CylinderGeometry(0.208, 0.208, 0.065, 16, 1, true);
    g.scale(1, 1, BRUTE.depth + 0.06);
    g.translate(0, 0.47, 0);
    return g;
  });
}

function bruteBuckleGeometry() {
  return cachedGeometry('race.orcBrute.buckle', () =>
    new THREE.BoxGeometry(0.085, 0.055, 0.028).translate(0, 0.47, 0.2));
}

// The dark parts of the face: eyes under the brow, and the mouth slot. The
// eyeballs sit proud of a skull of radii 0.148 / 0.142 / 0.16 around
// (0, BRUTE.headY, BRUTE.headZ).
function bruteFaceDetails(body) {
  const eyes = cachedGeometry('race.orcBrute.eyes', () => mergeGeometries([
    part(ellipsoid(0.019, 0.014, 0.012), 0.06, 1.005, 0.278),
    part(ellipsoid(0.019, 0.014, 0.012), -0.06, 1.005, 0.278),
    // Mouth: a dark slot between the upper teeth and the undershot jaw.
    part(new THREE.BoxGeometry(0.13, 0.012, 0.02), 0, 0.942, 0.318, 0.1)
  ]));
  body.add(featureMesh(eyes, cachedMaterial('race.orc.eye', () =>
    new THREE.MeshLambertMaterial({ color: 0x1c0c04 })), 0));

  const teeth = cachedGeometry('race.orcBrute.teeth', () => {
    const entries = [
      // Two oversized lower tusks sweeping up past the upper lip.
      part(cone(0.027, 0.125, 6), 0.08, 0.99, 0.315, 0.12, 0, -0.16),
      part(cone(0.027, 0.125, 6), -0.08, 0.99, 0.315, 0.12, 0, 0.16)
    ];
    // A row of upper fangs hanging over the lower lip.
    for (const x of [-0.06, -0.024, 0.024, 0.06]) {
      entries.push(part(cone(0.012, 0.045, 5), x, 0.948, 0.32, Math.PI));
    }
    return mergeGeometries(entries);
  });
  body.add(featureMesh(teeth, cachedMaterial('race.orc.ivory', () =>
    new THREE.MeshLambertMaterial({ color: 0xe9e1c4 })), 0));
}

function brutePauldron(side) {
  return cachedGeometry(`race.orcBrute.pauldron.${side}`, () => mergeGeometries([
    // Capping the sculpted deltoid: the dome centre sits out on the shoulder
    // swell, not inside the chest.
    part(new THREE.SphereGeometry(0.175, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6),
      side * 0.39, 0.875, 0, 0, 0, -side * 0.55),
    part(cone(0.036, 0.12, 6), side * 0.495, 1.02, 0, 0, 0, -side * 0.55),
    part(new THREE.TorusGeometry(0.168, 0.019, 5, 16),
      side * 0.41, 0.845, 0, Math.PI / 2, side * 0.55, 0)
  ]));
}

function bruteBreastplate() {
  return cachedGeometry('race.orcBrute.plate', () =>
    fittedPlate(BRUTE_TRUNK, BRUTE.depth, bruteMuscle, 0.55, 0.86, 0.905, 0.022));
}

// ---------------------------------------------------------------------------
// entry points
// ---------------------------------------------------------------------------

// What this orc wears: { piece, helmetType, side, iron, ... }. Officers wear
// the officer kit instead (it brings its own helmet and plate).
function rollOrc(roll, officer, brute) {
  const look = ORC_LOOKS[brute ? 'orcBrute' : 'orc'];
  if (brute) {
    const piece = BRUTE_ARMOR[roll(BRUTE_ARMOR.length)];
    const side = roll(2) ? 1 : -1;
    return {
      skin: look.skin[roll(look.skin.length)],
      hair: look.hair[roll(look.hair.length)],
      hairStyle: roll(2),
      legs: ORC_LEGS[roll(ORC_LEGS.length)],
      iron: ORC_IRON[roll(ORC_IRON.length)],
      piece: officer ? null : piece,
      helmetType: null,
      side,
      officer,
      ...rollHair(roll)
    };
  }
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
    officer,
    ...rollHair(roll)
  };
}

// Appended LAST so every older roll (skin, armour, ...) keeps its value per seed.
// Overrides the old hair / hairStyle: see mesh/OrcHair.js for the styles.
function rollHair(roll) {
  return {
    hairStyle: HAIR_ROLL_POOL[roll(HAIR_ROLL_POOL.length)],
    hair: ORC_HAIR_COLORS[roll(ORC_HAIR_COLORS.length)]
  };
}

// Which orc cap silhouette a rolled helmet type wears (mesh/OrcHelm.js):
// plain riveted cap, nasal guard, spiked cap.
const HELM_STYLE = { roundCap: 0, nasalHelm: 1, conicalHelm: 2 };

function noShadow(mesh) {
  mesh.userData.noShadow = true;
  return mesh;
}

// Gore: the skin mesh holds trunk and head merged, so a head cut needs the two
// as separate geometries (see gore/HeadCut.js). Same entries as the whole skin,
// split where the neck starts, so stays + head draw exactly the original.
const ORC_NECK = { y: 1.0, z: 0, headY: 0.925, headZ: 0, r: 0.1, tilt: 0 };
const BRUTE_NECK = { y: 0.955, z: 0.115, headY: 0.915, headZ: 0.13, r: 0.1, tilt: 0.65 };
const ORC_HEAD_SHIFT = () => new THREE.Matrix4().makeTranslation(0, HEAD_Y - BRUTE.headY, -BRUTE.headZ);

function orcSkinEntries(brute, tier) {
  const low = tier === 3;
  if (brute) {
    if (low) {
      return {
        stays: [{ geometry: trunkGeometry(BRUTE_TRUNK, 8, BRUTE.depth, 1.02) }],
        head: [
          part(ellipsoid(0.15, 0.135, 0.16, 8, 6), 0, BRUTE.headY, BRUTE.headZ),
          part(ellipsoid(0.12, 0.07, 0.115), 0, 0.91, 0.185)
        ]
      };
    }
    return {
      stays: [
        { geometry: createTrunkGeometry(BRUTE_TRUNK, BRUTE.depth, 1.02, bruteMuscle) },
        limb([0, 0.84, 0.02], [0, BRUTE.headY - 0.035, BRUTE.headZ - 0.02], 0.135, 0.105, 10)
      ],
      head: [{ geometry: bruteHeadGeometry() }]
    };
  }
  if (low) {
    return {
      stays: [{ geometry: orcTrunk(8) }],
      head: [
        part(ellipsoid(0.15, 0.135, 0.16, 8, 6), 0, HEAD_Y, 0),
        part(ellipsoid(0.12, 0.07, 0.115), 0, HEAD_Y - 0.09, 0.05)
      ]
    };
  }
  return {
    stays: [{ geometry: createTrunkGeometry(ORC_TRUNK, ORC_DEPTH, 1.05, orcMuscle) }],
    head: [{ geometry: bruteHeadGeometry(), matrix: ORC_HEAD_SHIFT() }]
  };
}

function orcSkinSplit(brute, tier) {
  const key = `race.${brute ? 'orcBrute' : 'orc'}.skin.t${tier === 3 ? 'low' : 'hi'}`;
  return () => ({
    stays: cachedGeometry(`${key}.gore.stays`, () => mergeGeometries(orcSkinEntries(brute, tier).stays)),
    head: cachedGeometry(`${key}.gore.head`, () => mergeGeometries(orcSkinEntries(brute, tier).head))
  });
}

function buildOrcBody(color, seed, tier, officer, brute) {
  const look = ORC_LOOKS[brute ? 'orcBrute' : 'orc'];
  if (tier === 4) {
    return brute ? createUltraBruteBody(color, seed, officer) : createUltraOrcBody(color, seed, officer);
  }
  const orc = rollOrc(rollFrom(seed), officer, brute);
  const body = new THREE.Group();
  const low = tier === 3;

  // Team mesh FIRST: the instancer treats the first mesh as the body origin.
  const teamMat = new THREE.MeshLambertMaterial({ color });
  const plate = orc.piece === 'plate';
  body.add(new THREE.Mesh(brute ? bruteTeamGeometry(plate) : orcTeamGeometry(plate), teamMat));

  const skinMat = new THREE.MeshLambertMaterial({ color: orc.skin });
  let skinGeo;
  if (brute) {
    skinGeo = low ? bruteLowSkinGeometry() : bruteSkinGeometry();
  } else if (low) {
    skinGeo = cachedGeometry('race.orc.skin.low', () => mergeGeometries([
      { geometry: orcTrunk(8) },
      part(ellipsoid(0.15, 0.135, 0.16, 8, 6), 0, HEAD_Y, 0),
      part(ellipsoid(0.12, 0.07, 0.115), 0, HEAD_Y - 0.09, 0.05)
    ]));
  } else {
    skinGeo = orcSkinGeometry();
  }
  const skinMesh = new THREE.Mesh(skinGeo, skinMat);
  skinMesh.userData.goreSplit = orcSkinSplit(brute, tier);
  body.add(skinMesh);
  body.userData.goreNeck = brute ? BRUTE_NECK : ORC_NECK;
  body.add(noShadow(new THREE.Mesh(brute ? bruteBeltGeometry() : orcBeltGeometry(),
    templateMaterial(0x2a1a0e))));

  const legMat = templateMaterial(orc.legs);
  const leg = legGeometry(look.legR, 0.15);
  addLegs(body, legMat, leg, leg);
  body.userData.legLeftPivot.position.x *= look.hips;
  body.userData.legRightPivot.position.x *= look.hips;

  if (brute) {
    if (!low) {
      bruteFaceDetails(body);
      if (!officer && orc.hairStyle > 0) {
        const hairMat = new THREE.MeshLambertMaterial({ color: orc.hair });
        const hair = featureMesh(orcHairGeometry(orc.hairStyle), hairMat, BRUTE.headY);
        hair.position.z = BRUTE.headZ;
        body.add(hair);
        body.userData.hairMaterial = hairMat;
      }
    }
    body.add(noShadow(new THREE.Mesh(bruteBuckleGeometry(), templateMaterial(orc.iron))));
  } else if (!low) {
    const face = new THREE.Group();
    bruteFaceDetails(face);
    face.position.set(0, HEAD_Y - BRUTE.headY, -BRUTE.headZ);
    face.userData.goreHead = true;
    body.add(face);
    // A helmet covers the crown (and the officer kit brings its own), so the
    // mohawk/topknot is only built on a bare-headed soldier.
    if (!officer && !orc.helmetType && orc.hairStyle > 0) {
      const hairMat = new THREE.MeshLambertMaterial({ color: orc.hair });
      body.add(featureMesh(orcHairGeometry(orc.hairStyle), hairMat, HEAD_Y));
      body.userData.hairMaterial = hairMat;
    }
  }

  if (orc.piece === 'pauldron') {
    body.add(new THREE.Mesh(brute ? brutePauldron(orc.side) : orcPauldron(orc.side),
      templateMaterial(orc.iron, true)));
  } else if (orc.piece === 'plate') {
    body.add(noShadow(new THREE.Mesh(brute ? bruteBreastplate() : orcBreastplate(),
      templateMaterial(orc.iron, true))));
  } else if (orc.helmetType) {
    const helm = createOrcHelm(HELM_STYLE[orc.helmetType] || 0, low);
    helm.userData.goreHead = true;
    body.add(helm);
  }

  // Tier 0 is the close-up camera: it gets the same smooth body as tier 1.
  // Flat-faceting an already-smooth body here just made the closest camera
  // distance look worse than the one further out.

  body.userData.baseMaterial = teamMat;
  body.userData.skinMaterial = skinMat;
  body.userData.legMaterial = legMat;
  return body;
}

// Far tier: team loincloth, one skin block (chest and head), legs block.
function createUltraOrcBody(color, seed, officer) {
  const orc = rollOrc(rollFrom(seed), officer, false);
  const body = new THREE.Group();
  const teamMat = cachedMaterial(`ultraOrc.team.${color}`, () =>
    new THREE.MeshLambertMaterial({ color }));
  body.add(new THREE.Mesh(cachedGeometry('ultraOrc.wrap', () => {
    const g = new THREE.BoxGeometry(0.38, 0.22, 0.28);
    g.translate(0, 0.45, 0);
    return g;
  }), teamMat));
  const ultraSkin = new THREE.Mesh(cachedGeometry('ultraOrc.skin', () => mergeGeometries([
    part(new THREE.BoxGeometry(0.56, 0.38, 0.30), 0, 0.74, 0),
    part(new THREE.BoxGeometry(0.30, 0.24, 0.30), 0, HEAD_Y, 0),
    part(new THREE.BoxGeometry(0.24, 0.10, 0.16), 0, HEAD_Y - 0.11, 0.155)
  ])), templateMaterial(orc.skin));
  ultraSkin.userData.goreSplit = () => ({
    stays: cachedGeometry('ultraOrc.skin.stays', () => mergeGeometries([
      part(new THREE.BoxGeometry(0.56, 0.38, 0.30), 0, 0.74, 0)])),
    head: cachedGeometry('ultraOrc.skin.head', () => mergeGeometries([
      part(new THREE.BoxGeometry(0.30, 0.24, 0.30), 0, HEAD_Y, 0),
      part(new THREE.BoxGeometry(0.24, 0.10, 0.16), 0, HEAD_Y - 0.11, 0.155)]))
  });
  body.add(ultraSkin);
  body.userData.goreNeck = { y: 0.93, z: 0, headY: 0.9, headZ: 0, r: 0.09, tilt: 0 };
  body.add(noShadow(new THREE.Mesh(cachedGeometry('ultraOrc.legs', () => {
    const g = new THREE.BoxGeometry(0.36, 0.34, 0.2);
    g.translate(0, 0.17, 0);
    return g;
  }), templateMaterial(orc.legs))));
  body.userData.baseMaterial = teamMat;
  return body;
}

// Far tier of the brute: the box silhouette keeps the two things that make it
// readable from across the battle - the shoulder width and the forward head.
function createUltraBruteBody(color, seed, officer) {
  const orc = rollOrc(rollFrom(seed), officer, true);
  const body = new THREE.Group();
  const teamMat = cachedMaterial(`ultraOrcBrute.team.${color}`, () =>
    new THREE.MeshLambertMaterial({ color }));
  body.add(new THREE.Mesh(cachedGeometry('ultraOrcBrute.wrap', () => {
    const g = new THREE.BoxGeometry(0.46, 0.24, 0.32);
    g.translate(0, 0.44, 0);
    return g;
  }), teamMat));
  const ultraSkin = new THREE.Mesh(cachedGeometry('ultraOrcBrute.skin', () => mergeGeometries([
    part(new THREE.BoxGeometry(0.70, 0.40, 0.36), 0, 0.74, 0),
    part(new THREE.BoxGeometry(0.58, 0.16, 0.34), 0, 0.94, -0.02),   // hunch
    part(new THREE.BoxGeometry(0.30, 0.24, 0.30), 0, 1.01, 0.10),   // head, forward
    part(new THREE.BoxGeometry(0.24, 0.10, 0.16), 0, 0.90, 0.29)    // jaw
  ])), templateMaterial(orc.skin));
  ultraSkin.userData.goreSplit = () => ({
    stays: cachedGeometry('ultraOrcBrute.skin.stays', () => mergeGeometries([
      part(new THREE.BoxGeometry(0.70, 0.40, 0.36), 0, 0.74, 0),
      part(new THREE.BoxGeometry(0.58, 0.16, 0.34), 0, 0.94, -0.02)])),
    head: cachedGeometry('ultraOrcBrute.skin.head', () => mergeGeometries([
      part(new THREE.BoxGeometry(0.30, 0.24, 0.30), 0, 1.01, 0.10),
      part(new THREE.BoxGeometry(0.24, 0.10, 0.16), 0, 0.90, 0.29)]))
  });
  body.add(ultraSkin);
  body.userData.goreNeck = { y: 1.0, z: 0.03, headY: 0.93, headZ: 0.08, r: 0.1, tilt: 0.4 };
  body.add(noShadow(new THREE.Mesh(cachedGeometry('ultraOrcBrute.legs', () => {
    const g = new THREE.BoxGeometry(0.44, 0.32, 0.22);
    g.translate(0, 0.16, 0);
    return g;
  }), templateMaterial(orc.legs))));
  body.userData.baseMaterial = teamMat;
  return body;
}

// build: 'orc' (rank and file) | 'brute' (Orc Brute). seed: soldier id (or
// undefined for a random look). tier: SoldierMeshFactory LOD tier. officer:
// the officer kit brings its own helmet, so the body itself stays bare-headed.
export function createOrcBody(color, seed, tier, officer, build = 'orc') {
  return buildOrcBody(color, seed, tier, officer, build === 'brute');
}
