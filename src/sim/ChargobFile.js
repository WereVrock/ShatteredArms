import { ChargobHerdConfig as H } from '../config/ChargobHerdConfig.js';
import { ChargobBeasts } from './ChargobBeasts.js';
import { ChargobHandlers } from './ChargobHandlers.js';
import { WaterDetour } from './WaterDetour.js';
import { isSolidAt } from './MajorObstacles.js';

// Terrain pathing of a herd.
//
// waypoint()  the point a walking herd heads for: the goal itself on open
//             ground, else the next corner of a terrain path to it.
// update()    FILING. A herd is far wider than a bridge or a gap, so near a
//             narrow stretch of its path it breaks up its ring: every beast and
//             handler walks that path on its own legs, beasts first-come,
//             handlers keeping out of the enemy as always. When the last one is
//             through, the herd closes up again where it stands. No strays and
//             no lone charges while filing.

const REPATH_TICKS = 45;
const SCAN_TICKS = 8;
const REACH = 3;              // m, corner counts as passed
const PATH_CLEARANCE = 2;
const SCAN_AHEAD = 16;        // m of path searched for a narrow stretch
const PROBE_MAX = 9;          // m to either side
const NARROW_WIDTH = 11;      // m; a corridor narrower than this is filed through
const EXIT_PAST = 9;          // m beyond the narrow stretch a member must get
const LEAD = 3.5;             // m a member aims ahead of its own progress
const FILE_MAX_TICKS = 1350;
const BEAST_PACE = 1.1;       // x H.marchRef
const HANDLER_PACE = 1.35;

const _detour = new WaterDetour();
const _target = { x: 0, z: 0 };

function hasTerrain(terrain) {
  return !!terrain && (terrain.hasBlockedCells || terrain.obstacles.length > 0);
}

function findPath(terrain, x, z, gx, gz) {
  const res = terrain.findPath(x, z, gx, gz, { clearance: PATH_CLEARANCE, mounted: false });
  return res.points && res.points.length ? res.points : [{ x: gx, z: gz }];
}

// Polyline from (x, z) through `points`, with the arc length at every vertex.
function polyline(x, z, points) {
  const p = [{ x, z }, ...points];
  const s = [0];
  for (let i = 1; i < p.length; i++) {
    s.push(s[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z));
  }
  return { p, s, length: s[s.length - 1] };
}

function pointAt(line, at, out) {
  const { p, s } = line;
  let i = 1;
  while (i < p.length - 1 && s[i] < at) i++;
  const span = s[i] - s[i - 1] || 1;
  const f = Math.max(0, Math.min(1, (at - s[i - 1]) / span));
  out.x = p[i - 1].x + (p[i].x - p[i - 1].x) * f;
  out.z = p[i - 1].z + (p[i].z - p[i - 1].z) * f;
  out.tx = (p[i].x - p[i - 1].x) / span;
  out.tz = (p[i].z - p[i - 1].z) / span;
  return out;
}

// Arc length of the point of the line nearest to (x, z).
function project(line, x, z) {
  const { p, s } = line;
  let best = Infinity;
  let at = 0;
  for (let i = 1; i < p.length; i++) {
    const dx = p[i].x - p[i - 1].x;
    const dz = p[i].z - p[i - 1].z;
    const l2 = dx * dx + dz * dz || 1;
    const f = Math.max(0, Math.min(1, ((x - p[i - 1].x) * dx + (z - p[i - 1].z) * dz) / l2));
    const d = (p[i - 1].x + dx * f - x) ** 2 + (p[i - 1].z + dz * f - z) ** 2;
    if (d < best) {
      best = d;
      at = s[i - 1] + (s[i] - s[i - 1]) * f;
    }
  }
  return at;
}

function widthAt(terrain, pt) {
  const nx = pt.tz;
  const nz = -pt.tx;
  let width = 0;
  for (let side = -1; side <= 1; side += 2) {
    let d = 0;
    while (d < PROBE_MAX && !isSolidAt(terrain, pt.x + nx * side * (d + 0.75), pt.z + nz * side * (d + 0.75), 0.3)) d += 0.75;
    width += d;
  }
  return width;
}

// First narrow stretch starting within SCAN_AHEAD: arc length of its end, or null.
function narrowEnd(terrain, line) {
  const pt = {};
  let end = null;
  for (let at = 1; at <= line.length; at += 1) {
    if (end === null && at > SCAN_AHEAD) break;
    if (widthAt(terrain, pointAt(line, at, pt)) < NARROW_WIDTH) end = at;
    else if (end !== null && at - end > 3) break;
  }
  return end;
}

function enter(herd, line, end) {
  herd.file = {
    line,
    exit: Math.min(line.length, end + EXIT_PAST),
    ticks: 0,
    goalX: herd.goalX,
    goalZ: herd.goalZ
  };
}

function leave(herd) {
  herd.file = null;
  herd.path = null;
  herd.walking = true;
}

// Walks one member along the file. Returns true while it is not through yet;
// out = velocity direction (unit vector) or zero.
function advance(file, m, terrain, tick, out) {
  const at = project(file.line, m.pos.x, m.pos.z);
  const through = at >= file.exit - 0.5;
  // Those already through keep walking a little further, spread by id, so the
  // mouth stays free for the rest.
  const stop = Math.min(file.line.length, file.exit + 1 + (m.id % 7));
  pointAt(file.line, Math.min(stop, at + LEAD), _target);
  const way = _detour.steer(m, _target, terrain, tick) || _target;
  const dx = way.x - m.pos.x;
  const dz = way.z - m.pos.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.6 || at >= stop - 0.3) {
    out.x = 0;
    out.z = 0;
  } else {
    out.x = dx / d;
    out.z = dz / d;
  }
  return !through;
}

export const ChargobFile = {
  waypoint(herd, terrain, tick) {
    _target.x = herd.goalX;
    _target.z = herd.goalZ;
    if (!hasTerrain(terrain)) return _target;
    let path = herd.path;
    if (!path || tick - path.tick >= REPATH_TICKS ||
        Math.hypot(herd.goalX - path.goalX, herd.goalZ - path.goalZ) > 4) {
      path = herd.path = {
        points: findPath(terrain, herd.cx, herd.cz, herd.goalX, herd.goalZ),
        idx: 0, tick, goalX: herd.goalX, goalZ: herd.goalZ
      };
    }
    const p = path.points;
    while (path.idx < p.length - 1 && Math.hypot(p[path.idx].x - herd.cx, p[path.idx].z - herd.cz) < REACH) path.idx++;
    return path.idx >= p.length - 1 ? _target : p[path.idx];
  },

  // True while the herd files through a narrow stretch; the caller then skips
  // the ring, stray and fetch logic for this tick.
  update(unit, herd, beasts, strays, handlers, terrain, speed, dt, tick) {
    if (!hasTerrain(terrain)) {
      herd.file = null;
      return false;
    }
    let file = herd.file || null;
    if (herd.phase !== 'move') {
      if (file) leave(herd);
      return false;
    }
    if (file && Math.hypot(herd.goalX - file.goalX, herd.goalZ - file.goalZ) > 6) {
      leave(herd);
      file = null;
    }
    if (!file) {
      if ((tick + unit.soldiers[0].id) % SCAN_TICKS !== 0) return false;
      const line = polyline(herd.cx, herd.cz, findPath(terrain, herd.cx, herd.cz, herd.goalX, herd.goalZ));
      const end = narrowEnd(terrain, line);
      if (end === null) return false;
      // Start the line behind the herd, so the rearmost members project onto it.
      const a = pointAt(line, 1, {});
      line.p.unshift({ x: herd.cx - a.tx * 12, z: herd.cz - a.tz * 12 });
      const joined = polyline(line.p[0].x, line.p[0].z, line.p.slice(1));
      enter(herd, joined, end + 12);
      file = herd.file;
    }

    file.ticks++;
    const S = H.metersPerPx;
    const dir = { x: 0, z: 0 };
    let waiting = 0;

    const members = beasts.concat(strays);
    for (let i = 0; i < members.length; i++) {
      const b = members[i];
      b.beastStray = false;
      b.loneTime = 0;
      if (b.state === 'engaged') continue;
      if (advance(file, b, terrain, tick, dir)) waiting++;
      b.herdVelX = dir.x * H.marchRef * BEAST_PACE;
      b.herdVelZ = dir.z * H.marchRef * BEAST_PACE;
      if (dir.x !== 0 || dir.z !== 0) ChargobBeasts.command(b, speed.kv);
    }

    for (let i = 0; i < handlers.length; i++) {
      const h = handlers[i];
      h.herdFetchId = null;
      if (!ChargobHandlers.usable(h) || unit._busyHandlers.has(h.id)) continue;
      if (advance(file, h, terrain, tick, dir)) waiting++;
      ChargobHandlers.glide(h,
        dir.x * H.marchRef * HANDLER_PACE, dir.z * H.marchRef * HANDLER_PACE,
        herd.enemies, speed.kv, dt, speed.walk);
    }

    // Heading and centre line for the view and for the herd that closes up.
    const pt = pointAt(file.line, project(file.line, herd.cx, herd.cz) + 1, {});
    herd.f = Math.atan2(pt.tx, pt.tz);
    unit._beastFacing = herd.f;
    herd.motion = 0;
    herd.offset = 0;
    herd.arcX = herd.cx;
    herd.arcZ = herd.cz;
    herd.meanR = Math.min(herd.meanR, PROBE_MAX / S);

    if (waiting <= Math.floor((members.length + handlers.length) * 0.03) || file.ticks >= FILE_MAX_TICKS) leave(herd);
    return true;
  }
};
