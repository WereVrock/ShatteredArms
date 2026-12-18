// ===== SoldierMeshFactory.js =====
// Facade over src/render/mesh/. Every model builder lives in its own file
// there; this module re-exports them under the historical
// SoldierMeshFactory.* API so no importer needs to change.
//
// Adding a new model means: add the builder file under mesh/, import it
// here, and add one entry to the object below. This module holds no model
// geometry itself - it is a pure index.
//
// LOD ROUTING
// Every builder call is routed to one of FIVE tiers, chosen by a
// module-local `_currentTier` that callers set with setTier() before
// composing a model (tier 0 is falsy: never test a tier for truthiness):
//   0 Close-up - squarish faceted human / goblin / hobgoblin heads
//                (mesh/BlockyHead.js), mesh/SkeletonBodyT0.js (bone legs too),
//                mesh/SwordBuilderT0.js, horse head + bridle
//                (mesh/HorseHeadT0.js), skeleton horse skull and legs
//                (SkeletonHorseBuilder), faceted trolls (TrollBody), faceted
//                hound / chargob / tuskbeast (mesh/Facet.js). Families without
//                a tier-0 builder fall back to tier 1.
//   1 Detailed - the original *Builder.js files.
//   2 Medium   - mesh/MediumModels.js (humans: mesh/MediumHumanBody.js).
//   3 Simple   - mesh/SimpleModels.js (humans: mesh/LowHumanBodies.js).
//   4 Ultra    - mesh/UltraSimpleModels.js (humans: mesh/LowHumanBodies.js).
// JS is single-threaded and every compose() call is synchronous, so a
// module-level signal is safe. A tier that has no dedicated builder for a
// mesh family falls back to the next more-detailed family that does.
//
// LOOK SEED
// setSeed(id) stores the id of the soldier about to be composed. The human
// and common/elite goblin body entries pass it to their builders, which roll
// the soldier's colours and clothing from it, so a soldier keeps the same look
// when its LOD tier changes. setTier() clears the seed; callers that do not set
// one (icons, thumbnails) get a random look.
import { EXPERIMENTAL_TIER } from './LodConfig.js';
import { createBlobBody } from './mesh/BlobBodyBuilder.js';
import { createMediumHumanBody } from './mesh/MediumHumanBody.js';
import { createSimpleHumanBody, createUltraHumanBody } from './mesh/LowHumanBodies.js';
import { createRaceBody } from './mesh/RaceBodies.js';
import { createGoblinBody } from './mesh/GoblinBodyBuilder.js';
import { createGoblinEliteBody } from './mesh/GoblinEliteBodyBuilder.js';
import { createGoblinSlaveBody } from './mesh/GoblinSlaveBodyBuilder.js';
import { createHobgoblinBody } from './mesh/HobgoblinBodyBuilder.js';
import { createGoblinWarlordBody } from './mesh/GoblinWarlordBuilder.js';
import { createSkeletonBody } from './mesh/SkeletonBodyBuilder.js';
import {
  createShield,
  createGoblinShield,
  createBuckler,
  createHobgoblinShield,
  createWarlordShield,
  createDwarfShield
} from './mesh/ShieldBuilder.js';
import { createSpear, createGoblinSpear } from './mesh/SpearBuilder.js';
import { createShortSpear } from './mesh/ShortSpearBuilder.js';
import { createBow, createGoblinShortbow } from './mesh/BowBuilder.js';
import { createMegabow } from './mesh/MegabowBuilder.js';
import { createCrossbow } from './mesh/CrossbowBuilder.js';
import { createMegabowHarness } from './mesh/MegabowHarnessBuilder.js';
import { createLance } from './mesh/LanceBuilder.js';
import { createSword, createCrudeSword } from './mesh/SwordBuilder.js';
import { createSwordT0, createRectSwordT0 } from './mesh/SwordBuilderT0.js';
import { createSkeletonBodyT0 } from './mesh/SkeletonBodyT0.js';
import { rollSkeletonLook } from './mesh/SkeletonLook.js';
import { createClub, createGiantClub } from './mesh/ClubBuilder.js';
import { createBattleAxe } from './mesh/BattleAxeBuilder.js';
import { createHorseBase } from './mesh/HorseBuilder.js';
import { createSkeletonHorseBase } from './mesh/SkeletonHorseBuilder.js';
import {
  createSimpleHorseBase,
  createUltraSimpleHorseBase,
  createMediumSkeletonHorseBase,
  createSimpleSkeletonHorseBase,
  createUltraSimpleSkeletonHorseBase
} from './mesh/HorseLowModels.js';
import { createBeastMount, createCloseupBeastMount } from './mesh/BeastMountBuilder.js';
import {
  createMediumBeastMount,
  createSimpleBeastMount,
  createUltraSimpleBeastMount
} from './mesh/BeastLodModels.js';
import {
  createCloseupHoundBase,
  createHoundBase,
  createMediumHoundBase,
  createSimpleHoundBase,
  createUltraSimpleHoundBase
} from './mesh/HoundBuilder.js';
import {
  createCloseupChargobBeast,
  createChargobBeast,
  createMediumChargobBeast,
  createSimpleChargobBeast,
  createUltraSimpleChargobBeast
} from './mesh/ChargobBeastBuilder.js';
import { createSwordScythe } from './mesh/SwordScytheBuilder.js';
import { createHorseHead } from './mesh/HorseHeadBuilder.js';
import { createSkull } from './mesh/SkullBuilder.js';
import { createArrowProjectile } from './mesh/ArrowBuilder.js';
import { createWhiteFlag } from './mesh/FlagBuilder.js';
import { createPickProxy } from './mesh/PickProxyBuilder.js';
import { createQuiver } from './mesh/QuiverBuilder.js';
import {
  createSimpleGoblinBody,
  createSimpleHobgoblinBody,
  createSimpleSkeletonBody,
  createSimpleShield,
  createSimpleGoblinShield,
  createSimpleSpear,
  createSimpleGoblinSpear,
  createSimpleBow,
  createSimpleGoblinShortbow,
  createSimpleLance,
  createSimpleSword,
  createSimpleCrudeSword,
  createSimpleHorseHead,
  createSimpleSkull,
  createSimpleArrowProjectile,
  createSimpleQuiver
} from './mesh/SimpleModels.js';
import {
  createMediumGoblinBody,
  createMediumHobgoblinBody,
  createMediumSkeletonBody,
  createMediumShield,
  createMediumGoblinShield,
  createMediumSpear,
  createMediumGoblinSpear,
  createMediumBow,
  createMediumGoblinShortbow,
  createMediumLance,
  createMediumSword,
  createMediumCrudeSword,
  createMediumHorseBase,
  createMediumHorseHead,
  createMediumSkull,
  createMediumArrowProjectile,
  createMediumQuiver
} from './mesh/MediumModels.js';
import {
  createUltraSimpleGoblinBody,
  createUltraSimpleHobgoblinBody,
  createUltraSimpleSkeletonBody,
  createUltraSimpleShield,
  createUltraSimpleSpear,
  createUltraSimpleGoblinSpear,
  createUltraSimpleBow,
  createUltraSimpleGoblinShortbow,
  createUltraSimpleLance,
  createUltraSimpleSword,
  createUltraSimpleCrudeSword,
  createUltraSimpleHorseHead,
  createUltraSimpleSkull,
  createUltraSimpleQuiver
} from './mesh/UltraSimpleModels.js';

// Module-local "current tier" signal. Default 1 (Detailed).
let _currentTier = 1;
// Module-local "look seed" signal (see LOOK SEED above). null = random look.
let _currentSeed = null;

function seedArg() {
  return _currentSeed === null ? undefined : _currentSeed;
}

// Routes one builder call to the tier-appropriate implementation, read at
// INVOCATION time so a single SoldierMeshFactory entry can serve every tier
// across a session.
// t1000 is the Experimental tier's slot (LodTier.EXPERIMENTAL): put the model
// under test there; without one the tier-0 (close-up) builder is used, so LOD 1000
// = the close-up heads, helmets and weapons plus whatever is experimental.
function pick(t1, t2, t3, t4, t0 = t1, t1000 = t0) {
  return (...args) => {
    switch (_currentTier) {
      case 0: return t0(...args);
      case EXPERIMENTAL_TIER: return t1000(...args);
      case 2: return t2(...args);
      case 3: return t3(...args);
      case 4: return t4(...args);
      default: return t1(...args);
    }
  };
}

const _pickBlob = pick(createBlobBody, createMediumHumanBody, createSimpleHumanBody, createUltraHumanBody,
  // Close-up (tier 0) and LOD 1000 share this: blocky head with the team-colour
  // surcoat (mesh/SurcoatLook.js) over the armour.
  (color, helmetType, seed) => createBlobBody(color, helmetType, seed, true, true));
// Tiers 0, 1 and LOD 1000: longer rags that cover the groin (accepted LOD 1000 look).
const _pickGoblin = pick((color, seed) => createGoblinBody(color, seed, false, true),
  createMediumGoblinBody, createSimpleGoblinBody, createUltraSimpleGoblinBody,
  (color, seed) => createGoblinBody(color, seed, true, true));
const _pickHobgoblin = pick(createHobgoblinBody, createMediumHobgoblinBody, createSimpleHobgoblinBody, createUltraSimpleHobgoblinBody,
  (color, seed) => createHobgoblinBody(color, seed, true));
const _pickElite =pick(createGoblinEliteBody, createGoblinEliteBody, createGoblinEliteBody, createGoblinEliteBody);
// Goblin slave: distinct collar/loincloth silhouette only matters close up
// (tiers 0-1). At tiers 2-4 it falls back to the ordinary goblin's own
// simplified bodies (same ones every other goblin already uses there), so
// a battle full of slaves gets the same LOD savings — shared cached
// geometry/material, fewer instancer buckets — instead of staying at full
// detail at every distance. The collar/loincloth vs. waist-wrap
// difference is not legible at those distances anyway.
const _pickGoblinSlave = pick(
  (color, seed) => createGoblinSlaveBody(color, seed, false),
  createMediumGoblinBody, createSimpleGoblinBody, createUltraSimpleGoblinBody,
  (color, seed) => createGoblinSlaveBody(color, seed, true)
);

export const SoldierMeshFactory = {
  // Set the LOD tier used by subsequent builder calls. Also clears the look
  // seed, so a caller that does not call setSeed gets a random look.
  setTier(tier) { _currentTier = tier; _currentSeed = null; },
  // The ladder tier (0-4): the Experimental tier reads as 0 (close-up models)
  // here, so callers that index by tier or compare it stay correct.
  getTier() { return _currentTier === EXPERIMENTAL_TIER ? 0 : _currentTier; },
  // True for the close-up look: tier 0 and LOD 1000 (they build the same models).
  isCloseLook() { return SoldierMeshFactory.getTier() === 0; },
  // Soldier id (or any integer) the next human / goblin body is rolled from.
  setSeed(seed) { _currentSeed = (seed === undefined) ? null : seed; },
  getSeed() { return _currentSeed; },

  createBlobBody: (color, helmetType) => _pickBlob(color, helmetType, seedArg()),
  // Elf / dwarf / orc: the human body reshaped for the race (see RaceBodies.js).
  createRaceBody: (race, color, helmetType, officer) =>
    createRaceBody(race, color, helmetType, seedArg(), SoldierMeshFactory.getTier(), officer),
  createGoblinBody: (color) => _pickGoblin(color, seedArg()),
  // The elite has one builder for every tier; far tiers just skip the small
  // gear (see GoblinEliteBodyBuilder).
  createGoblinEliteBody: (color, officer) => createGoblinEliteBody(color, seedArg(), SoldierMeshFactory.getTier(), officer),
  // Goblin slave: unique silhouette (collar, loincloth-only) at tiers 0-1
  // only (seed picks skin, head, hump and scars; tier 0 has the faceted
  // head). Tiers 2-4 fall back to the ordinary goblin's simplified bodies
  // (see _pickGoblinSlave above) so slaves get the same distance LOD
  // savings as every other goblin.
  createGoblinSlaveBody: (color) => _pickGoblinSlave(color, seedArg()),
  // The seed picks the bones (shade, skull, jaw, ribs, tilt: SkeletonLook.js).
  // Tiers 2-3 keep only the bone shade; tier 4 shares one material.
  createSkeletonBody: (() => {
    const pickSkeleton = pick(createSkeletonBody, createMediumSkeletonBody, createSimpleSkeletonBody,
      createUltraSimpleSkeletonBody, createSkeletonBodyT0);
    return (color, teamColor) => {
      const body = pickSkeleton(color, teamColor, seedArg());
      if (_currentTier === 2 || _currentTier === 3) {
        const bone = rollSkeletonLook(seedArg()).bone;
        const c = body.userData.baseMaterial.color.set(color);
        c.lerp(c.clone().setHex(bone), 0.55);
      }
      return body;
    };
  })(),
  // The seed picks the individual's skin, steel, cloth shade and helmet fitting.
  createHobgoblinBody: (color) => _pickHobgoblin(color, seedArg()),
  // The Goblin Warlord is a unique character: one body for tiers 1-4, and a
  // faceted close-up look at tier 0.
  createGoblinWarlordBody: (color) => createGoblinWarlordBody(color, SoldierMeshFactory.getTier() === 0),
  createShield: pick(createShield, createMediumShield, createSimpleShield, createUltraSimpleShield),
  createBuckler: pick(createBuckler, createBuckler, createSimpleGoblinShield, createUltraSimpleShield),
  createGoblinShield: pick(createGoblinShield, createMediumGoblinShield, createSimpleGoblinShield, createUltraSimpleShield),
  // Hobgoblin and Warlord shields have only the detailed-tier builder.
  createHobgoblinShield: pick(createHobgoblinShield, createHobgoblinShield, createHobgoblinShield, createHobgoblinShield),
  createWarlordShield: pick(createWarlordShield, createWarlordShield, createWarlordShield, createWarlordShield),
  // Only the detailed-tier builder exists; same shield at every LOD.
  createDwarfShield: pick(createDwarfShield, createDwarfShield, createDwarfShield, createDwarfShield),
  createSpear: pick(createSpear, createMediumSpear, createSimpleSpear, createUltraSimpleSpear),
  // Short spear. Single-tier for now (same pattern as createClub).
  createShortSpear: pick(createShortSpear, createShortSpear, createShortSpear, createShortSpear),
  // Dothraki-style sword scythe (arakht). Only the detailed builder exists.
  createSwordScythe: pick(createSwordScythe, createSwordScythe, createSwordScythe, createSwordScythe),
  createGoblinSpear: pick(createGoblinSpear, createMediumGoblinSpear, createSimpleGoblinSpear, createUltraSimpleGoblinSpear),
  createBow: pick(createBow, createMediumBow, createSimpleBow, createUltraSimpleBow),
  createGoblinShortbow: pick(createGoblinShortbow, createMediumGoblinShortbow, createSimpleGoblinShortbow, createUltraSimpleGoblinShortbow),
  // Handheld crossbow (dwarf Thunderer). Already low-poly: one builder.
  createCrossbow: pick(createCrossbow, createCrossbow, createCrossbow, createCrossbow),
  // Crew-served megabow (triple-prod arbalest). Only the detailed builder.
  createMegabow: pick(createMegabow, createMegabow, createMegabow, createMegabow),
  // Carrier's vest / rods / head hinge for the megabow. Single tier.
  createMegabowHarness: pick(createMegabowHarness, createMegabowHarness, createMegabowHarness, createMegabowHarness),
  createLance: pick(createLance, createMediumLance, createSimpleLance, createUltraSimpleLance),
  createSword: pick(createSword, createMediumSword, createSimpleSword, createUltraSimpleSword, createSwordT0),
  // Tier 0 only: rectangular-bladed sword; other tiers fall back to the normal ones.
  createRectSword: (small = false) => SoldierMeshFactory.getTier() === 0
    ? createRectSwordT0(small ? 0.55 : 1)
    : (small ? SoldierMeshFactory.createCrudeSword() : SoldierMeshFactory.createSword()),
  // Club: single-tier weapon, one merged mesh, already minimal.
  createClub: pick(createClub, createClub, createClub, createClub),
  createGiantClub: pick(createGiantClub, createGiantClub, createGiantClub, createGiantClub),
  createBattleAxe: pick(createBattleAxe, createBattleAxe, createBattleAxe, createBattleAxe),
  createCrudeSword: pick(createCrudeSword, createMediumCrudeSword, createSimpleCrudeSword, createUltraSimpleCrudeSword),
  // The seed picks the individual's coat, markings and mane (see HorseBuilder).
  createHorseBase: (() => {
    const pickHorse = pick(createHorseBase, createMediumHorseBase, createSimpleHorseBase, createUltraSimpleHorseBase,
      (seed) => createHorseBase(seed, true));
    return () => pickHorse(seedArg());
  })(),
  // The seed picks bone shade (every tier), a missing rib, tail and head pose
  // (tiers 0-1).
  createSkeletonHorseBase: (() => {
    const pickSkelHorse = pick((seed) => createSkeletonHorseBase(false, seed), createMediumSkeletonHorseBase,
      createSimpleSkeletonHorseBase, createUltraSimpleSkeletonHorseBase, (seed) => createSkeletonHorseBase(true, seed));
    return () => pickSkelHorse(seedArg());
  })(),
  // Temporary placeholder. Only the detailed-tier builder exists.
  // The seed picks the individual's skin and features (see BeastMountBuilder).
  createBeastMount: (() => {
    const pickBeast = pick(createBeastMount, createMediumBeastMount, createSimpleBeastMount, createUltraSimpleBeastMount,
      createCloseupBeastMount);
    return () => pickBeast(seedArg());
  })(),
  // Goblin war hound. Takes the team colour for its collar, armour and paint.
  // The seed picks the individual's coat, marks and eye colour (see HoundBuilder).
  createHoundBase: (() => {
    const pickHound = pick(createHoundBase, createMediumHoundBase, createSimpleHoundBase, createUltraSimpleHoundBase,
      createCloseupHoundBase);
    return (color) => pickHound(seedArg(), color);
  })(),
  // Chargob beast (riderless). Takes the team colour for its girth bands.
  createChargobBeast: (() => {
    const pickBeast = pick(createChargobBeast, createMediumChargobBeast, createSimpleChargobBeast, createUltraSimpleChargobBeast,
      createCloseupChargobBeast);
    // The seed picks the individual's look (see ChargobBeastBuilder).
    return (color) => pickBeast(color, seedArg());
  })(),
  createHorseHead: pick(createHorseHead, createMediumHorseHead, createSimpleHorseHead, createUltraSimpleHorseHead),
  createSkull: pick(createSkull, createMediumSkull, createSimpleSkull, createUltraSimpleSkull),
  // Arrow: no ultra variant. Tier 4 falls through to simple.
  createArrowProjectile: pick(createArrowProjectile, createMediumArrowProjectile, createSimpleArrowProjectile, createSimpleArrowProjectile),
  createQuiver: pick(createQuiver, createMediumQuiver, createSimpleQuiver, createUltraSimpleQuiver),
  // Flag and pick proxy are not routed.
  createWhiteFlag,
  createPickProxy
};