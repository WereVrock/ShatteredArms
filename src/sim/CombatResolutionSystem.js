import { CombatConfig, WeaponMatchup, SkeletonDamageModifiers, DefenderCategoryDamageModifiers } from '../config/CombatConfig.js';
import { OfficerStats } from '../config/OfficerConfig.js';
import { toSimSpeed } from '../config/SpeedScale.js';
import { isCavalry, isLarge, isGiant } from '../config/UnitClasses.js';
import { raceOfSoldier, soldierHasProperty } from '../config/RaceConfig.js';
import { holdsOn } from './LastStand.js';
import { Property } from '../config/Properties.js';
import { ShieldBlockCalculator } from './ShieldBlockCalculator.js';
import { UncannyApproach } from './UncannyApproach.js';
import { SpearWall } from './SpearWall.js';
import { SpearBrace } from './SpearBrace.js';
import { SecondRankSupport } from './SecondRankSupport.js';
import { SpearWallConfig } from '../config/SpearWallConfig.js';
import { AIDebugLog } from '../ai/AIDebugLog.js';
import { ChargobCharge } from './ChargobCharge.js';
import { BloodFury } from './BloodFury.js';
import { TerrainConfig } from '../config/TerrainConfig.js';
import { rand } from './Rng.js';

// Fraction of a blood guard's combat XP that is additionally credited to
// the champion they guard. See CombatResolutionSystem._accrueChampionXp.
// Guards are flagged isBodyguard and carry a championRef back-reference
// (set in CampaignBattleBuilder.applyChampionToUnit).
const BODYGUARD_CHAMPION_XP_SHARE = 0.5;

// Shoulder to Shoulder: damage and to-hit bonus per other living blood guard.
const SHOULDER_TO_SHOULDER_PER_GUARD = 0.04;

// Unbroken: how long the whole unit must stay idle before HP comes back, so
// the gap between a kill and the next target does not count as rest.
const UNBROKEN_REST_DELAY_SECONDS = 1;

// Runs one tick of melee attack resolution for all engaged soldiers.
//
// Damage modifiers, in the order they apply:
//   0. Attacker race outgoing multiplier (see RaceConfig.js).
//   1. Base weapon damage (WeaponMatchup).
//   2. Defender race incoming multiplier keyed by attacker weapon type.
//   3. Skeleton-vs-weapon-type modifier — skipped when the attacker is a
//      sword hitting a spearman from the front (see rule 4).
//   4. Sword-vs-spearman-from-front: damage × 1/3 and no attack-speed bonus.
//   5. Defender-category modifier (e.g. spear +75% vs cavalry).
//   6. Flanking multiplier (side ×1.25, rear ×1.5).
//   7. Charge bonus (mass-based) + THROW, applied last so it scales on the
//      already-adjusted base. Skipped entirely when the defender is braced.
//
// Steps 0 and 2 are both multiplicative, so their placement relative to
// steps 3-6 does not change the total. They are applied early so the
// additive charge bonus in step 7 is added on top of the race-scaled base
// (momentum is physics, not weapon damage).
//
// Throw: on a qualifying charge hit, the defender gets an initial velocity
// proportional to the attacker's momentum and inverse-mass, capped, and
// multiplied by 1.5 if the defender is undead. MovementSystem integrates
// that velocity over the next few ticks — see MovementSystem._applyThrow.
// A dead defender is still thrown (corpse is launched).
//
// Brace (spearman vs charging cavalry):
//   A stationary spearman facing the charge deals counter damage back to
//   the charger FIRST. If that kills the charger, his charge never lands.
//   If he survives, the charge proceeds in full — bonus damage and throw
//   included — same as against an unbraced defender. Either way the
//   spearman's own brace then cools down for CombatConfig.brace
//   .counterCooldownTicks, so a column of riders only pays the counter
//   once per spearman before riding through.
//
// Attack cooldown:
//   baseMeleeCooldownTicks / attackSpeedMultiplier, floored at 1 tick.
//   The sword's attack-speed bonus is nullified against a spearman from the
//   front (cooldown falls back to the base 4 ticks).
//
// Routing soldiers neither attack nor defend — they flee.
export class CombatResolutionSystem {
  constructor(spatialGrid = null) {
    this.spatialGrid = spatialGrid;
    this._areaBuf = [];
    this.events = [];
    // Internal tick counter. Used only to gate tick-based cooldowns
    // (Blood Fury). Not exposed outside this class — the sim's global
    // tick order is not required anywhere in this system beyond
    // "cooldowns decrease by one each update()".
    this._tick = 0;
  }

  drainEvents() {
    const drained = this.events;
    this.events = [];
    return drained;
  }

  update(allSoldiers, unitsById) {
    this._tick++;
    const byId = new Map(allSoldiers.map(s => [s.id, s]));

    for (const attacker of allSoldiers) {
      if (!attacker.isAlive()) continue;

      // Stagger ticks down unconditionally, BEFORE any state gate.
      //
      // The previous implementation ticked this inside the 'engaged'
      // branch, which produced two bugs:
      //   1. An arrow-staggered soldier whose pre-stagger state was
      //      'marching'/'idle' was never ticked — they sat in 'staggered'
      //      forever with no melee action available to advance the timer.
      //   2. A melee-staggered soldier's state was set to 'staggered' by
      //      _resolveAttack, which immediately failed the `state !==
      //      'engaged'` gate above, so the tick block was unreachable for
      //      exactly the soldiers it was written for.
      //
      // On expiry, restore the state the soldier held when the stagger
      // landed (stateBeforeStagger) rather than hard-coding 'engaged',
      // so an out-of-combat stagger returns the soldier to marching/idle
      // and a melee stagger returns them to engaged. The `state ===
      // 'staggered'` check guards against a soldier who was knocked down
      // mid-stagger — their state is 'knockedDown' now, and we must not
      // clobber the knockdown by restoring the old logical state here.
      if (attacker.lastStandTicks > 0) attacker.lastStandTicks--;

      if (attacker.staggerTicksLeft > 0) {
        attacker.staggerTicksLeft--;
        if (attacker.staggerTicksLeft === 0 && attacker.state === 'staggered') {
          attacker.state = attacker.stateBeforeStagger || 'idle';
          attacker.stateBeforeStagger = null;
        }
      }

      if (attacker.braceCounterCooldownTicks > 0) attacker.braceCounterCooldownTicks--;
      if (attacker.chargeSpeedCapTicks > 0) attacker.chargeSpeedCapTicks--;
      if (attacker.chargeSwerveTicks > 0) attacker.chargeSwerveTicks--;

      // The timer runs whatever the state says: a man who breaks while down
      // still has to get up before he runs.
      if (attacker.state === 'knockedDown' || attacker.knockedDownTicksLeft > 0) {
        attacker.knockedDownTicksLeft--;
        if (attacker.knockedDownTicksLeft <= 0 && attacker.state === 'knockedDown') {
          attacker.state = 'idle';
        }
        continue;
      }

      if (attacker.state === 'routing' || attacker.state === 'shattered') continue;
      if (attacker.leaping) continue;

      // Which soldier is this attacker hitting this tick?
      //
      // An engaged soldier fights its persistent targetId, as before.
      // A marching or impetuous soldier whose ContactAttackSystem pass
      // found an enemy in its forward arc this tick fights that
      // transient contact instead. The soldier never leaves its
      // movement state: it walks and swings in the same tick, and
      // resumes pure movement the moment contact is lost.
      let defenderId;
      let isPassingAttack = false;
      if (attacker.state === 'engaged') {
        defenderId = attacker.targetId;
      } else if ((attacker.state === 'marching' || attacker.state === 'impetuous') &&
                 attacker.contactTargetId) {
        defenderId = attacker.contactTargetId;
        isPassingAttack = true;
      } else {
        continue;
      }

      const defender = defenderId ? byId.get(defenderId) : null;
      // Out of reach while he is in the air. The leap-landing grace beat
      // (CombatConfig.leap.untargetableTicks) blocks a NEW ordinary attack
      // the same way, but a charge (fast-moving attacker, same speed test
      // _resolveAttack uses for isCharging below) still lands — only a
      // charge, an arrow already in flight, or an area strike may hit him
      // during that beat; see TargetingSystem for the "no new acquisition"
      // half of this rule.
      if (defender && defender.isAlive()) {
        if (defender.leaping) continue;
        if (defender.leapUntargetableTicks > 0 &&
            attacker.currentSpeed < toSimSpeed(CombatConfig.charge.speedThreshold)) continue;
      }
      if (!defender || !defender.isAlive()) {
        if (isPassingAttack) {
          // Contact ended — target died or was removed. Clear the
          // contact so ContactAttackSystem can re-detect next tick.
          // The soldier keeps its state and continues its order.
          attacker.contactTargetId = null;
          attacker.contactChargeBonusSpent = false;
        } else {
          attacker.targetId = null;
          attacker.state = 'idle';
        }
        continue;
      }

      if (attacker.attackCooldownTicks > 0) {
        attacker.attackCooldownTicks--;
        continue;
      }

      // A raised spearman in the SECOND rank or deeper does not attack at
      // all. His role in the formation is wall depth, not contact — if he
      // cannot plant his shaft he adds nothing to the fight and, unlike a
      // front-rank man whose target is right in front of him, he has no
      // fallback swing. Front-rank raised spearmen still swing (at 0.65×
      // damage via _resolveAttack); they are the ones face-to-face with
      // the enemy, and a pole swung as a staff is still dangerous at
      // contact range.
      if (SpearWall.isSpearRaised(attacker) && (attacker.formationRank || 0) >= 1) {
        continue;
      }

      const evStart = this.events.length;
      this._resolveAttack(attacker, defender, unitsById);
      if (attacker.unitTypeDef.chargobBeast === true) {
        ChargobCharge.afterAttack(attacker, this.events, evStart);
      }
      attacker.fatigue = Math.max(0,
        attacker.fatigue
        - CombatConfig.fatigue.drainPerAttack * attacker.fatigueDrainMultiplier);
    }

    this._regenerateIdleFatigue(allSoldiers);
    this._regenerateRestingChampions(allSoldiers, unitsById);
    this._regenerate(allSoldiers);
  }

_resolveAttack(attacker, defender, unitsById, isOpportunistic = false) {
    // -------------------------------------------------------------------
    // TOOLTIP MIRROR
    //
    // The Weapon row's tooltip in UnitInfoPanel.WEAPON_TOOLTIPS describes
    // the outcomes produced below. Update the matching tooltip entry if
    // you change any of:
    //
    //   sword tooltip:
    //     - sword-vs-spearman-from-front: damage cut to 1/3 and the
    //       sword's attack-speed advantage nullified (the `frontalVsSpearman`
    //       branch, and the `baseSpeedMult` selection above it).
    //     - sword flanking an undead defender: instant kill that bypasses
    //       shield block entirely (the `flankingSwordVsUndead` branch).
    //     - the ×1.5 skeleton damage bonus on non-frontal-vs-spearman
    //       hits (the `SkeletonDamageModifiers.sword` branch).
    //
    //     The last two are SKIPPED when attacker.unitTypeDef carries
    //     noSwordSpecialistBonuses === true — the goblin slave's club
    //     is a sword for damage/to-hit/cadence, but not for blade
    //     bonuses. See the flag's doc at the top of _resolveAttack.
    //     The club tooltip (UnitInfoPanel.WEAPON_TOOLTIPS.club) is
    //     the player-facing mirror of that exception; keep the two in
    //     sync if the flag's scope ever widens.
    //
    //   club tooltip:
    //     - uses the sword's damage / to-hit / swing cadence, but
    //       strips both sword specialist bonuses (flanking-kill on
    //       undead, skeleton damage bonus).
    //     - the frontal-vs-spearman × 1/3 penalty still applies (a
    //       club is no better than a sword against a spear wall).
    //
    //   lance tooltip:
    //     - charge bonus damage scaling with attacker:defender mass ratio
    //       (the `isCharging` branch, gated on minMassRatioForKnockback).
    //     - throw + knockdown on a qualifying charge hit (see _applyThrow,
    //       called from the same branch).
    //
    // Per-weapon numeric values (damage, toHitMod, shieldDamage,
    // staggerThreshold) live in CombatConfig.WeaponMatchup — that file
    // carries its own TOOLTIP MIRROR note.
    // -------------------------------------------------------------------
    const matchup = WeaponMatchup[attacker.unitTypeDef.weaponMatchupKey ?? attacker.unitTypeDef.weaponType];
    if (!matchup) return;

    // --- Champion XP accrual ---------------------------------------------
    // Every melee attack roll credits XP to any champion involved —
    // attacker side when the champion swings, defender side when the
    // champion is swung at. Hit or miss, both directions. The diminishing
    // curve is applied by the campaign layer at battle end; the sim only
    // accumulates raw.
    //
    // soldierPowerCache is refreshed once per sim tick by
    // BattleSimulation._updateSoldierPowerCache and equals
    // (unit power / non-routing alive soldiers), so a swing at an elite
    // unit teaches the champion more than a swing at chaff.
    this._accrueChampionXp(attacker, defender);

    const angleOff = ShieldBlockCalculator.computeAngleOffShield(defender, attacker.pos);

    const isSword = attacker.unitTypeDef.weaponType === 'sword';
    // Per-type flag: strips the sword's BLADE-specific specialist
    // bonuses while leaving the sword's general combat tables in
    // place. Used by the goblin slave, whose club uses weaponType
    // 'sword' for the swing animation, damage, to-hit, and cadence,
    // but does not benefit from the two abilities that come from a
    // sharp blade:
    //   - the flanking kill against an undead defender
    //     (flankingSwordVsUndead below), and
    //   - the ×1.5 skeleton damage bonus
    //     (SkeletonDamageModifiers.sword).
    //
    // Everything else is unaffected by design — see the flag's doc on
    // UnitTypes.goblinSlave. In particular:
    //   - frontalVsSpearman STILL applies (a club is a bad answer to
    //     a spear wall, exactly like a sword);
    //   - the standard flank multipliers × 1.25 / × 1.5 still apply
    //     (weapon-agnostic — stripping them here would be a different
    //     rule from "remove sword-flavoured bonuses");
    //   - DIRTY_FIGHTING bonuses/maluses still apply — the slave
    //     CARRIES the property (its excludesProperties lists only
    //     EXPENDABLE), so club strikes get the goblin ×1.5 flank
    //     bonus and take the ×0.75 frontal penalty exactly as sword
    //     strikes do. The flag strips blade abilities, not
    //     dirty-fighting instincts.
    const noSwordSpecialistBonuses =
      attacker.unitTypeDef.noSwordSpecialistBonuses === true;
    const defenderIsSpearman = defender.unitTypeDef.weaponType === 'spear';

    // Spear wall cohesion is a FORMATION property, not a personal one.
    // For a spearman defender, flank geometry is measured against the
    // UNIT's formationFacing rather than the individual soldier's
    // facing — see CombatConfig.spearHandling.wallBrokenArcDeg for the
    // full rationale. A spearman who pivots to face a flanker does not
    // restore the wall.
    //
    // Non-spearman defenders keep the original soldier-facing angle and
    // the original 90-degree side threshold. This asymmetry is
    // deliberate: a swordsman's guard is a personal stance, a spearwall
    // is a formation.
    let angleForFlank = angleOff;
    let sideThresholdDeg = CombatConfig.flank.sideArcDeg;
    if (defenderIsSpearman) {
      angleForFlank = this._computeAngleOffUnitFacing(defender, attacker.pos, unitsById);
      sideThresholdDeg = CombatConfig.spearHandling.wallBrokenArcDeg;
    }

    // Note: no !SpearWall.isBroken(defender) check here any more. That was
    // a legacy gate from the pre-local-wall system, where isBroken tracked
    // a unit-average integrity curve. Under the local topology model, a
    // soldier whose own ground disrupts his footing raises his spear, and
    // isWallLocal (below) excludes him via isSpearRaised. A soldier whose
    // NEIGHBOURS are on bad ground has those neighbours raised, and
    // isWallLocal excludes him via the raised-neighbour rule. The old
    // isBroken check was doing the same job less accurately AND had a
    // hysteresis bug — a soldier who recovered from mud still had
    // spearWallBroken = true for ~6 s after leaving the mud, and so was
    // denied the anti-sword bonus even when he was back in a proper wall.
    const frontalVsSpearman =
      isSword && defenderIsSpearman && angleForFlank < sideThresholdDeg;

    // Local spear wall (see SpearWall.isWallLocal). The wall is now a
    // TOPOLOGY property, not a per-soldier blend: the defender is "in a
    // wall" only when his own shaft is down AND his existing left/right/
    // behind neighbours' shafts are also down. Attacking a wall from the
    // front then earns the anti-sword penalty; attacking a soldier whose
    // local wall is broken (or who is isolated) is ordinary combat.
    const wallStrength =
      (frontalVsSpearman && SpearWall.isWallLocal(defender, unitsById))
        ? UncannyApproach.wallEffectAgainst(attacker) : 0;

    // A short spearman attacking the front of a functioning local wall
    // swings slower (CombatConfig.shortSpear.frontalWallAttackSpeedMult).
    const attackerIsShortSpear = attacker.unitTypeDef.weaponType === 'shortSpear';
    const shortSpearIntoWall = attackerIsShortSpear
      && defenderIsSpearman
      && angleForFlank < sideThresholdDeg
      && SpearWall.isWallLocal(defender, unitsById);

    // Attacker combat mods. Generic: both the champion and the champion's
    // bodyguards (and any future captain) carry a combatMods object with
    // the same vocabulary. null means no mods.
    const championMods = attacker.combatMods || null;
    const championSpeedMult = championMods?.attackSpeedMult ?? 1;
const baseSpeedMult = frontalVsSpearman
      ? 1 + ((attacker.unitTypeDef.attackSpeedMultiplier ?? 1) - 1) * (1 - wallStrength)
      : (attacker.unitTypeDef.attackSpeedMultiplier ?? 1);
    // Fatigue-based slowdown. A fresh soldier (fatigue 100) has a
    // multiplier of 1.0 and swings at full speed; a fully exhausted
    // soldier (fatigue 0) swings at
    // CombatConfig.fatigue.minAttackSpeedMultiplierAtZeroFatigue —
    // 0.6, so a 4-tick spear swing stretches to 7 ticks and a 1.2x
    // sword's 3-tick swing stretches to 6 ticks. Linear in between,
    // mirroring the existing minBlockMultiplierAtZeroFatigue curve so
    // block chance and attack speed degrade together as stamina
    // drains. See Soldier.fatigueAttackSpeedMultiplier for the curve.
    //
    // Applied to speedMult (not to the cooldown directly) so the
    // clamp on the final cooldown — Math.max(1, Math.round(...)) — is
    // shared with the weapon and champion multipliers, and a slower
    // weapon with fatigue cannot produce a cooldown below 1.
    const fatigueSpeedMult = attacker.fatigueAttackSpeedMultiplier ?? 1.0;
    const shortSpearMult = shortSpearIntoWall
      ? CombatConfig.shortSpear.frontalWallAttackSpeedMult
      : 1;
    // Rooted (dwarven shield root): swings half as often while planted.
    const rootSpeedMult = attacker.rootActive ? CombatConfig.root.attackSpeedMult : 1;
    const speedMult = baseSpeedMult * championSpeedMult * fatigueSpeedMult * shortSpearMult * rootSpeedMult;
    attacker.attackCooldownTicks = Math.max(
      1,
      Math.round(CombatConfig.baseMeleeCooldownTicks / speedMult)
    );

    this.events.push({ type: 'attack', attackerId: attacker.id, defenderId: defender.id });

    // Second-rank spearmen get a chance to strike whoever just attacked
    // the man in front of them. Opportunistic strikes never trigger
    // further ones. A supporter who kills the attacker stops his swing.
    if (!isOpportunistic) {
      this._resolveSupportStrikes(attacker, defender, unitsById);
      if (!attacker.isAlive()) return;
    }

    if (attacker.unitTypeDef.areaStrike) {
      this._resolveAreaStrike(attacker, defender, matchup);
      return;
    }

    const chargeCfg = CombatConfig.charge;
    // Passing attackers (marching/impetuous with a live contact) get
    // the charge bonus exactly ONCE per contact — the moment of first
    // touch. Subsequent swings against the same enemy while contact
    // persists are normal melee attacks; the momentum is spent.
    // ContactAttackSystem resets contactChargeBonusSpent whenever the
    // contact target changes or contact is lost, so a genuinely fresh
    // contact charges again. Engaged attackers are unaffected by this
    // flag: for them, the natural decay of currentSpeed after the
    // first tick of engagement already makes charge a one-shot event.
    const isPassingAttack = attacker.state !== 'engaged';
    // Compare in one space: currentSpeed is SIM, config threshold is
    // DESIGN. See src/config/SpeedScale.js for the contract.
    const isCharging =
      attacker.currentSpeed >= toSimSpeed(chargeCfg.speedThreshold)
      && attacker.unitTypeDef.noChargeImpact !== true
      && (!isPassingAttack || !attacker.contactChargeBonusSpent);
    const massRatio = attacker.effectiveMass / defender.effectiveMass;
    // Pierce Spearwall (UnitTypes.pierceSpearwall — chargob beast, chargob
    // rider): not classed CAVALRY (so it gets none of the AI's cavalry
    // tactics), but it still interacts with the brace counter below, at a
    // steeper price (CombatConfig.brace.pierceCounterDamageMult).
    const pierceSpearwall = attacker.unitTypeDef.pierceSpearwall === true;
    const isChargingCavalry = (isCavalry(attacker.unitTypeDef) || pierceSpearwall) &&
      isCharging &&
      massRatio >= chargeCfg.minMassRatioForKnockback;

    if (isChargingCavalry) {
      const angleOffForLog = ShieldBlockCalculator.computeAngleOffShield(defender, attacker.pos);
      const wouldBrace = SpearBrace.assess(defender, attacker.pos, unitsById) > 0;
      AIDebugLog.braceOutcome(0, attacker.id, defender.id, wouldBrace, angleOffForLog);
    }

    const braceStrength = isChargingCavalry
      ? SpearBrace.assess(defender, attacker.pos, unitsById)
      : 0;
    // The counter lands first: a braced spearman reflects the charge
    // damage back onto the rider before the rider's own blow is resolved.
    // His brace then cools down (CombatConfig.brace.counterCooldownTicks)
    // whichever way this goes. If the rider dies to the counter, that's
    // the whole exchange — his charge never lands.
    //
    // A charger with Pierce Spearwall that survives always lands the
    // charge in full below (defenderBraced cleared) — at double the
    // counter damage. Any OTHER charger (ordinary cavalry) that survives
    // does NOT get to land it: a coin flip decides whether it grinds to a
    // dead stop or swerves off for a moment instead (_startChargeSwerve),
    // and defenderBraced stays true either way. This is what lets a
    // narrow chargob column punch a hole through the wall at a real cost,
    // while a lone ordinary rider still loses a head-on charge into a
    // braced spearman.
    let defenderBraced = braceStrength > 0;
    if (defenderBraced) {
      this._applyBraceCounter(defender, attacker, braceStrength, pierceSpearwall);
      defender.braceCounterCooldownTicks = CombatConfig.brace.counterCooldownTicks;
      this.events.push({ type: 'brace', attackerId: attacker.id, defenderId: defender.id });
      if (!attacker.isAlive()) return;

      if (pierceSpearwall) {
        defenderBraced = false;
      } else if (rand() < 0.5) {
        attacker.chargeSpeedCapMult = 0;
        attacker.chargeSpeedCapTicks = CombatConfig.brace.stopDurationTicks;
      } else {
        this._startChargeSwerve(attacker, defender);
      }
    }

    const hitRoll = rand();

    // --- To-hit chance ---------------------------------------------------
    // Base × matchup toHitMod × champion toHitMult (Killer Instinct) ×
    // Shoulder to Shoulder per-bodyguard bonus.
    let toHitChance = CombatConfig.baseToHitChance * matchup.toHitMod;
    if (championMods?.toHitMult) toHitChance *= championMods.toHitMult;
    if (attacker.shoulderToShoulderActive) {
      const allies = this._countLivingBodyguards(attacker, unitsById);
      toHitChance *= (1 + SHOULDER_TO_SHOULDER_PER_GUARD * allies);
    }
    toHitChance = Math.min(1, toHitChance);

    if (hitRoll > toHitChance) {
      this.events.push({ type: 'miss', attackerId: attacker.id, defenderId: defender.id });
      return;
    }

    // Flanking sword hit on an undead defender: the blade finds the gap
    // between ribs and the skeleton comes apart. Instant kill — no block
    // roll, no damage calc, no shield. The to-hit roll above still applies
    // (a miss is a miss), but a landed flanking sword strike does not
    // negotiate with bone. This is the mechanical payoff that makes swords
    // the anti-skeleton unit: a sword unit that successfully flanks an
    // undead spear line deletes it, which is the concrete reason to build
    // swords rather than more spears. Non-undead spear defenders are
    // unaffected — the frontal penalty / flank multiplier math runs
    // normally for them.
    const flankingSwordVsUndead =
      isSword && !noSwordSpecialistBonuses && defender.isUndead &&
      angleOff >= CombatConfig.flank.sideArcDeg;

    if (flankingSwordVsUndead) {
      defender.hp = 0;
      defender.state = 'dead';
      defender.targetId = null;
      this.events.push({ type: 'hit', attackerId: attacker.id, defenderId: defender.id });
      this.events.push({ type: 'death', defenderId: defender.id });
      AIDebugLog.combatHit(0, attacker.id, defender.id,
        defender.maxHp, 0, defender.maxHp);
      AIDebugLog.combatDeath(0, defender.id, defender.unitId);
      attacker.justKilled = true;
      attacker.killsThisBattle++;
      this._applyHealOnKill(attacker);
      this._applyRetaliation(attacker, defender);
      if (attacker.state === 'engaged') {
        attacker.targetId = null;
        attacker.state = 'idle';
      }
      // Flanking sword instant-kill is still a retinue kill — the raise
      // roll applies here too.
      this._maybeRaiseThrallFromKiller(attacker, defender);
      return;
    }

    defender.fatigue = Math.max(0,
      defender.fatigue
      - CombatConfig.fatigue.drainPerBlockAttempt * defender.fatigueDrainMultiplier);

    let blockChance = ShieldBlockCalculator.computeBlockChance(
      defender, attacker.pos, attacker.unitTypeDef.weaponType, true
    );
    if (isCharging) {
      blockChance *= (1 - chargeCfg.blockChancePenaltyWhileCharging);
    }

    const blocked = rand() < blockChance;

    if (blocked) {
      defender.shieldHp -= matchup.shieldDamage;
      this.events.push({ type: 'block', attackerId: attacker.id, defenderId: defender.id });

      if (defender.shieldHp <= 0) {
        defender.shieldHp = 0;
        defender.hasShield = false;
        this.events.push({ type: 'shieldBreak', defenderId: defender.id });
      }
      // A blocked attack still triggers Retaliation — the champion's
      // guard-and-punish is exactly this case.
      this._applyRetaliation(attacker, defender);
      // A blocked hit is still a physical collision — the charger's own
      // stride still checks against the defender's mass (see the matching
      // call below the throw/shove block for the unblocked path).
      if (isCharging) this._applyChargeImpactSlow(attacker, massRatio);
      return;
    }

    // --- Base damage -----------------------------------------------------
    let damage = matchup.damage;

    // A raised spearman fights as an individual, not as a wall: swinging
    // the shaft rather than thrusting it. All wall bonuses (brace,
    // second-rank support, frontal anti-sword) already require the spear
    // to be down and fail earlier in the resolution; this is only the
    // damage penalty on his own strikes. See SpearWallConfig.raisedDamageMult.
    if (SpearWall.isSpearRaised(attacker)) {
      damage *= SpearWallConfig.raisedDamageMult;
    }

    // Race: attacker-side outgoing damage multiplier, applied to the base
    // weapon damage. The matchup table remains the authority on a weapon's
    // BASE damage; the race scales it. Applied before the additive charge
    // bonus further down, so a charge's momentum bonus is added on top of
    // the race-scaled base (momentum is physics, not weapon damage).
    const attackerRaceMult = raceOfSoldier(attacker).damageMultiplier;
    if (attackerRaceMult !== 1.0) damage *= attackerRaceMult;

    // Race: defender-side incoming damage multiplier, keyed by the
    // attacker's weapon type. A PER-TYPE table (defined even as {}) wins
    // over the race-level table — used by hobgoblins to opt out of the
    // goblin spear resistance without changing the goblin race entry.
    const defenderTypeIncoming = defender.unitTypeDef.incomingDamageMultipliers;
    const defenderRaceIncoming = raceOfSoldier(defender).incomingDamageMultipliers;
    const incomingTable = (defenderTypeIncoming !== undefined)
      ? defenderTypeIncoming
      : defenderRaceIncoming;
    const raceIncomingMult = incomingTable[attacker.unitTypeDef.weaponType];
    if (raceIncomingMult !== undefined && raceIncomingMult !== 1.0) {
      damage *= raceIncomingMult;
    }

    // Rooted (dwarven shield root): -30% damage taken while planted.
    if (defender.rootActive) damage *= CombatConfig.root.damageTakenMult;

    // Skeleton-vs-weapon-type damage modifier. The per-type flag
    // noSwordSpecialistBonuses skips this branch entirely — a club
    // does not shatter bone the way a sword blade does. See the
    // flag's doc at the top of this method and on
    // UnitTypes.goblinSlave.
    //
    // Note the frontalVsSpearman guard is INDEPENDENT of the new
    // flag: even before this patch, a sword hitting a spearman from
    // the front skipped the skeleton bonus (the "this is a frontal
    // spear engagement, not a blade-on-bone kill" reading). The new
    // flag suppresses the branch in EVERY non-frontal-vs-spearman
    // case, not just the ones already suppressed.
    if (defender.isUndead && !frontalVsSpearman && !noSwordSpecialistBonuses) {
      const mod = SkeletonDamageModifiers[attacker.unitTypeDef.weaponType];
      if (mod !== undefined) damage *= mod;
    }

    if (frontalVsSpearman) {
      damage *= 1 - (1 - 1 / 3) * wallStrength;
    }

    // Short spearman's anti-cavalry bonus: unconditional now (no speed
    // gate — any cavalry-trait defender, charging or not), keyed on the
    // Cavalry trait (UnitTypes.cavalry) rather than the isCavalry() AI
    // class, and sharing the same number as the long spear wall's own
    // anti-cavalry bonus below (SpearWallConfig.wallVsCavalry).
    if (attackerIsShortSpear && defender.unitTypeDef.cavalry === true) {
      damage *= SpearWallConfig.wallVsCavalry.damageMult;
    }

    const defenderCategories = [];
    if (isCavalry(defender.unitTypeDef)) defenderCategories.push('cavalry');
    if (isLarge(defender.unitTypeDef)) defenderCategories.push('large');
    if (isGiant(defender.unitTypeDef)) defenderCategories.push('giant');
    for (const category of defenderCategories) {
      const catMods = DefenderCategoryDamageModifiers[category];
      if (catMods) {
        const mod = catMods[attacker.unitTypeDef.weaponType];
        if (mod !== undefined) damage *= mod;
      }
    }

    // Spear wall vs Cavalry trait (UnitTypes.cavalry): a spearman standing
    // in a functioning local wall hits anything carrying the trait harder,
    // on top of the ordinary spear-vs-cavalry-class bonus above. A lone,
    // unwalled spearman gets none of this — see SpearWallConfig.wallVsCavalry.
    if (attacker.unitTypeDef.weaponType === 'spear' &&
        defender.unitTypeDef.cavalry === true &&
        SpearWall.isWallLocal(attacker, unitsById)) {
      damage *= SpearWallConfig.wallVsCavalry.damageMult;
    }

    // Flank damage multipliers use angleForFlank — for a spearman
    // defender that is the unit-facing angle with wallBrokenArcDeg as
    // the side threshold; for everyone else it is the individual
    // soldier-facing angle with flank.sideArcDeg. Rear arc is
    // CombatConfig.flank.rearArcDeg in both cases (150).
    const flankCfg = CombatConfig.flank;
    if (angleForFlank >= flankCfg.rearArcDeg) {
      damage *= flankCfg.rearDamageMult;
    } else if (angleForFlank >= sideThresholdDeg) {
      damage *= flankCfg.sideDamageMult;
    }

    // DIRTY_FIGHTING property: a race that fights dirty trades frontal
    // damage for flank damage. Reuses angleForFlank / sideThresholdDeg
    // above so a spear defender's unit-facing wall geometry
    // (wallBrokenArcDeg) is honoured identically for the property as for
    // the flank multiplier.
    if (soldierHasProperty(attacker, Property.DIRTY_FIGHTING)) {
      const df = raceOfSoldier(attacker).dirtyFighting;
      if (df) {
        if (angleForFlank >= sideThresholdDeg) {
          damage *= (df.flankDamageMult ?? 1.0);
        } else {
          damage *= (df.frontalDamageMult ?? 1.0);
        }
      }
    }

    if (isCharging && massRatio >= chargeCfg.minMassRatioForKnockback && !defenderBraced) {
      if (isPassingAttack) attacker.contactChargeBonusSpent = true;
      let bonusDamage = (massRatio - 1) * chargeCfg.bonusDamagePerMassRatio;

      if (defender.isUndead) {
        bonusDamage *= chargeCfg.skeletonChargeDamageMult;
      }

      damage += bonusDamage;

      this._applyThrow(attacker, defender);

      defender.state = 'knockedDown';
      defender.knockedDownTicksLeft = chargeCfg.knockedDownDurationTicks + chargeCfg.getUpTicks;
      this.events.push({ type: 'knockdown', attackerId: attacker.id, defenderId: defender.id });
    }

    // Non-charge mass shove: a heavy attacker shoves a lighter defender on
    // any unblocked hit, charge or not. One-tick nudge, not a throw.
    if (!isCharging &&
        !defenderBraced &&
        massRatio >= chargeCfg.minMassRatioForKnockback) {
      const shove = (massRatio - 1) * chargeCfg.normalShovePerMassRatio;
      const capped = Math.min(chargeCfg.maxNormalShove, shove);
      this._applyNudge(attacker, defender, capped);
    }

    // Momentum check: a landed charge hit costs the charger speed, scaled
    // by how the two soldiers' masses compare — modelled as a crude
    // inelastic collision (see CombatConfig.charge.impactSlowDurationTicks).
    // Runs after the throw above so the throw itself is still sized off
    // the charger's full pre-impact speed; only the charger's OWN
    // continuing speed is checked here. Applied on every landed hit, not
    // only ones that clear the knockback mass ratio, so an evenly-matched
    // charge still visibly checks the charger's stride.
    if (isCharging) this._applyChargeImpactSlow(attacker, massRatio);

    // --- Officers ---------------------------------------------------------
    if (attacker.officer) damage *= OfficerStats[attacker.officer.rank].damageMult;

    // --- Champion attack damage mods -------------------------------------
    // Applied AFTER every base multiplier so a +2 flat is genuinely +2 on
    // top of everything, and multiplies stack on the current total.
    if (championMods) {
      if (championMods.outgoingDamageMult) damage *= championMods.outgoingDamageMult;
      if (championMods.flatDamage) damage += championMods.flatDamage;

      if (championMods.lowHpDamageMult
          && attacker.maxHp > 0
          && attacker.hp / attacker.maxHp < (championMods.lowHpThreshold ?? 0.3)) {
        damage *= championMods.lowHpDamageMult;
      }

      if (championMods.routingTargetDamageMult
          && (defender.state === 'routing' || defender.state === 'shattered')) {
        damage *= championMods.routingTargetDamageMult;
      }
    }

    // Shoulder to Shoulder damage bonus (bodyguards only).
    if (attacker.shoulderToShoulderActive) {
      const allies = this._countLivingBodyguards(attacker, unitsById);
      damage *= (1 + SHOULDER_TO_SHOULDER_PER_GUARD * allies);
    }

    // --- Champion striker marking ----------------------------------------
    // A soldier who strikes a champion in melee is marked for the rest of
    // the battle. When later killed by that same champion (see
    // _maybeRaiseThrall), the Blood Thrall skill raises them at 100%
    // chance instead of the base 10%. Marking lives on the attacker, keyed
    // by champion soldier id, so multiple champions (or future captains)
    // are each tracked independently.
    if (defender.isChampion) {
      if (!attacker.championStruck) attacker.championStruck = new Set();
      attacker.championStruck.add(defender.id);
    }

    // --- Defender combat mods (Thick Skin, Interpose) --------------------
    // Generic read — a champion, a captain, or anyone else carrying a
    // combatMods object with these keys gets the effect.
    //
    // Declared BEFORE the Blood Fury counter-blast below: the blast
    // handler takes defenderMods as an argument, and an earlier revision
    // declared this after the call site — which put the reference in the
    // temporal dead zone and threw a ReferenceError on every melee hit
    // against a champion.
    const defenderMods = defender.combatMods || null;

    // --- Blood Fury counter-blast ----------------------------------------
    // Triggered when the champion defender takes a melee hit while below
    // the skill's HP threshold and the cooldown has expired. Fires BEFORE
    // the primary damage is applied so the blast and the hit resolve on
    // the same tick — the attacker gets their swing in, then gets
    // counter-punched. Uses the charge formula (damage, knockback, throw,
    // knockdown) driven off the champion's mass × blastMassMult.
    if (defender.isChampion) {
      this._maybeFireBloodFury(defender, attacker, defenderMods, unitsById);
    }

    if (defenderMods?.damageTakenFlat) {
      damage = Math.max(1, damage - defenderMods.damageTakenFlat);
    }

    // --- Interpose --------------------------------------------------------
    // Champion-only redirect. On a successful unblocked hit against the
    // champion, roll once; on success, a nearby healthy bodyguard takes
    // the damage instead. Retaliation still fires — the attacker chose to
    // strike the champion, and the champion's guard answers regardless of
    // who absorbed the blow.
    if (defender.isChampion && defenderMods?.interposeChance) {
      const bodyguard = this._findInterposeBodyguard(defender, unitsById);
      if (bodyguard && rand() < defenderMods.interposeChance) {
        this._applyDamageToSoldier(bodyguard, damage, attacker, matchup);
        this._applyRetaliation(attacker, defender);
        if (!bodyguard.isAlive()) this._applyHealOnKill(attacker);
        return;
      }
    }

    this._applyDamageToSoldier(defender, damage, attacker, matchup);

    // --- Wide Arc ---------------------------------------------------------
    // Champion-only splash. Pick one other enemy in engagement range of
    // the attacker (excluding the primary target) and apply a fraction of
    // the primary damage, whether or not the primary target survived.
    if (championMods?.wideArcFraction) {
      const splash = this._findWideArcTarget(attacker, defender, unitsById);
      if (splash) {
        this._applyDamageToSoldier(
          splash,
          damage * championMods.wideArcFraction,
          attacker,
          matchup
        );
        if (!splash.isAlive()) this._applyHealOnKill(attacker);
      }
    }

    // --- Retaliation ------------------------------------------------------
    this._applyRetaliation(attacker, defender);

    // --- Heal on kill -----------------------------------------------------
    if (!defender.isAlive()) this._applyHealOnKill(attacker);
  }

  // One-tick nudge. Used for the small non-charge shove.
// Angle from the DEFENDER'S UNIT formationFacing to the attacker, in
  // degrees. Same convention as ShieldBlockCalculator.computeAngleOffShield
  // (0 = directly ahead of the facing direction, 180 = directly behind),
  // but the reference direction is the unit's facing, not the soldier's.
  //
  // Used only for spearwall coherence — the wall is a formation property,
  // so the reference is the formation's facing. Falls back to the
  // soldier's facing if the unit lookup misses (defensive; should never
  // happen in normal play).
  _computeAngleOffUnitFacing(defender, attackerPos, unitsById) {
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
  }

  // One-tick nudge. Used for the small non-charge shove.
  _applyNudge(attacker, defender, distance) {
    const dx = defender.pos.x - attacker.pos.x;
    const dz = defender.pos.z - attacker.pos.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist <= 0.001) return;

    defender.pos.x += (dx / dist) * distance;
    defender.pos.z += (dz / dist) * distance;
  }

// Second-rank spearmen strike back at an enemy who just attacked `defender`.
  // Each eligible supporter rolls SpearWallConfig.supportStrike.chance. The roll
  // spends his attack cooldown whether or not it succeeds, so he gets at most one
  // opportunity per swing cadence. A success is an ordinary attack (blocks, flank
  // rules and damage all apply) that cannot trigger further support strikes.
  _resolveSupportStrikes(attacker, defender, unitsById) {
    if (!this._supportBuf) this._supportBuf = [];
    const supporters = SecondRankSupport.collect(defender, attacker, unitsById, this._supportBuf);
    const chance = SpearWallConfig.supportStrike.chance * UncannyApproach.wallEffectAgainst(attacker);

    for (let i = 0; i < supporters.length; i++) {
      if (!attacker.isAlive()) break;
      const s = supporters[i];
      if (s.unitTypeDef.weaponType !== 'spear') continue;
      if (s.attackCooldownTicks > 0) continue;

      s.attackCooldownTicks = this._baseCooldownTicks(s);
      if (rand() >= chance) continue;

      this._resolveAttack(s, attacker, unitsById, true);
      s.fatigue = Math.max(0,
        s.fatigue - CombatConfig.fatigue.drainPerAttack * s.fatigueDrainMultiplier);
    }
  }

  // Plain melee cooldown of a soldier (weapon speed and fatigue, none of the
  // situational modifiers _resolveAttack adds).
  _baseCooldownTicks(soldier) {
    const speed = (soldier.unitTypeDef.attackSpeedMultiplier ?? 1) *
      (soldier.fatigueAttackSpeedMultiplier ?? 1);
    return Math.max(1, Math.round(CombatConfig.baseMeleeCooldownTicks / speed));
  }

  // Area strike (giant club): one to-hit roll, then every enemy within
  // areaStrike.radius of the target is struck and flung by mass. A shield
  // saves the HP but not the footing.
  _resolveAreaStrike(attacker, defender, matchup) {
    if (rand() > Math.min(1, CombatConfig.baseToHitChance * matchup.toHitMod)) {
      this.events.push({ type: 'miss', attackerId: attacker.id, defenderId: defender.id });
      return;
    }
    const { mass, radius } = attacker.unitTypeDef.areaStrike;
    const weaponType = attacker.unitTypeDef.weaponType;
    const chargeCfg = CombatConfig.charge;
    const cx = defender.pos.x;
    const cz = defender.pos.z;
    // Snapshot first: the strike throws and kills while we go.
    const victims = [defender];
    if (this.spatialGrid) {
      for (const s of this.spatialGrid.queryNearbyInto(this._areaBuf, cx, cz, 1)) {
        if (s === defender || s.teamId === attacker.teamId || !s.isAlive() || s.leaping) continue;
        const dx = s.pos.x - cx;
        const dz = s.pos.z - cz;
        if (dx * dx + dz * dz <= radius * radius) victims.push(s);
      }
    }

    for (const victim of victims) {
      const ratio = mass / victim.effectiveMass;
      const blocked = rand() < ShieldBlockCalculator.computeBlockChance(victim, attacker.pos, weaponType, true);

      if (ratio >= chargeCfg.minMassRatioForKnockback) {
        this._applyFling(attacker, victim, blocked ? ratio * 0.5 : ratio);
        victim.state = 'knockedDown';
        victim.knockedDownTicksLeft = chargeCfg.knockedDownDurationTicks + chargeCfg.getUpTicks;
        this.events.push({ type: 'knockdown', attackerId: attacker.id, defenderId: victim.id });
      } else {
        this._applyNudge(attacker, victim,
          Math.min(chargeCfg.maxNormalShove, ratio * chargeCfg.normalShovePerMassRatio));
      }

      if (blocked) {
        victim.shieldHp -= matchup.shieldDamage;
        this.events.push({ type: 'block', attackerId: attacker.id, defenderId: victim.id });
        if (victim.shieldHp <= 0) {
          victim.shieldHp = 0;
          victim.hasShield = false;
          this.events.push({ type: 'shieldBreak', defenderId: victim.id });
        }
        continue;
      }

      let damage = matchup.damage * raceOfSoldier(attacker).damageMultiplier;
      const incoming = victim.unitTypeDef.incomingDamageMultipliers
        ?? raceOfSoldier(victim).incomingDamageMultipliers;
      damage *= incoming[weaponType] ?? 1;
      if (victim.rootActive) damage *= CombatConfig.root.damageTakenMult;
      if (victim.isUndead) damage *= SkeletonDamageModifiers[weaponType] ?? 1;
      if (victim.combatMods?.damageTakenFlat) {
        damage = Math.max(1, damage - victim.combatMods.damageTakenFlat);
      }
      this._applyDamageToSoldier(victim, damage, attacker, matchup);
      if (!victim.isAlive()) this._applyHealOnKill(attacker);
    }
  }

  // Throw directly away from the striker, proportional to the mass ratio.
  _applyFling(attacker, victim, ratio) {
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
  }

// Momentum check on a landed charge hit (see CombatConfig.charge
  // .impactSlowDurationTicks for the rationale). Crude inelastic-collision
  // model: the charger keeps speed fraction (massRatio - 1) / (massRatio + 1),
  // clamped to [0, 1] so a lighter-or-equal-mass target stops the charger
  // rather than throwing it into reverse. chargeSpeedCapTicks/Mult are read
  // by MovementSystem to cap the soldier's step size for a short window
  // after impact, after which it accelerates back to normal.
  _applyChargeImpactSlow(attacker, massRatio) {
    const retain = Math.max(0, Math.min(1, (massRatio - 1) / (massRatio + 1)));
    attacker.currentSpeed *= retain;
    attacker.chargeSpeedCapMult = retain;
    attacker.chargeSpeedCapTicks = CombatConfig.charge.impactSlowDurationTicks;
  }

  // Coin-flip outcome B for an ordinary charger (no Pierce Spearwall) that
  // survives a brace counter (see _resolveAttack): instead of landing the
  // charge, the horse bolts sideways for swerveDurationTicks. Direction is
  // perpendicular to the attacker's current facing, side picked at random.
  // MovementSystem.js reads chargeSwerveTicks/Dir each tick and overrides
  // normal order-following while it counts down; targetId/state are left
  // untouched so the attacker's own AI simply resumes once it hits zero.
  _startChargeSwerve(attacker, defender) {
    const fx = Math.sin(attacker.facing);
    const fz = Math.cos(attacker.facing);
    const side = rand() < 0.5 ? 1 : -1;
    attacker.chargeSwerveDir.x = -fz * side;
    attacker.chargeSwerveDir.z = fx * side;
    attacker.chargeSwerveTicks = CombatConfig.brace.swerveDurationTicks;
  }

// Charge throw: gives the defender a real velocity that MovementSystem
  // integrates over the next few ticks. Distance scales with attacker
  // momentum and inverse defender mass; skeletons fly further.
  _applyThrow(attacker, defender) {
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
  }

  // -------------------------------------------------------------------
  // TOOLTIP MIRROR
  //
  // The spear tooltip in UnitInfoPanel.WEAPON_TOOLTIPS describes the
  // brace mechanic. Update it if you change any of:
  //
  //   - the brace conditions below (stationary this tick, facing within
  //     CombatConfig.brace.frontalArcDeg, spear not raised, brace not on
  //     cooldown),
  //   - the outcome in _applyBraceCounter and the caller in _resolveAttack
  //     — the charger takes counter damage first. A charger that dies to
  //     it has his charge bonus/throw cancelled outright. A Pierce
  //     Spearwall charger (UnitTypes.pierceSpearwall) that survives lands
  //     the charge in full, at double counter damage. Any OTHER charger
  //     that survives does NOT land it: a coin flip between stopping dead
  //     or swerving off instead (_startChargeSwerve),
  //   - the flank geometry in _computeAngleOffUnitFacing — a spearwall
  //     is measured against the unit's formationFacing, not the
  //     individual soldier's facing, so pivoting a single spearman does
  //     not restore the wall.
  // -------------------------------------------------------------------
_isBracedSpearman(spearman, chargerPos, unitsById) {
    return SpearBrace.assess(spearman, chargerPos, unitsById) > 0;
  }

_applyBraceCounter(spearman, charger, braceStrength = 1, pierceSpearwall = false) {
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
    this.events.push({ type: 'braceCounter', attackerId: spearman.id, defenderId: charger.id });

    if (charger.hp <= 0 && !holdsOn(charger)) {
      charger.hp = 0;
      charger.state = 'dead';
      charger.targetId = null;
      this.events.push({ type: 'death', defenderId: charger.id });
      spearman.justKilled = true;
      spearman.killsThisBattle++;
      // A bracing spearman in the champion's retinue counts as a retinue
      // kill - the roll runs through the same path as any other.
      this._maybeRaiseThrallFromKiller(spearman, charger);
    }
  }

// --- Champion / bodyguard helpers --------------------------------------

  // Raw in-battle XP accrual. Called once per attack roll, before any
  // hit/miss resolution. Both directions credit independently: the
  // attacker earns from the defender's soldier-power read, the defender
  // earns from the attacker's. Zero-power reads (a unit with no fighters)
  // contribute nothing, which is correct — swinging at corpses teaches
  // nothing.
  _accrueChampionXp(attacker, defender) {
    // Every soldier accrues combat XP from every melee attack roll — as
    // attacker (against the defender's per-soldier power) and as
    // defender (against the attacker's). The field is named
    // `championXpRaw` because the champion's personal progression reads
    // the same field; the campaign layer ALSO sums it across every
    // soldier of a unit to drive unit-level progression. One accrual
    // site, two consumers.
    //
    // The ungating matters: when only champions accrued, the unit XP
    // system had no source. Now a levelled-up unit is simply one whose
    // soldiers did a lot of fighting.
    const mult = CombatConfig.championXpPerSoldierPower;
    let attackerGain = 0;
    let defenderGain = 0;

    // Routing / shattered soldiers give one-third of their non-routing
    // XP rate. See BattleSimulation._updateSoldierPowerCache for where
    // routingXpCache is populated. Rationale: isBattleOver() counts
    // routing soldiers as still fighting (they may rally), so the sim
    // keeps running while the attacker pursues them — but a fleeing
    // enemy is not defending itself, so each swing teaches less. The
    // fallback covers a resumed save from before this field existed.
    const defenderRate = (defender.state === 'routing' || defender.state === 'shattered')
      ? (defender.routingXpCache ?? ((defender.soldierPowerCache || 0) / 3))
      : defender.soldierPowerCache;
    if (defenderRate > 0) {
      attackerGain = defenderRate * mult;
      attacker.championXpRaw += attackerGain;
    }

    const attackerRate = (attacker.state === 'routing' || attacker.state === 'shattered')
      ? (attacker.routingXpCache ?? ((attacker.soldierPowerCache || 0) / 3))
      : attacker.soldierPowerCache;
    if (attackerRate > 0) {
      defenderGain = attackerRate * mult;
      defender.championXpRaw += defenderGain;
    }

    // Retinue champion XP share. A blood guard's combat XP is credited
    // half to the champion they guard, on top of the guard's own
    // accrual — the champion learns from their retinue's fighting.
    //
    // An orphaned mount shares the same rate: even after its rider dies
    // the beast still answers to the champion, and its fighting teaches
    // the champion just as a living guard's did. The mount is not a
    // bodyguard (see OrphanedMountSystem) so it must be admitted
    // explicitly — isBodyguard alone would exclude it.
    //
    // The champion's own contributions are already covered by the base
    // accrual above (their own championXpRaw is the field being
    // incremented), so this branch only fires for non-champion soldiers
    // carrying a championRef. It never double-counts.
    const attackerSharesXp =
      (attacker.isBodyguard || attacker.isRiderlessMount)
      && attacker.championRef && attackerGain > 0;
    if (attackerSharesXp) {
      attacker.championRef.championXpRaw +=
        attackerGain * BODYGUARD_CHAMPION_XP_SHARE;
    }
    const defenderSharesXp =
      (defender.isBodyguard || defender.isRiderlessMount)
      && defender.championRef && defenderGain > 0;
    if (defenderSharesXp) {
      defender.championRef.championXpRaw +=
        defenderGain * BODYGUARD_CHAMPION_XP_SHARE;
    }
  }

  // Count of living bodyguards in the source soldier's unit, EXCLUDING the
  // source soldier. Used by Shoulder to Shoulder: the bonus scales with
  // other bodyguards, so 3 bodyguards alive and one swinging gives +8%
  // (2 others × 4%), not +12%.
  _countLivingBodyguards(sourceSoldier, unitsById) {
    const unit = unitsById ? unitsById.get(sourceSoldier.unitId) : null;
    if (!unit) return 0;
    let n = 0;
    for (const s of unit.soldiers) {
      if (s === sourceSoldier) continue;
      if (!s.isAlive()) continue;
      if (!s.isBodyguard) continue;
      n++;
    }
    return n;
  }

  // Pick a bodyguard to absorb the champion's incoming hit. Criteria: same
  // unit, alive, above 30% HP, and within INTERPOSE_RADIUS of the
  // champion. Returns null if no candidate qualifies.
  _findInterposeBodyguard(champion, unitsById) {
    const INTERPOSE_RADIUS_SQ = 1.5 * 1.5;
    const unit = unitsById ? unitsById.get(champion.unitId) : null;
    if (!unit) return null;
    const candidates = [];
    for (const s of unit.soldiers) {
      if (s === champion) continue;
      if (!s.isAlive()) continue;
      if (!s.isBodyguard) continue;
      if (s.maxHp > 0 && s.hp / s.maxHp <= 0.3) continue;
      const dx = s.pos.x - champion.pos.x;
      const dz = s.pos.z - champion.pos.z;
      if (dx * dx + dz * dz > INTERPOSE_RADIUS_SQ) continue;
      candidates.push(s);
    }
    if (candidates.length === 0) return null;
    return candidates[Math.floor(rand() * candidates.length)];
  }

  // Pick one other enemy soldier within engagement range of the attacker
  // for Wide Arc splash. Excludes the primary defender and any same-team
  // soldier. Nearest wins; returns null if none qualifies.
  _findWideArcTarget(attacker, primaryDefender, unitsById) {
    const rangeSq = CombatConfig.engagementRange * CombatConfig.engagementRange;
    let best = null;
    let bestDistSq = Infinity;
    for (const [, unit] of unitsById) {
      if (unit.teamId === attacker.teamId) continue;
      for (const s of unit.soldiers) {
        if (!s.isAlive()) continue;
        if (s === primaryDefender) continue;
        if (s === attacker) continue;
        const dx = s.pos.x - attacker.pos.x;
        const dz = s.pos.z - attacker.pos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > rangeSq) continue;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          best = s;
        }
      }
    }
    return best;
  }

  // Blood Rite: heal the attacker on a kill. No per-battle cap — the
  // skill's healOnKill value is applied every kill, every time. Reads
  // combatMods.healOnKill. The per-battle accumulator
  // championHealUsedThisBattle is still maintained for display purposes
  // (a future UI can report "healed X this battle") but nothing gates
  // on it.
  _applyHealOnKill(attacker) {
    const mods = attacker.isChampion ? attacker.combatMods : null;
    if (!mods || !mods.healOnKill) return;
    attacker.hp = Math.min(attacker.maxHp, attacker.hp + mods.healOnKill);
    attacker.championHealUsedThisBattle =
      (attacker.championHealUsedThisBattle || 0) + mods.healOnKill;
  }

  // Retaliation: when a champion defender is struck by `attacker`, the
  // attacker takes retaliationDamage. Fires on blocked AND unblocked
  // attacks (guard-and-punish), but never fires when the defender IS the
  // attacker (impossible by construction) or when the champion is already
  // dead. Does NOT recurse — retaliation damage never triggers a further
  // retaliation from the attacker.
  _applyRetaliation(attacker, defender) {
    const mods = defender.isChampion ? defender.combatMods : null;
    if (!mods || !mods.retaliationDamage) return;
    if (!attacker.isAlive()) return;
    if (attacker === defender) return;

    attacker.hp -= mods.retaliationDamage;
    if (attacker.hp <= 0 && !holdsOn(attacker)) {
      attacker.hp = 0;
      attacker.state = 'dead';
      attacker.targetId = null;
      this.events.push({ type: 'death', defenderId: attacker.id });
      AIDebugLog.combatDeath(0, attacker.id, attacker.unitId);
      defender.justKilled = true;
      defender.killsThisBattle++;
      // Retaliation only fires from the champion (see the isChampion
      // gate at the top of this method), so the champion is the killer
      // and the champion-tier raise chance applies.
      this._maybeRaiseThrall(defender, attacker, 'champion');
      // The retaliating blow can also be the champion's last act.
      if (defender.isAlive()) this._applyHealOnKill(defender);
    }
  }

// Blood Fury: the champion's area counter-blast when struck in melee below
  // the skill's HP threshold. Hits every enemy within
  // CombatConfig.bloodFury.radius. Uses the charge formula (see _applyThrow
  // and the charge block in _resolveAttack), but driven off an effective
  // mass that is the champion's own mass multiplied by the skill's
  // blastMassMult.
  //
  // Fires at most once per CombatConfig.bloodFury.cooldownTicks, tracked
  // per-soldier on bloodFuryCooldownUntil. Each enemy killed by the blast
  // runs the normal kill-credit path (killsThisBattle++, justKilled,
  // healOnKill if the champion has Blood Rite).
// Blood Fury (champion low-HP area blast) lives in BloodFury.js — these
  // three stay as thin wrappers since applyBloodFuryArea/applyBloodFuryBlast
  // are also called directly by the debug cheat (CheatKeyActions.js).
_maybeFireBloodFury(defender, attacker, defenderMods, unitsById) {
    return BloodFury.maybeFire(this, defender, attacker, defenderMods, unitsById);
  }

  applyBloodFuryArea(champion, unitsById, blastMass, radius, origin = champion, alwaysHit = null) {
    return BloodFury.applyArea(this, champion, unitsById, blastMass, radius, origin, alwaysHit);
  }

  applyBloodFuryBlast(champion, target, blastMass, origin = champion) {
    return BloodFury.applyBlast(this, champion, target, blastMass, origin);
  }

// Shared damage application for the primary hit, the Wide Arc splash,
  // and the Interpose redirect. Handles HP subtraction, the hit event,
  // stagger, and death. `matchup` is passed so the stagger threshold can
  // be read without a fresh table lookup.
  _applyDamageToSoldier(defender, damage, attacker, matchup) {
    defender.hp -= damage;
    this.events.push({ type: 'hit', attackerId: attacker.id, defenderId: defender.id });
    AIDebugLog.combatHit(0, attacker.id, defender.id, damage,
      Math.max(0, defender.hp), defender.maxHp);

    if (defender.state !== 'knockedDown' &&
        matchup &&
        matchup.damage >= matchup.staggerThreshold) {
      // Only snapshot on a FRESH stagger. A re-stagger while already
      // staggered must not overwrite stateBeforeStagger with 'staggered'
      // itself, or the restore-on-expiry would land on 'staggered' with
      // a zeroed timer and the soldier would be stuck.
      if (defender.state !== 'staggered') {
        defender.stateBeforeStagger = defender.state;
      }
      defender.state = 'staggered';
      defender.staggerTicksLeft = defender.staggerDurationTicks;
      this.events.push({ type: 'stagger', defenderId: defender.id });
    }

    if (defender.hp <= 0 && !holdsOn(defender)) {
      // A charging chargob beast keeps charging for a moment after a lethal blow.
      if (defender.chargeActive === true && ChargobCharge.deathThroes(defender)) return;
      // Orphaned Mount: intercept the death of a mounted blood guard
      // whose champion has the skill. On a successful roll the beast
      // survives its rider — the dying guard's mount is hidden (the
      // rider topples alone; see SoldierView.sync), and a NEW riderless-
      // mount unit is queued to spawn in BattleSimulation's post-combat
      // pass.
      //
      // Rolled once per killing blow, only on live riders that are not
      // themselves mounts. A mount that later dies rolls nothing.
      //
      // The dying guard is NOT skipped from death processing — it still
      // dies, still yields kill credit, still triggers Blood Debt and
      // Blood Thrall as any other bodyguard death. The orphaned mount is
      // an ADDITIONAL consequence of the death, not a replacement.
      if (defender.isBodyguard
          && defender.championRef
          && !defender.isRiderlessMount) {
        const champMods = defender.championRef.combatMods;
        if (champMods?.orphanedMountChance
            && rand() < champMods.orphanedMountChance) {
          defender.hideMount = true;
          if (!this.pendingMounts) this.pendingMounts = [];
          this.pendingMounts.push({
            championRef: defender.championRef,
            teamId: defender.teamId,
            // Unit the beast joins. The mount stays IN the warlord's
            // retinue — see BloodThrallSystem._spawnMount.
            unitId: defender.unitId,
            sourceTypeDef: defender.unitTypeDef,
            pos: { x: defender.pos.x, z: defender.pos.z },
            facing: defender.facing,
          });
        }
      }

      defender.hp = 0;
      defender.state = 'dead';
      defender.targetId = null;
      this.events.push({ type: 'death', defenderId: defender.id });
      AIDebugLog.combatDeath(0, defender.id, defender.unitId);
      attacker.justKilled = true;
      attacker.killsThisBattle++;
      if (attacker.state === 'engaged') {
        attacker.targetId = null;
        attacker.state = 'idle';
      }

      // Blood Debt: if the dead soldier was a blood guard of a champion
      // who has unlocked the skill, heal that champion to full.
      if (defender.isBodyguard && defender.championRef) {
        const champ = defender.championRef;
        const champMods = champ.combatMods;
        if (champMods?.healOnGuardDeath && champ.isAlive()) {
          champ.hp = champ.maxHp;
        }
      }

      // Blood Thrall: any kill by the champion or a bodyguard of the
      // champion's retinue rolls to raise the dead enemy as a thrall.
      // Marked soldiers — those who have struck the champion in melee —
      // roll at the higher marked chance.
      this._maybeRaiseThrallFromKiller(attacker, defender);
    }
  }

  // Blood Thrall raise. Called from the kill branches of _applyDamageToSoldier,
  // _maybeFireBloodFury, and _applyRetaliation. The raise chance depends on
  // WHO landed the killing blow:
  //
  //   killerRole === 'champion' — the champion personally killed the target.
  //   killerRole === 'retinue'  — a blood guard (or a riderless mount still
  //                               answering to the champion) landed the blow.
  //
  // Marked soldiers — those who struck the champion in melee earlier in
  // the battle (see the championStruck set) — roll against the higher
  // marked chance for their role. The four chance values come from the
  // skill's effect table; see ChampionSkills.SKILL_TREES.blood_magic.
  //
  // Queues the raise; the actual spawn happens in BattleSimulation's post-
  // combat pass so the sim's unit list is not mutated mid-iteration.
  //
  // Queue format: { championId, championRef, teamId, sourceTypeId,
  //                 sourceTypeDef, sourceIsUndead, pos, statMult }.
  _maybeRaiseThrall(champion, deadSoldier, killerRole = 'champion') {
    const mods = champion.combatMods;
    if (!mods) return;

    const isChampionKill = killerRole === 'champion';
    const baseChance = isChampionKill
      ? mods.bloodThrallChampionBaseChance
      : mods.bloodThrallRetinueBaseChance;
    if (!(baseChance > 0)) return;

    const marked = deadSoldier.championStruck
      && deadSoldier.championStruck.has(champion.id);
    const markedChance = isChampionKill
      ? mods.bloodThrallChampionMarkedChance
      : mods.bloodThrallRetinueMarkedChance;
    const chance = marked ? (markedChance ?? baseChance) : baseChance;
    if (rand() >= chance) return;

    if (!this.pendingThralls) this.pendingThralls = [];
    this.pendingThralls.push({
      championId: champion.id,
      championRef: champion,
      teamId: champion.teamId,
      sourceTypeId: deadSoldier.unitTypeDef?.id || null,
      sourceTypeDef: deadSoldier.unitTypeDef,
      sourceIsUndead: !!deadSoldier.isUndead,
      pos: { x: deadSoldier.pos.x, z: deadSoldier.pos.z },
      statMult: mods.bloodThrallStatMult ?? 0.5,
    });
  }

// Convenience wrapper. Resolves a killer — the champion himself or one
  // of his bodyguards — to the champion whose skill governs the raise,
  // then rolls. Silent for anyone outside a champion's retinue (a normal
  // soldier, an archer, a captain without a champion). This is what makes
  // "killed by the retinue" work: a bodyguard's kill rolls against the
  // champion's Blood Thrall skill exactly as the champion's own kill
  // would.
  _maybeRaiseThrallFromKiller(killer, deadSoldier) {
    if (!killer) return;
    if (killer.isChampion) {
      this._maybeRaiseThrall(killer, deadSoldier, 'champion');
    } else if (killer.championRef) {
      // Anybody carrying a championRef counts — a bodyguard, or an
      // orphaned mount whose beast still answers to its dead rider's
      // champion. The championRef test is the whole gate. The role is
      // 'retinue' so the lower retinue roll applies.
      this._maybeRaiseThrall(killer.championRef, deadSoldier, 'retinue');
    }
  }

// Drain the queue of thralls raised this tick. Called by BattleSimulation
  // after combat resolution, before the thrall lifecycle system runs, so a
  // thrall's first tick is the one immediately after its raise.
  drainPendingThralls() {
    const q = this.pendingThralls;
    this.pendingThralls = [];
    return q || [];
  }

// Drain the queue of orphaned mounts raised this tick. Sibling of
  // drainPendingThralls — see the Orphaned Mount skill for context.
  // Called by BattleSimulation right after drainPendingThralls.
  drainPendingMounts() {
    const q = this.pendingMounts;
    this.pendingMounts = [];
    return q || [];
  }

// Idle-only recovery, and only when the soldier ACTUALLY stood still
  // this tick.
  //
  // The state field alone is not enough. A soldier whose unit's
  // formation anchor is advancing — or a released soldier whose
  // formationSlot is being recomputed — can be in `state === 'idle'`
  // while still walking toward a moving slot through the main movement
  // loop in MovementSystem. That walk sets movedThisTick = true and
  // incurs the walking drain, but if regen keyed on state alone it
  // would ALSO credit idle recovery on the same tick, and the two
  // would partially cancel: net +0.05/tick for a walking-but-idle
  // soldier. Cavalry on the flank were the visible case — they sit in
  // idle state far from enemy target-search radius while their
  // formation anchor creeps forward, so their stamina bar slowly
  // climbed during what was visibly a march.
  //
  // Requiring !movedThisTick makes the two predicates mutually
  // exclusive on the same flag:
  //   movedThisTick === true  → walking drain fires, no idle regen.
  //   movedThisTick === false → idle regen fires, no walking drain.
  // No tick can do both; no tick can cancel out.
  //
  // Marchers that happen not to move (blocked, waiting on the anchor)
  // still do not regenerate — the state check keeps 'marching' out
  // entirely, on the reasoning that a soldier who is meant to be
  // marching is not resting even if collision or a stalled anchor
  // briefly pins them.
  _regenerateIdleFatigue(allSoldiers) {
    for (const s of allSoldiers) {
      if (!s.isAlive()) continue;
      if (s.state === 'idle' && !s.movedThisTick) {
        const regen = CombatConfig.fatigue.regenPerTickIdle *
          (s.inHeat === true ? TerrainConfig.heat.regenMult : 1);
        s.fatigue = Math.min(CombatConfig.fatigue.max, s.fatigue + regen);
      }
    }
  }

  // Property.REGENERATION: a slice of max HP back at a fixed interval.
  _regenerate(allSoldiers) {
    for (const s of allSoldiers) {
      if (!s.isAlive() || s.hp >= s.maxHp || !soldierHasProperty(s, Property.REGENERATION)) continue;
      const regen = raceOfSoldier(s).regeneration;
      if (!regen || this._tick % Math.round(regen.seconds * CombatConfig.tickRateHz) !== 0) continue;
      s.hp = Math.min(s.maxHp, s.hp + s.maxHp * regen.fraction);
    }
  }

  // Unbroken: the champion heals only while his whole unit is at rest: no
  // order, nobody fighting, marching or fleeing, and himself standing still.
  _regenerateRestingChampions(allSoldiers, unitsById) {
    const delayTicks = UNBROKEN_REST_DELAY_SECONDS * CombatConfig.tickRateHz;
    for (const s of allSoldiers) {
      const perSecond = s.isChampion ? s.combatMods?.idleRegenPerSecond : 0;
      if (!perSecond || !s.isAlive()) continue;
      const unit = unitsById ? unitsById.get(s.unitId) : null;
      const resting = !!unit && !s.movedThisTick
        && !unit.hasActiveOrder && !unit.focusTargetUnitId
        && unit.soldiers.every(m => !m.isAlive() || m.state === 'idle');
      s.restTicks = resting ? (s.restTicks || 0) + 1 : 0;
      if (s.restTicks > delayTicks) {
        s.hp = Math.min(s.maxHp, s.hp + perSecond / CombatConfig.tickRateHz);
      }
    }
  }
}