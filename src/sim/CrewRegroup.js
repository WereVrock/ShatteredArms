import { CombatConfig } from '../config/CombatConfig.js';
import { CrewPairing } from './CrewPairing.js';

// Who leads a crew unit's march. With "don't wait for carriers" off the
// CARRIERS lead: every order anchors the formation on them, they walk to the
// destination without ever waiting, and a shooter who is away from his carrier
// heads for him (not for the destination) until he has caught up, then walks in
// formation again. Officers follow the shooters. With the switch on, the
// shooters lead and the carriers trail.

function isUsable(s) {
  return s.isAlive() && s.state !== 'routing' && s.state !== 'shattered';
}

function catchUpDistance() {
  return CombatConfig.crew?.catchUpDistance ?? 1.5;
}

export const CrewRegroup = {
  // The soldiers an order's anchor is fitted to (see Unit._bestFitAnchor).
  anchorSoldiers(unit, alive) {
    if (!CrewPairing.isCrewUnit(unit)) return alive;
    const shootersLead = CrewPairing.dontWaitState(unit).active;
    const leaders = alive.filter(s => isUsable(s) &&
      (shootersLead ? s.crewRole !== CrewPairing.CARRIER : s.crewRole === CrewPairing.CARRIER));
    return leaders.length > 0 ? leaders : alive;
  },

  // The switch was just turned off: pair everyone again at once and move the
  // formation anchor back onto the carriers. Any order stays active.
  start(unit) {
    const crew = unit.soldiers.filter(s => s.crewRole !== null && isUsable(s));
    if (!crew.some(s => s.crewRole === CrewPairing.CARRIER) ||
        !crew.some(s => s.crewRole === CrewPairing.SHOOTER)) return;

    // Fresh pairs, each shooter with the nearest free carrier.
    for (const s of crew) s.crewPartnerId = null;
    CrewPairing.update(unit);
    unit._crewRelayout = false;
    unit._applyExistingShape();

    unit.formationMarchOrigin = unit._bestFitAnchor();
    if (!unit.hasActiveOrder && !unit.focusTargetUnitId) {
      unit.formationOrigin = { ...unit.formationMarchOrigin };
    }

    unit._marchReleased = new Set();
    unit._invalidatePath();
    unit._followerSlotDist = null;
    unit._settleToleranceBonus = 0;
    unit._settled = false;
  },

  // Call every tick after the formation slots are written. Points each
  // straggling shooter's slot at the spot behind his carrier, and marks
  // stragglers (crewReturning) so the march does not wait for them.
  steer(unit, alive) {
    if (!CrewPairing.isCrewUnit(unit)) return;
    const near = catchUpDistance();
    const gap = CombatConfig.crew?.pairGap ?? 0.7;
    const sin = Math.sin(unit.formationFacing);
    const cos = Math.cos(unit.formationFacing);
    const byId = new Map(unit.soldiers.map(s => [s.id, s]));

    for (const s of alive) {
      s.crewReturning = false;
      if (unit.crewDontWaitActive || !isUsable(s)) continue;

      if (s.officer) {
        s.crewReturning = Math.hypot(s.formationSlot.x - s.pos.x, s.formationSlot.z - s.pos.z) > near;
      } else if (s.crewRole === CrewPairing.SHOOTER && s.crewPartnerId !== null) {
        const p = byId.get(s.crewPartnerId);
        if (!p || Math.hypot(p.pos.x - s.pos.x, p.pos.z - s.pos.z) <= near) continue;
        s.crewReturning = true;
        s.formationSlot.x = p.pos.x - sin * gap;
        s.formationSlot.z = p.pos.z - cos * gap;
      }
      // A straggler does not break off to chase the attack target.
      if (s.crewReturning) unit._marchReleased.delete(s.id);
    }
  },

  // True while a carrier is still walking to his slot: the order is not over.
  carriersWalking(unit) {
    const near = catchUpDistance();
    return unit.soldiers.some(s => s.crewRole === CrewPairing.CARRIER && isUsable(s) &&
      s.movedThisTick &&
      Math.hypot(s.formationSlot.x - s.pos.x, s.formationSlot.z - s.pos.z) > near);
  }
};
