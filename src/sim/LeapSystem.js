// ===== LeapSystem.js =====
// Leap attack (unit types with leapAttack: elf blade dancers). A swordsman
// whose unit is attacking jumps at a nearby enemy and lands just behind him,
// inside the ranks and past the points of a spear wall.
//
// The jump reuses the airborne fields of a charge throw (MovementSystem
// integrates it, collision ignores him), with `leaping` set so that it keeps
// its speed, does not tumble and cannot be struck in melee. After landing,
// leapStrikeTicks switches the spear wall off against him (UncannyApproach),
// and landing blasts lighter enemies with his own effective mass.
// Tuning: CombatConfig.leap.
import { CombatConfig } from '../config/CombatConfig.js';
import { ChargeImpact } from './ChargeImpact.js';

export class LeapSystem {
  constructor(spatialGrid) {
    this.spatialGrid = spatialGrid;
    this._near = [];
  }

  update(allSoldiers, unitsById, terrain, deltaSeconds, resolver) {
    const cfg = CombatConfig.leap;
    for (const s of allSoldiers) {
      if (!s.unitTypeDef.leapAttack) continue;
      if (s.leapStrikeTicks > 0) s.leapStrikeTicks--;
      if (s.leapCooldownTicks > 0) s.leapCooldownTicks--;
      if (s.airborneTicksLeft > 0) continue;
      if (s.leaping) {
        s.leaping = false;
        s.leapUntargetableTicks = cfg.landingUntargetableTicks;
        s.leapStrikeTicks = cfg.strikeTicks;
        if (s.isAlive()) this._land(s, cfg, resolver);
        continue;
      }
      // Flight never spends the landing grace period. Start counting only
      // on subsequent grounded ticks, after the landing tick itself.
      if (s.leapUntargetableTicks > 0) s.leapUntargetableTicks--;
      if (s.leapCooldownTicks > 0 || !s.isAlive()) continue;
      if (s.state === 'routing' || s.state === 'shattered' ||
          s.state === 'knockedDown' || s.state === 'staggered') continue;

      // Only men who are attacking: an ordered attack, or already fighting.
      // A unit told to hold or march elsewhere keeps its feet on the ground.
      const unit = unitsById.get(s.unitId);
      if (!unit) continue;
      if (s.state !== 'engaged' && !unit.focusTargetUnitId && !unit.aiFocusTargetUnitId) continue;

      const enemy = this._nearestEnemy(s, cfg);
      if (!enemy) continue;
      this._jump(s, enemy, terrain, deltaSeconds, cfg);
    }
  }

  // The landing is a physical blast, not a race check: lighter bodies take
  // damage, and a 1.5x mass advantage throws them. Equal/heavier bodies ignore it.
  _land(s, cfg, resolver) {
    s.attackCooldownTicks = 0;
    const near = this._near;
    const cells = Math.ceil(cfg.landRadius / this.spatialGrid.cellSize);
    this.spatialGrid.queryNearbyInto(near, s.pos.x, s.pos.z, cells);
    const rSq = cfg.landRadius * cfg.landRadius;
    const charge = CombatConfig.charge;
    for (const other of near) {
      if (other.teamId === s.teamId || !other.isAlive() || other.leaping) continue;
      const dx = other.pos.x - s.pos.x;
      const dz = other.pos.z - s.pos.z;
      if (dx * dx + dz * dz > rSq) continue;
      const ratio = s.effectiveMass / other.effectiveMass;
      if (ratio <= 1) continue;
      if (ratio >= charge.minMassRatioForKnockback) {
        // A coincident landing still pushes outward along the jump bearing.
        const origin = dx * dx + dz * dz < 1e-6
          ? { pos: { x: s.pos.x - Math.sin(s.facing), z: s.pos.z - Math.cos(s.facing) } }
          : s;
        ChargeImpact.applyFling(origin, other, ratio);
        if (other.state !== 'routing' && other.state !== 'shattered') other.state = 'knockedDown';
        other.knockedDownTicksLeft = charge.knockedDownDurationTicks + charge.getUpTicks;
        resolver.events.push({ type: 'knockdown', attackerId: s.id, defenderId: other.id });
      }
      resolver._applyDamageToSoldier(other, (ratio - 1) * charge.bonusDamagePerMassRatio, s, null);
      other.lastHitWeapon = null; // Impact, not a sword cut.
    }
  }

  _nearestEnemy(s, cfg) {
    const near = this._near;
    const cells = Math.ceil(cfg.triggerRadius / this.spatialGrid.cellSize);
    this.spatialGrid.queryNearbyInto(near, s.pos.x, s.pos.z, cells);
    let best = null;
    let bestSq = cfg.triggerRadius * cfg.triggerRadius;
    for (const other of near) {
      if (other.teamId === s.teamId || !other.isAlive()) continue;
      if (other.state === 'routing' || other.state === 'shattered') continue;
      const dx = other.pos.x - s.pos.x;
      const dz = other.pos.z - s.pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestSq) {
        bestSq = dSq;
        best = other;
      }
    }
    if (best && bestSq < cfg.minDistance * cfg.minDistance &&
        best.unitTypeDef.weaponType !== 'spear') return null;
    return best;
  }

  _jump(s, enemy, terrain, deltaSeconds, cfg) {
    const dx = enemy.pos.x - s.pos.x;
    const dz = enemy.pos.z - s.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-3) return;
    const reach = d + cfg.overshoot;
    const ux = dx / d;
    const uz = dz / d;
    // Never into water, rock or a wall.
    if (terrain && terrain.isBlocked(s.pos.x + ux * reach, s.pos.z + uz * reach)) return;

    const speed = reach / (cfg.durationTicks * deltaSeconds);
    s.knockbackVel.x = ux * speed;
    s.knockbackVel.z = uz * speed;
    s.airborneTicksLeft = cfg.durationTicks;
    s.airborneTotalTicks = cfg.durationTicks;
    s.throwPeakHeight = cfg.peakHeight;
    s.leaping = true;
    s.leapCooldownTicks = cfg.cooldownTicks;
    s.leapUntargetableTicks = cfg.landingUntargetableTicks;
    s.facing = Math.atan2(ux, uz);
    s.desiredFacing = s.facing;
    s.state = 'engaged';
    s.targetId = enemy.id;
  }
}
