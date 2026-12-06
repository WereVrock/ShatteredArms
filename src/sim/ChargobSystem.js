import { CombatConfig } from '../config/CombatConfig.js';
import { ChargobPack } from './ChargobPack.js';
import { ChargobCharge } from './ChargobCharge.js';
import { ChargobPoke } from './ChargobPoke.js';
import { ChargobHandlers } from './ChargobHandlers.js';
import { ChargobAbandon } from './ChargobAbandon.js';
import { ChargobHerd } from './ChargobHerd.js';
import { ChargobBeasts } from './ChargobBeasts.js';
import { ChargobStray } from './ChargobStray.js';
import { ChargobFetch } from './ChargobFetch.js';
import { ChargobTrample } from './ChargobTrample.js';
import { ChargobTurn } from './ChargobTurn.js';
import { ChargobAvoid } from './ChargobAvoid.js';

// Per-tick behaviour of chargob beasts (unit.companions of units with
// companionKind 'chargob'). update() runs after the spatial grid is rebuilt
// and BEFORE TargetingSystem; afterFacing() runs right after FacingSystem.
//
// Per unit and tick:
//   1. beasts are sorted: charging (ChargobCharge.tick), pending (goaded)
//      charges are started, the rest is "the line". A goaded beast ('poke')
//      first stands still and turns to the unit's direction.
//   2. goad jobs claim their handlers (ChargobPoke)
//   3. ChargobHerd: orders, handler arc, beast movement, fear, strays,
//      fetchers. A beast with a handler near never charges on its own.
//   4. lone and abandoned beasts scatter and charge off (ChargobFetch.lone)
//   5. unit.chargobHold (read by TargetingSystem): handlers stay out of the
//      fight while a herd exists, except one an enemy has reached.
// After the units: ChargobTrample throws everybody a charging beast touches.

const DEG = Math.PI / 180;

export class ChargobSystem {
  constructor(spatialGrid) {
    this.spatialGrid = spatialGrid;
    this._tick = 0;
    this._line = [];
    this._pool = [];
    this.terrain = null;
  }

  update(units, unitsById, soldiersById, combat) {
    this._tick++;
    this._units = units;
    for (let i = 0; i < units.length; i++) {
      const unit = units[i];
      if (unit.companionKind !== 'chargob') continue;
      this._updateUnit(unit, unitsById, soldiersById, combat);
    }
    ChargobTrample.update(units, this._tick);
  }

  afterFacing(units) {
    ChargobAvoid.collect(units);
    for (let i = 0; i < units.length; i++) {
      const unit = units[i];
      if (unit.companionKind !== 'chargob') continue;
      ChargobBeasts.apply(unit);
      // RunSystem may have cleared the gait during movement; keep it for the view.
      for (let k = 0; k < unit.soldiers.length; k++) {
        const h = unit.soldiers[k];
        if (h.herdRunSet) h.gaitRunning = true;
      }
      this._aimPoked(unit);
      ChargobBeasts.afterFacing(unit);
      ChargobHerd.faceHandlers(unit);
    }
  }

  // Goaded beasts turn to the unit's direction. When they look that way
  // (aimToleranceDeg) or after aimMaxTicks, chargeAimDone lets the next
  // update() start the charge.
  _aimPoked(unit) {
    const c = CombatConfig.chargob;
    const tol = c.aimToleranceDeg * DEG;
    const companions = unit.companions;
    for (let i = 0; i < companions.length; i++) {
      const b = companions[i];
      if (!b.isAlive() || b.chargeActive || b.chargePending !== 'poke' || b.chargeAimDone) continue;
      b.chargeAimTicks++;
      const rest = ChargobTurn.turn(b, unit.formationFacing, c.aimTurnRate);
      if (rest <= tol || b.chargeAimTicks >= c.aimMaxTicks) b.chargeAimDone = true;
    }
  }

  _updateUnit(unit, unitsById, byId, combat) {
    ChargobHandlers.begin(unit);

    const line = this._line;
    line.length = 0;
    const companions = unit.companions;
    let liveBeasts = 0;

    for (let i = 0; i < companions.length; i++) {
      const b = companions[i];
      if (!b.isAlive()) continue;
      if (b.state === 'routing' || b.state === 'shattered') continue;

      if (b.chargeActive) {
        ChargobCharge.tick(b);
        continue;
      }
      if (b.chargePending) {
        if (b.chargePending === 'poke' && !b.chargeAimDone) {
          ChargobPack.holdPosition(b);
          ChargobBeasts.stop(b);
          b.beastWalking = false;
          b.gaitRunning = false;
          liveBeasts++;
          continue;
        }
        ChargobCharge.start(b, b.chargePending === 'wild' ? 'wild' : 'steer', this.spatialGrid);
        continue;
      }
      liveBeasts++;

      if (b.chargeSpent) {
        ChargobPack.holdPosition(b);
        continue;
      }
      line.push(b);
    }

    unit.chargobHold = false;
    if (unit.leavingBattle === true) {
      ChargobHerd.release(unit);
      return;
    }

    // Abandoned beasts: nobody herds them, they stand until they break loose.
    if (unit.chargobAbandoned === true) {
      ChargobHerd.release(unit);
      const pool = this._pool;
      pool.length = 0;
      for (let i = 0; i < line.length; i++) {
        const b = line[i];
        ChargobBeasts.hold(b);
        ChargobBeasts.stop(b);
        if (!b.beastOrphaned && ChargobAbandon.isFarFromHandlers(unit, b)) b.beastOrphaned = true;
        if (b.beastOrphaned) {
          if (ChargobStray.enabled()) b.beastStray = true;
          pool.push(b);
        }
      }
      // Orphans scatter and charge off.
      const tick = 1 / CombatConfig.tickRateHz;
      const speed = ChargobHerd.speedOf(pool);
      ChargobStray.step(null, pool, speed.kv, tick * speed.timeScale);
      ChargobFetch.lone(unit, pool, this.spatialGrid, tick, true);
      return;
    }

    const handlers = unit.getAliveCount();

    // The last beast of the unit is gone: the handlers fall back once.
    if (liveBeasts === 0 && companions.length > 0 && !unit._chargobRetreated) {
      unit._chargobRetreated = true;
      ChargobHerd.release(unit);
      this._retreat(unit, handlers);
    }

    ChargobPoke.update(unit, line, byId, combat);
    ChargobHerd.update(unit, line, unitsById, byId, this.spatialGrid, combat, this._units,
      this.terrain, this._tick);
    unit.chargobHold = !!unit._herd && handlers > 0;
  }

  // Walks the handlers back, keeping their facing. Skipped when the unit
  // already has an order (the player's, or the AI's, wins).
  _retreat(unit, handlers) {
    if (handlers === 0 || unit.hasActiveOrder || unit.focusTargetUnitId) return;
    const c = unit.getCenter();
    const f = unit.formationFacing;
    const d = CombatConfig.chargob.retreatDistance;
    unit.issueMoveOrder(c.x - Math.sin(f) * d, c.z - Math.cos(f) * d, f);
  }
}
