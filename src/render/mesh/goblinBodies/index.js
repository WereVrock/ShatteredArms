// ===== src/render/mesh/goblinBodies/index.js =====
// The goblin silhouettes: one file per build, assembled here so callers
// (GoblinBodyBuilder, GoblinLook.rollGoblinBuild) see a single map.
//
// APPEND new builds only. pickGoblinBuild walks GOBLIN_BUILDS in insertion
// order, so reordering this map changes which goblin gets which silhouette.
import { TALL_BUILD } from './tall.js';
import { SQUAT_BUILD } from './squat.js';
import { LEAN_BUILD } from './lean.js';
import { HULK_BUILD } from './hulk.js';
import { HUNCHED_BUILD } from './hunched.js';
import { RUNT_BUILD } from './runt.js';

export const GOBLIN_BUILDS = {
  tall: TALL_BUILD,
  squat: SQUAT_BUILD,
  lean: LEAN_BUILD,
  hulk: HULK_BUILD,
  hunched: HUNCHED_BUILD,
  runt: RUNT_BUILD
};

const BUILD_NAMES = Object.keys(GOBLIN_BUILDS);
const BUILD_WEIGHTS = BUILD_NAMES.map((name) => GOBLIN_BUILDS[name].weight);
const WEIGHT_TOTAL = BUILD_WEIGHTS.reduce((sum, w) => sum + w, 0);

// Slaves keep the pack's silhouettes EXCEPT the two heavy ones: a hulk or a
// squat body reads as well fed, and a slave is not. Short, long, bent and
// wiry all stay, and the stock build stays the commonest here too, so a
// slave gang still looks like a goblin pack.
const SLAVE_BUILD_NAMES = ['tall', 'lean', 'hunched', 'runt'];
const SLAVE_WEIGHTS = SLAVE_BUILD_NAMES.map((name) => GOBLIN_BUILDS[name].weight);
const SLAVE_WEIGHT_TOTAL = SLAVE_WEIGHTS.reduce((sum, w) => sum + w, 0);

// roll: 0..1. Returns a build name; the same roll always lands on the same
// build, so a soldier's silhouette is stable across tiers and reloads.
function pickWeighted(names, weights, total, roll) {
  let acc = roll * total;
  for (let i = 0; i < names.length; i++) {
    acc -= weights[i];
    if (acc < 0) return names[i];
  }
  return names[names.length - 1];
}

export function pickGoblinBuild(roll) {
  return pickWeighted(BUILD_NAMES, BUILD_WEIGHTS, WEIGHT_TOTAL, roll);
}

export function pickGoblinSlaveBuild(roll) {
  return pickWeighted(SLAVE_BUILD_NAMES, SLAVE_WEIGHTS, SLAVE_WEIGHT_TOTAL, roll);
}