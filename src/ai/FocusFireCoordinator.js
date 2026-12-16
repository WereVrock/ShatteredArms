// Team-level archer target assignment. Without this, RangedCombatSystem's
// per-soldier "ranged" targeting (set by TargetingSystem, nearest enemy per
// soldier) means archer damage is smeared across whatever's nearest to each
// individual archer — no concentration, so nothing actually dies to arrow
// fire in a reasonable time.
//
// This does NOT bypass TargetingSystem or RangedCombatSystem — those still
// own actual hit/damage resolution. What this does is set focusTargetUnitId
// on friendly archer UNITS (the same mechanism the player's right-click
// "attack that unit" order uses — see Unit.issueAttackOrder), so every
// archer in that unit chases/fires-at the nearest soldier of the SAME
// chosen enemy unit, per the existing focus-target branch in
// TargetingSystem.update(). Re-picking a team-wide focus target this way
// concentrates fire without adding a second competing targeting system.
import { isCrewUnit, isLiveHerd } from './SpecialUnitTactics.js';
import { AIConfig } from '../config/AIConfig.js';
import { CombatConfig, WeaponMatchup } from '../config/CombatConfig.js';
import { getRangedRange } from '../config/UnitClasses.js';
import { raceHasProperty, raceOfSoldier } from '../config/RaceConfig.js';
import { Property } from '../config/Properties.js';
import { WeightedSelect } from './WeightedSelect.js';
import { unitTypeOf } from './behaviorUtils.js';
import { ArrowLanes } from './ArrowLanes.js';
import { arrowExposure } from './ArrowExposure.js';

export class FocusFireCoordinator {
  // archerUnits: this team's ranged units (not defeated).
  // enemyUnits: living enemy units.
  // postureProfile: optional C3 posture profile (AIConfig.posture.press /
  // .hold). Defaults to .hold's behavior (wounded-only tier 1 preference,
  // matching pre-C3 output) when omitted, so existing callers are unaffected.
  static assign(archerUnits, enemyUnits, objectiveUnit, postureProfile, tierCfg, terrain) {
    if (archerUnits.length === 0 || enemyUnits.length === 0) return;

    // Crew crossbows reach more than twice as far as bows: they pick their
    // own target, or bows would be told to shoot at something out of reach.
    const crews = archerUnits.filter(isCrewUnit);
    if (crews.length > 0 && crews.length < archerUnits.length) {
      this.assign(crews, enemyUnits, objectiveUnit, postureProfile, tierCfg, terrain);
      this.assign(archerUnits.filter(u => !isCrewUnit(u)), enemyUnits, objectiveUnit, postureProfile, tierCfg, terrain);
      return;
    }

    // Experimental (tierCfg.focusFireInReach): reach is judged soldier to
    // soldier. Only enemy units that at least half as many of our archers can
    // reach as the best-reached unit are candidates; with nothing in reach the
    // focus is cleared, so each archer shoots whatever it can hit. Without
    // this, a focus unit just out of reach (centre-to-centre test, or the
    // "nothing reachable, take anything" fallback) kept whole archer units
    // silent in 'marching' while other enemies stood in range.
    if (tierCfg?.focusFireInReach) {
      const counts = this._inReachCounts(archerUnits, enemyUnits);
      let max = 0;
      for (const n of counts.values()) if (n > max) max = n;
      if (max === 0) {
        for (const a of archerUnits) if (!a.isDefeated()) a.aiFocusTargetUnitId = null;
        return;
      }
      enemyUnits = enemyUnits.filter(e => (counts.get(e.id) || 0) >= max * 0.5);
      if (objectiveUnit && !enemyUnits.includes(objectiveUnit)) objectiveUnit = null;
    }

    let target = null;
    // Experimental (officerTargeting): see _pickOfficerTarget; beats the
    // shared objective too, since breaking a whole unit is worth more.
    if (tierCfg?.officerTargeting) {
      let pool = enemyUnits.filter(e => !e.isDefeated() && archerUnits.some(a => !a.isDefeated() && this._reachFraction(a, e) >= 0.5));
      if (terrain) pool = pool.filter(e => this._hasFireLane(archerUnits, e, terrain));
      target = this._pickOfficerTarget(pool, archerUnits);
    }
    if (!target && objectiveUnit && !objectiveUnit.isDefeated()) {
      const ec = objectiveUnit.getCenter();
      // Per-archer range: reachability is "can THIS archer unit reach
      // the target", not "is the target within an arbitrary 25-unit
      // circle." A goblin archer at 12 range cannot volley an objective
      // 20 units away, so it should not force the team onto that target.
      const reachable = archerUnits.some(a => {
        if (a.isDefeated()) return false;
        const aRange = getRangedRange(unitTypeOf(a));
        const ac = a.getCenter();
        const dx = ec.x - ac.x;
        const dz = ec.z - ac.z;
        return dx * dx + dz * dz <= aRange * aRange;
      });
      if (reachable && this._hasFireLane(archerUnits, objectiveUnit, terrain)) {
        target = objectiveUnit;
      }
    }

    const officerPick = !!target && !!tierCfg?.officerTargeting && target !== objectiveUnit;
    if (!target) {
      target = this._pickFocusTarget(archerUnits, enemyUnits, postureProfile, tierCfg, terrain);
    }
    if (!target) return;
    // Experimental (arrowExposure): shields facing the archers stop ~98% of
    // arrows. Switch to the reachable unit whose men are most exposed from
    // where our archers stand, unless the pick is a shatter shot that still
    // gets through.
    if (tierCfg?.arrowExposure) target = this._exposureTarget(archerUnits, enemyUnits, target, officerPick, terrain);

    for (const archerUnit of archerUnits) {
      if (archerUnit.isDefeated()) continue;
      // Set aiFocusTargetUnitId directly, NOT via issueAttackOrder.
      //
      // issueAttackOrder has a movement side effect — it clears the
      // march destination and makes Unit.update drag the formation
      // anchor toward the focus unit's center. That is correct for a
      // player right-click ("march at that unit and fight it") but
      // wrong for AI focus fire, because SkirmisherBehavior is
      // simultaneously issuing move orders to hold the archer at
      // standoff / hug-line positions. The two fought: every focus-fire
      // update pulled archers forward, every skirmisher update pushed
      // them back, and the archers oscillated between the line and the
      // enemy instead of standing anywhere.
      //
      // aiFocusTargetUnitId carries the targeting preference without
      // the movement side effect, so TargetingSystem still concentrates
      // every archer's fire on the same chosen unit while the archer's
      // position stays under SkirmisherBehavior's sole control.
      // Experimental (focusFireInReach): an archer unit that cannot reach
      // the team's focus with at least half its men shoots what it can hit
      // instead of marching toward the focus under fire.
      if (tierCfg?.focusFireInReach && this._reachFraction(archerUnit, target) < 0.5) {
        archerUnit.aiFocusTargetUnitId = null;
        continue;
      }
      if (archerUnit.aiFocusTargetUnitId !== target.id) {
        archerUnit.aiFocusTargetUnitId = target.id;
      }
    }
  }

  static _exposureTarget(archerUnits, enemyUnits, target, officerPick, terrain) {
    const cfg = AIConfig.arrowExposure;
    let x = 0, z = 0, n = 0;
    for (const a of archerUnits) {
      if (a.isDefeated()) continue;
      const c = a.getCenter(); x += c.x; z += c.z; n++;
    }
    if (!n) return target;
    x /= n; z /= n;
    const cur = arrowExposure(target, x, z);
    if (officerPick && cur >= cfg.keepOfficerPick) return target;
    let best = target, bestExp = cur;
    for (const e of enemyUnits) {
      if (e === target || e.isDefeated()) continue;
      if (!archerUnits.some(a => !a.isDefeated() && this._reachFraction(a, e) >= 0.5)) continue;
      if (terrain && !this._hasFireLane(archerUnits, e, terrain)) continue;
      const ex = arrowExposure(e, x, z);
      if (ex > bestExp) { best = e; bestExp = ex; }
    }
    return bestExp >= cur + cfg.switchGain ? best : target;
  }

  // Fraction of this archer unit's living soldiers with a living soldier of
  // `target` inside their range.
  static _reachFraction(archerUnit, target) {
    const archers = archerUnit.getAliveSoldiers();
    if (archers.length === 0) return 0;
    const r = getRangedRange(unitTypeOf(archerUnit));
    const rSq = r * r;
    const foes = target.getAliveSoldiers();
    let n = 0;
    for (const s of archers) {
      for (const e of foes) {
        const dx = e.pos.x - s.pos.x, dz = e.pos.z - s.pos.z;
        if (dx * dx + dz * dz <= rSq) { n++; break; }
      }
    }
    return n / archers.length;
  }

  // enemy unit id -> number of our archer soldiers with at least one living
  // soldier of that unit inside their range.
  static _inReachCounts(archerUnits, enemyUnits) {
    const counts = new Map();
    const foes = enemyUnits.filter(e => !e.isDefeated()).map(e => [e.id, e.getAliveSoldiers()]);
    for (const a of archerUnits) {
      if (a.isDefeated()) continue;
      const r = getRangedRange(unitTypeOf(a));
      const rSq = r * r;
      for (const s of a.getAliveSoldiers()) {
        for (const [id, soldiers] of foes) {
          for (const e of soldiers) {
            const dx = e.pos.x - s.pos.x, dz = e.pos.z - s.pos.z;
            if (dx * dx + dz * dz <= rSq) { counts.set(id, (counts.get(id) || 0) + 1); break; }
          }
        }
      }
    }
    return counts;
  }

  static _pickFocusTarget(archerUnits, enemyUnits, postureProfile, tierCfg, terrain) {
    const alive = enemyUnits.filter(u => !u.isDefeated());
    if (alive.length === 0) return null;

    // Only consider enemy units actually reachable by at least one archer
    // unit's current volley range — otherwise we'd focus-fire something no
    // archer can currently hit, wasting the whole mechanism.
    //
    // Range is read per-archer-unit through getRangedRange, so a mixed
    // formation of long- and short-ranged archers correctly widens the
    // candidate pool to whatever the longest-reaching archer can hit,
    // rather than gating everyone to an arbitrary 25-unit circle.
    const reachable = alive.filter(enemy => {
      const ec = enemy.getCenter();
      return archerUnits.some(a => {
        if (a.isDefeated()) return false;
        const aRange = getRangedRange(unitTypeOf(a));
        const ac = a.getCenter();
        const dx = ec.x - ac.x;
        const dz = ec.z - ac.z;
        return dx * dx + dz * dz <= aRange * aRange;
      });
    });
    let pool = reachable.length > 0 ? reachable : alive;

    // Terrain: of the enemies in range, prefer ones some in-range archer has a
    // clear arrow lane to (no ridge, wall or rock in the way). If none has a
    // lane (or there is no terrain), keep the range-only pool so focus fire
    // never goes silent.
    if (terrain) {
      const open = pool.filter(e => this._hasFireLane(archerUnits, e, terrain));
      if (open.length > 0) pool = open;
    }

    // A unit that heals itself (Property.REGENERATION — trolls) is only
    // worth focusing if our committed archers can actually out-damage its
    // regen; otherwise the volley just ticks its HP back up between shots
    // and the arrows are wasted. Drop such targets from the pool when a
    // non-regenerating alternative exists, so the team either commits
    // enough archer units to a troll to matter or leaves it alone rather
    // than nibbling at it for free. If nothing else is reachable, it stays
    // in the pool — no target is better than a wasted one.
    const worthwhile = pool.filter(e => !this._regenOutpacesFire(archerUnits, e));
    if (worthwhile.length > 0) pool = worthwhile;

    // A chargob herd: shoot the handlers (an archer's focus has no part, so
    // it means the handlers). They stand behind their beasts, which the
    // swords and spears are busy with; once they die the beasts break loose.
    const herds = pool.filter(isLiveHerd);
    if (herds.length > 0) return this._nearestToArcherCentroid(herds, archerUnits);

    // Tier handicap: some tiers prefer the simplest possible target
    // picker — nearest by archer centroid, no wounded/unshielded
    // preference at all. Short-circuits before the wounded-tier logic
    // runs, matching the tier's intent to make obviously-worse but
    // not random choices. Set from AITierConfig.weakened via
    // focusFirePreferNearest.
    if (tierCfg?.focusFirePreferNearest) {
      return this._nearestToArcherCentroid(pool, archerUnits);
    }

    if (tierCfg?.officerTargeting) {
      const t = this._pickOfficerTarget(pool, archerUnits);
      if (t) return t;
    }

    // Tier 1: already-wounded units (below focusFireLowHpFraction avg HP) —
    // finishing wounded units off denies the enemy any chance of that unit
    // recovering fatigue/reforming.
    const wounded = pool.filter(u => this._avgHpFraction(u) <= AIConfig.focusFireLowHpFraction);

    // C3: hold (or no profile supplied) keeps the original strict-tier
    // behavior — wounded targets always win outright when any exist. Press
    // instead throws tier-1 AND tier-2 into one WeightedSelect pool so an
    // aggressive team sometimes opens fire on a fresh unshielded target
    // instead of always finishing the same wounded one, per B4's "retrofit
    // beyond the plan scheduler" requirement.
    const woundedOnly = !postureProfile || postureProfile.focusFireWoundedOnly !== false;

    if (woundedOnly) {
      if (wounded.length > 0) {
        return this._nearestToArcherCentroid(wounded, archerUnits);
      }
      const unshielded = this._unshieldedOf(pool);
      if (unshielded.length > 0) {
        return this._nearestToArcherCentroid(unshielded, archerUnits);
      }
      return this._nearestToArcherCentroid(pool, archerUnits);
    }

    const unshielded = this._unshieldedOf(pool);
    const widenedPool = wounded.length > 0 || unshielded.length > 0
      ? this._dedupeUnits([...wounded, ...unshielded])
      : pool;

    return this._weightedNearestToArcherCentroid(widenedPool, archerUnits, wounded);
  }

  // True when at least one living archer unit is within its own range of the
  // enemy unit AND has a clear arrow lane to it. Null terrain = always true.
  static _hasFireLane(archerUnits, enemy, terrain) {
    if (!terrain) return true;
    const ec = enemy.getCenter();
    for (const a of archerUnits) {
      if (a.isDefeated()) continue;
      const range = getRangedRange(unitTypeOf(a));
      const ac = a.getCenter();
      const dx = ec.x - ac.x;
      const dz = ec.z - ac.z;
      if (dx * dx + dz * dz > range * range) continue;
      if (ArrowLanes.clear(terrain, ac.x, ac.z, ec.x, ec.z)) return true;
    }
    return false;
  }

  static _unshieldedOf(pool) {
    // Unshielded or already-shield-broken units — arrows are wasted
    // against a raised shield; prefer targets where every hit counts.
    return pool.filter(u => {
      const soldiers = u.getAliveSoldiers();
      if (soldiers.length === 0) return false;
      const shieldless = soldiers.filter(s => !s.hasShield).length;
      return shieldless / soldiers.length >= 0.5;
    });
  }

  static _dedupeUnits(units) {
    const seen = new Set();
    const out = [];
    for (const u of units) {
      if (seen.has(u.id)) continue;
      seen.add(u.id);
      out.push(u);
    }
    return out;
  }

  // C3/B4: weighted pick across a widened candidate pool, scored by
  // (closeness to archer centroid) with a bonus for being in the wounded
  // set, so wounded targets are still favored on average but not always
  // chosen deterministically.
  static _weightedNearestToArcherCentroid(candidates, archerUnits, woundedSet) {
    if (candidates.length === 0) return null;
    const woundedIds = new Set(woundedSet.map(u => u.id));

    let sx = 0, sz = 0, count = 0;
    for (const a of archerUnits) {
      if (a.isDefeated()) continue;
      const c = a.getCenter();
      sx += c.x; sz += c.z; count++;
    }
    if (count === 0) return candidates[0];
    const cx = sx / count;
    const cz = sz / count;

    let maxDist = 1;
    const dists = candidates.map(u => {
      const c = u.getCenter();
      const dx = c.x - cx, dz = c.z - cz;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d > maxDist) maxDist = d;
      return d;
    });

    return WeightedSelect.pick(candidates, {
      getScore: (u) => {
        const idx = candidates.indexOf(u);
        const proximityScore = 1 - (dists[idx] / maxDist); // 0..1, closer = higher
        const woundedBonus = woundedIds.has(u.id) ? 0.5 : 0;
        return proximityScore + woundedBonus;
      },
      qualityFloorFraction: 0.7,
      temperature: 0.5
    });
  }

  // A unit whose officers are all dead shatters, and arrows land anywhere in
  // the unit, so a unit down to ONE living officer breaks after about as
  // many hits as killing one man takes, whatever its size: the best target
  // on the field. Unshielded first, then nearest. Null when none.
  static _pickOfficerTarget(pool, archerUnits) {
    const fragile = pool.filter(u => this._livingOfficers(u) === 1
      && u.getNonRoutingAliveCount() >= AIConfig.officerTargeting.minFighting);
    if (fragile.length === 0) return null;
    const open = this._unshieldedOf(fragile);
    return this._nearestToArcherCentroid(open.length > 0 ? open : fragile, archerUnits);
  }

  static _livingOfficers(unit) {
    let n = 0;
    for (const s of unit.officers || []) if (s.isAlive() && !s.isRiderlessMount) n++;
    return n;
  }

  // True when `enemy`'s self-heal (RaceConfig.regeneration) would roughly
  // keep pace with or outrun the rough sustained DPS our archer units
  // could put on it. Rough on purpose — this is a "is it worth bothering"
  // gate, not a damage simulation. Non-regenerating targets always read
  // false (nothing to outpace).
  static _regenOutpacesFire(archerUnits, enemy) {
    const soldiers = enemy.getAliveSoldiers();
    if (soldiers.length === 0) return false;
    const sample = soldiers[0];
    if (!raceHasProperty(sample.unitTypeDef, Property.REGENERATION)) return false;
    const regenCfg = raceOfSoldier(sample).regeneration;
    if (!regenCfg) return false;
    const regenPerSecondPerSoldier = (sample.maxHp * regenCfg.fraction) / regenCfg.seconds;
    const totalRegenPerSecond = regenPerSecondPerSoldier * soldiers.length;

    let totalDps = 0;
    for (const a of archerUnits) {
      if (a.isDefeated()) continue;
      const typeDef = unitTypeOf(a);
      const matchup = WeaponMatchup[typeDef.rangedWeaponType || typeDef.weaponType];
      if (!matchup) continue;
      const cooldownTicks = typeDef.rangedCooldownTicks ?? CombatConfig.rangedCooldownTicks;
      const secondsPerShot = cooldownTicks / CombatConfig.tickRateHz;
      const shooters = a.getAliveSoldiers().length;
      totalDps += (matchup.damage * shooters) / secondsPerShot;
    }
    // Require a clear margin (1.3x), not a razor-thin edge, so the AI
    // commits only when it can genuinely make the HP bar move.
    return totalDps < totalRegenPerSecond * 1.3;
  }

  static _avgHpFraction(unit) {
    const soldiers = unit.getAliveSoldiers();
    if (soldiers.length === 0) return 1;
    return soldiers.reduce((sum, s) => sum + s.hp / s.maxHp, 0) / soldiers.length;
  }

  static _nearestToArcherCentroid(candidates, archerUnits) {
    let sx = 0, sz = 0, count = 0;
    for (const a of archerUnits) {
      if (a.isDefeated()) continue;
      const c = a.getCenter();
      sx += c.x;
      sz += c.z;
      count++;
    }
    if (count === 0) return candidates[0];
    const cx = sx / count;
    const cz = sz / count;

    let best = null;
    let bestDist = Infinity;
    for (const u of candidates) {
      const c = u.getCenter();
      const dx = c.x - cx;
      const dz = c.z - cz;
      const dist = dx * dx + dz * dz;
      if (dist < bestDist) {
        bestDist = dist;
        best = u;
      }
    }
    return best;
  }
}