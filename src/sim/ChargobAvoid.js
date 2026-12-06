import { ChargobHerdConfig as H } from '../config/ChargobHerdConfig.js';
import { ChargobTurn } from './ChargobTurn.js';

// Going round instead of pushing. Collision keeps bodies apart but does not
// help anyone past: two beasts (or two herds) walking into each other, or into
// a corpse, would stand there for good.
//
// collect()  once per tick: every chargob beast on the field, corpses included.
//            A handful per unit, so a plain list is enough.
// steer()    the walking direction of one beast, bent round a beast in its way
// detour()   the wanted heading of a whole herd, bent round a friendly herd

const A = H.avoid;
const DEG = Math.PI / 180;
const _beasts = [];

// The side to pass on. +1 turns the heading one way, -1 the other. `lat` > 0
// means the obstacle lies on the +1 side. Dead ahead: everybody picks +1, which
// in each one's own frame takes two head-on walkers past each other.
function awayFrom(lat, deadAhead) {
  if (Math.abs(lat) < deadAhead) return 1;
  return lat > 0 ? -1 : 1;
}

// Lateral offset (+1 side positive) of the nearest beast in the way of `b`
// walking at angle `a`, or null when the way is clear.
function blocker(b, a, speed) {
  const fx = Math.sin(a);
  const fz = Math.cos(a);
  let ahead = Infinity;
  let lat = null;
  for (let i = 0; i < _beasts.length; i++) {
    const o = _beasts[i];
    if (o === b || o.airborneTicksLeft > 0) continue;
    const alive = o.isAlive();
    // A living enemy beast is something to fight, not to walk round.
    if (alive && o.teamId !== b.teamId) continue;
    const dx = o.pos.x - b.pos.x;
    const dz = o.pos.z - b.pos.z;
    const along = dx * fx + dz * fz;
    if (along <= 0 || along > A.beastLook || along >= ahead) continue;
    const side = dx * fz - dz * fx;
    if (Math.abs(side) > A.beastWidth) continue;
    // Beasts crowd each other all the time: going round every slow one only
    // costs time, so just one that (nearly) stands counts.
    if (alive && (o.currentSpeed || 0) * Math.cos(o.facing - a) > speed * A.slowerThan) continue;
    ahead = along;
    lat = side;
  }
  return lat;
}

export const ChargobAvoid = {
  collect(units) {
    _beasts.length = 0;
    for (let i = 0; i < units.length; i++) {
      if (units[i].companionKind !== 'chargob') continue;
      const c = units[i].companions;
      for (let k = 0; k < c.length; k++) _beasts.push(c[k]);
    }
  },

  // Walking angle of beast `b` that wants to go `want` at `speed` (world u/s):
  // the smallest bend with a clear way, on the side already chosen first.
  steer(b, want, speed) {
    const lat = blocker(b, want, speed);
    if (lat === null) {
      b.avoidSide = 0;
      return want;
    }
    const first = b.avoidSide || awayFrom(lat, 0.15);
    for (let deg = A.beastTurnStep; deg <= A.beastTurnMax; deg += A.beastTurnStep) {
      for (let k = 0; k < 2; k++) {
        const side = k === 0 ? first : -first;
        const a = want + side * deg * DEG;
        if (blocker(b, a, speed) === null) {
          b.avoidSide = side;
          return a;
        }
      }
    }
    // Hemmed in: walk on and let the collision sort it out.
    return want;
  },

  // Wanted heading of `unit`'s herd on its way to the goal, bent round the
  // friendly herd that blocks it first.
  detour(unit, herd, want, units) {
    const S = H.metersPerPx;
    const fx = Math.sin(want);
    const fz = Math.cos(want);
    const goalDist = Math.hypot(herd.goalX - herd.cx, herd.goalZ - herd.cz);
    let best = null;
    let bestAlong = Infinity;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      const o = u._herd;
      if (u === unit || !o || u.companionKind !== 'chargob' || u.teamId !== unit.teamId) continue;
      const dx = o.cx - herd.cx;
      const dz = o.cz - herd.cz;
      const r = (herd.meanR + o.meanR) * S * A.herdRadiusMult;
      const along = dx * fx + dz * fz;
      if (along <= 0 || along >= bestAlong || along > goalDist || along > r + A.herdLook) continue;
      const side = dx * fz - dz * fx;
      if (Math.abs(side) >= r) continue;
      // The goal lies inside the other herd: nothing to go round to.
      if (Math.hypot(herd.goalX - o.cx, herd.goalZ - o.cz) < r) continue;
      best = { dx, dz, r, side };
      bestAlong = along;
    }
    if (!best) {
      herd.avoidSide = 0;
      return want;
    }
    if (!herd.avoidSide || Math.abs(best.side) > best.r * 0.5) {
      herd.avoidSide = awayFrom(best.side, best.r * 0.2);
    }
    const d = Math.hypot(best.dx, best.dz);
    // Tangent to the circle round the other herd; inside it, lead outward.
    const open = d > best.r ? Math.asin(best.r / d) : Math.PI / 2 + (1 - d / best.r) * 0.5;
    const tangent = Math.atan2(best.dx, best.dz) + herd.avoidSide * open;
    // Only ever bend further away from the obstacle than the straight way.
    return ChargobTurn.norm(tangent - want) * herd.avoidSide > 0 ? tangent : want;
  }
};
