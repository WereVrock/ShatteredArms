// Personal way round water / lava / ridges / walls for a soldier whose walk
// target lies across blocked ground: a hound beside a handler who took the
// crossing, or a straggler whose formation slot is on the other side of a river,
// a bridge parapet or a wall. SlotSteering only looks
// ~1.4 units ahead, so on its own it leaves them pushing at the bank.
//
// While the straight line is open this costs one sampled line test every
// CHECK_INTERVAL ticks per soldier. A path is only searched when it is wet, at
// most MAX_SEARCHES_PER_TICK per tick.

const CHECK_INTERVAL = 4;
const REPATH_TICKS = 30;         // minimum age before a moved target repaths
const GOAL_DRIFT_SQ = 3 * 3;
const WAYPOINT_REACH_SQ = 0.6 * 0.6;
const CLEARANCE = 0.5;
const MAX_CHECK_DIST = 120;
// The last stretch is not tested: a slot just over the bank is not a detour.
const END_SLACK = 1.0;
const MAX_SEARCHES_PER_TICK = 6;

export class WaterDetour {
  constructor() {
    this._tick = -1;
    this._searches = 0;
  }

  // Returns the waypoint to walk to, or null when `target` may be walked at
  // straight.
  steer(soldier, target, terrain, tick) {
    if (tick !== this._tick) {
      this._tick = tick;
      this._searches = 0;
    }
    let d = soldier.waterDetour || null;

    if (((tick + soldier.id) % CHECK_INTERVAL) === 0) {
      if (!WaterDetour.crossesBlocked(terrain, soldier.pos.x, soldier.pos.z, target.x, target.z)) {
        d = null;
      } else if (d === null || WaterDetour._stale(d, target, tick)) {
        // A walked-out path that still ends wet (slot out over the water) is
        // only searched again once it is old.
        if (this._searches < MAX_SEARCHES_PER_TICK) {
          this._searches++;
          d = WaterDetour._search(soldier, target, terrain, tick);
        }
      }
      soldier.waterDetour = d;
    }

    if (d === null) return null;

    const points = d.points;
    while (d.idx < points.length) {
      const w = points[d.idx];
      const dx = w.x - soldier.pos.x;
      const dz = w.z - soldier.pos.z;
      if (dx * dx + dz * dz > WAYPOINT_REACH_SQ) return w;
      d.idx++;
    }
    return null;
  }

  // Blocked terrain, walls or big rocks across the straight line.
  static crossesBlocked(terrain, ax, az, bx, bz) {
    const len = Math.hypot(bx - ax, bz - az);
    const end = Math.min(len - END_SLACK, MAX_CHECK_DIST);
    if (end <= 0) return false;
    const f = end / len;
    return !terrain.lineClear(ax, az, ax + (bx - ax) * f, az + (bz - az) * f, 0, false);
  }

  static _stale(d, target, tick) {
    if (tick - d.tick < REPATH_TICKS) return false;
    if (d.idx >= d.points.length) return true;
    const dx = target.x - d.goalX;
    const dz = target.z - d.goalZ;
    return dx * dx + dz * dz > GOAL_DRIFT_SQ;
  }

  static _search(soldier, target, terrain, tick) {
    const res = terrain.findPath(soldier.pos.x, soldier.pos.z, target.x, target.z, {
      clearance: CLEARANCE,
      mounted: soldier.isMountedType
    });
    if (!res.points || res.points.length === 0) return null;
    return { points: res.points, idx: 0, goalX: target.x, goalZ: target.z, tick };
  }
}
