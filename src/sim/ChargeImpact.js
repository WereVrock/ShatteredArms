// Charge collision mechanics: how a landed charge hit affects the
// charger's own momentum (impact slow, swerve), how it throws the
// defender, the brace counter a stationary spearman deals back to the
// charger BEFORE his own blow lands, and the small non-charge mass shove.
// Split out of CombatResolutionSystem, which still decides WHEN each of
// these fires (see _resolveAttack's isCharging / brace block) — this
// module only knows how to apply the physical consequence once that
// decision has been made.
//
// applyBraceCounter needs `resolver` (the CombatResolutionSystem
// instance) for .events and ._maybeRaiseThrallFromKiller, the same
// pattern BloodFury.js uses. Everything else here is pure.
import { CombatConfig, WeaponMatchup, DefenderCategoryDamageModifiers } from '../config/CombatConfig.js';
import { SpearBrace } from './SpearBrace.js';
import { holdsOn } from './LastStand.js';
import { rand } from './Rng.js';
import { HorseHerd } from './HorseHerd.js';

export const ChargeImpact = {
  // Momentum check on a landed charge hit (see CombatConfig.charge
  // .impactSlowDurationTicks for the rationale). Crude inelastic-collision
  // model: the charger keeps speed fraction (massRatio - 1) / (massRatio + 1),
  // clamped to [0, 1] so a lighter-or-equal-mass target stops the charger
  // rather than throwing it into reverse. chargeSpeedCapTicks/Mult are read
  // by MovementSystem to cap the soldier's step size for a short window
  // after impact, after which it accelerates back to normal.
  //
  // `massRatio` here may already be adjusted for an unprepared defender
  // (routing, or not facing the charger) — see CombatResolutionSystem
  // .impactSlowUnpreparedMassDivisor and explanation/combat/charge.txt.
  applyImpactSlow(attacker, massRatio) {
    const retain = Math.max(0, Math.min(1, (massRatio - 1) / (massRatio + 1)));
    attacker.currentSpeed *= retain;
    attacker.chargeSpeedCapMult = retain;
    attacker.chargeSpeedCapTicks = CombatConfig.charge.impactSlowDurationTicks;
  },

  // Coin-flip outcome B for an ordinary charger (no Pierce Spearwall) that
  // survives a brace counter (see CombatResolutionSystem._resolveAttack):
  // instead of landing the charge, the horse bolts sideways for
  // swerveDurationTicks. Direction is perpendicular to the attacker's
  // current facing, side picked at random. MovementSystem.js reads
  // chargeSwerveTicks/Dir each tick and overrides normal order-following
  // while it counts down; targetId/state are left untouched so the
  // attacker's own AI simply resumes once it hits zero.
  startSwerve(attacker) {
    const fx = Math.sin(attacker.facing);
    const fz = Math.cos(attacker.facing);
    const side = rand() < 0.5 ? 1 : -1;
    attacker.chargeSwerveDir.x = -fz * side;
    attacker.chargeSwerveDir.z = fx * side;
    attacker.chargeSwerveTicks = CombatConfig.brace.swerveDurationTicks;
  },

  // Charge throw: gives the defender a real velocity that MovementSystem
  // integrates over the next few ticks. Distance scales with attacker
  // momentum and inverse defender mass; skeletons fly further.
  applyThrow(attacker, defender) {
    const cfg = CombatConfig.charge;
    const dx = defender.pos.x - attacker.pos.x;
    const dz = defender.pos.z - attacker.pos.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d <= 0.001) return;

    const momentum = attacker.effectiveMass * attacker.currentSpeed;
    const massRatio = attacker.effectiveMass / defender.effectiveMass;

    let vel = momentum * cfg.knockbackVelocityPerMomentum;
    vel *= Math.min(
      cfg.maxThrowMassRatioScale,
      massRatio / cfg.minMassRatioForKnockback
    );
    vel = Math.min(vel, cfg.maxKnockbackVelocity);

    // Skeleton mult applied AFTER the cap so brittle bone really goes flying.
    if (defender.isUndead) vel *= cfg.skeletonKnockbackMult;

    defender.knockbackVel.x = (dx / d) * vel;
    defender.knockbackVel.z = (dz / d) * vel;
    defender.airborneTicksLeft = cfg.knockbackDurationTicks;
    defender.airborneTotalTicks = cfg.knockbackDurationTicks;
    defender.throwPeakHeight = Math.min(
      cfg.maxThrowHeight,
      vel * cfg.throwHeightPerVelocity
    );
  },

  // The brace counter: a stationary, facing, unraised spearman (braceStrength
  // from SpearBrace.assess, 0 if not braced) deals unblockable damage back to
  // the charger FIRST, before the charger's own blow resolves. A charger that
  // dies here has his charge (and swing) cancelled outright — see the caller
  // in CombatResolutionSystem._resolveAttack for the surviving-charger coin
  // flip (startSwerve / chargeSpeedCapMult = 0).
  applyBraceCounter(resolver, spearman, charger, braceStrength = 1, pierceSpearwall = false) {
    const matchup = WeaponMatchup[spearman.unitTypeDef.weaponType];
    if (!matchup) return;

    let dmg = matchup.damage;

    const catMods = DefenderCategoryDamageModifiers.cavalry;
    if (catMods) {
      const mod = catMods[spearman.unitTypeDef.weaponType];
      if (mod !== undefined) dmg *= mod;
    }

    dmg *= CombatConfig.brace.counterDamageMult;
    // Pierce Spearwall (chargob beast / chargob rider): the one unit class
    // that always lands its charge through a brace pays double for it.
    if (pierceSpearwall) dmg *= CombatConfig.brace.pierceCounterDamageMult;
    // Share of unraised spears in the front ranks around the struck man
    // (see SpearBrace); a ragged or raised line punishes the charger less.
    dmg *= braceStrength;

    charger.hp -= dmg;
    resolver.events.push({ type: 'braceCounter', attackerId: spearman.id, defenderId: charger.id });

    if (charger.hp <= 0 && !holdsOn(charger)) {
      charger.hp = 0;
      charger.state = 'dead';
      charger.targetId = null;
      resolver.events.push({ type: 'death', defenderId: charger.id });
      spearman.justKilled = true;
      spearman.killsThisBattle++;
      // A bracing spearman in the champion's retinue counts as a retinue
      // kill - the roll runs through the same path as any other.
      resolver._maybeRaiseThrallFromKiller(spearman, charger);
    }
    if (dmg > 0) HorseHerd.hit(charger);
  },

  // Throw directly away from the striker, proportional to the mass ratio.
  // Used by the giant club's area strike.
  applyFling(attacker, victim, ratio) {
    const cfg = CombatConfig.charge;
    const dx = victim.pos.x - attacker.pos.x;
    const dz = victim.pos.z - attacker.pos.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d <= 0.001) return;
    let vel = Math.min(cfg.maxKnockbackVelocity, ratio * CombatConfig.areaStrike.velocityPerRatio);
    if (victim.isUndead) vel *= cfg.skeletonKnockbackMult;
    victim.knockbackVel.x = (dx / d) * vel;
    victim.knockbackVel.z = (dz / d) * vel;
    victim.airborneTicksLeft = cfg.knockbackDurationTicks;
    victim.airborneTotalTicks = cfg.knockbackDurationTicks;
    victim.throwPeakHeight = Math.min(cfg.maxThrowHeight, vel * cfg.throwHeightPerVelocity);
  },

  // One-tick nudge. Used for the small non-charge shove and the area
  // strike's below-knockback-threshold push.
  applyNudge(attacker, defender, distance) {
    const dx = defender.pos.x - attacker.pos.x;
    const dz = defender.pos.z - attacker.pos.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist <= 0.001) return;

    defender.pos.x += (dx / dist) * distance;
    defender.pos.z += (dz / dist) * distance;
  },

  // Angle from the DEFENDER'S UNIT formationFacing to the attacker, in
  // degrees. Same convention as ShieldBlockCalculator.computeAngleOffShield
  // (0 = directly ahead of the facing direction, 180 = directly behind),
  // but the reference direction is the unit's facing, not the soldier's.
  //
  // Used only for spearwall coherence — the wall is a formation property,
  // so the reference is the formation's facing. Falls back to the
  // soldier's facing if the unit lookup misses (defensive; should never
  // happen in normal play).
  computeAngleOffUnitFacing(defender, attackerPos, unitsById) {
    const unit = unitsById ? unitsById.get(defender.unitId) : null;
    const facing = unit ? unit.formationFacing : defender.facing;

    const toAttacker = Math.atan2(
      attackerPos.x - defender.pos.x,
      attackerPos.z - defender.pos.z
    );
    let diff = Math.abs(toAttacker - facing);
    diff = diff % (2 * Math.PI);
    if (diff > Math.PI) diff = 2 * Math.PI - diff;
    return diff * (180 / Math.PI);
  },

  // Whether `spearman` is currently braced against a charge coming from
  // chargerPos. Thin wrapper kept for doc purposes (see SpearBrace.assess
  // for the real rule); CombatResolutionSystem calls SpearBrace.assess
  // directly, not this, on the hot path.
  isBracedSpearman(spearman, chargerPos, unitsById) {
    return SpearBrace.assess(spearman, chargerPos, unitsById) > 0;
  },
};
