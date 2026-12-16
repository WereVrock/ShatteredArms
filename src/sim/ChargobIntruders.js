import { CombatConfig } from '../config/CombatConfig.js';

// Enemies that got in among a herd's handlers (past or between the beasts).
// Going round the beasts to reach the handlers must not work: every beast in
// the line turns on the nearest intruder within reach (TargetingSystem) and
// is pulled toward him (ChargobBeasts.step). A beast that strikes him in the
// flank or rear then hits twice as hard and sweeps the area
// (UnitTypes.flankStrike, CombatResolutionSystem).
//
// unit.chargobIntruders: enemy soldiers, rebuilt every tick by ChargobHerd.

export const ChargobIntruders = {
  // `enemies` = enemy soldiers near the herd, `handlers` = handlers of the unit.
  update(unit, handlers, enemies) {
    const list = unit.chargobIntruders || (unit.chargobIntruders = []);
    list.length = 0;
    const range = CombatConfig.chargob.intruderRange;
    const r2 = range * range;
    for (let k = 0; k < enemies.length; k++) {
      const e = enemies[k];
      for (let i = 0; i < handlers.length; i++) {
        const dx = e.pos.x - handlers[i].pos.x;
        const dz = e.pos.z - handlers[i].pos.z;
        if (dx * dx + dz * dz <= r2) {
          list.push(e);
          break;
        }
      }
    }
  },

  clear(unit) {
    if (unit.chargobIntruders) unit.chargobIntruders.length = 0;
  },

  // Nearest intruder this beast can reach, or null.
  pickFor(beast, intruders) {
    const reach = CombatConfig.chargob.intruderBeastReach;
    let best = null;
    let bestD = reach * reach;
    for (let i = 0; i < intruders.length; i++) {
      const e = intruders[i];
      if (!e.isAlive() || e.leapUntargetableTicks > 0) continue;
      const dx = e.pos.x - beast.pos.x;
      const dz = e.pos.z - beast.pos.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }
};
