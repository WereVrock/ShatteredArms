// ===== Animators.js =====
// The Animated race (experimental). An animated unit is a skeleton melee unit
// with necromancers ("Animators") standing at its back row: one Animator for
// every AnimatorConfig.skeletonsPerAnimator skeletons.
//
// Rules, all in this file:
//   - Animators hold back: they hold a skull staff (a reskinned club, like a
//     goblin slave's) and let the skeletons fight. TargetingSystem, ContactAttack
//     and CombatResolution skip an Animator unless `animatorFighting`, which
//     is true when it was hurt lately, the unit has an attack order, the player
//     switched on `unit.animatorsFight`, or no skeleton is left. They are
//     soldiers otherwise: hp, morale, can be hit and killed.
//   - A dead Animator takes its bound skeletons with it at once (they crumble).
//   - A dead skeleton leaves an empty slot in its Animator's list. While a
//     slot is empty the Animator channels. Walking, fighting, being hurt or
//     routing breaks the channel (progress resets). A finished channel
//     replaces one empty slot with a fresh skeleton standing where the dead one
//     fell, which removes the corpse. Every Animator owns exactly
//     skeletonsPerAnimator slots; a slot that never held a skeleton (depleted
//     campaign unit) is `null` and gets a fresh skeleton conjured beside the
//     Animator. One skeleton per 15 s of unbroken channel (no fatigue).
//     Render: render/ChannelMotion.js raises the staff while channelProgress > 0.
//   - Animators rout together through the ordinary group rout (MoraleSystem keeps
//     them in a group of their own). When they rout or shatter, the unit is
//     abandoned automatically (see below).
//   - Abandon (player button, or the Animators routing; one-way): at once the
//     skeletons are split off into a unit of their own (`uncontrolled`, orders
//     refused). It keeps the last move/attack order, and after
//     AnimatorConfig.abandonVanishSeconds every skeleton in it crumbles. The
//     Animators stay in the original unit, fully controllable, free to run (Gait).
//
// Layout: attach() expects the Animators to be the FIRST soldiers of the
// unit (back row, see FormationGrid), followed by the skeletons.

import { Soldier } from './Soldier.js';
import { Unit } from './Unit.js';
import { UnitTypes } from '../config/UnitTypes.js';
import { AnimatorConfig } from '../config/AnimatorConfig.js';
import { isMounted } from '../config/UnitClasses.js';

const PER = AnimatorConfig.skeletonsPerAnimator;
// Per-tick step (squared) above which an Animator counts as walking: 0.05
// units per tick, about 0.75 m/s at 15 Hz.
const WALK_STEP_SQ = 0.05 * 0.05;

// True for a bound skeleton of an animated unit (not an Animator).
export function isAnimatedSkeleton(s) {
  return s.isAnimated === true && s.isAnimator !== true;
}

// Kills a skeleton in the ordinary way (it crumbles; the corpse stays on the field).
function collapse(soldier) {
  soldier.hp = 0;
  soldier.state = 'dead';
  soldier.targetId = null;
}

function animatorsOf(unit) {
  return unit.soldiers.filter(s => s.isAnimator);
}

export const Animators = {
  // Number of Animators a unit of `size` skeletons carries. 0 for any unit
  // type without an animatorType (every other unit).
  plan(typeDef, size) {
    if (!typeDef || !typeDef.animatorType || size <= 0) return 0;
    return Math.ceil(size / PER);
  },

  // The Animator unit type of an animated unit type, or null.
  animatorDefOf(typeDef) {
    if (!typeDef || !typeDef.animatorType) return null;
    return UnitTypes[typeDef.animatorType] || null;
  },

  // Binds the skeletons to their Animators. The first `count` soldiers of
  // the unit are Animators, the rest skeletons, in order. Call once after
  // the soldiers are built (FormationFactory).
  attach(unit, count) {
    if (count <= 0) return;
    const animators = unit.soldiers.slice(0, count);
    const skeletons = unit.soldiers.slice(count);
    for (const a of animators) a.animatorSlotIds = [];
    skeletons.forEach((s, k) => {
      const owner = animators[Math.min(animators.length - 1, Math.floor(k / PER))];
      s.animatorId = owner.id;
      owner.animatorSlotIds.push(s.id);
    });
    // Every Animator owns exactly PER skeletons: a slot with no skeleton yet
    // (a depleted unit, or a size that is no multiple of PER) is `null` and
    // is conjured by the channel like any dead one.
    for (const a of animators) {
      while (a.animatorSlotIds.length < PER) a.animatorSlotIds.push(null);
    }
  },

  // Counts for the UI and the roster: { animators, bound, empty, channelling }.
  report(unit) {
    const animators = animatorsOf(unit);
    let empty = 0;
    let channelling = 0;
    for (const a of animators) {
      const missing = Animators._missingSlots(unit, a);
      empty += missing.length;
      if (missing.length > 0 && a.isAlive() && !unit.animatedAbandoned) channelling++;
    }
    return { animators: animators.length, empty, channelling, abandoned: !!unit.animatedAbandoned };
  },

  // True while the fight toggle is usable: a skeleton still lives.
  canToggleFight(unit) {
    if (!unit || unit.leavingBattle) return false;
    if (!unit.soldiers.some(s => s.isAnimator && s.isAlive())) return false;
    return unit.soldiers.some(s => isAnimatedSkeleton(s) && s.isAlive());
  },

  // True while the unit has skeletons to abandon.
  canAbandon(unit, routed = false) {
    if (!unit || unit.animatedAbandoned || unit.leavingBattle) return false;
    // Mounted Animators (animated horsemen) have no Abandon button; only
    // their own rout still frees the skeletons.
    if (!routed && isMounted(unit.soldiers[0]?.unitTypeDef)) return false;
    if (!unit.soldiers.some(s => s.isAnimator && s.isAlive())) return false;
    return unit.soldiers.some(s => isAnimatedSkeleton(s) && s.isAlive());
  },

  // One-way: see the header. Returns false when there is nothing to abandon.
  // `routed`: the Animators broke (automatic abandon), so they keep running.
  // A player's abandon makes them immune to rout instead.
  abandon(unit, routed = false) {
    if (!Animators.canAbandon(unit, routed)) return false;
    unit.animatedAbandoned = true;
    unit.animatedFreePending = true; // the split happens in update(), which has the simulation
    for (const a of animatorsOf(unit)) {
      a.animatorReleased = true;
      a.animatorRoutImmune = !routed;
      a.channelProgress = 0;
    }
    return true;
  },

  // Splits the skeletons of `unit` into a unit of their own and registers it in
  // `sim`. The new unit keeps the old order and crumbles after the countdown.
  _freeSkeletons(unit, sim) {
    unit.animatedFreePending = false;
    const skeletons = unit.soldiers.filter(s => !s.isAnimator);
    if (skeletons.length === 0) return;
    const free = new Unit({
      id: `${unit.id}~free`,
      teamId: unit.teamId,
      formationFacing: unit.formationFacing,
      unitTypeDef: skeletons[0].unitTypeDef
    });
    free.placementTerrain = unit.placementTerrain;
    unit.soldiers = unit.soldiers.filter(s => s.isAnimator);
    for (const s of skeletons) {
      s.unitId = free.id;
      free.soldiers.push(s);
    }
    const cols = unit.formationCols || 1;
    Animators._refit(free, cols);
    Animators._refit(unit, cols);
    // Keep the last order: the free unit goes on doing it.
    if (unit.hasActiveOrder && unit.orderTarget) {
      free.issueMoveOrder(unit.orderTarget.x, unit.orderTarget.z, unit.formationFacing, {});
    }
    const enemy = unit.focusTargetUnitId ? sim.unitsById.get(unit.focusTargetUnitId) : null;
    if (enemy) free.issueAttackOrder(enemy);
    free.uncontrolled = true;
    free.animatedFreed = true;
    free.animatedVanishLeft = AnimatorConfig.abandonVanishSeconds;
    sim.units.push(free);
    sim.unitsById.set(free.id, free);
  },

  // Lays the unit's soldiers out afresh (compact grid) around where they stand.
  _refit(unit, cols) {
    const n = unit.soldiers.length;
    if (n === 0) return;
    const spacing = unit.getFormationSpacing();
    unit.formationCols = Math.max(1, Math.min(cols, n));
    unit.currentWidthUnits = unit.formationCols * spacing;
    unit._layoutGrid(unit.formationCols, spacing);
    const sin = Math.sin(unit.formationFacing);
    const cos = Math.cos(unit.formationFacing);
    let ox = 0, oz = 0, k = 0;
    for (const s of unit.soldiers) {
      if (!s.isAlive()) continue;
      const { x: lx, z: lz } = s.formationOffset;
      ox += s.pos.x - (lz * sin + lx * cos);
      oz += s.pos.z - (lz * cos - lx * sin);
      k++;
    }
    if (k === 0) return;
    unit.formationOrigin = { x: ox / k, z: oz / k };
    unit.formationMarchOrigin = { x: ox / k, z: oz / k };
  },

  // Advances every animated unit one tick. `dt` is seconds per tick.
  update(units, dt, sim) {
    for (const unit of [...units]) {
      if (!unit || !unit.soldiers || unit.soldiers.length === 0) continue;
      if (!unit.soldiers.some(s => s.isAnimator || isAnimatedSkeleton(s))) continue;
      Animators._updateUnit(unit, dt, sim);
    }
  },

  _updateUnit(unit, dt, sim) {
    // The split-off skeletons: count down, then crumble.
    if (unit.animatedFreed) {
      unit.animatedVanishLeft -= dt;
      if (unit.animatedVanishLeft <= 0) {
        for (const s of unit.soldiers) if (s.isAlive()) collapse(s);
      }
      return;
    }
    if (unit.animatedFreePending && sim) Animators._freeSkeletons(unit, sim);
    const animators = animatorsOf(unit);
    const skeletonsAlive = unit.soldiers.some(s => isAnimatedSkeleton(s) && s.isAlive());
    // With no skeleton left the toggle has nothing to hold back for.
    if (!skeletonsAlive) unit.animatorsFight = false;
    const hurtIds = new Set();
    for (const a of animators) {
      if (!a.isAlive()) continue;
      if (a.hp < a.animatorLastHp) {
        hurtIds.add(a.id);
        a.animatorProvokedLeft = AnimatorConfig.provokedSeconds;
      } else if (a.animatorProvokedLeft > 0) {
        a.animatorProvokedLeft = Math.max(0, a.animatorProvokedLeft - dt);
      }
      a.animatorLastHp = a.hp;
      a.animatorFighting = !skeletonsAlive || unit.animatorsFight === true
        || a.animatorProvokedLeft > 0 || a.state === 'engaged';
    }

    // Abandoned: the skeletons are gone from this unit (no channel, no revival).
    if (unit.animatedAbandoned) return;

    const byId = new Map(animators.map(a => [a.id, a]));

    // A dead Animator takes its skeletons with it, at once.
    for (const s of unit.soldiers) {
      if (!isAnimatedSkeleton(s) || !s.isAlive()) continue;
      const owner = byId.get(s.animatorId);
      if (!owner || !owner.isAlive()) collapse(s);
    }

    // Routing or shattered Animators (the group rout breaks them together):
    // the unit is abandoned automatically.
    const routing = animators.some(a => a.state === 'routing' || a.state === 'shattered');
    if (routing) {
      if (Animators.abandon(unit, true) && sim) Animators._freeSkeletons(unit, sim);
      return;
    }

    for (const a of animators) {
      if (!a.isAlive()) continue;
      Animators._channelTick(unit, a, dt, hurtIds.has(a.id));
    }
  },

  // One tick of one living Animator: channel, or rest.
  _channelTick(unit, a, dt, hurt) {
    // Walking = real displacement this tick. Formation settling nudges a man
    // by a millimetre; that must not break a channel (movedThisTick does).
    const last = a.animatorLastPos || (a.animatorLastPos = { x: a.pos.x, z: a.pos.z });
    const dx = a.pos.x - last.x;
    const dz = a.pos.z - last.z;
    const walking = dx * dx + dz * dz > WALK_STEP_SQ;
    last.x = a.pos.x;
    last.z = a.pos.z;
    const missing = Animators._missingSlots(unit, a);

    // Resting: fatigue drains away whenever the Animator is not channelling.
    const recover = () => {
      a.channelFatigue = Math.max(0, a.channelFatigue - AnimatorConfig.fatigueRecoverPerSecond * dt);
    };

    if (missing.length === 0) {
      a.channelProgress = 0;
      recover();
      return;
    }

    // Walking, fighting, being hurt or in melee breaks the channel.
    const busy = walking || hurt || a.animatorFighting || a.state === 'engaged'
      || a.state === 'staggered' || a.state === 'knockedDown';
    if (busy) {
      a.channelProgress = 0;
      recover();
      return;
    }

    // Channelling: a tired Animator's seconds of channel are worth less.
    const maxScale = AnimatorConfig.channelMaxSeconds / AnimatorConfig.channelSeconds;
    const scale = 1 + (maxScale - 1) * a.channelFatigue;
    a.channelProgress += dt / scale;
    a.channelFatigue = Math.min(1, a.channelFatigue + AnimatorConfig.fatigueRisePerSecond * dt);

    if (a.channelProgress >= AnimatorConfig.channelSeconds) {
      a.channelProgress = 0;
      Animators._revive(unit, a, missing[0]);
    }
  },

  // Slot indices of `a` whose skeleton is dead (or vanished).
  _missingSlots(unit, a) {
    const out = [];
    const ids = a.animatorSlotIds || [];
    for (let i = 0; i < ids.length; i++) {
      const s = ids[i] === null ? null : unit.soldiers.find(x => x.id === ids[i]);
      if (!s || !s.isAlive()) out.push(i);
    }
    return out;
  },

  // Puts a fresh skeleton in place of the dead one in slot `slot`, where the
  // dead one fell, with its formation place. The corpse leaves the unit.
  _revive(unit, a, slot) {
    const deadId = a.animatorSlotIds[slot];
    const idx = deadId === null ? -1 : unit.soldiers.findIndex(x => x.id === deadId);
    if (idx < 0) {
      // A slot that never held a skeleton: conjure one beside its Animator.
      const kin = unit.soldiers.find(isAnimatedSkeleton);
      if (!kin) return;
      const born = new Soldier({
        unitId: unit.id,
        teamId: unit.teamId,
        unitTypeDef: kin.unitTypeDef,
        x: a.pos.x,
        z: a.pos.z,
        facing: a.facing
      });
      born.animatorId = a.id;
      born.conjured = true;
      unit.soldiers.push(born);
      a.animatorSlotIds[slot] = born.id;
      unit._layoutGrid(unit.formationCols || 1, unit.getFormationSpacing());
      return;
    }
    const dead = unit.soldiers[idx];
    const fresh = new Soldier({
      unitId: unit.id,
      teamId: unit.teamId,
      unitTypeDef: dead.unitTypeDef,
      x: dead.pos.x,
      z: dead.pos.z,
      facing: dead.facing
    });
    fresh.conjured = true; // render: rises out of the ground (ConjureMotion.js)
    fresh.formationOffset = { ...dead.formationOffset };
    fresh.formationSlot = { ...dead.formationSlot };
    fresh.formationRank = dead.formationRank;
    fresh.animatorId = a.id;
    unit.soldiers[idx] = fresh;
    a.animatorSlotIds[slot] = fresh.id;
  }
};
