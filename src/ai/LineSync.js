// LineSync (experimental tier, docs/ai-experimental-design.md L2): the line
// meets the enemy together instead of unit by unit.
//
// Phases, one decision per AI cycle:
//   approach : every line unit walks to a shared DRESS LINE, `dressDist` short
//              of the enemy's nearest infantry, and holds there. A unit that
//              arrives early waits for the others (up to dressTimeoutTicks).
//   advance  : all units are on the line (or the wait timed out): normal
//              LineBehavior takes over, so the whole line steps in together.
//   receive  : the enemy is the one closing (front moving toward us faster than
//              receiveClosingSpeed): do not walk into it piece by piece, stand
//              and let it come onto the line. Back to approach if it stalls.
//   contact  : alarm / defence / retreat / ranged pressure: LineSync is silent
//              and the existing behaviours run unchanged.
//
// State lives on this object (one per TeamAI). It only reads the world and
// publishes `worldCtx.lineSync`; LineBehavior turns that into orders.
import { AIConfig } from '../config/AIConfig.js';
import { CombatConfig } from '../config/CombatConfig.js';
import { isCavalry, isRanged } from '../config/UnitClasses.js';
import { unitTypeOf } from './behaviorUtils.js';

function mostlyRouting(unit) {
  const alive = unit.getAliveSoldiers();
  if (!alive.length) return true;
  let r = 0;
  for (const s of alive) if (s.isRouting) r++;
  return r / alive.length >= 0.5;
}

export class LineSync {
  constructor() {
    this.phase = 'approach';
    this._phaseSince = 0;
    this._firstArrivalTick = null;
    this._dressCount = 0;
    this._enemyPrev = null;       // { f, tick }
    this._notClosingCycles = 0;
  }

  // Returns the object published as worldCtx.lineSync, or null when silent.
  //   lineUnits: our living infantry units; contexts: Map unitId -> context
  //   suppressed: true while the alarm / defence / retreat / ranged pressure applies
  update({ lineUnits, enemyUnits, contexts, tick, suppressed }) {
    const cfg = AIConfig.lineSync;
    if (suppressed) {
      this._enter('contact', tick);
      return null;
    }
    if (this.phase === 'contact') {
      // The fight is over (alarm off). Anything that follows is a new approach.
      this._enter('approach', tick);
      this._dressCount = 0;
    }

    const mine = lineUnits.filter(u => !u.isDefeated() && !u._herd && !mostlyRouting(u) && contexts && contexts.get(u.id));
    if (!mine.length) return null;
    const ctx0 = contexts.get(mine[0].id);
    const fwd = ctx0.forward;
    const right = ctx0.right;

    // Enemy infantry front (smallest forward value) and the enemy mean, as
    // LineBehavior._moveToLineSlot anchors its shared slot on the mean.
    let enemyFront = Infinity;
    let mx = 0, mz = 0, n = 0;
    for (const e of enemyUnits) {
      if (e.isDefeated()) continue;
      const c = e.getCenter();
      mx += c.x; mz += c.z; n++;
      const t = unitTypeOf(e);
      if (!t || isCavalry(t) || isRanged(t) || mostlyRouting(e)) continue;
      enemyFront = Math.min(enemyFront, c.x * fwd.x + c.z * fwd.z);
    }
    if (!n || enemyFront === Infinity) return null; // no enemy infantry: nothing to sync against
    mx /= n; mz /= n;

    // How fast is their front coming at us? (positive = closing)
    const hz = CombatConfig.tickRateHz;
    let closing = 0;
    if (this._enemyPrev && tick > this._enemyPrev.tick) {
      closing = (this._enemyPrev.f - enemyFront) / ((tick - this._enemyPrev.tick) / hz);
    }
    this._enemyPrev = { f: enemyFront, tick };

    let minF = Infinity, maxF = -Infinity;
    for (const u of mine) {
      const c = u.getCenter();
      const f = c.x * fwd.x + c.z * fwd.z;
      if (f < minF) minF = f;
      if (f > maxF) maxF = f;
    }
    const dressForward = enemyFront - cfg.dressDist;
    const gap = enemyFront - maxF;

    if (closing >= cfg.receiveClosingSpeed && gap > cfg.dressDist * 0.5) {
      this._notClosingCycles = 0;
      if (this.phase !== 'receive') this._enter('receive', tick);
    } else if (this.phase === 'receive') {
      if (++this._notClosingCycles >= cfg.receiveGiveUpCycles) this._enter('approach', tick);
    }

    if (this.phase === 'approach') {
      if (maxF >= dressForward - cfg.dressToleranceM && this._firstArrivalTick === null) {
        this._firstArrivalTick = tick;
      }
      const allOnLine = minF >= dressForward - cfg.dressToleranceM;
      const timedOut = this._firstArrivalTick !== null &&
        tick - this._firstArrivalTick >= cfg.dressTimeoutTicks;
      if (allOnLine || timedOut || this._dressCount >= cfg.maxDressesPerApproach) {
        this._dressCount++;
        this._enter('advance', tick);
      }
    }

    return {
      phase: this.phase,
      units: new Set(mine.map(u => u.id)),
      dressForward,
      enemyMeanLateral: mx * right.x + mz * right.z
    };
  }

  _enter(phase, tick) {
    if (this.phase === phase) return;
    this.phase = phase;
    this._phaseSince = tick;
    this._firstArrivalTick = null;
    this._notClosingCycles = 0;
  }
}
