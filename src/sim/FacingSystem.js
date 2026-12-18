// ===== FacingSystem.js =====
// Facing rule, now turn-rate-limited (see CombatConfig.turning):
// - `facing` is the soldier's actual current facing and changes ONLY here,
//   gradually, rotating toward `desiredFacing` at effectiveTurnRateRadPerSec.
// - engaged/ranged with a target -> desiredFacing = angle to target
//   (highest priority; overrides whatever ThreatFacingSystem set this tick)
// - actively moving (moveFacing set this tick) -> desiredFacing = moveFacing
// - otherwise -> desiredFacing = unit's formationFacing, UNLESS
//   ThreatFacingSystem already set a more urgent desiredFacing this tick
//   (checked by priority order below, not overwritten blindly)
//
// This is the single place that reconciles "what do I want to face" against
// "how fast can I actually turn" — no other system is allowed to write
// `facing` directly anymore, only `desiredFacing`.
//
// Spear handling: a spear-armed soldier executing a large reorientation
// raises their spear first if the swept arc would clip a nearby friendly,
// rotates while raised, and lowers once the new facing is reached. See
// CombatConfig.spearHandling for the tuning and the state machine docs in
// _updateSpearHandling below.
import { CombatConfig } from '../config/CombatConfig.js';
import { SpearFriendlyContact } from './SpearFriendlyContact.js';
import { SpearWall } from './SpearWall.js';
import { SpearWallConfig } from '../config/SpearWallConfig.js';

// A lowered, non-turning spearman only re-checks for friendlies in front of
// the shaft every Nth tick (staggered by soldier id). Raising the spear is a
// visual/handling cue, so a reaction delay of up to N-1 ticks (~130 ms at
// N=3) is invisible, and it removes two thirds of the grid queries for the
// spear lines that are standing still.
const SPEAR_IDLE_CHECK_PERIOD = 3;

export class FacingSystem {
  constructor(deltaSeconds, spatialGrid) {
    this.deltaSeconds = deltaSeconds;
    this.spatialGrid = spatialGrid;
    // Reusable candidate buffer for _updateSpearHandling's query. Only
    // reached for spear-armed soldiers, but avoids one array allocation
    // per such soldier per tick.
    this._nearbyBuf = [];
    // Injected by BattleSimulation: per-tick shared id lookup (null = build
    // a private one).
    this.soldiersById = null;
  }

  update(allSoldiers, unitsById) {
    const byId = this.soldiersById || new Map(allSoldiers.map(s => [s.id, s]));
    this._spearTick = ((this._spearTick | 0) + 1) | 0;

    for (const soldier of allSoldiers) {
      if (!soldier.isAlive()) continue;
      // Rooted (dwarven shield root, RootSystem.js): cannot turn at all.
      if (soldier.rootActive) continue;

      this._resolveDesiredFacing(soldier, byId, unitsById);
      this._updateSpearHandling(soldier);
      this._rotateTowardDesired(soldier);
    }
  }

_resolveDesiredFacing(soldier, byId, unitsById) {
    const unit = unitsById.get(soldier.unitId);

    // Highest priority: actively fighting / shooting — face the target.
    if ((soldier.state === 'engaged' || soldier.state === 'ranged') && soldier.targetId) {
      const target = byId.get(soldier.targetId);
      if (target && target.isAlive()) {
        const toTarget = this._angleTo(soldier.pos, target.pos);

        // Ranged exception: a shooter whose target is inside the firing
        // arc around the unit's formationFacing keeps the facing the
        // player set instead of turning to the target. Only a target
        // outside the arc makes the archer turn. Engaged (melee)
        // soldiers always track their target.
        if (soldier.state === 'ranged' && unit) {
          const offDeg = Math.abs(this._normalizeAngle(toTarget - unit.formationFacing)) *
            180 / Math.PI;
          if (offDeg <= CombatConfig.rangedHoldFacingArcDeg) {
            soldier.desiredFacing = unit.formationFacing;
            return;
          }
        }

        soldier.desiredFacing = toTarget;
        return;
      }
    }

    // Next: actually translating this tick — face the walked direction.
    // This intentionally overrides any desiredFacing ThreatFacingSystem set
    // earlier this same tick UNLESS the soldier is holding position (not
    // moving), so a soldier who is still marching toward their slot keeps
    // marching-facing, but a soldier who has ARRIVED and is standing still
    // keeps whatever threat-facing was set instead of snapping back to
    // formation facing while danger is still nearby.
    if (soldier.movedThisTick) {
      soldier.desiredFacing = soldier.moveFacing;
      soldier._faceHoldTicks = 6;
      return;
    }
    // A walker that stalls for a tick or two (slot tolerance, collision
    // push, march gate toggling) keeps its walking facing instead of
    // snapping to formation facing and back: that was the left/right
    // flicker while marching on an attack order.
    if (soldier._faceHoldTicks > 0 && !soldier._threatFacingSetThisTick) {
      soldier._faceHoldTicks--;
      soldier.desiredFacing = soldier.moveFacing;
      return;
    }

    // Stopped, not in melee: ThreatFacingSystem may already have set a
    // desiredFacing this tick (a nearby charge). If so, leave it — don't
    // overwrite with formation facing. ThreatFacingSystem runs BEFORE this
    // system each tick and is the sole owner of _threatFacingSetThisTick.
    if (unit && !soldier._threatFacingSetThisTick) {
      soldier.desiredFacing = unit.formationFacing;
    }
  }

  // Spear-handling state machine. Runs after desiredFacing is set for this
  // tick and before rotation. Only affects spear-armed soldiers; other
  // weapons short-circuit out on the weaponType check.
  //
  // States:
  //   lowered  — at rest. Rotates freely at effectiveTurnRateRadPerSec
  //              (which already factors spearTurnRateMult). Enters
  //              'raising' when a large reorientation would sweep the
  //              shaft through a nearby friendly.
  //   raising  — spear rising, no rotation. Advances every tick.
  //   raised   — spear up, rotating. Transitions to 'lowering' when the
  //              desired facing is reached (needsRotation becomes false).
  //   lowering — spear descending, no rotation. Advances every tick.
  //
  // Engaged and staggered soldiers skip the cycle entirely and are force-
  // reset to 'lowered' — melee facing is dominated by target-tracking and
  // the ceremony would fire on every small target adjustment. Snapping to
  // lowered on entry prevents a mid-raise soldier from being stuck holding
  // the spear up through an entire fight if they engage during a raise.
_updateSpearHandling(soldier) {
    if (!soldier.unitTypeDef.raisesPolearmOnTurn) return;

    const inMelee = soldier.state === 'engaged' || soldier.state === 'staggered';
    const isSpear = soldier.unitTypeDef.weaponType === 'spear';

    // Track how long the soldier has stood still for the plant override.
    // Melee is NOT stationary — a soldier in a fight is fighting, not
    // finding his footing. The counter resets whenever the soldier
    // enters combat or actually moves.
    if (inMelee) {
      soldier.spearStationaryTicks = 0;
      soldier._spearStationaryX = soldier.pos.x;
      soldier._spearStationaryZ = soldier.pos.z;
    } else {
      const sdx = soldier.pos.x - (soldier._spearStationaryX ?? soldier.pos.x);
      const sdz = soldier.pos.z - (soldier._spearStationaryZ ?? soldier.pos.z);
      if (sdx * sdx + sdz * sdz > 0.0001) {
        soldier.spearStationaryTicks = 0;
        soldier._spearStationaryX = soldier.pos.x;
        soldier._spearStationaryZ = soldier.pos.z;
      } else {
        soldier.spearStationaryTicks = (soldier.spearStationaryTicks || 0) + 1;
      }
    }

    // Lances (cavalry) keep the old rule: melee lowers the shaft at once.
    if (inMelee && !isSpear) {
      soldier.spearRaiseState = 'lowered';
      soldier.spearRaiseTicksLeft = 0;
      soldier.spearRaiseAmount = 0;
      return;
    }

    const cfg = CombatConfig.spearHandling;
    const diff = this._normalizeAngle(soldier.desiredFacing - soldier.facing);
    const diffDeg = Math.abs(diff) * 180 / Math.PI;
    // In melee facing is target tracking: no reorientation ceremony.
    const needsRotation = !inMelee && diffDeg >= cfg.minRotationDegForRaise;

    // Footing: a spearman whose own ground breaks his shaft (bog, slope,
    // trees, rocks, walls) keeps it up. A raised spear cannot fight.
    const terrainRaise = isSpear && SpearWall.mustRaise(soldier);

    // Idle throttle: a lowered spearman that is not turning only needs the
    // contact query on every SPEAR_IDLE_CHECK_PERIOD-th tick.
    if (soldier.spearRaiseState === 'lowered' && !needsRotation && !terrainRaise &&
        (((this._spearTick | 0) + soldier.id) % SPEAR_IDLE_CHECK_PERIOD) !== 0) {
      soldier.spearRaiseAmount = 0;
      return;
    }

    // One grid query per soldier per tick, shared by the contact check and
    // the sweep check.
    const nearby = this.spatialGrid.queryNearbyInto(
      this._nearbyBuf, soldier.pos.x, soldier.pos.z, 1
    );
    // A friendly in front of the shaft forces the spear up, whether or not
    // the soldier is turning, and now also while fighting.
    const touching = SpearFriendlyContact.isTouchingFriendly(soldier, nearby);
    if (touching && isSpear) this._sidestepFromShield(soldier, nearby);

    // Stationary plant override. A FRONTLINE spearman who has stood still
    // for stationaryPlantTicks has found footing for his shaft even on
    // otherwise bad terrain. A friendly touching the shaft still forces
    // the spear up — you cannot plant into a man's back. Back ranks do
    // not benefit: their role is depth, not contact.
    const rank = soldier.formationRank || 0;
    const plantedOverride = isSpear
      && !inMelee
      && !touching
      && rank <= SpearWallConfig.stationaryPlantMaxRank
      && (soldier.spearStationaryTicks || 0) >= SpearWallConfig.stationaryPlantTicks;

    // mustHold: touching always raises. Terrain raise is overridden by the
    // stationary plant.
    // Long spearmen with the stance shield carry the spear up while running.
    const runningRaise = isSpear && !inMelee && soldier.gaitRunning === true &&
      soldier.unitTypeDef.shieldStance === true;
    const mustHold = touching || runningRaise || (terrainRaise && !plantedOverride);

    switch (soldier.spearRaiseState) {
      case 'lowered': {
        soldier.spearRaiseAmount = 0;
        const sweepRisk = needsRotation && this._wouldClipFriendly(soldier, diff, nearby);
        if (mustHold || sweepRisk) {
          soldier.spearRaiseState = 'raising';
          soldier.spearRaiseTicksLeft = cfg.raiseDurationTicks;
        }
        return;
      }
      case 'raising': {
        soldier.spearRaiseTicksLeft--;
        const t = 1 - soldier.spearRaiseTicksLeft / cfg.raiseDurationTicks;
        soldier.spearRaiseAmount = Math.max(0, Math.min(1, t));
        if (soldier.spearRaiseTicksLeft <= 0) {
          soldier.spearRaiseAmount = 1;
          soldier.spearRaiseState = 'raised';
        }
        return;
      }
      case 'raised': {
        soldier.spearRaiseAmount = 1;
        // Stay up while turning, touching a friendly or standing badly.
        if (!needsRotation && !mustHold) {
          soldier.spearRaiseState = 'lowering';
          soldier.spearRaiseTicksLeft = cfg.lowerDurationTicks;
        }
        return;
      }
      case 'lowering': {
        if (mustHold) {
          // Resume raising from the current height instead of finishing
          // the lowering.
          soldier.spearRaiseState = 'raising';
          soldier.spearRaiseTicksLeft = Math.max(
            1,
            Math.ceil((1 - soldier.spearRaiseAmount) * cfg.raiseDurationTicks)
          );
          return;
        }
        soldier.spearRaiseTicksLeft--;
        const t = soldier.spearRaiseTicksLeft / cfg.lowerDurationTicks;
        soldier.spearRaiseAmount = Math.max(0, Math.min(1, t));
        if (soldier.spearRaiseTicksLeft <= 0) {
          soldier.spearRaiseAmount = 0;
          soldier.spearRaiseState = 'lowered';
        }
        return;
      }
    }
  }

  // Does the spear shaft's sweep from `soldier.facing` by `diff` radians
  // pass within clip-reach of any friendly soldier?
  //
  // Practical approximation: any friendly whose position is both
  //   (a) within friendlyClipReach of the soldier, and
  //   (b) at an angular offset from current facing that lies inside the
  //       swept arc [0, diff] (or [diff, 0] for negative diff)
  // counts as a clip risk. This triggers reliably for formation
  // reorientations (friendlies packed at 0.6-unit spacing, well inside the
  // default 1.2 reach) and stays quiet in open ground where there is
  // nothing nearby to sweep through.
_wouldClipFriendly(soldier, diff, nearby) {
    return SpearFriendlyContact.wouldSweepThroughFriendly(soldier, diff, nearby);
  }

  // A long spear touching a friend's shield tries to find a better spot: a
  // small step sideways, away from that shield, never far from his slot.
  _sidestepFromShield(soldier, nearby) {
    if (soldier.unitTypeDef.shieldStance !== true || soldier.state === 'engaged') return;
    const rel = SpearFriendlyContact.shieldTouchRel(soldier, nearby);
    if (rel === null) return;
    const cfg = CombatConfig.shieldStance;
    const slot = soldier.formationSlot;
    // Right of the facing is (cos f, -sin f); the shield is on that side when rel > 0.
    const side = (Math.abs(rel) < 0.02 ? ((soldier.id & 1) ? 1 : -1) : -Math.sign(rel));
    const nx = soldier.pos.x + Math.cos(soldier.facing) * side * cfg.sidestepStep;
    const nz = soldier.pos.z - Math.sin(soldier.facing) * side * cfg.sidestepStep;
    if (slot && Math.hypot(nx - slot.x, nz - slot.z) > cfg.sidestepMax) return;
    soldier.pos.x = nx;
    soldier.pos.z = nz;
  }

  _normalizeAngle(a) {
    return ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  }

  _rotateTowardDesired(soldier) {
    // Soldiers in the raise/lower phases of spear handling hold facing —
    // the ceremony must complete before rotation resumes.
    if (soldier.unitTypeDef.raisesPolearmOnTurn) {
      if (soldier.spearRaiseState === 'raising' ||
          soldier.spearRaiseState === 'lowering') {
        return;
      }
    }

    const maxStep = soldier.effectiveTurnRateRadPerSec * this.deltaSeconds;
    let diff = this._normalizeAngle(soldier.desiredFacing - soldier.facing);

    if (Math.abs(diff) <= maxStep) {
      soldier.facing = soldier.desiredFacing;
    } else {
      soldier.facing += Math.sign(diff) * maxStep;
    }

    // Normalize stored facing to [-PI, PI] to avoid unbounded growth.
    soldier.facing = this._normalizeAngle(soldier.facing);
  }

  _angleTo(from, to) {
    return Math.atan2(to.x - from.x, to.z - from.z);
  }
}