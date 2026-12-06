// Flank-threat reading for the experimental tier (docs/ai-improvement-suggestions.md, section 4).
//
// Tracks where enemy cavalry was one decision cycle ago, projects its
// velocity forward and reports which of our non-cavalry units it will reach
// within `horizonSeconds`. Reads only the current world state plus its own
// one-cycle memory; no player modelling.
import { unitTypeOf } from './behaviorUtils.js';
import { isCavalry as isCavalryClass } from '../config/UnitClasses.js';
import { CombatConfig } from '../config/CombatConfig.js';

export class ThreatMap {
  constructor() {
    this._prev = new Map(); // enemy unit id -> { x, z, tick }
  }

  // Returns [{ enemy, target, eta }] sorted by eta (seconds), soonest first.
  // `target` is one of ownUnits (alive, not cavalry) the enemy is closing on.
  assess(enemyUnits, ownUnits, tick, horizonSeconds, hitRadius) {
    const threats = [];
    const hz = CombatConfig.tickRateHz;
    const seen = new Set();
    for (const e of enemyUnits) {
      if (e.isDefeated()) continue;
      const type = unitTypeOf(e);
      if (!type || !isCavalryClass(type)) continue;
      const c = e.getCenter();
      seen.add(e.id);
      const prev = this._prev.get(e.id);
      this._prev.set(e.id, { x: c.x, z: c.z, tick });
      if (!prev || tick <= prev.tick) continue;
      const dt = (tick - prev.tick) / hz;
      const vx = (c.x - prev.x) / dt;
      const vz = (c.z - prev.z) / dt;
      const speed = Math.hypot(vx, vz);
      if (speed < 1.5) continue; // not charging

      for (const own of ownUnits) {
        if (own.isDefeated()) continue;
        const ot = unitTypeOf(own);
        if (!ot || isCavalryClass(ot)) continue;
        const oc = own.getCenter();
        const rx = oc.x - c.x;
        const rz = oc.z - c.z;
        // Time of closest approach along the velocity line.
        const t = (rx * vx + rz * vz) / (speed * speed);
        if (t < 0 || t > horizonSeconds) continue;
        const missX = rx - vx * t;
        const missZ = rz - vz * t;
        if (Math.hypot(missX, missZ) > hitRadius) continue;
        threats.push({ enemy: e, target: own, eta: t });
      }
    }
    for (const id of this._prev.keys()) if (!seen.has(id)) this._prev.delete(id);
    threats.sort((a, b) => a.eta - b.eta);
    return threats;
  }
}
