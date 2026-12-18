// ===== MoraleSystem.js =====
import { Officers } from './Officers.js';
import { OfficerStats } from '../config/OfficerConfig.js';
import { MoraleConfig } from '../config/MoraleConfig.js';
import { soldierHasProperty } from '../config/RaceConfig.js';
import { Property } from '../config/Properties.js';
import { AIDebugLog } from '../ai/AIDebugLog.js';
import { rand } from './Rng.js';

// Half extent (world units) of the square the neighbour-scan gate checks.
// The grid query reaches 2 cells (cell size 2.0) around the soldier, up to
// 6 units away, plus one cell of slack for the grid origin and ~1.5 units
// of movement / collision drift since the grid was rebuilt. A soldier with
// an enemy or a routing soldier inside this square takes the full scan.
const SCAN_GATE_HALF_EXTENT = 10;

// Runs once per sim tick, after combat. Reads each soldier's local situation
// and updates their morale, entering / leaving 'routing' at the thresholds.
//
// Morale is per soldier, so it varies with the local situation. Who breaks
// depends on Property.SELFISH_ROUT: with it, each soldier routs and rallies
// alone; without it (the default), the unit's soldiers do so together, once
// enough of them have broken or recovered (_resolveGroupRouts).
//
// Uses the shared SpatialGrid for the nearby-soldier queries. One query per
// soldier per tick, cell size 2.0, radius 2 cells ≈ 4 world units.
//
// Shatter: a routing soldier can collapse permanently into 'shattered',
// a terminal state that cannot rally and keeps running to the map edge
// until extracted. Three triggers — second rout (30% rout / 70% shatter),
// third-or-later rout (100% shatter), or unit strength falling below a
// faction-dependent threshold while already routing. See MoraleConfig.shatter.
//
// Debug: every rout / rally / shatter transition logs its full per-source
// breakdown via AIDebugLog (category 'morale').
export class MoraleSystem {
  constructor(spatialGrid, playerTeamId) {
    this.spatialGrid = spatialGrid;
    // Which team id counts as the player for the shatter-threshold lookup.
    // Standalone scenarios default to 'blue'; campaigns pass the actual
    // playerTeamId from the scenario object. Null is treated as "no team
    // is the player" — every team then uses the enemy (harsher) threshold.
    this.playerTeamId = playerTeamId || null;

    // Previous tick's alive count per unit, so a fresh casualty this tick can
    // be applied as a one-shot morale hit instead of a permanent drain.
    this._previousAliveByUnit = new Map();

    // Per-unit tick until which morale regen is frozen. Set whenever the
    // unit loses a soldier (see update()); read by _updateSoldier to force
    // regen to zero while this._tick is below the stored value. See
    // MoraleConfig.casualtyRegenFreezeTicks.
    this._regenFrozenUntilByUnit = new Map();

    // Own tick counter. BattleSimulation does not pass one down, and the
    // morale log needs a tick stamp to correlate with the AI logs. Incremented
    // at the END of update() to match TeamAI.tickCounter, which also
    // increments after its own work — so both report the same tick number for
    // the same sim tick.
    this._tick = 0;

    // Reusable candidate buffer for the per-soldier nearby query. Morale
    // runs once per soldier per tick; the previous version allocated a
    // fresh array each time (2000 arrays/tick). The buffer is only read
    // within one _updateSoldier call, so reuse is safe.
    this._nearbyBuf = [];
    this._tally = { ownMass: 0, foeMass: 0, count: 0, spans: [] };

    // unitId -> soldiers without SELFISH_ROUT, rebuilt every tick.
    this._groups = new Map();

    // Neighbour-scan gate (see ProximityMap.js). `proximity` is injected by
    // BattleSimulation; null keeps the full scan for every soldier.
    this.proximity = null;
    // Cleared when a soldier flips to routing during the current pass:
    // later soldiers in the same pass must then see that routing flag, so
    // they fall back to the full scan.
    this._fastScanOk = true;

    // Reusable scratch object for the per-source breakdown. Filled in place
    // for every soldier, but only ever READ when a transition is about to be
    // logged (or the soldier is on the watch list) — so it costs no
    // allocation per soldier per tick and nothing at all when logging is
    // disabled. Fields are reset at the top of _updateSoldier.
    this._breakdown = {
      startMorale: 0,
      endMorale: 0,
      total: 0,
      regen: 0,
      hp: 0,
      casualtyRegenMult: 1.0,
      frozen: false,
      casualtyLoss: 0,
      outnumbered: 0,
      outnumberedRatio: 0,
      allyStrength: 0,
      enemyStrength: 0,
      flanked: 0,
      allyRout: 0,
      enemyRout: 0,
      kill: 0,
      adjacentWiped: 0
    };
  }

  update(allSoldiers, unitsById, debugHistoryEnabled) {
    this._fastScanOk = true;
    const aliveByUnit = new Map();
    for (const [unitId, unit] of unitsById) {
      aliveByUnit.set(unitId, unit.getAliveCount());
    }

    // Regen-freeze pass. Any unit that lost at least one soldier since
    // the previous tick has its regen frozen for casualtyRegenFreezeTicks.
    // A unit that keeps losing soldiers keeps resetting the window, which
    // is the intended cascade behaviour: a unit under sustained pressure
    // never gets a clear tick to recover morale. Runs BEFORE the
    // per-soldier loop so every soldier sees this tick's freeze state.
    // Precompute the units wiped THIS tick (previous alive > 0, current
    // alive == 0). The per-soldier loop otherwise walks every unit for
    // every soldier (2000 × 60 = 120,000 iterations/tick) just to find
    // the handful that died this tick. Usually 0-2 entries.
    const wipedThisTick = [];
    for (const [unitId, prevAlive] of this._previousAliveByUnit) {
      if (prevAlive <= 0) continue;
      if ((aliveByUnit.get(unitId) ?? 0) !== 0) continue;
      const unit = unitsById.get(unitId);
      if (unit) wipedThisTick.push(unit);
    }

    const freezeTicks = MoraleConfig.casualtyRegenFreezeTicks;
    if (freezeTicks > 0) {
      for (const [unitId, alive] of aliveByUnit) {
        const prev = this._previousAliveByUnit.get(unitId);
        if (prev !== undefined && alive < prev) {
          this._regenFrozenUntilByUnit.set(unitId, this._tick + freezeTicks);
        }
      }
    }

    // Debug history feed. When enabled, clear the last-tick morale
    // breakdown on EVERY soldier before the per-soldier pass, so a
    // soldier whose path early-returns (undead, shattered, routing-
    // strength-shatter) leaves a null rather than a stale breakdown from
    // a previous tick. Attaching the fresh breakdown happens at the end
    // of _updateSoldier — see there. Enabled once per battle the first
    // time debug is engaged; stays on for the rest of the battle.
    if (debugHistoryEnabled) {
      for (const s of allSoldiers) s.lastMoraleBreakdown = null;
    }

    this._groups.clear();

    this._resolveOfficerLosses(unitsById);
    this.spatialGrid.buildTallies();

    for (const soldier of allSoldiers) {
      if (!soldier.isAlive()) continue;
      if (soldier.unitTypeDef.horseHerdAnimal) continue;

      // Thralls (Blood Thrall skill) skip morale entirely. They are not a
      // coherent fighting formation — they are flesh animated by the
      // champion's will — and they do not rout, rally, or react to allies
      // or enemies. Forced to max morale every tick so nothing downstream
      // reads a stale value.
      if (soldier.isThrall || soldier.unitTypeDef.noMorale === true) {
        soldier.morale = soldier.maxMorale;
        soldier.justKilled = false;
        if (soldier.isRouting) {
          soldier.isRouting = false;
          soldier.state = 'idle';
          soldier.fleeDirection = { x: 0, z: 0 };
        }
        continue;
      }

      // Undead do not rout. Forced to max morale every tick so they cannot
      // accumulate a morale deficit, and any routing state is cleared on
      // sight — undead routing is never valid.
      // Animators are undead but have morale: they rout like living men.
      // Animators released by the player's Abandon never rout (animatorRoutImmune);
      // an Animator rout is what triggers an automatic abandon, not the reverse.
      if ((soldier.isUndead && !soldier.isAnimator) || soldier.animatorRoutImmune) {
        soldier.morale = soldier.maxMorale;
        soldier.justKilled = false;
        if (soldier.isRouting) {
          soldier.isRouting = false;
          soldier.state = 'idle';
          soldier.fleeDirection = { x: 0, z: 0 };
        }
        continue;
      }

      this._updateSoldier(soldier, unitsById, aliveByUnit, debugHistoryEnabled, wipedThisTick);
    }

    this._resolveGroupRouts(unitsById, aliveByUnit);

    // Auto-shatter: if every living soldier on a team is routing at the
    // same moment, the whole army has broken. All routers become shattered
    // — the battle ends as soon as their escape completes, and they cannot
    // rally even if enough of them survive to make it back.
    this._autoShatterFullyRoutedTeams(allSoldiers, aliveByUnit);

    this._previousAliveByUnit = aliveByUnit;
    this._tick++;
  }

  // Officers (see Officers.js). A fallen officer costs every soldier of the
  // unit a large one-off amount of morale. With no officer (and no living
  // commander) left the unit shatters at once. The first pass only notes who
  // has already fallen, so a resumed battle does not pay for them again.
  _resolveOfficerLosses(unitsById) {
    const first = !this._officersSeen;
    this._officersSeen = true;
    for (const unit of unitsById.values()) {
      if (!unit.officers) continue;
      let shock = 0;
      for (const s of unit.officers) {
        if (s.officerFallSeen || !Officers.hasFallen(s)) continue;
        s.officerFallSeen = true;
        if (!first) shock += OfficerStats[s.officer.rank].deathShock;
      }
      const leaderless = Officers.report(unit).leaderless;
      if (!leaderless && shock === 0) continue;
      let shattered = 0;
      for (const s of unit.soldiers) {
        if (!s.isAlive() || s.isThrall || s.unitTypeDef.noMorale === true) continue;
        s.morale -= shock;
        if (leaderless && s.state !== 'shattered') {
          this._floorAtBreak(s);
          this._breakSoldier(s, true);
          shattered++;
        }
      }
      if (shattered > 0) {
        AIDebugLog.log('morale', this._tick,
          `SHATTER-UNIT unit=${unit.id} count=${shattered} reason=no-officers`);
      }
    }
  }

  // Team-wide pass. For each team: if it has at least one living soldier
  // and every living soldier is in 'routing' or 'shattered' state, all
  // routing soldiers on it shatter. A team with any soldier still in a
  // fighting state (idle / marching / engaged / etc.) is not fully
  // broken and is skipped. A team already fully shattered has no routing
  // soldiers to convert, so this is a no-op for it.
  _autoShatterFullyRoutedTeams(allSoldiers, aliveByUnit) {
    const teamIds = new Set();
    for (const s of allSoldiers) teamIds.add(s.teamId);

    for (const teamId of teamIds) {
      let hasLiving = false;
      let allRouting = true;
      for (const s of allSoldiers) {
        if (s.teamId !== teamId) continue;
        if (!s.isAlive()) continue;
        // Morale-less soldiers (hounds) do not keep a team from collapsing.
        if (s.unitTypeDef.noMorale === true) continue;
        hasLiving = true;
        if (s.state !== 'routing' && s.state !== 'shattered') {
          allRouting = false;
          break;
        }
      }
      if (!hasLiving || !allRouting) continue;

      let shatteredCount = 0;
      for (const s of allSoldiers) {
        if (s.teamId !== teamId) continue;
        if (s.state === 'routing' && !this._stubborn(s, aliveByUnit)) {
          s.state = 'shattered';
          shatteredCount++;
        }
      }
      if (shatteredCount > 0) {
        AIDebugLog.log('morale', this._tick,
          `SHATTER-TEAM teamId=${teamId} count=${shatteredCount} reason=total-rout`);
      }
    }
  }

  _updateSoldier(soldier, unitsById, aliveByUnit, debugHistoryEnabled, wipedThisTick) {
    // Shattered soldiers skip all morale processing. No recovery, no
    // rally, no drains — they run to the map edge and extract.
    if (soldier.state === 'shattered') return;

    // Continuous "rout turns to shatter" check: while a soldier is in
    // 'routing' state, if their unit has been ground below the faction
    // strength threshold, they shatter immediately. This is checked every
    // tick so a unit that keeps losing soldiers after its first rout
    // collapses into shatter mid-flight rather than running forever.
    if (soldier.state === 'routing' &&
        this._shouldShatterForStrength(soldier, unitsById, aliveByUnit)) {
      const unit = unitsById.get(soldier.unitId);
      const deployed = unit ? unit.soldiers.length : 0;
      const alive = aliveByUnit.get(soldier.unitId) ?? 0;
      AIDebugLog.log('morale', this._tick,
        `SHATTER soldier=${soldier.id} unit=${soldier.unitId} reason=strength alive=${alive}/${deployed} morale=${soldier.morale.toFixed(1)}`);
      soldier.state = 'shattered';
      soldier.targetId = null;
      return;
    }

    const cfg = MoraleConfig;
    const b = this._breakdown;

    // --- Reset the scratch breakdown for this soldier ---
    b.startMorale = soldier.morale;
    b.endMorale = 0;
    b.total = 0;
    b.regen = 0;
    b.hp = 0;
    b.casualtyRegenMult = 1.0;
    b.frozen = false;
    b.casualtyLoss = 0;
    b.outnumbered = 0;
    b.outnumberedRatio = 0;
    b.allyStrength = 0;
    b.enemyStrength = 0;
    b.flanked = 0;
    b.allyRout = 0;
    b.enemyRout = 0;
    b.kill = 0;
    b.adjacentWiped = 0;

    // --- Casualty fraction (drives regen scaling and effective morale cap) ---
    //
    // Casualties do NOT apply a passive per-tick drain. That was the
    // previous design and it was removed: a unit that traded 1-for-3
    // against an enemy formation and wiped it still bled morale every
    // tick from the loss ratio, and could route after a decisive
    // victory. Casualties now:
    //   (a) scale REGEN linearly — a heavily attrited unit recovers
    //       morale more slowly, without being actively drained, and
    //   (b) lower the EFFECTIVE MAX MORALE — the ceiling a soldier can
    //       climb to shrinks with cumulative losses, so a battered unit
    //       cannot recover back to full even when left alone.
    const unit = unitsById.get(soldier.unitId);
    const aliveNow = aliveByUnit.get(soldier.unitId) ?? 0;
    const totalNow = unit ? unit.soldiers.length : 0;
    const casualtyFrac = totalNow > 0 ? 1 - aliveNow / totalNow : 0;

    // Linear regen scaling. See MoraleConfig.casualtyRegenSlope for the
    // curve and the rationale for dropping the earlier parabola.
    const regenSlope = cfg.casualtyRegenSlope ?? 0.7;
    const regenFloor = cfg.casualtyRegenFloor ?? 0.3;
    const casualtyRegenMult = Math.max(regenFloor, 1 - regenSlope * casualtyFrac);
    b.casualtyRegenMult = casualtyRegenMult;

    // Effective max morale, shrunk by cumulative losses. Mutating the
    // field (rather than computing a local) means the HUD, the rally
    // threshold below, and the clamp at the end of this function all
    // see the same number without any extra plumbing. baseMaxMorale is
    // the race's original cap; maxMorale is the current dynamic one.
    const divisor = cfg.casualtyMaxMoraleDivisor ?? 3;
    const baseMaxMorale = soldier.baseMaxMorale ?? soldier.maxMorale;
    soldier.maxMorale = baseMaxMorale * (1 - casualtyFrac / divisor);

    // Regen freeze window. When any soldier of this unit died on a
    // recent tick, the whole unit's morale regen is zeroed until the
    // window expires. The freeze is UNIFORM — it applies to idle regen
    // and routing regen alike, because the trigger is a shared event
    // (a comrade fell) rather than a per-soldier state.
    const frozenUntil = this._regenFrozenUntilByUnit.get(soldier.unitId) ?? -Infinity;
    const frozen = this._tick < frozenUntil;
    b.frozen = frozen;

    // Passive regen only applies OUT of combat. A soldier currently
    // engaged, staggered, or shooting is under pressure — morale cannot
    // recover while the fight is on. Routing soldiers keep their bonus.
    // Regen is then SCALED by the casualty multiplier computed above,
    // and zeroed outright while the freeze is active.
    const inCombat = soldier.state === 'engaged' ||
                     soldier.state === 'staggered' ||
                     soldier.state === 'ranged';
    const rawRegen = soldier.isRouting
      ? cfg.regenPerTick + cfg.routingRegenBonus
      : (inCombat ? 0 : cfg.regenPerTick);
    const regen = frozen ? 0 : rawRegen * casualtyRegenMult * (this._stubborn(soldier, aliveByUnit) ? 2 : 1);
    let delta = regen;
    b.regen = regen;

    // --- Own HP ---
    const hpRatio = soldier.hp / soldier.maxHp;
    if (hpRatio < 0.5) {
      const penalty = cfg.hpPenaltyMaxPerTick * ((0.5 - hpRatio) / 0.5);
      delta -= penalty;
      b.hp = -penalty;
    }

    // --- One-shot morale hit for losses THIS tick ---
    //
    // The persistent casualty-ratio drain that used to live here was
    // removed. See MoraleConfig.casualtyRegenParabola for the rationale
    // and the replacement mechanism (regen scaling, applied above).
    // This block now carries only the one-shot shock for a soldier
    // dying on this specific tick — "your friend just fell" — which
    // fires once per death, not once per tick while the unit is below
    // full strength.
    if (unit) {
      const alive = aliveByUnit.get(soldier.unitId) ?? 0;
      const prev = this._previousAliveByUnit.get(soldier.unitId) ?? alive;
      const lostThisTick = Math.max(0, prev - alive);
      if (lostThisTick > 0) {
        // soldiers[] keeps the corpses, so its length is the unit's full strength.
        const total = Math.max(1, unit.soldiers.length);
        const penalty = cfg.casualtyLossFlatPerSoldier * lostThisTick
          + cfg.casualtyLossFractionPoints * (lostThisTick / total);
        delta -= penalty;
        b.casualtyLoss = -penalty;
      }
    }

    // Adjacent friendly unit wiped this tick — one-shot shock. Iterates
    // only units wiped THIS tick (usually empty or a handful), not every
    // unit on the field.
    if (wipedThisTick.length > 0) {
      const radiusSq = cfg.routCheckRadius * cfg.routCheckRadius;
      for (const wipedUnit of wipedThisTick) {
        if (wipedUnit.id === soldier.unitId) continue;
        if (wipedUnit.teamId !== soldier.teamId) continue;
        // A WORTHLESS unit being wiped generates NO shock in any
        // observer — non-worthless, expendable, or another worthless
        // unit alike. Matches the rout-panic silence above: the
        // property's contract is that nothing about a worthless unit's
        // collapse spreads to a DIFFERENT unit, whether that collapse
        // is a rout or a wipe.
        //
        // All soldiers of a unit share one unitTypeDef (built by
        // FormationFactory from the same roster entry), so reading any
        // one of them names the unit's type. soldiers[] persists past
        // death — a wiped unit's array still carries every corpse —
        // so this resolves even though getAliveSoldiers() would be
        // empty. Defensive null on an unexpectedly-empty array.
        const wipedLead = wipedUnit.soldiers && wipedUnit.soldiers[0];
        if (wipedLead &&
            soldierHasProperty(wipedLead, Property.WORTHLESS)) {
          continue;
        }
        for (const s of wipedUnit.soldiers) {
          const dx = s.pos.x - soldier.pos.x;
          const dz = s.pos.z - soldier.pos.z;
          if (dx * dx + dz * dz <= radiusSq) {
            delta -= cfg.adjacentUnitWipedShock;
            b.adjacentWiped = (b.adjacentWiped || 0) - cfg.adjacentUnitWipedShock;
            break;
          }
        }
      }
    }

    // --- Neighbourhood: strength sums, flanking, rout perception ---
    // With no enemy and no routing soldier nearby only the ally mass could
    // be summed, and only the debug breakdown reads that, so it is skipped.
    const proximity = this.proximity;
    const skipScan = this._fastScanOk && proximity !== null &&
      !proximity.hasEnemyWithin(
        soldier.teamId, soldier.pos.x, soldier.pos.z, SCAN_GATE_HALF_EXTENT) &&
      !proximity.hasRoutingWithin(
        soldier.pos.x, soldier.pos.z, SCAN_GATE_HALF_EXTENT);

    let allyStrength = soldier.effectiveMass;
    let enemyStrength = 0;
    // Ally routs are split by EXPENDABLE status (see Properties.js) so the
    // penalty application below can weigh them separately: an expendable
    // rout costs non-expendables nothing, and costs other expendables a
    // reduced penalty. A single boolean would lose that distinction.
    // A routing WORTHLESS ally contributes ZERO panic in any observer
    // (that SUPERSEDES EXPENDABLE: a goblin slave is both).
    let expendableRoutNearby = false;
    let nonExpendableRoutNearby = false;
    let enemyRoutingNearby = false;

    const routRadiusSq = cfg.routCheckRadius * cfg.routCheckRadius;
    const flankRadiusSq = cfg.flankCheckRadius * cfg.flankCheckRadius;
    let flankedFound = false;

    // A routing observer ignores routing allies (see allyRout below).
    const watchAllies = !soldier.isRouting;

    // The strengths come from running sums; soldiers are only walked for
    // flanking and routers. Off the grid's window, walk everybody.
    const tally = this._tally;
    const tallied = !skipScan &&
      this.spatialGrid.tallyAround(soldier.pos.x, soldier.pos.z, 2, soldier.teamId, tally);
    let spanCount = 0;
    if (tallied) {
      allyStrength = tally.ownMass;
      enemyStrength = tally.foeMass;
      spanCount = tally.count;
    } else if (!skipScan) {
      const nearby = this.spatialGrid.queryNearbyInto(
        this._nearbyBuf, soldier.pos.x, soldier.pos.z, 2);
      for (const other of nearby) {
        if (other === soldier || !other.isAlive()) continue;
        if (other.teamId === soldier.teamId) allyStrength += other.effectiveMass;
        else enemyStrength += other.effectiveMass;
      }
      const span = tally.spans[0] ||
        (tally.spans[0] = { items: null, begin: 0, end: 0, own: false, routers: 0 });
      span.items = nearby;
      span.begin = 0;
      span.end = nearby.length;
      span.own = null;        // mixed teams
      span.routers = 1;
      spanCount = 1;
    }

    // Soldiers who broke during this pass are not in the router counts.
    const countsStale = !this._fastScanOk;
    for (let i = 0; i < spanCount; i++) {
      const span = tally.spans[i];
      const routers = countsStale || span.routers > 0;
      if (span.own === true && !(watchAllies && routers)) continue;
      for (let k = span.begin; k < span.end; k++) {
        const other = span.items[k];
        const ally = other.teamId === soldier.teamId;
        if (ally) {
          if (!watchAllies || !other.isRouting || other === soldier || !other.isAlive()) continue;
        } else if (flankedFound && (enemyRoutingNearby || !(routers && other.isRouting))) {
          continue;
        }
        const dx = other.pos.x - soldier.pos.x;
        const dz = other.pos.z - soldier.pos.z;
        const dSq = dx * dx + dz * dz;
        if (ally) {
          if (dSq > routRadiusSq || soldierHasProperty(other, Property.WORTHLESS)) continue;
          if (soldierHasProperty(other, Property.EXPENDABLE)) expendableRoutNearby = true;
          else nonExpendableRoutNearby = true;
          if (expendableRoutNearby && nonExpendableRoutNearby && span.own === true) break;
        } else {
          if (!other.isAlive()) continue;
          if (!flankedFound && dSq <= flankRadiusSq &&
              this._isFlanked(soldier, other, cfg.flankAngleDeg)) {
            flankedFound = true;
          }
          if (other.isRouting && dSq <= routRadiusSq) enemyRoutingNearby = true;
          if (span.own === false && flankedFound && (enemyRoutingNearby || !routers)) break;
        }
      }
    }

    b.allyStrength = allyStrength;
    b.enemyStrength = enemyStrength;

    // --- Outnumbered ---
    if (enemyStrength > 0 && allyStrength > 0) {
      const ratio = enemyStrength / allyStrength;
      b.outnumberedRatio = ratio;
      const penalty = this._pickOutnumberedPenalty(ratio);
      if (penalty > 0) {
        delta -= penalty;
        b.outnumbered = -penalty;
      }
    }

    // --- Flanked --- (tested inside the neighbour loop above)
    if (flankedFound) {
      delta -= cfg.flankPenaltyPerTick;
      b.flanked = -cfg.flankPenaltyPerTick;
    }

    // allyRout propagates a rout to non-routing soldiers. Skipped for
    // already-routing soldiers — they are already broken, and applying
    // it to them cancels their routing regen and traps them in a
    // permanent routing cluster.
    //
    // EXPENDABLE (see Properties.js): a routing expendable is treated as
    // not worth panicking over. Non-expendable observers take NO penalty
    // from an expendable rout; other expendables take a reduced penalty
    // (MoraleConfig.expendableAllyRoutPenaltyMult). A non-expendable
    // rout is unaffected — it always applies the full penalty, because
    // a real line unit breaking is a real line unit breaking.
    if (!soldier.isRouting && (nonExpendableRoutNearby || expendableRoutNearby)) {
      let routPenalty = 0;
      if (nonExpendableRoutNearby) {
        routPenalty += cfg.allyRoutPenaltyPerTick;
      }
      if (expendableRoutNearby) {
        // Three-bucket observer split for an expendable rout:
        //
        //   worthless observer  → FULL penalty (× 1.0). Counter-
        //                         intuitive at first glance, but
        //                         worthlessness is silence OUTWARD
        //                         only — it does not dull reactions
        //                         INWARD. Chaff with no cohesion
        //                         breaks HARDER, not softer, when
        //                         the chaff next to it breaks.
        //                         Checked FIRST so a unit that is
        //                         both worthless and expendable (a
        //                         hypothetical future type) takes
        //                         the full penalty rather than the
        //                         expendable half.
        //
        //   expendable observer → half (config
        //                         .expendableAllyRoutPenaltyMult).
        //                         Mutual expendables half-panic
        //                         each other, unchanged.
        //
        //   everyone else       → zero. Hardcoded, not a mult —
        //                         "a goblin broke, so the human line
        //                         panics" is the exact behaviour the
        //                         property exists to switch off.
        const soldierIsWorthless =
          soldierHasProperty(soldier, Property.WORTHLESS);
        const soldierIsExpendable =
          soldierHasProperty(soldier, Property.EXPENDABLE);
        let mult;
        if (soldierIsWorthless) {
          mult = 1.0;
        } else if (soldierIsExpendable) {
          mult = cfg.expendableAllyRoutPenaltyMult;
        } else {
          mult = 0;
        }
        routPenalty += cfg.allyRoutPenaltyPerTick * mult;
      }
      if (routPenalty > 0) {
        delta -= routPenalty;
        b.allyRout = -routPenalty;
      }
    }
    if (enemyRoutingNearby) {
      delta += cfg.enemyRoutBonusPerTick;
      b.enemyRout = cfg.enemyRoutBonusPerTick;
    }

    // --- Kill credit ---
    if (soldier.justKilled) {
      delta += cfg.killBonus;
      b.kill = cfg.killBonus;
      soldier.justKilled = false;
    }

    // Morale is intentionally NOT clamped to zero from below — a routing
    // soldier can accumulate deeply negative morale, and recovery from a
    // deep hole takes correspondingly longer. Upper bound is the soldier's
    // OWN morale ceiling, not the global MoraleConfig.maxMorale. A race
    // that ships a lower ceiling (goblins, maxMoraleMultiplier 0.7) must
    // not be able to exceed it — the previous global clamp let a goblin
    // soldier regen past its own 70 ceiling toward the human 100, silently
    // granting back the resilience the race is designed to lack. See
    // Soldier.maxMorale.
    soldier.morale = Math.min(soldier.maxMorale, soldier.morale + delta);
    b.endMorale = soldier.morale;
    b.total = delta;

    if (AIDebugLog.isMoraleWatched(soldier.id)) {
      AIDebugLog.moraleTick(this._tick, soldier, b);
    }

    // Debug history feed. Attach a shallow copy of this tick's breakdown
    // to EVERY soldier while history logging is enabled for the battle.
    // UnitHistoryTracker reads it to name the specific sources that
    // drove each morale delta. The scratch object `b` is reused across
    // every soldier in the pass, so the fields must be copied — storing
    // the reference would let the next soldier's pass overwrite it.
    //
    // Zero cost in normal play: the flag is set once, and only the first
    // time debug mode is engaged in a battle.
    if (debugHistoryEnabled) {
      soldier.lastMoraleBreakdown = {
        regen: b.regen,
        casualtyRegenMult: b.casualtyRegenMult,
        frozen: b.frozen,
        hp: b.hp,
        casualtyLoss: b.casualtyLoss,
        outnumbered: b.outnumbered,
        outnumberedRatio: b.outnumberedRatio,
        flanked: b.flanked,
        allyRout: b.allyRout,
        enemyRout: b.enemyRout,
        kill: b.kill,
        adjacentWiped: b.adjacentWiped,
        total: b.total
      };
    }

    // Soldiers without SELFISH_ROUT change state as a unit, after everyone's
    // morale for this tick is known.
    if (!soldierHasProperty(soldier, Property.SELFISH_ROUT)) {
      // Animators rout as a body of their own: skeletons never break (forced
      // morale), so one shared group could never reach breakFraction.
      const groupKey = soldier.isAnimator ? soldier.unitId + ':animators' : soldier.unitId;
      let group = this._groups.get(groupKey);
      if (!group) this._groups.set(groupKey, group = []);
      group.push(soldier);
      return;
    }

    // --- State transitions ---
    //
    // Rally threshold scales with the soldier's RACE ceiling
    // (baseMaxMorale), NOT with the casualty-reduced current ceiling
    // (maxMorale). The original scaling used maxMorale, which was
    // meant to preserve relative resilience across races (a goblin
    // with a 70 ceiling should rally at 70% of the human threshold,
    // not fail to rally ever). But maxMorale is itself shrunk by the
    // casualtyMaxMoraleDivisor formula above, so the rally threshold
    // tumbled as casualties accumulated — the more beaten a unit got,
    // the EASIER it was to rally. Observed symptom: goblin units
    // routing at t535 and rallying back to full strength at t670
    // (~6 seconds) at morale 58, well below the nominal 92.
    //
    // Anchoring on baseMaxMorale restores the intended race-relative
    // scaling without the casualty feedback. The threshold is now a
    // fixed value per race:
    //   human  92 * (100/100) = 92.0
    //   goblin 92 * ( 70/100) = 64.4
    //
    // Because maxMorale still drops with casualties, a heavily-battered
    // soldier's ceiling falls below the fixed threshold and the
    // `soldier.morale >= rallyThreshold` check can never fire again —
    // the soldier is permanently routed (until shatter or extraction).
    // The natural crossover is at ~24% casualties for both races,
    // because 1 - cf/3 = 0.92 when cf = 0.24. A unit that has taken
    // fewer than ~24% losses can still rally; a unit past that point
    // is spent. Matches the intended "a unit that has lost a quarter
    // of its men does not reform in the field" reading.
    //
    // See MoraleConfig.rallyThreshold for the absolute base value.
    const rallyThreshold = this._stubborn(soldier, aliveByUnit)
      ? Math.min(this._rallyThresholdFor(soldier), soldier.maxMorale * 0.9)
      : this._rallyThresholdFor(soldier);

    if (!soldier.isRouting && soldier.activeMorale <= 0) {
      // A fresh rout. Increment the per-battle counter, then decide
      // whether this break is a rout or a shatter.
      soldier.routCountThisBattle = (soldier.routCountThisBattle || 0) + 1;
      let shouldShatter = !this._stubborn(soldier, aliveByUnit) && this._rollRepeatShatter(soldier.routCountThisBattle);
      // Strength-floor check: if the unit is already below the shatter
      // threshold at the moment of breaking, shatter regardless of
      // rout count.
      if (this._shouldShatterForStrength(soldier, unitsById, aliveByUnit)) {
        shouldShatter = true;
      }
      this._breakSoldier(soldier, shouldShatter);
      if (shouldShatter) {
        AIDebugLog.log('morale', this._tick,
          `SHATTER soldier=${soldier.id} unit=${soldier.unitId} reason=rout#${soldier.routCountThisBattle} morale=${soldier.morale.toFixed(1)}`);
      } else {
        AIDebugLog.moraleRout(this._tick, soldier, b);
      }
    } else if (soldier.isRouting &&
               soldier.state !== 'shattered' &&
               soldier.activeMorale >= rallyThreshold) {
      // Rally is only valid for routing (not shattered) soldiers.
      this._rallySoldier(soldier);
      AIDebugLog.moraleRally(this._tick, soldier, b);
    }
  }

  // Unit-wide rout, rally and shatter for soldiers without SELFISH_ROUT.
  _resolveGroupRouts(unitsById, aliveByUnit) {
    const cfg = MoraleConfig.groupRout;
    for (const [unitId, members] of this._groups) {
      let routing = 0;
      let recovered = 0;
      let broken = 0;
      let routCount = 0;
      for (const s of members) {
        routCount = Math.max(routCount, s.routCountThisBattle || 0);
        if (s.isRouting) {
          routing++;
          const threshold = this._stubborn(s, aliveByUnit) ? Math.min(this._rallyThresholdFor(s), s.maxMorale * 0.9) : this._rallyThresholdFor(s);
          if (s.activeMorale >= threshold) recovered++;
        } else if (s.activeMorale <= 0) {
          broken++;
        }
      }

      if (routing === 0) {
        if (broken < members.length * cfg.breakFraction || broken === 0) continue;
        routCount++;
        const shatter = !this._stubborn(members[0], aliveByUnit) && (this._rollRepeatShatter(routCount) ||
          this._shouldShatterForStrength(members[0], unitsById, aliveByUnit));
        for (const s of members) {
          s.routCountThisBattle = routCount;
          this._floorAtBreak(s);
          this._breakSoldier(s, shatter);
        }
        AIDebugLog.log('morale', this._tick,
          `${shatter ? 'SHATTER' : 'ROUT'}-UNIT unit=${unitId} rout#${routCount} broken=${broken}/${members.length}`);
      } else if (recovered >= routing * cfg.rallyFraction) {
        for (const s of members) {
          if (!s.isRouting) continue;
          const floor = this._rallyThresholdFor(s) * cfg.stragglerMoraleFraction;
          s.morale = Math.max(s.activeMorale, Math.min(s.maxMorale, floor)) - s.bannerEffect - s.commanderEffect;
          this._rallySoldier(s);
        }
        AIDebugLog.log('morale', this._tick,
          `RALLY-UNIT unit=${unitId} recovered=${recovered}/${routing}`);
      } else if (routing < members.length) {
        // Anyone still standing in a broken unit runs with it. Not a new
        // rout of the unit.
        for (const s of members) {
          if (s.isRouting) continue;
          s.routCountThisBattle = routCount;
          this._floorAtBreak(s);
          this._breakSoldier(s, false);
        }
      }
    }
  }

  // Rally threshold of a soldier: see the long note in _updateSoldier.
  _rallyThresholdFor(soldier) {
    return MoraleConfig.rallyThreshold * (soldier.baseMaxMorale / MoraleConfig.maxMorale);
  }

  // Second break: 30% rout, 70% shatter. Third and later: always shatter.
  _rollRepeatShatter(routCount) {
    if (routCount === 2) return rand() >= MoraleConfig.shatter.secondRoutRoutChance;
    return routCount >= 3;
  }

  // Breaking floors ACTIVE morale at 0: base morale is capped so that
  // morale + bannerEffect <= 0.
  _floorAtBreak(soldier) {
    soldier.morale = Math.min(soldier.morale, -soldier.bannerEffect);
  }

  _breakSoldier(soldier, shatter) {
    soldier.isRouting = true;
    this._fastScanOk = false;
    soldier.targetId = null;
    soldier.fleeDirection = { x: 0, z: 0 };
    soldier.state = shatter ? 'shattered' : 'routing';
  }

  _rallySoldier(soldier) {
    soldier.isRouting = false;
    soldier.state = 'idle';
    soldier.fleeDirection = { x: 0, z: 0 };
  }

  // True if the soldier's unit has fallen below the faction strength
  // threshold (enemy 20%, player 10%). Measured against the count the
  // unit was deployed with (unit.soldiers.length), not a roster max.
  _shouldShatterForStrength(soldier, unitsById, aliveByUnit) {
    if (this._stubborn(soldier, aliveByUnit)) return false;
    const unit = unitsById.get(soldier.unitId);
    if (!unit) return false;
    const deployed = unit.soldiers.length;
    if (deployed === 0) return false;
    const alive = aliveByUnit.get(soldier.unitId) ?? 0;
    const threshold = this._strengthThresholdFor(soldier.teamId);
    return alive / deployed < threshold;
  }

  _stubborn(soldier, aliveByUnit) {
    return soldier.unitTypeDef.stubborn === true && (aliveByUnit.get(soldier.unitId) ?? 0) >= 8;
  }

  _strengthThresholdFor(teamId) {
    if (this.playerTeamId && teamId === this.playerTeamId) {
      return MoraleConfig.shatter.playerStrengthThreshold;
    }
    return MoraleConfig.shatter.enemyStrengthThreshold;
  }

  // Walks the tier table top-down; the first tier whose ratio is met wins.
  _pickOutnumberedPenalty(ratio) {
    const tiers = MoraleConfig.outnumbered.tiers;
    for (const tier of tiers) {
      if (ratio >= tier.ratio) return tier.penaltyPerTick;
    }
    return 0;
  }

  // Dot-product flank check instead of Math.atan2 — 8x cheaper per call.
  // This runs once per soldier per tick that has a nearby enemy, so at
  // 1000+ soldiers with a live enemy it is a meaningful chunk of the
  // morale pass. Same numerical result.
  _isFlanked(soldier, enemy, angleDeg) {
    const fx = Math.sin(soldier.facing);
    const fz = Math.cos(soldier.facing);
    const ex = enemy.pos.x - soldier.pos.x;
    const ez = enemy.pos.z - soldier.pos.z;
    const lenSq = ex * ex + ez * ez;
    if (lenSq < 1e-6) return false;
    const dot = (fx * ex + fz * ez) / Math.sqrt(lenSq);
    return dot <= Math.cos(angleDeg * Math.PI / 180);
  }
}
