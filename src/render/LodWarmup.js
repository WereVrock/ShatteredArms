// ===== LodWarmup.js =====
// Enumerates the distinct soldier "looks" in a battle and generates jobs to
// build each one's model at every LOD tier ahead of time, so a mass clash
// never has to build (and GPU-compile) dozens of never-before-seen models
// in the same frame. See BattleRenderer.warmupLod for how the jobs are run
// (eagerly during loading, spread across idle time, or both).
//
// A "variant" is everything SoldierModelComposer.compose() needs besides the
// tier and the per-soldier seed: unit type, team (-> colour), body variant,
// crew role and officer rank. Two soldiers sharing all of those produce
// geometry/material from the exact same cache keys (see mesh/MeshCache.js,
// which is keyed by small discrete axes like hump/scar variant and team
// colour, not per-soldier), so warming one representative per variant warms
// every soldier that shares it.
import { SoldierMeshFactory } from './SoldierMeshFactory.js';
import { SoldierModelComposer } from './SoldierModelComposer.js';
import { LodTier } from './LodConfig.js';

// Extra synthetic seeds tried per variant, beyond the real soldiers' own
// seeds, to also hit hash-bucketed sub-variants (hump, scars, ...) that the
// battle's actual soldiers happen not to roll. Derived deterministically
// from the variant's own seeds rather than Math.random(), so warming never
// touches shared RNG state.
const EXTRA_SEEDS_PER_VARIANT = 2;
const SEED_STRIDE = 104729; // a largish prime, just to spread derived seeds out

// Only the two close tiers are warmed. These are the ones a mass clash
// switches hundreds of soldiers into at once (see the lodWarmup comment in
// SettingsStore.js) — the farther tiers are what soldiers already start a
// battle at based on deployment camera distance, so they get built
// naturally, gradually, well before any clash. Warming them too would only
// add buckets/materials nothing in this battle may ever use.
const WARM_TIERS = [LodTier.CLOSEUP, LodTier.DETAILED];

// Builds the distinct-variant list from every soldier in the battle.
export function collectVariants(soldiers) {
  const byKey = new Map();
  for (const s of soldiers) {
    const officerRank = s.officer ? s.officer.rank : null;
    const key = [s.unitTypeDef.id, s.teamId, s.bodyVariant || '', s.crewRole || '', officerRank || '']
      .join('|');
    let v = byKey.get(key);
    if (!v) {
      v = {
        unitTypeDef: s.unitTypeDef,
        teamId: s.teamId,
        bodyVariant: s.bodyVariant,
        crewRole: s.crewRole,
        officerRank,
        seeds: []
      };
      byKey.set(key, v);
    }
    if (v.seeds.length < 1) v.seeds.push(s.id);
  }
  return [...byKey.values()];
}

// Generator yielding one { variant, tier, seed } job at a time, covering
// every variant at the close tiers with a handful of seeds each. Consumers
// drive it at their own pace (see BattleRenderer.warmupLod) — nothing here
// blocks.
export function* warmupJobs(variants) {
  for (const variant of variants) {
    const seeds = variant.seeds.slice();
    const base = seeds[0] ?? 1;
    for (let i = 0; i < EXTRA_SEEDS_PER_VARIANT; i++) {
      seeds.push(base * 7 + (i + 1) * SEED_STRIDE);
    }
    for (const tier of WARM_TIERS) {
      for (const seed of seeds) yield { variant, tier, seed };
    }
  }
}

// Runs one job: builds the model and discards everything but its root
// group. The real payoff is SoldierModelComposer/SoldierMeshFactory's own
// geometry/material caches retaining what got built — see mesh/MeshCache.js.
export function buildJobModel(job) {
  SoldierMeshFactory.setTier(job.tier);
  SoldierMeshFactory.setSeed(job.seed);
  const { unitTypeDef, teamId, bodyVariant, crewRole, officerRank } = job.variant;
  // compose() returns { group, rider, body, shield, weapon, weaponArm,
  // horseBase } — only the root group is needed to warm the instancer/GPU.
  return SoldierModelComposer.compose(unitTypeDef, teamId, bodyVariant, crewRole, officerRank).group;
}
