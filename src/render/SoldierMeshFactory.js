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
//                (SkeletonHorseBuilder). Families without a tier-0 builder
//                fall back to tier 1.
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
import { createBlobBody } from './mesh/BlobBodyBuilder.js';
import { createMediumHumanBody } from './mesh/MediumHumanBody.js';
import { createSimpleHumanBody, createUltraHumanBody } from './mesh/LowHumanBodies.js';
import { createGoblinBody } from './mesh/GoblinBodyBuilder.js';
import { createGoblinEliteBody } from './mesh/GoblinEliteBodyBuilder.js';
import { createGoblinSlaveBody } from './mesh/GoblinSlaveBodyBuilder.js';
import { createHobgoblinBody } from './mesh/HobgoblinBodyBuilder.js';
import { createGoblinWarlordBody } from './mesh/GoblinWarlordBuilder.js';
import { createSkeletonBody } from './mesh/SkeletonBodyBuilder.js';
import {
  createShield,
  createGoblinShield,
  createHobgoblinShield,
  createWarlordShield
} from './mesh/ShieldBuilder.js';
import { createSpear, createGoblinSpear } from './mesh/SpearBuilder.js';
import { createShortSpear } from './mesh/ShortSpearBuilder.js';
import { createBow, createGoblinShortbow } from './mesh/BowBuilder.js';
import { createMegabow } from './mesh/MegabowBuilder.js';
import { createMegabowHarness } from './mesh/MegabowHarnessBuilder.js';
import { createLance } from './mesh/LanceBuilder.js';
import { createSword, createCrudeSword } from './mesh/SwordBuilder.js';
import { createSwordT0 } from './mesh/SwordBuilderT0.js';
import { createSkeletonBodyT0 } from './mesh/SkeletonBodyT0.js';
import { createClub } from './mesh/ClubBuilder.js';
import { createHorseBase } from './mesh/HorseBuilder.js';
import { createSkeletonHorseBase } from './mesh/SkeletonHorseBuilder.js';
import { createBeastMount } from './mesh/BeastMountBuilder.js';
import {
  createMediumBeastMount,
  createSimpleBeastMount,
  createUltraSimpleBeastMount
} from './mesh/BeastLodModels.js';
import {
  createHoundBase,
  createMediumHoundBase,
  createSimpleHoundBase,
  createUltraSimpleHoundBase
} from './mesh/HoundBuilder.js';
import {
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
  createSimpleHorseBase,
  createSimpleSkeletonHorseBase,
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
  createMediumSkeletonHorseBase,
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
  createUltraSimpleHorseBase,
  createUltraSimpleSkeletonHorseBase,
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
function pick(t1, t2, t3, t4, t0 = t1) {
  return (...args) => {
    switch (_currentTier) {
      case 0: return t0(...args);
      case 2: return t2(...args);
      case 3: return t3(...args);
      case 4: return t4(...args);
      default: return t1(...args);
    }
  };
}

const _pickBlob = pick(createBlobBody, createMediumHumanBody, createSimpleHumanBody, createUltraHumanBody,
  (color, helmetType, seed) => createBlobBody(color, helmetType, seed, true));
const _pickGoblin = pick(createGoblinBody, createMediumGoblinBody, createSimpleGoblinBody, createUltraSimpleGoblinBody,
  (color, seed) => createGoblinBody(color, seed, true));
const _pickHobgoblin = pick(createHobgoblinBody, createMediumHobgoblinBody, createSimpleHobgoblinBody, createUltraSimpleHobgoblinBody,
  (color, seed) => createHobgoblinBody(color, seed, true));
const _pickElite =pick(createGoblinEliteBody, createGoblinEliteBody, createGoblinEliteBody, createGoblinEliteBody);

export const SoldierMeshFactory = {
  // Set the LOD tier used by subsequent builder calls. Also clears the look
  // seed, so a caller that does not call setSeed gets a random look.
  setTier(tier) { _currentTier = tier; _currentSeed = null; },
  getTier() { return _currentTier; },
  // Soldier id (or any integer) the next human / goblin body is rolled from.
  setSeed(seed) { _currentSeed = (seed === undefined) ? null : seed; },

  createBlobBody: (color, helmetType) => _pickBlob(color, helmetType, seedArg()),
  createGoblinBody: (color) => _pickGoblin(color, seedArg()),
  // The elite has one builder for every tier; far tiers just skip the small
  // gear (see GoblinEliteBodyBuilder).
  createGoblinEliteBody: (color) => createGoblinEliteBody(color, seedArg(), _currentTier),
  // Goblin slave: unique silhouette (collar, loincloth-only) with no
  // simplified variants. Falls through to detailed at every tier.
  createGoblinSlaveBody: pick(createGoblinSlaveBody, createGoblinSlaveBody, createGoblinSlaveBody, createGoblinSlaveBody),
  createSkeletonBody: pick(createSkeletonBody, createMediumSkeletonBody, createSimpleSkeletonBody, createUltraSimpleSkeletonBody, createSkeletonBodyT0),
  // The seed picks the individual's skin, steel, cloth shade and helmet fitting.
  createHobgoblinBody: (color) => _pickHobgoblin(color, seedArg()),
  // The Goblin Warlord is a unique character; the detailed-tier armored body
  // is the only representation.
  createGoblinWarlordBody: pick(createGoblinWarlordBody, createGoblinWarlordBody, createGoblinWarlordBody, createGoblinWarlordBody),
  createShield: pick(createShield, createMediumShield, createSimpleShield, createUltraSimpleShield),
  createGoblinShield: pick(createGoblinShield, createMediumGoblinShield, createSimpleGoblinShield, createUltraSimpleShield),
  // Hobgoblin and Warlord shields have only the detailed-tier builder.
  createHobgoblinShield: pick(createHobgoblinShield, createHobgoblinShield, createHobgoblinShield, createHobgoblinShield),
  createWarlordShield: pick(createWarlordShield, createWarlordShield, createWarlordShield, createWarlordShield),
  createSpear: pick(createSpear, createMediumSpear, createSimpleSpear, createUltraSimpleSpear),
  // Short spear. Single-tier for now (same pattern as createClub).
  createShortSpear: pick(createShortSpear, createShortSpear, createShortSpear, createShortSpear),
  // Dothraki-style sword scythe (arakht). Only the detailed builder exists.
  createSwordScythe: pick(createSwordScythe, createSwordScythe, createSwordScythe, createSwordScythe),
  createGoblinSpear: pick(createGoblinSpear, createMediumGoblinSpear, createSimpleGoblinSpear, createUltraSimpleGoblinSpear),
  createBow: pick(createBow, createMediumBow, createSimpleBow, createUltraSimpleBow),
  createGoblinShortbow: pick(createGoblinShortbow, createMediumGoblinShortbow, createSimpleGoblinShortbow, createUltraSimpleGoblinShortbow),
  // Crew-served megabow (triple-prod arbalest). Only the detailed builder.
  createMegabow: pick(createMegabow, createMegabow, createMegabow, createMegabow),
  // Carrier's vest / rods / head hinge for the megabow. Single tier.
  createMegabowHarness: pick(createMegabowHarness, createMegabowHarness, createMegabowHarness, createMegabowHarness),
  createLance: pick(createLance, createMediumLance, createSimpleLance, createUltraSimpleLance),
  createSword: pick(createSword, createMediumSword, createSimpleSword, createUltraSimpleSword, createSwordT0),
  // Club: single-tier weapon, one merged mesh, already minimal.
  createClub: pick(createClub, createClub, createClub, createClub),
  createCrudeSword: pick(createCrudeSword, createMediumCrudeSword, createSimpleCrudeSword, createUltraSimpleCrudeSword),
  // The seed picks the individual's coat, markings and mane (see HorseBuilder).
  createHorseBase: (() => {
    const pickHorse = pick(createHorseBase, createMediumHorseBase, createSimpleHorseBase, createUltraSimpleHorseBase,
      (seed) => createHorseBase(seed, true));
    return () => pickHorse(seedArg());
  })(),
  createSkeletonHorseBase: pick(createSkeletonHorseBase, createMediumSkeletonHorseBase, createSimpleSkeletonHorseBase, createUltraSimpleSkeletonHorseBase,
    () => createSkeletonHorseBase(true)),
  // Temporary placeholder. Only the detailed-tier builder exists.
  // The seed picks the individual's skin and features (see BeastMountBuilder).
  createBeastMount: (() => {
    const pickBeast = pick(createBeastMount, createMediumBeastMount, createSimpleBeastMount, createUltraSimpleBeastMount);
    return () => pickBeast(seedArg());
  })(),
  // Goblin war hound. Takes the team colour for its collar, armour and paint.
  // The seed picks the individual's coat, marks and eye colour (see HoundBuilder).
  createHoundBase: (() => {
    const pickHound = pick(createHoundBase, createMediumHoundBase, createSimpleHoundBase, createUltraSimpleHoundBase);
    return (color) => pickHound(seedArg(), color);
  })(),
  // Chargob beast (riderless). Takes the team colour for its girth bands.
  createChargobBeast: (() => {
    const pickBeast = pick(createChargobBeast, createMediumChargobBeast, createSimpleChargobBeast, createUltraSimpleChargobBeast);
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