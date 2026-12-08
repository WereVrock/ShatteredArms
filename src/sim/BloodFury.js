// Blood Fury: a champion skill that blasts nearby enemies when the
// champion's own HP drops below a threshold (defenderMods
// .blastOnHitBelowHpThreshold). Split out of CombatResolutionSystem, which
// it still needs full access to — `resolver` is the CombatResolutionSystem
// instance (for .events, ._tick, ._applyHealOnKill, ._maybeRaiseThrall).
//
// applyArea/applyBlast are also called directly by the debug cheat
// (src/cheats/CheatKeyActions.js) via CombatResolutionSystem's thin
// `applyBloodFuryArea`/`applyBloodFuryBlast` wrappers — keep those two
// names and signatures (minus the leading resolver) stable.
import { CombatConfig } from '../config/CombatConfig.js';
import { holdsOn } from './LastStand.js';
import { AIDebugLog } from '../ai/AIDebugLog.js';

export const BloodFury = {
  maybeFire(resolver, defender, attacker, defenderMods, unitsById) {
    if (!defenderMods?.blastOnHitBelowHpThreshold) return;
    if (resolver._tick < (defender.bloodFuryCooldownUntil || 0)) return;
    if (defender.maxHp <= 0) return;

    const hpFrac = defender.hp / defender.maxHp;
    if (hpFrac >= defenderMods.blastOnHitBelowHpThreshold) return;
    if (!attacker.isAlive()) return;

    // Effective blast mass: the champion's own mass scaled by the skill.
    const blastMass = defender.effectiveMass * (defenderMods.blastMassMult ?? 1.0);
    this.applyArea(resolver, defender, unitsById, blastMass,
      CombatConfig.bloodFury.radius, defender, attacker);

    // Arm the cooldown regardless of damage landed. A blast that fizzled
    // still cost the champion the cooldown.
    defender.bloodFuryCooldownUntil =
      resolver._tick + (CombatConfig.bloodFury.cooldownTicks || 900);
  },

  // Blasts every living enemy of `champion` within `radius` of `origin`, and
  // `alwaysHit` even from further out (a second-rank strike). Shared by Blood
  // Fury and the debug cheat. Returns the number of soldiers blasted.
  applyArea(resolver, champion, unitsById, blastMass, radius, origin = champion, alwaysHit = null) {
    const radiusSq = radius * radius;
    // Snapshot first: the blast kills soldiers while we go.
    const targets = [];
    for (const unit of unitsById.values()) {
      if (unit.teamId === champion.teamId) continue;
      for (const list of [unit.soldiers, unit.companions]) {
        for (const s of list) {
          if (!s.isAlive()) continue;
          const dx = s.pos.x - origin.pos.x;
          const dz = s.pos.z - origin.pos.z;
          if (s !== alwaysHit && dx * dx + dz * dz > radiusSq) continue;
          targets.push(s);
        }
      }
    }
    for (const t of targets) this.applyBlast(resolver, champion, t, blastMass, origin);
    return targets.length;
  },

  // The blast on one soldier, with no trigger or cooldown checks.
  //   champion  gets the kill credit, events and thrall roll
  //   target    the soldier hit
  //   blastMass effective mass of the blast
  //   origin    anything with .pos; the throw is directed away from it
  applyBlast(resolver, champion, target, blastMass, origin = champion) {
    const ratio = blastMass / target.effectiveMass;
    const chargeCfg = CombatConfig.charge;

    // Below minMassRatioForKnockback the blast is damage-only, which reads
    // as a punch. Above it the target is thrown and knocked down.
    const blastDamage = Math.max(0, (ratio - 1) * chargeCfg.bonusDamagePerMassRatio);

    if (ratio >= chargeCfg.minMassRatioForKnockback) {
      this._applyBlastThrow(origin, target, blastMass);
      target.state = 'knockedDown';
      target.knockedDownTicksLeft = chargeCfg.knockedDownDurationTicks + chargeCfg.getUpTicks;
      resolver.events.push({
        type: 'knockdown',
        attackerId: champion.id,
        defenderId: target.id,
      });
    }

    if (CombatConfig.bloodFury.staggers
        && target.state !== 'knockedDown'
        && target.staggerTicksLeft <= 0) {
      if (target.state !== 'staggered') {
        target.stateBeforeStagger = target.state;
      }
      target.state = 'staggered';
      target.staggerTicksLeft = target.staggerDurationTicks;
      resolver.events.push({ type: 'stagger', defenderId: target.id });
    }

    if (blastDamage > 0) {
      target.hp -= blastDamage;
      resolver.events.push({
        type: 'hit',
        attackerId: champion.id,
        defenderId: target.id,
      });
      AIDebugLog.combatHit(0, champion.id, target.id, blastDamage,
        Math.max(0, target.hp), target.maxHp);

      if (target.hp <= 0 && !holdsOn(target)) {
        target.hp = 0;
        target.state = 'dead';
        target.targetId = null;
        resolver.events.push({ type: 'death', defenderId: target.id });
        AIDebugLog.combatDeath(0, target.id, target.unitId);
        champion.justKilled = true;
        champion.killsThisBattle++;
        resolver._applyHealOnKill(champion);
        // The champion is the killer, so the champion-tier raise roll applies.
        resolver._maybeRaiseThrall(champion, target, 'champion');
      }
    }
  },

  // Throw helper for the Blood Fury blast. Mirrors CombatResolutionSystem
  // ._applyThrow but reads an EXPLICIT effective mass for the "charger"
  // side instead of pulling it off the soldier — the blast mass is a
  // skill-supplied value, not the champion's raw effectiveMass.
  _applyBlastThrow(source, defender, sourceEffectiveMass) {
    const cfg = CombatConfig.charge;
    const dx = defender.pos.x - source.pos.x;
    const dz = defender.pos.z - source.pos.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d <= 0.001) return;

    // Momentum here is mass × source's current speed. The champion is
    // usually stationary at the moment of being struck (engaged) — the
    // blast is a burst, not a charge. Use a fixed nominal speed so the
    // throw distance is predictable and controlled by blastMassMult.
    const nominalSpeed = cfg.speedThreshold * CombatConfig.movement.globalSpeedScale;
    const momentum = sourceEffectiveMass * nominalSpeed;
    const massRatio = sourceEffectiveMass / defender.effectiveMass;

    let vel = momentum * cfg.knockbackVelocityPerMomentum;
    vel *= Math.min(
      cfg.maxThrowMassRatioScale,
      massRatio / cfg.minMassRatioForKnockback
    );
    vel = Math.min(vel, cfg.maxKnockbackVelocity);
    if (defender.isUndead) vel *= cfg.skeletonKnockbackMult;

    defender.knockbackVel.x = (dx / d) * vel;
    defender.knockbackVel.z = (dz / d) * vel;
    defender.airborneTicksLeft = cfg.knockbackDurationTicks;
    defender.airborneTotalTicks = cfg.knockbackDurationTicks;
    defender.throwPeakHeight = Math.min(
      cfg.maxThrowHeight,
      vel * cfg.throwHeightPerVelocity
    );
  }
};
