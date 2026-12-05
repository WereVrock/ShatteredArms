import { CombatConfig } from '../config/CombatConfig.js';
import { ChargobPack } from './ChargobPack.js';
import { ChargobCharge } from './ChargobCharge.js';
import { ChargobPoke } from './ChargobPoke.js';
import { ChargobHandlers } from './ChargobHandlers.js';
import { ChargobAbandon } from './ChargobAbandon.js';
import { ChargobTension } from './ChargobTension.js';
import { ChargobHerdArea } from './ChargobHerdArea.js';
import { ChargobStray } from './ChargobStray.js';
import { ChargobUnitAI } from './ChargobUnitAI.js';
import { ChargobTrample } from './ChargobTrample.js';
import { ChargobTurn } from './ChargobTurn.js';

// Per-tick behaviour of chargob beasts (unit.companions of units with
// companionKind 'chargob'). update() runs after the spatial grid is rebuilt
// and BEFORE TargetingSystem; afterFacing() runs right after FacingSystem.
//
// The herd is handled as ONE body against the handler formation:
//   ChargobHerdArea  the herd area, beast movement inside it
//   ChargobUnitAI    the handler formation (crescent, push / pull, fetchers)
//   ChargobTension   tension of the beasts -> charge / run
//   ChargobStray     strays (after a run, or pushed out of the area)
//
// Per unit and tick:
//   1. beasts are sorted: charging (ChargobCharge.tick), pending charges are
//      started, the rest is "the line" (the herd). A goaded beast ('poke')
//      first stands still and turns to the unit's direction.
//   2. tension is updated; a tense beast may charge (leaves the herd for good)
//      or run (flees a while, stops, becomes a stray)
//   3. random wild charge when too few handlers are left
//   4. area -> strays -> poke jobs -> unit AI -> herd movement
//   5. unit.chargobHold (read by TargetingSystem): handlers stay out of the
//      fight while a beast stands in the line, EXCEPT while a handler is in
//      melee or an enemy is within meleeContactReach of one.
// After the units: ChargobTrample throws everybody a charging beast touches.

const DEG = Math.PI / 180;

export class ChargobSystem {
  constructor(spatialGrid) {
    this.spatialGrid = spatialGrid;
    this._tick = 0;
    this._line = [];
    this._pool = [];
  }

  update(units, unitsById, soldiersById, combat) {
    this._tick++;
    for (let i = 0; i < units.length; i++) {
      const unit = units[i];
      if (unit.companionKind !== 'chargob') continue;
      this._updateUnit(unit, soldiersById, combat);
    }
    ChargobTrample.update(units, this._tick);
  }

  afterFacing(units) {
    for (let i = 0; i < units.length; i++) {
      const unit = units[i];
      if (unit.companionKind !== 'chargob') continue;
      ChargobHerdArea.apply(unit);
      // RunSystem may have cleared the gait during movement; keep it for the view.
      for (let k = 0; k < unit.soldiers.length; k++) {
        const h = unit.soldiers[k];
        if (h.herdRunSet) h.gaitRunning = true;
      }
      this._aimPoked(unit);
      ChargobHerdArea.afterFacing(unit);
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

  _updateUnit(unit, byId, combat) {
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
          b.herdVx = 0;
          b.herdVz = 0;
          b.beastWalking = false;
          b.gaitRunning = false;
          liveBeasts++;
          continue;
        }
        ChargobCharge.start(b, this._modeOf(b.chargePending), this.spatialGrid);
        b.runTicks = 0;
        continue;
      }
      liveBeasts++;

      if (b.chargeSpent) {
        ChargobPack.holdPosition(b);
        continue;
      }
      line.push(b);
    }

    const leaving = unit.leavingBattle === true;
    const abandoned = unit.chargobAbandoned === true;
    const handlers = unit.getAliveCount();

    if (!leaving) {
      ChargobTension.update(unit, line);
      this._tensionActions(unit, line);
      ChargobTension.advanceRuns(line);

      if (abandoned) {
        const pool = this._pool;
        pool.length = 0;
        for (let i = 0; i < line.length; i++) {
          const b = line[i];
          if (!b.beastOrphaned && ChargobAbandon.isFarFromHandlers(unit, b)) b.beastOrphaned = true;
          if (b.beastOrphaned) pool.push(b);
        }
        this._wildCharge(pool, 0, line);
      } else {
        this._wildCharge(line, handlers, line);
      }
    }

    // Handlers hold back while a beast stands in the line, unless they are in a fight.
    let hold = false;
    if (!leaving && !abandoned && line.length > 0) {
      if (unit._contactTick === undefined || this._tick - unit._contactTick >= 3) {
        unit._handlerContact = ChargobHandlers.inContact(unit, this.spatialGrid);
        unit._contactTick = this._tick;
      }
      hold = !unit._handlerContact;
    }
    unit.chargobHold = hold;

    // The last beast of the herd is gone: the handlers fall back once.
    if (!leaving && !abandoned && liveBeasts === 0 && companions.length > 0 && !unit._chargobRetreated) {
      unit._chargobRetreated = true;
      this._retreat(unit, handlers);
    }

    if (leaving) return;

    // Abandoned beasts: nobody herds them, only tension (charge / run) acts.
    if (abandoned) {
      ChargobHerdArea.stepFree(line);
      return;
    }

    const herd = ChargobHerdArea.update(unit, line);
    if (herd) ChargobStray.update(unit, line);
    else this._releaseHandlers(unit);

    ChargobPoke.update(unit, line, byId, combat);

    if (herd) {
      ChargobUnitAI.dispatch(unit, line, byId, combat, this.spatialGrid);
      ChargobHerdArea.step(unit, line, byId);
    }
    ChargobHandlers.routeIdle(unit, this.spatialGrid);
    ChargobHerdArea.scuffle(unit, line, combat);
  }

  _releaseHandlers(unit) {
    const soldiers = unit.soldiers;
    for (let i = 0; i < soldiers.length; i++) {
      soldiers[i].herdAnchorId = null;
      soldiers[i].crescentOn = false;
    }
  }

  _modeOf(pending) {
    if (pending === 'wild') return 'wild';
    if (pending === 'panic') return 'panic';
    return 'steer';
  }

  // Tense beasts charge (and leave the line) or run.
  _tensionActions(unit, line) {
    for (let i = line.length - 1; i >= 0; i--) {
      const b = line[i];
      const r = ChargobTension.roll(b);
      if (r === 'charge') {
        ChargobCharge.start(b, 'steer', this.spatialGrid);
        b.runTicks = 0;
        line.splice(i, 1);
      } else if (r === 'run') {
        ChargobTension.startRun(b, unit, this.spatialGrid);
      }
    }
  }

  // Too few handlers to hold the beasts: one beast of `pool` may break loose.
  _wildCharge(pool, handlers, line) {
    if (pool.length === 0) return;
    if ((this._tick % CombatConfig.tickRateHz) !== 0) return;
    const c = CombatConfig.chargob;
    const threshold = pool.length / c.wildThresholdDivisor;
    if (handlers > threshold) return;
    const pct = c.wildBasePct + (threshold - handlers);
    if (Math.random() * 100 >= pct) return;

    const b = pool[Math.floor(Math.random() * pool.length)];
    const k = line.indexOf(b);
    if (k >= 0) line.splice(k, 1);
    ChargobCharge.start(b, 'wild', this.spatialGrid);
    b.runTicks = 0;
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