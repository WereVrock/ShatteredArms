import { Soldier } from './Soldier.js';
import { UnitTypes } from '../config/UnitTypes.js';
import { rand } from './Rng.js';

// Wide around the rider, with only a small stagger behind him.
function horseSlot(owner, index, facing, out) {
  const side = (index - 1.5) * 2.2;
  const back = 0.8 + (index % 2) * 1.3;
  out.x = owner.x + Math.cos(facing) * side - Math.sin(facing) * back;
  out.z = owner.z - Math.sin(facing) * side - Math.cos(facing) * back;
  return out;
}

// Horses are companions, never roster soldiers. Each initially follows one rider.
export const HorseHerd = {
  attach(unit) {
    if (!unit.soldiers[0]?.unitTypeDef.horseHerd) return;
    unit.companionKind = 'horse';
    for (const rider of unit.soldiers) for (let i = 0; i < 4; i++) {
      const horse = new Soldier({ unitId: unit.id, teamId: unit.teamId,
        unitTypeDef: UnitTypes.freeFolkHorse, x: rider.pos.x, z: rider.pos.z,
        facing: unit.formationFacing });
      horse.horseOwnerId = rider.id;
      horse.horseIndex = i;
      unit.companions.push(horse);
    }
    this.snap(unit);
  },
  snap(unit) {
    if (unit.companionKind !== 'horse') return;
    const riders = new Map(unit.soldiers.map(s => [s.id, s]));
    const facing = unit.formationFacing;
    for (const horse of unit.companions) {
      const owner = riders.get(horse.horseOwnerId);
      if (!owner || !horse.isAlive()) continue;
      horseSlot(owner.pos, horse.horseIndex, facing, horse.pos);
      Object.assign(horse.formationSlot, horse.pos);
      horse.terrainSafeX = owner.pos.x;
      horse.terrainSafeZ = owner.pos.z;
      horse.facing = horse.desiredFacing = horse.moveFacing = facing;
      horse.currentSpeed = 0;
    }
  },
  preview(unit, riders, riderSlots, facing) {
    if (unit.companionKind !== 'horse') return riderSlots;
    const slotsById = new Map(riders.map((rider, i) => [rider.id, riderSlots[i]]));
    const slots = riderSlots.slice();
    for (const horse of unit.companions) {
      const ownerSlot = slotsById.get(horse.horseOwnerId);
      if (horse.isAlive() && ownerSlot) slots.push(horseSlot(ownerSlot, horse.horseIndex, facing, {}));
    }
    return slots;
  },
  hit(horse) {
    if (horse.unitTypeDef.horseHerdAnimal && horse.isAlive() && rand() < 0.5) this.flee(horse);
  },
  flee(horse) {
    horse.isRouting = true;
    horse.state = 'shattered';
    horse.targetId = null;
    horse.fleeDirection = { x: -Math.sin(horse.facing), z: -Math.cos(horse.facing) };
  },
  update(units, byId) {
    for (const unit of units) {
      if (unit.companionKind !== 'horse') continue;
      const ridersAlive = unit.getAliveCount() > 0;
      for (const horse of unit.companions) {
        if (!horse.isAlive() || horse.isRouting) continue;
        if (!ridersAlive) { this.flee(horse); continue; }
        let owner = byId.get(horse.horseOwnerId);
        if (!owner || !owner.isAlive()) {
          let best = Infinity;
          owner = null;
          for (const candidate of [...unit.soldiers, ...unit.companions]) {
            if (candidate === horse || !candidate.isAlive() || (candidate.unitTypeDef.horseHerdAnimal && candidate.isRouting)) continue;
            if (candidate.unitTypeDef.horseHerdAnimal && !unit.soldiers.some(r => r.id === candidate.horseOwnerId && r.isAlive())) continue;
            const d = (candidate.pos.x - horse.pos.x) ** 2 + (candidate.pos.z - horse.pos.z) ** 2;
            if (d < best) { best = d; owner = candidate; }
          }
          if (!owner) { this.flee(horse); continue; }
          horse.horseOwnerId = owner.id;
          horse.ownerChargeMemory = 0;
          horse.horseChargeTicks = 0;
          horse.horseChargeContact = null;
        }
        const facing = owner.moveFacing;
        horseSlot(owner.pos, horse.horseIndex, facing, horse.formationSlot);
        if (owner.isRouting) {
          horse.horseChargeTicks = 0;
          horse.ownerChargeMemory = 0;
          horse.horseChargeContact = null;
        }
        const ownerRunning = !owner.isRouting && (owner.unitTypeDef.horseHerdAnimal ? owner.horseHerdCharging : owner.gaitRunning);
        if (ownerRunning && owner.currentSpeed > 0.3) horse.ownerChargeMemory = 30;
        else if (horse.ownerChargeMemory > 0) horse.ownerChargeMemory--;
        const target = byId.get(owner.contactTargetId || owner.targetId);
        const blocked = !owner.unitTypeDef.horseHerdAnimal && target?.isAlive() && target.teamId !== horse.teamId &&
          Math.hypot(target.pos.x - owner.pos.x, target.pos.z - owner.pos.z) < 3 &&
          (owner.state === 'engaged' || owner.state === 'staggered' || owner.state === 'knockedDown' ||
            (owner.contactTargetId && owner.currentSpeed < 0.35));
        if (!blocked && !(horse.horseChargeTicks > 0)) horse.horseChargeContact = null;
        const contact = blocked ? `${owner.id}:${target.id}` : null;
        if (blocked && horse.ownerChargeMemory > 0 && horse.horseChargeContact !== contact) {
          const dx = target.pos.x - horse.pos.x, dz = target.pos.z - horse.pos.z;
          const d = Math.hypot(dx, dz) || 1;
          horse.horseChargeTicks = 30;
          horse.horseChargeDir = { x: dx / d, z: dz / d };
          horse.horseChargeContact = contact;
        }
        if (horse.horseChargeTicks > 0) {
          horse.horseChargeTicks--;
          horse.formationSlot.x = horse.pos.x + horse.horseChargeDir.x * 12;
          horse.formationSlot.z = horse.pos.z + horse.horseChargeDir.z * 12;
        }
        horse.houndWaypoint = horse.formationSlot;
        const distance = Math.hypot(horse.formationSlot.x - horse.pos.x, horse.formationSlot.z - horse.pos.z);
        horse.horseHerdCharging = ownerRunning || horse.horseChargeTicks > 0;
        horse.herdRunSet = owner.isRouting || horse.horseHerdCharging || distance > 5;
        horse.gaitRunning = horse.herdRunSet;
        horse.targetId = null;
        if (horse.state !== 'staggered' && horse.state !== 'knockedDown')
          horse.state = horse.herdRunSet ? 'marching' : 'idle';
      }
    }
  }
};
