// ===== src/render/mesh/RaceBodies.js =====
// Elf, dwarf and orc soldiers.
//
// Elf and dwarf are the human body of each LOD tier, reshaped by a RACE_LOOKS
// record. Orcs (rank and file and the Orc Brute) have their own half-naked body
// in OrcBodyBuilder.js, which owns their look records too.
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
import { createBlobBody } from './BlobBodyBuilder.js';
import { createMediumHumanBody } from './MediumHumanBody.js';
import { createSimpleHumanBody, createUltraHumanBody } from './LowHumanBodies.js';
import { cachedGeometry } from './MeshCache.js';
import { mergeGeometries } from './MeshMerge.js';
import { templateMaterial } from './HumanLook.js';
import { dwarfBeardGeometry } from './DwarfBeard.js';
import { createTrollBody } from './TrollBody.js';
import { createOrcBody, ORC_LOOKS } from './OrcBodyBuilder.js';
import { rollFrom } from './LookRoll.js';
import { HEAD_Y, featureMesh, earEntry, legGeometry, limb } from './RaceBodyParts.js';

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
  orc: ORC_LOOKS.orc,
  orcBrute: ORC_LOOKS.orcBrute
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

function elfEars(helmeted) {
  return mergeGeometries([earEntry(1, 0.17, 0.03, false, helmeted ? -0.015 : 0.0), earEntry(-1, 0.17, 0.03, false, helmeted ? -0.015 : 0.0)]);
}

const FEMALE_ELF = { torso: 0.88, depth: 0.92, hips: 1.1 };

// A long braid down the back of the head (-Z), relative to the head centre.
function elfBraid() {
  return mergeGeometries([
    limb([0, 0.0, -0.1], [0, -0.1, -0.16], 0.035, 0.03),
    limb([0, -0.1, -0.16], [0, -0.26, -0.17], 0.03, 0.012)
  ]);
}

function createReshapedHuman(race, color, helmetType, seed, tier, officer) {
  const look = RACE_LOOKS[race];
  const body = buildHuman(tier, color, helmetType, seed);
  const roll = rollFrom(seed);
  const skinHex = look.skin[roll(look.skin.length)];
  const hairHex = look.hair[roll(look.hair.length)];
  // Rolled LAST (append-only) so existing elf looks keep their skin and hair.
  const female = race === 'elf' && roll(2) === 0;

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
      if (female) body.add(featureMesh(cachedGeometry('race.elf.braid', elfBraid), hairMat || templateMaterial(hairHex)));
    } else {
      const blocky = tier === 0;
      const masked = helmetType === 'bandedHelm';
      const beard = dwarfBeardGeometry(look, blocky, masked, officer);
      body.add(featureMesh(beard, hairMat || templateMaterial(hairHex)));
    }
  }

  // Widths. Child 1 is the head on every tier; hair, beard, eyes and helmet
  // meshes sit at the head centre; helmet groups are the only other groups.
  // A woman is slighter in the chest and wider in the hips.
  const sex = female ? FEMALE_ELF : { torso: 1, depth: 1, hips: 1 };
  const hips = [body.userData.legLeftPivot, body.userData.legRightPivot];
  body.children.forEach((child, i) => {
    if (hips.includes(child)) return;
    const onHead = i === 1 || child.isGroup || Math.abs(child.position.y - HEAD_Y) < 0.01;
    child.scale.x *= onHead ? look.head : look.torso * sex.torso;
    child.scale.z *= onHead ? look.head : look.depth * sex.depth;
  });
  reshapeLegs(body, { ...look, hips: look.hips * sex.hips });
  return body;
}

// race: 'elf' | 'dwarf' | 'orc' | 'orcBrute' | 'troll' | 'trollJuvenile' |
// 'trollYoungling'. seed: soldier id (or undefined for a random look). tier:
// the SoldierMeshFactory LOD tier (0 close-up .. 4 ultra). officer: the officer
// kit brings its own helmet, so none is built here.
export function createRaceBody(race, color, helmetType, seed, tier = 1, officer = false) {
  if (race === 'orc') return createOrcBody(color, seed, tier, officer, 'orc');
  if (race === 'orcBrute') return createOrcBody(color, seed, tier, officer, 'brute');
  if (race.startsWith('troll')) return createTrollBody(color, rollFrom(seed), tier, TROLL_AGE[race]);
  return createReshapedHuman(race, color, officer ? null : helmetType, seed, tier, officer);
}
