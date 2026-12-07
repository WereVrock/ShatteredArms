// ===== InfluenceMap.js =====
// Experimental (tierCfg.influenceMap): one picture of the field per team per
// decision cycle. Every standing unit spreads "heat" equal to its strength
// (non-routing men x kind weight), falling off linearly to zero at a radius
// that depends on how far it can strike soon (cavalry far, foot near).
// Behaviors ask it questions instead of each keeping its own rule of thumb:
//   threat(x, z)     enemy heat here (optionally cavalry only)
//   support(x, z)    our heat here (archers excluded: they cannot cover anyone)
//   safety(x, z)     support - threat
//   safestNear(...)  best of a ring of reachable points
// Units are few (about 10 a side), so the map is evaluated per query from a
// snapshot of unit centres rather than rasterised into a grid.
import { AIConfig } from '../config/AIConfig.js';
import { isCavalry, isRanged } from '../config/UnitClasses.js';
import { unitTypeOf } from './behaviorUtils.js';

function kindOf(u) {
  const t = unitTypeOf(u);
  if (!t) return 'foot';
  if (isCavalry(t)) return 'cav';
  if (isRanged(t)) return 'arch';
  return 'foot';
}

export class InfluenceMap {
  build(ownUnits, enemyUnits) {
    const cfg = AIConfig.influenceMap;
    const snap = (u) => {
      if (u.isDefeated()) return null;
      const n = u.getNonRoutingAliveCount();
      if (n <= 0) return null;
      const kind = kindOf(u);
      const c = u.getCenter();
      return { id: u.id, x: c.x, z: c.z, kind, str: n * cfg.weight[kind], r: cfg.radius[kind] };
    };
    this.own = ownUnits.map(snap).filter(Boolean);
    this.enemy = enemyUnits.map(snap).filter(Boolean);
    return this;
  }

  // footReach stretches our foot units' radius (an archer can hide behind a
  // spear block further off than the block itself can strike).
  _sum(list, x, z, filter, footReach = 1) {
    let h = 0;
    for (const s of list) {
      if (filter && !filter(s)) continue;
      const r = s.kind === 'foot' ? s.r * footReach : s.r;
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < r) h += s.str * (1 - d / r);
    }
    return h;
  }

  threat(x, z, cavOnly = false) {
    return this._sum(this.enemy, x, z, cavOnly ? (s => s.kind === 'cav') : null);
  }

  support(x, z, excludeId = null, footReach = 1) {
    return this._sum(this.own, x, z, s => s.kind !== 'arch' && s.id !== excludeId, footReach);
  }

  // fear > 1 for fragile units (archers): threat weighs more than help nearby.
  safety(x, z, excludeId = null, fear = 1, footReach = 1) {
    return this.support(x, z, excludeId, footReach) - fear * this.threat(x, z);
  }

  // Best point on rings around (x, z). `away` = a point the unit must not move
  // towards (the chaser): candidates whose path heads at it lose score.
  // `extra`: more candidate points (e.g. spots behind our foot units).
  safestNear(x, z, { radii, dirs = 12, away = null, excludeId = null, moveCost = 0, fear = 1, footReach = 1, extra = [] } = {}) {
    let best = { x, z, score: this.safety(x, z, excludeId, fear, footReach) };
    const pts = [];
    for (const r of radii) {
      for (let i = 0; i < dirs; i++) {
        const a = (i / dirs) * Math.PI * 2;
        pts.push({ x: x + Math.sin(a) * r, z: z + Math.cos(a) * r });
      }
    }
    pts.push(...extra);
    for (const p of pts) {
      const dx = p.x - x, dz = p.z - z, r = Math.hypot(dx, dz) || 1;
      let score = this.safety(p.x, p.z, excludeId, fear, footReach) - moveCost * r;
      if (away) {
        const ax = away.x - x, az = away.z - z, al = Math.hypot(ax, az) || 1;
        const toward = (dx * ax + dz * az) / (r * al);
        if (toward > 0.3) score -= AIConfig.influenceMap.towardPenalty * toward;
      }
      if (score > best.score) best = { x: p.x, z: p.z, score };
    }
    return best;
  }
}
