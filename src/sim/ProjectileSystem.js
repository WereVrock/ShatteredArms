// ===== ProjectileSystem.js =====
// Owns every in-flight arrow. Advances them each tick, sweeps their path
// for collisions against living soldiers (friend, foe, stray target —
// whatever the arrow physically reaches), resolves damage and shield
// block on the first hit, and emits combat events.
//
// Where damage USED to be resolved: RangedCombatSystem, at launch, with
// to-hit and block rolled before any arrow existed. Where it resolves
// now: here, at the moment the arrow's simulated (x, y, z) actually
// overlaps a soldier's body. Fast units that have moved out of the
// target area between launch and impact are not hit. Arrows flying over
// the formation at their apex are not hit. Cross-unit friendly fire from
// a stray arrow that lands short IS hit normally.
//
// Same-unit exception: the shooter's own unit is skipped for the entire
// flight. An arrow leaves the archer's chest inside its own formation
// and would otherwise always clip the next-rank neighbour before
// clearing the front line, making volleys self-destructive. Any OTHER
// friendly unit caught in the corridor still takes the arrow.
//
// Events emitted (drained by main.js, dispatched by BattleRenderer):
//   'fire'         — on spawn, carries the shot's launch target point so
//                    the shooter's bow can be pitched to the launch
//                    angle. NOT used to spawn a ProjectileView anymore;
//                    the view is driven directly from projectile state.
//   'hit'          — arrow struck a soldier (post-block).
//   'block'        — defender's shield absorbed the arrow.
//   'shieldBreak'  — that block broke the shield.
//   'death'        — that hit killed the defender.
//   'arrowLanded'  — arrow reached its target point without a hit.
//                    Currently a no-op in the renderer; emitted for
//                    future impact-dust / audio work.
import { holdsOn } from './LastStand.js';
import { Projectile } from './Projectile.js';
import { OfficerStats } from '../config/OfficerConfig.js';
import {
  CombatConfig,
  WeaponMatchup,
  SkeletonDamageModifiers,
  DefenderCategoryDamageModifiers
} from '../config/CombatConfig.js';
import { isCavalry } from '../config/UnitClasses.js';
import { raceOfSoldier } from '../config/RaceConfig.js';
import { ShieldBlockCalculator } from './ShieldBlockCalculator.js';
import { rootDamageTakenMult } from './RootSystem.js';
import { AIDebugLog } from '../ai/AIDebugLog.js';
import { rand } from './Rng.js';
import { HorseHerd } from './HorseHerd.js';

export class ProjectileSystem {
  constructor(spatialGrid) {
    this.spatialGrid = spatialGrid;
    this.projectiles = [];
    this.events = [];
    // Set by BattleSimulation.setTerrain. Null = flat ground (pre-
    // elevation behaviour). See spawn() and _findCollision().
    this.terrain = null;
    this._nextId = 1;
    // Reusable candidate buffer for the per-projectile spatial query.
    // Cleared and refilled each call; avoids one array allocation per
    // arrow per tick. Each query fully consumes `candidates` before the
    // next projectile's query begins, so cross-arrow aliasing is not
    // possible — _findCollision returns immediately after the query loop.
    this._collisionBuffer = [];
  }

  // Called by RangedCombatSystem when a volley fires. One arrow per
  // shooter per volley, each with its own randomised target point inside
  // the target unit's scatter disc.
  spawn(opts) {
    // Ground heights under the archer and under the target point. Both 0
    // on a flat map. Passed through so the arrow's parabola is anchored to
    // the local terrain instead of a fixed world Y — otherwise an arrow
    // fired from a hilltop would spawn several units below the surface
    // and be killed by the ground check on its very first tick.
    const t = this.terrain;
    const fromGroundY = (t && t.hasElevation)
      ? t.heightAt(opts.fromX, opts.fromZ) : 0;
    const toGroundY = (t && t.hasElevation)
      ? t.heightAt(opts.toX, opts.toZ) : 0;

    const proj = new Projectile({
      id: this._nextId++,
      ...opts,
      fromGroundY,
      toGroundY
    });
    this.projectiles.push(proj);
    this.events.push({
      type: 'fire',
      // The 'fire' event aims the weapon HOLDER's bow (the carrier for crew
      // weapons, the shooter itself otherwise).
      attackerId: opts.holderSoldierId ?? opts.shooterSoldierId,
      defenderId: null,
      fromPos: { x: opts.fromX, z: opts.fromZ },
      toPos: { x: opts.toX, z: opts.toZ }
    });
    return proj;
  }

  drainEvents() {
    const drained = this.events;
    this.events = [];
    return drained;
  }

  // Read-only live reference for the renderer, re-read every frame. The
  // array is replaced by update() each tick, so callers must NOT cache
  // the result across frames.
  getActiveProjectiles() {
    return this.projectiles;
  }

  update(allSoldiers, unitsById, deltaSeconds, soldiersById) {
    // soldiersById is the shared per-tick id map BattleSimulation already
    // built for the other systems — passed in so this method does not
    // rebuild an identical map from allSoldiers every tick. Only consulted
    // on a kill by _resolveHit. The fallback build keeps the method usable
    // from any caller that does not have the shared map (headless tools,
    // tests, one-off scripts).
    const byId = soldiersById || new Map(allSoldiers.map(s => [s.id, s]));

    // Build a fresh list rather than splicing in place — update() can run
    // while outer code (main.js) has already captured a reference to the
    // previous array for this frame's renderer sync, and mutating it in
    // place would race that read.
    const surviving = [];
    for (const proj of this.projectiles) {
      // Perfect aim: the arrow follows its man, passes everyone else and
      // strikes when it arrives.
      if (proj.homingId !== null) {
        const mark = byId.get(proj.homingId);
        if (mark && mark.isAlive()) proj.retarget(mark.pos.x, mark.pos.z);
        if (proj.advance(deltaSeconds)) {
          surviving.push(proj);
        } else if (mark && mark.isAlive()) {
          this._resolveHit(proj, mark, byId);
        } else {
          this.events.push({
            type: 'arrowLanded',
            fromPos: { x: proj.prevX, z: proj.prevZ },
            toPos: { x: proj.x, z: proj.z },
            arrow: this._impact(proj)
          });
        }
        continue;
      }

      const stillFlying = proj.advance(deltaSeconds);

      const hitSoldier = this._findCollision(proj, allSoldiers);
      if (hitSoldier) {
        this._resolveHit(proj, hitSoldier, byId);
        continue;
      }

      // Ground hit: the arrow ended this tick below the terrain surface.
      // Within one tick the parabolic Y is monotonic (rise, apex, fall),
      // so an endpoint-under-terrain test is sufficient — the arrow
      // crossed the surface somewhere in this segment and is gone. Soldier
      // hits are checked FIRST above, so a defender standing at the same
      // XZ with their body above the surface still takes the arrow before
      // the ground does; only a clean miss into a hillside lands here.
      if (this.terrain && this.terrain.hasElevation &&
          proj.y < this.terrain.heightAt(proj.x, proj.z)) {
        this.events.push({
          type: 'arrowLanded',
          fromPos: { x: proj.prevX, z: proj.prevZ },
          toPos: { x: proj.x, z: proj.z },
          arrow: this._impact(proj)
        });
        continue;
      }

      if (!stillFlying) {
        this.events.push({
          type: 'arrowLanded',
          fromPos: { x: proj.prevX, z: proj.prevZ },
          toPos: { x: proj.x, z: proj.z },
          arrow: this._impact(proj)
        });
        continue;
      }

      if (this._isOutOfBounds(proj)) continue;

      surviving.push(proj);
    }

    this.projectiles = surviving;
  }

  // Swept-segment collision: for each living soldier within the spatial
  // grid query radius, find the point on this tick's arrow segment that
  // is closest (in XZ) to the soldier. If that point's horizontal
  // distance ≤ hitRadius AND the interpolated y at that point lies inside
  // the body band, it is a hit. The earliest hit along the segment
  // (smallest t) wins, so a soldier standing closer to the arrow's start
  // absorbs it before a soldier further along the same sweep.
  _findCollision(proj, allSoldiers) {
    const cfg = CombatConfig.arrow;
    const hitRadiusSq = cfg.hitRadius * cfg.hitRadius;

    const segDX = proj.x - proj.prevX;
    const segDZ = proj.z - proj.prevZ;
    const segLenSq = segDX * segDX + segDZ * segDZ;

    // Query the grid around the segment's midpoint, expanded by the hit
    // radius so soldiers just off the segment but inside the collision
    // envelope are still tested. One query per projectile per tick.
    const cx = (proj.prevX + proj.x) / 2;
    const cz = (proj.prevZ + proj.z) / 2;
    const segHalfLen = Math.sqrt(segLenSq) / 2;
    const searchRadius = segHalfLen + cfg.hitRadius;
    const radiusInCells = Math.ceil(searchRadius / this.spatialGrid.cellSize) + 1;
    // Reuse the shared candidate buffer. radiusInCells varies per
    // projectile, but queryNearbyInto clears and refills the buffer, so
    // each call sees exactly the cells it asked for.
    const candidates = this._collisionBuffer;
    this.spatialGrid.queryNearbyInto(candidates, cx, cz, radiusInCells);

    let best = null;
    let bestT = Infinity;

    for (const soldier of candidates) {
      if (!soldier.isAlive()) continue;

      // Same-unit skip: an arrow leaving the archer's chest inside its
      // own formation would otherwise clip the next-rank neighbour at
      // launch, before its arc rises above body height. Cross-unit
      // friendly fire is unaffected.
      if (soldier.unitId === proj.shooterUnitId) continue;

      const toSX = soldier.pos.x - proj.prevX;
      const toSZ = soldier.pos.z - proj.prevZ;

      let t;
      if (segLenSq < 1e-8) {
        // Arrow barely moved this tick (spawn tick, or duration elapsed
        // mid-tick) — treat as a point test.
        t = 0;
      } else {
        t = (toSX * segDX + toSZ * segDZ) / segLenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
      }

      const closestX = proj.prevX + segDX * t;
      const closestZ = proj.prevZ + segDZ * t;
      const dx = soldier.pos.x - closestX;
      const dz = soldier.pos.z - closestZ;
      if (dx * dx + dz * dz > hitRadiusSq) continue;

      // Interpolate y linearly between prev and current. The true y is
      // parabolic, but a single tick's worth of travel is short enough
      // that the linear approximation is exact to floating-point noise.
      // Body band is relative to the DEFENDER'S local ground height, not
      // a fixed world band. On flat terrain gh is 0 and this is unchanged;
      // on a hillside a defender 5 units up occupies world Y 5..6.5, and
      // an arrow passing through at world Y 5.5 hits them as it should.
      // gh is read here, per candidate, from the soldier's CURRENT
      // position — an arrow that lands where the soldier used to be is a
      // miss even if that old spot was under the arrow's Y.
      const y = proj.prevY + (proj.y - proj.prevY) * t;
      const gh = (this.terrain && this.terrain.hasElevation)
        ? this.terrain.heightAt(soldier.pos.x, soldier.pos.z) : 0;
      if (y < gh + cfg.bodyMinY || y > gh + cfg.bodyMaxY) continue;

      if (t < bestT) {
        bestT = t;
        best = soldier;
      }
    }

    return best;
  }

_resolveHit(proj, defender, byId) {
    // -------------------------------------------------------------------
    // TOOLTIP MIRROR
    //
    // The bow tooltip in UnitInfoPanel.WEAPON_TOOLTIPS describes ranged
    // combat behaviour. Update it if you change any of:
    //
    //   - the arrow resolving on PHYSICAL COLLISION rather than a to-hit
    //     roll (this method's whole structure — the roll is in
    //     ShieldBlockCalculator.computeBlockChance below, not in a
    //     to-hit check),
    //   - the shield-block chance for arrows, whose per-weapon modifier
    //     lives in CombatConfig.shieldBlock.weaponTypeBlockMult (bows are
    //     easier to block than melee thrusts; that value is the tooltip's
    //     "easier to block" claim).
    // -------------------------------------------------------------------
    const matchup = WeaponMatchup[proj.weaponType];
    if (!matchup) return;

    // Hoisted from the kill-credit block below — the shooter record is
    // now needed for the attacker-side damage mod, not only for
    // crediting a kill.
    const shooter = byId ? byId.get(proj.shooterSoldierId) : null;

    // Combat XP accrual on arrow hits. Mirrors CombatResolutionSystem's
    // melee accrual — the shooter and the defender both earn from the
    // OTHER party's per-soldier power, using the same multiplier
    // (CombatConfig.championXpPerSoldierPower). Fires on hit only, not
    // on spawn: a miss accrues nothing for an arrow (the shot physically
    // failed to connect), where melee accrues on every roll. Ranged
    // units therefore earn XP at a slightly lower rate per swing than
    // melee ones, which is intended — arrows are cheaper per shot.
    if (shooter) {
      const mult = CombatConfig.championXpPerSoldierPower;
      // Routing / shattered targets give one-third of their non-routing
      // XP rate. Symmetric with CombatResolutionSystem._accrueChampionXp
      // — same rationale, same routingXpCache source (see
      // BattleSimulation._updateSoldierPowerCache).
      const defenderRate = (defender.state === 'routing' || defender.state === 'shattered')
        ? (defender.routingXpCache ?? ((defender.soldierPowerCache || 0) / 3))
        : defender.soldierPowerCache;
      if (defenderRate > 0) {
        shooter.championXpRaw =
          (shooter.championXpRaw || 0) + defenderRate * mult;
      }
      const shooterRate = (shooter.state === 'routing' || shooter.state === 'shattered')
        ? (shooter.routingXpCache ?? ((shooter.soldierPowerCache || 0) / 3))
        : shooter.soldierPowerCache;
      if (shooterRate > 0) {
        defender.championXpRaw =
          (defender.championXpRaw || 0) + shooterRate * mult;
      }
    }

    // Shield block: the arrow physically reached the defender, but the
    // shield can still catch it. Same block curve the sim has always used
    // for melee, with the arrow's incoming horizontal direction (its
    // previous tick position) as the attack-from vector.
    const attackFrom = { x: proj.prevX, z: proj.prevZ };
    let blockChance = ShieldBlockCalculator.computeBlockChance(
      defender, attackFrom, proj.weaponType
    );
    const pierce = shooter ? shooter.unitTypeDef.rangedShieldPierce : 0;
    if (pierce > 0) blockChance *= 1 - pierce;
    const blocked = rand() < blockChance;

    if (blocked) {
      defender.shieldHp -= matchup.shieldDamage;
      this.events.push({
        type: 'block',
        attackerId: proj.shooterSoldierId,
        defenderId: defender.id,
        arrow: this._impact(proj)
      });
      if (defender.shieldHp <= 0) {
        defender.shieldHp = 0;
        defender.hasShield = false;
        this.events.push({ type: 'shieldBreak', defenderId: defender.id });
      }
      return;
    }

    // Damage mods. This path now mirrors CombatResolutionSystem's melee
    // damage chain: attacker race outgoing multiplier, defender race
    // incoming multiplier keyed by weapon type, skeleton-vs-weapon
    // modifier, then defender-category modifier. Previously the ranged
    // path applied only the last two, which meant a goblin archer's
    // arrows landed for full human bow damage while UnitPower (which
    // does read the race multiplier) scored the unit lower — the score
    // and the sim disagreed by a factor of 1 / 0.6.
    let damage = matchup.damage;

    // Attacker race outgoing damage multiplier.
    if (shooter) {
      const attackerRaceMult = raceOfSoldier(shooter).damageMultiplier;
      if (attackerRaceMult !== 1.0) damage *= attackerRaceMult;
    }

    // Defender race incoming damage multiplier, keyed by the attacker's
    // weapon type. Missing keys default to 1.0 (no change). Mirrors
    // melee, even though no existing race declares a bow key today.
    const defenderRaceIncoming = raceOfSoldier(defender).incomingDamageMultipliers;
    const raceIncomingMult = defenderRaceIncoming[proj.weaponType];
    if (raceIncomingMult !== undefined && raceIncomingMult !== 1.0) {
      damage *= raceIncomingMult;
    }

    // Rooted (dwarven shield root): -30% damage taken while planted.
    damage *= rootDamageTakenMult(defender);

    if (defender.isUndead) {
      const mod = SkeletonDamageModifiers[proj.weaponType];
      if (mod !== undefined) damage *= mod;
    }
    if (isCavalry(defender.unitTypeDef)) {
      const catMods = DefenderCategoryDamageModifiers.cavalry;
      if (catMods) {
        const mod = catMods[proj.weaponType];
        if (mod !== undefined) damage *= mod;
      }
    }

    // Officers (see OfficerConfig).
    if (shooter?.officer) damage *= OfficerStats[shooter.officer.rank].damageMult;

    // Flat reduction (the Warlord's Ironbound) stops arrows too.
    const flatReduction = defender.combatMods?.damageTakenFlat;
    if (flatReduction) damage = Math.max(1, damage - flatReduction);

    defender.hp -= damage;
    defender.lastHitWeapon = 'arrow';   // for gore cut rates
    this.events.push({
      type: 'hit',
      attackerId: proj.shooterSoldierId,
      defenderId: defender.id,
      arrow: this._impact(proj)
    });
    AIDebugLog.combatHit(0, proj.shooterSoldierId, defender.id, damage,
      Math.max(0, defender.hp), defender.maxHp);

    if (defender.hp <= 0 && !holdsOn(defender)) {
      defender.hp = 0;
      defender.state = 'dead';
      defender.targetId = null;
      this.events.push({ type: 'death', defenderId: defender.id });
      AIDebugLog.combatDeath(0, defender.id, defender.unitId);
      // Credit the kill to the shooter. An arrow that lands on a
      // same-team soldier counts as friendly fire, not as a kill —
      // the two counters are independent so the UI can report a
      // shooter whose arrows are effective against the enemy without
      // quietly folding in their own casualties. The same-unit skip
      // in _findCollision means an archer can never FF their own
      // formation; friendly fire only happens across units (a stray
      // arrow into an adjacent friendly unit).
      //
      // `shooter` was looked up at the top of this method for the
      // attacker-side damage mod; reused here.
      if (shooter) {
        if (defender.teamId === shooter.teamId) {
          shooter.friendlyFireKillsThisBattle++;
        } else {
          shooter.killsThisBattle++;
        }
      }
      return;
    }

    // Arrow stagger: an unblocked arrow disrupts the defender's next
    // action with a chance roll. Staggers do NOT stack — gating on
    // staggerTicksLeft <= 0 means a defender already staggering is
    // skipped outright, so a concentrated volley (many arrows landing
    // on the same tick) cannot extend or refresh the timer for one
    // soldier. knockedDown and staggered states are guarded explicitly
    // for the same reason: overwriting a knocked-down timer with a
    // shorter stagger would shorten the knockdown, and re-entering
    // staggered would be a no-op timer reset, both of which are the
    // stacking behavior this rule exists to prevent.
    if (defender.staggerTicksLeft <= 0 &&
        defender.state !== 'knockedDown' &&
        defender.state !== 'staggered' &&
        rand() < CombatConfig.arrow.staggerChance) {
      // Snapshot the pre-stagger state so CombatResolutionSystem.update
      // can restore it on expiry. Without this, an arrow-staggered
      // soldier whose logical state was 'marching' would be snapped into
      // 'engaged' on recovery — precisely the "archers dragging cavalry
      // into melee state" bug the isInMelee disambiguation fixes.
      defender.stateBeforeStagger = defender.state;
      defender.state = 'staggered';
      // Class-aware duration: archers recover in half the ticks — an
      // archer hit by an arrow is staggering for 3 ticks, not 6.
      defender.staggerTicksLeft = defender.staggerDurationTicks;
      this.events.push({ type: 'stagger', defenderId: defender.id });
    }
    if (damage > 0) HorseHerd.hit(defender);
  }

  // Where and how an arrow ended, for the renderer's stuck-arrow layer
  // (render/StuckArrows.js). Data only; nothing in the sim reads it back.
  // yaw/pitch follow ProjectileView: yaw = atan2(dx, dz), pitch up positive.
  _impact(proj) {
    const dx = proj.x - proj.prevX;
    const dz = proj.z - proj.prevZ;
    const horiz = Math.hypot(dx, dz);
    const moved = horiz > 1e-4;
    return {
      x: proj.x, y: proj.y, z: proj.z,
      yaw: moved ? Math.atan2(dx, dz) : proj.yaw,
      pitch: moved ? Math.atan2(proj.y - proj.prevY, horiz) : proj.launchPitch
    };
  }

  _isOutOfBounds(proj) {
    const b = CombatConfig.mapBounds;
    const m = CombatConfig.arrow.cullMargin;
    return proj.x < b.minX - m || proj.x > b.maxX + m
        || proj.z < b.minZ - m || proj.z > b.maxZ + m;
  }
}
