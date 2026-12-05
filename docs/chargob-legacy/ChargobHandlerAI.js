import { CombatConfig } from '../config/CombatConfig.js';
import { ChargobPack } from './ChargobPack.js';
import { ChargobHandlers } from './ChargobHandlers.js';
import { ChargobForces } from './ChargobForces.js';
import { ChargobBody } from './ChargobBody.js';
import { ChargobTurn } from './ChargobTurn.js';

// Decides WHICH handler works on WHICH beast, and WHERE it stands.
//
//   push   the DEFAULT. crescentHandlers handlers form a CRESCENT behind the
//          beast (seen from where it has to go), crescentStepDeg apart, and
//          herd it by pushing.
//   side   a hard turn (reversing): the handler stands BESIDE the beast, on
//          the side away from where it has to go, and pushes it sideways.
//   pull   ONE handler stands in front of the beast. Only for strays, and
//          for the enemy exception below.
//
// Handlers only push from OUTSIDE the herd: a beast whose push spot lies
// between other beasts (pushClearRadius) gets no handler and is driven by
// the chain. Walking between beasts is ChargobPoke's job (goading).
//
// Enemy exception: handlers never walk into enemy melee reach to push. When
// a push spot is there and the herd has somewhere to go, EVERY needy beast is
// pulled; when it has nowhere to go, those beasts get no handler.
//
// Handlers RUN to the work spot and WALK once they tug (ChargobHandlers.tug).
// They walk via ChargobHandlers.walkTo, so formationSlot stays untouched.
// With too few free handlers they are shared out level by level: one for
// every needy beast first, then a second, and so on.

const DEG = Math.PI / 180;
const _wp = { x: 0, z: 0 };
const _obst = [];
const _needy = [];
const _count = new Map();
const _nbuf = [];
const _g = { x: 0, z: 0, len: 0 };
const _spot = { x: 0, z: 0 };

function byPriority(a, b) {
  if (a.beastStray !== b.beastStray) return a.beastStray ? -1 : 1;
  return b.panic - a.panic;
}

// Direction the beast has to go (unit vector) and the distance left.
function goalOf(unit, b, out) {
  const dx = b.herdTx - b.pos.x;
  const dz = b.herdTz - b.pos.z;
  const len = Math.sqrt(dx * dx + dz * dz);
  out.len = len;
  if (len > 0.3) {
    out.x = dx / len;
    out.z = dz / len;
  } else {
    const f = typeof unit._beastFacing === 'number' ? unit._beastFacing : unit.formationFacing;
    out.x = Math.sin(f);
    out.z = Math.cos(f);
  }
  return out;
}

function enemyNear(grid, x, z, r, teamId) {
  const cells = Math.ceil(r / grid.cellSize) + 1;
  const near = grid.queryNearbyIntoExcludingTeam(_nbuf, x, z, cells, teamId);
  const r2 = r * r;
  for (let i = 0; i < near.length; i++) {
    const o = near[i];
    if (!o.isAlive()) continue;
    const dx = o.pos.x - x;
    const dz = o.pos.z - z;
    if (dx * dx + dz * dz <= r2) return true;
  }
  return false;
}

// Is another living beast of the herd within r of (x, z)?
function beastNear(line, self, x, z, r) {
  const r2 = r * r;
  for (let i = 0; i < line.length; i++) {
    const o = line[i];
    if (o === self || !o.isAlive()) continue;
    const dx = o.pos.x - x;
    const dz = o.pos.z - z;
    if (dx * dx + dz * dz <= r2) return true;
  }
  return false;
}

// Hard turn with hysteresis: side-pushing starts above pullTurnDeg off the
// wanted direction and ends below pullTurnEndDeg. (The flag keeps its old
// name herdPullHard because other files may read it.)
function reversing(b, g) {
  const c = CombatConfig.chargob;
  if (g.len <= 0.3) { b.herdPullHard = false; return false; }
  const diff = Math.abs(ChargobTurn.norm(Math.atan2(g.x, g.z) - b.facing));
  if (b.herdPullHard) {
    if (diff < c.pullTurnEndDeg * DEG) b.herdPullHard = false;
  } else if (diff > c.pullTurnDeg * DEG) {
    b.herdPullHard = true;
  }
  return b.herdPullHard;
}

// Side of the beast the push comes from: +1 = handler stands at the beast's
// left (pushes towards its right), -1 the other way. The side is kept for the
// whole turn; it is only re-chosen when the goal is clearly to one side, so a
// 180 degree reversal does not flip-flop.
function updateSide(b, g) {
  const sg = g.x * Math.cos(b.facing) - g.z * Math.sin(b.facing);
  if (!b.herdSideSign || Math.abs(sg) > 0.2) b.herdSideSign = sg >= 0 ? 1 : -1;
}

// Central work spot of the beast for the given mode (push / side).
function spotOf(b, g, mode, out) {
  const c = CombatConfig.chargob;
  const d = ChargobBody.standDistance(c.standoff);
  if (mode === 'side') {
    const s = b.herdSideSign || 1;
    out.x = b.pos.x - s * Math.cos(b.facing) * d;
    out.z = b.pos.z + s * Math.sin(b.facing) * d;
  } else {
    out.x = b.pos.x - g.x * d;
    out.z = b.pos.z - g.z * d;
  }
  return out;
}

// Chooses the mode of beast `b` and checks its push spot. Returns whether the
// beast has somewhere to go.
function planFor(unit, b, grid, line) {
  const c = CombatConfig.chargob;
  const g = goalOf(unit, b, _g);
  const moving = g.len > 0.3;
  b.herdEnemyHit = false;
  b.herdBlocked = false;

  if (b.beastStray) {
    b.herdPullHard = false;
    b.herdSideSign = 0;
    b.herdMode = 'pull';
    return moving;
  }

  if (reversing(b, g)) {
    updateSide(b, g);
    b.herdMode = 'side';
  } else {
    b.herdSideSign = 0;
    b.herdMode = 'push';
  }

  spotOf(b, g, b.herdMode, _spot);
  b.herdBlocked = beastNear(line, b, _spot.x, _spot.z, c.pushClearRadius);
  b.herdEnemyHit = !!grid && enemyNear(grid, _spot.x, _spot.z, c.meleeContactReach, b.teamId);
  return moving;
}

// Pushers a beast needs: enough to beat its resistance; a full crescent when
// pushing from behind.
function pushersFor(b, mode) {
  const c = CombatConfig.chargob;
  const need = b.herdResist * c.resistMargin;
  let k = 1;
  while (k < c.maxPushHandlers && ChargobForces.pushPower(k) < need) k++;
  return mode === 'push' ? Math.max(k, (c.crescentHandlers | 0) || 1) : k;
}

function nearestFree(unit, b, busy) {
  const soldiers = unit.soldiers;
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i < soldiers.length; i++) {
    const h = soldiers[i];
    if (!ChargobHandlers.usable(h) || busy.has(h.id) || h.herdAnchorId !== null) continue;
    const dx = h.pos.x - b.pos.x;
    const dz = h.pos.z - b.pos.z;
    const d = dx * dx + dz * dz;
    if (d < bestD) { bestD = d; best = h; }
  }
  return best;
}

export const ChargobHandlerAI = {
  // Per tick, after ChargobPoke.update. `line` = the beasts in the herd.
  dispatch(unit, line, byId, combat, grid) {
    const soldiers = unit.soldiers;
    const busy = unit._busyHandlers;

    // Pass 1: plan every needy beast (mode, push spot, enemy contact).
    _needy.length = 0;
    let enemyHit = false;
    let anyMoving = false;
    for (let i = 0; i < line.length; i++) {
      const b = line[i];
      b.herdPullWanted = false;
      b.herdCrew = 0;
      if ((b.beastStray || b.herdNeed) && !ChargobForces.fightsHere(b)) {
        if (planFor(unit, b, grid, line)) anyMoving = true;
        if (b.herdEnemyHit) enemyHit = true;
        _needy.push(b);
      } else {
        b.herdWanted = 0;
        b.herdPullHard = false;
        b.herdSideSign = 0;
        b.herdMode = '';
      }
    }

    // Enemy exception: a push spot in enemy melee reach and somewhere to go
    // -> every beast is pulled.
    const pullAll = enemyHit && anyMoving;

    // Pass 2: how many handlers each needy beast gets.
    let maxWanted = 0;
    for (let i = 0; i < _needy.length; i++) {
      const b = _needy[i];
      let w;
      if (b.beastStray) {
        w = 1;
      } else if (pullAll) {
        b.herdMode = 'pull';
        w = 1;
      } else if (b.herdBlocked || b.herdEnemyHit) {
        w = 0;
      } else {
        w = pushersFor(b, b.herdMode);
      }
      b.herdWanted = w;
      b.herdPullWanted = b.herdMode === 'pull';
      if (w > maxWanted) maxWanted = w;
    }
    _needy.sort(byPriority);

    // Handlers keep their beast while it still needs them.
    _count.clear();
    for (let i = 0; i < soldiers.length; i++) {
      const h = soldiers[i];
      if (h.herdAnchorId === null) continue;
      const b = byId.get(h.herdAnchorId);
      const cnt = b ? (_count.get(b.id) || 0) : 0;
      const keep = !!b
        && ChargobPack.isInLine(b)
        && b.herdWanted > 0
        && cnt < b.herdWanted
        && ChargobHandlers.usable(h)
        && !busy.has(h.id);
      if (keep) {
        h.herdSlotIdx = cnt;
        _count.set(b.id, cnt + 1);
      } else {
        h.herdAnchorId = null;
      }
    }

    // Free handlers are shared out level by level: everybody gets a first
    // handler before anybody gets a second.
    let exhausted = false;
    for (let level = 1; level <= maxWanted && !exhausted; level++) {
      for (let i = 0; i < _needy.length; i++) {
        const b = _needy[i];
        const cnt = _count.get(b.id) || 0;
        if (cnt >= b.herdWanted || cnt >= level) continue;
        const h = nearestFree(unit, b, busy);
        if (!h) { exhausted = true; break; }
        h.herdAnchorId = b.id;
        h.herdSlotIdx = cnt;
        h.herdTug = false;          // new job: run first
        _count.set(b.id, cnt + 1);
      }
    }

    // Crescent size = handlers the beast really has.
    for (let i = 0; i < _needy.length; i++) {
      _needy[i].herdCrew = _count.get(_needy[i].id) || 0;
    }

    // Idle handlers forget their tug state.
    for (let i = 0; i < soldiers.length; i++) {
      const h = soldiers[i];
      if (h.herdAnchorId === null && !busy.has(h.id)) h.herdTug = false;
    }

    // Walk the handlers.
    ChargobHandlers.obstacles(unit, _obst);
    let any = false;
    for (let i = 0; i < soldiers.length; i++) {
      const h = soldiers[i];
      if (h.herdAnchorId === null) continue;
      const b = byId.get(h.herdAnchorId);
      if (!b) { h.herdAnchorId = null; continue; }
      any = true;
      busy.add(h.id);
      ChargobHandlerAI._act(unit, h, b, combat);
    }
    if (any) {
      unit._settleToleranceBonus = 0;
      unit._settled = false;
    }
  },

  _act(unit, h, b, combat) {
    const c = CombatConfig.chargob;
    const g = goalOf(unit, b, _g);
    const gx = g.x;
    const gz = g.z;
    const mode = b.herdMode;
    const d = ChargobBody.standDistance(mode === 'pull' ? c.pullStand : c.standoff);
    const n = Math.max(1, b.herdCrew | 0);
    const idx = (h.herdSlotIdx | 0) - (n - 1) / 2;

    let tx;
    let tz;
    if (mode === 'pull') {
      // Pull: in front of the beast, in the direction it has to go.
      tx = b.pos.x + gx * d;
      tz = b.pos.z + gz * d;
    } else if (mode === 'side') {
      // Turn: beside the beast, on the side away from where it has to go,
      // pushing it sideways. Several handlers line up along its length.
      const s = b.herdSideSign || 1;
      const sf = Math.sin(b.facing);
      const cf = Math.cos(b.facing);
      const off = idx * c.handlerLateral;
      tx = b.pos.x - s * cf * d + sf * off;
      tz = b.pos.z + s * sf * d + cf * off;
    } else {
      // Push: crescent behind the beast. Handler i sits at an angle off the
      // rear direction; each pushes AWAY from itself, so the sum drives the
      // beast towards its goal.
      const ang = idx * c.crescentStepDeg * DEG;
      const cs = Math.cos(ang);
      const sn = Math.sin(ang);
      const rx = -gx;
      const rz = -gz;
      tx = b.pos.x + (rx * cs - rz * sn) * d;
      tz = b.pos.z + (rx * sn + rz * cs) * d;
    }

    // Run to the spot, walk once there (tugging).
    const ddx = tx - h.pos.x;
    const ddz = tz - h.pos.z;
    ChargobHandlers.tug(h, Math.sqrt(ddx * ddx + ddz * ddz));

    ChargobHandlers.steer(h.pos.x, h.pos.z, tx, tz, _obst, _wp);
    ChargobHandlers.walkTo(h, _wp.x, _wp.z);

    if (mode !== 'pull') ChargobHandlers.hit(h, b, combat);
  }
};