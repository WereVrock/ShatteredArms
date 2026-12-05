import { CombatConfig } from '../config/CombatConfig.js';
import { ChargobHerdConfig as H } from '../config/ChargobHerdConfig.js';
import { ChargobPack } from './ChargobPack.js';
import { ChargobHandlers } from './ChargobHandlers.js';
import { ChargobHerdArea } from './ChargobHerdArea.js';
import { ChargobTension } from './ChargobTension.js';
import { ChargobBody } from './ChargobBody.js';

// The unit AI of a chargob unit: decides what the HANDLER FORMATION does.
//
//   crescent   handlers surround the herd area on 3 sides (rear + both flanks,
//              crescentHalfDeg each way from the rear) and push it along the
//              way to the goal in front of the handler block. The more
//              handlers stand in position, the faster the herd moves; tense
//              beasts resist (see ChargobHerdArea).
//   push       the DEFAULT. The crescent is behind the herd.
//   pull       only when the push spot cannot be reached (stuck / blocked /
//              off the map) or lies in enemy melee range. The crescent then
//              stands IN FRONT of the herd and pulls it, much more slowly.
//              If the pull spot is in enemy range too: 'hold' (herd stays).
//   fetchers   one handler per stray beast stands in front of it (towards the
//              herd) and pulls it back.
//
// Crescent slots / spots within enemyGuardRadius of an enemy are never used,
// so the formation does not walk into enemy melee range.
// Handlers walk via ChargobHandlers.walkTo, formationSlot stays untouched.

const DEG = Math.PI / 180;
const _nbuf = [];
const _obst = [];
const _wp = { x: 0, z: 0 };
const _pool = [];
const _chosen = [];
const _slots = [];
const _safeIdx = [];
const _fetched = new Set();
const _res = { n: 0, inPos: 0, nSlots: 0 };

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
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

// Can handlers stand at (x, z)? Not off the map, not in enemy reach, not in a
// beast that left the herd (spent beast, corpse).
function spotOk(unit, grid, x, z) {
  const b = CombatConfig.mapBounds;
  const m = H.mapMargin * 0.4;
  if (x < b.minX + m || x > b.maxX - m || z < b.minZ + m || z > b.maxZ - m) return false;
  if (enemyNear(grid, x, z, H.enemyGuardRadius, unit.teamId)) return false;
  const comps = unit.companions;
  for (let i = 0; i < comps.length; i++) {
    const o = comps[i];
    if (o.beastDetached || o.chargeActive || ChargobPack.isInLine(o)) continue;
    if (ChargobBody.surfaceDistance(o, x, z) < 0.8) return false;
  }
  return true;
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

function slotAt(i) {
  let s = _slots[i];
  if (!s) s = _slots[i] = { x: 0, z: 0, a: 0, safe: true };
  return s;
}

export const ChargobUnitAI = {
  // Per tick, after ChargobPoke.update and ChargobHerdArea.update.
  dispatch(unit, line, byId, combat, grid) {
    const herd = unit._herd;
    if (!herd) return;
    const busy = unit._busyHandlers;
    const soldiers = unit.soldiers;

    ChargobHandlers.obstacles(unit, _obst);
    for (let i = 0; i < soldiers.length; i++) {
      if (soldiers[i].crescentOn === undefined) soldiers[i].crescentOn = false;
    }

    ChargobUnitAI._fetchers(unit, line, byId, grid, herd, busy);
    ChargobUnitAI._plan(unit, grid, herd);
    ChargobUnitAI._crescent(unit, line, herd, grid, busy, combat);

    // Resistance of the herd: the tenser, the harder to move.
    let avgT = 0;
    for (let i = 0; i < line.length; i++) avgT += ChargobTension.effective(line[i]) / 100;
    avgT = line.length > 0 ? avgT / line.length : 0;

    const power = clamp(_res.inPos / Math.max(1, _res.nSlots * H.powerFullFrac), 0, 1);
    const net = power / (1 + H.resistGain * avgT);
    herd.power = power;
    herd.speedFrac = herd.mode === 'push' ? H.herdSpeedFrac * net
      : herd.mode === 'pull' ? H.pullSpeedFrac * net : 0;

    // Push that cannot get its handlers into position: try pulling for a while.
    if (herd.mode === 'push') {
      const frac = _res.n > 0 ? _res.inPos / _res.n : 0;
      if (frac < 0.4) herd.stuck++;
      else herd.stuck = 0;
      if (herd.stuck >= H.pushStuckTicks) {
        herd.pullHold = H.pullHoldTicks;
        herd.stuck = 0;
      }
    } else if (herd.mode !== 'pull') {
      herd.stuck = 0;
    }

    unit._settleToleranceBonus = 0;
    unit._settled = false;
  },

  // One handler per stray beast.
  _fetchers(unit, line, byId, grid, herd, busy) {
    const c = CombatConfig.chargob;
    const soldiers = unit.soldiers;
    _fetched.clear();

    let free = 0;
    for (let i = 0; i < soldiers.length; i++) {
      if (ChargobHandlers.usable(soldiers[i]) && !busy.has(soldiers[i].id)) free++;
    }
    const maxF = Math.max(1, Math.floor(free * H.maxFetchFrac));
    let have = 0;

    for (let i = 0; i < soldiers.length; i++) {
      const h = soldiers[i];
      if (h.herdAnchorId === null || h.herdAnchorId === undefined) continue;
      const b = byId.get(h.herdAnchorId);
      const keep = !!b
        && ChargobPack.isInLine(b)
        && b.beastStray
        && !(b.runTicks > 0)
        && have < maxF
        && ChargobHandlers.usable(h)
        && !busy.has(h.id)
        && !enemyNear(grid, b.pos.x, b.pos.z, H.fetchEnemyRadius, b.teamId);
      if (keep) {
        have++;
        busy.add(h.id);
        h.crescentOn = false;
        _fetched.add(b.id);
      } else {
        h.herdAnchorId = null;
      }
    }

    for (let i = 0; i < line.length && have < maxF; i++) {
      const b = line[i];
      if (!b.beastStray || b.runTicks > 0 || _fetched.has(b.id)) continue;
      if (enemyNear(grid, b.pos.x, b.pos.z, H.fetchEnemyRadius, b.teamId)) continue;
      const h = nearestFree(unit, b, busy);
      if (!h) break;
      h.herdAnchorId = b.id;
      h.herdTug = false;
      h.crescentOn = false;
      busy.add(h.id);
      _fetched.add(b.id);
      have++;
    }

    // Walk the fetchers: stand in front of the stray, towards the herd.
    const d = ChargobBody.standDistance(c.pullStand);
    for (let i = 0; i < soldiers.length; i++) {
      const h = soldiers[i];
      if (h.herdAnchorId === null || h.herdAnchorId === undefined) continue;
      const b = byId.get(h.herdAnchorId);
      if (!b) { h.herdAnchorId = null; continue; }
      let dx = herd.cx - b.pos.x;
      let dz = herd.cz - b.pos.z;
      let len = Math.sqrt(dx * dx + dz * dz);
      if (len < 0.01) { dx = Math.sin(herd.f); dz = Math.cos(herd.f); len = 1; }
      const tx = b.pos.x + dx / len * d;
      const tz = b.pos.z + dz / len * d;
      const ddx = tx - h.pos.x;
      const ddz = tz - h.pos.z;
      ChargobHandlers.tug(h, Math.sqrt(ddx * ddx + ddz * ddz));
      ChargobHandlers.steer(h.pos.x, h.pos.z, tx, tz, _obst, _wp);
      ChargobHandlers.walkTo(h, _wp.x, _wp.z);
    }
  },

  // Where does the herd go, push or pull?
  _plan(unit, grid, herd) {
    const gx = herd.gx - herd.cx;
    const gz = herd.gz - herd.cz;
    const dist = Math.sqrt(gx * gx + gz * gz);

    if (herd.moving) {
      if (dist < H.goalStop) herd.moving = false;
    } else if (dist > H.goalStart) {
      herd.moving = true;
    }

    let mx;
    let mz;
    if (herd.moving && dist > 1e-3) {
      mx = gx / dist;
      mz = gz / dist;
    } else {
      herd.moving = false;
      mx = Math.sin(herd.f);
      mz = Math.cos(herd.f);
    }
    herd.dirX = mx;
    herd.dirZ = mz;

    let mode = 'idle';
    if (herd.moving) {
      if (herd.pullHold > 0) herd.pullHold--;
      const gap = ChargobBody.standDistance(H.crescentGap);
      const rear = ChargobHerdArea.edgeDist(herd, -mx, -mz) + gap;
      const front = ChargobHerdArea.edgeDist(herd, mx, mz) + gap;
      const pushOk = herd.pullHold <= 0 && spotOk(unit, grid, herd.cx - mx * rear, herd.cz - mz * rear);
      if (pushOk) mode = 'push';
      else mode = spotOk(unit, grid, herd.cx + mx * front, herd.cz + mz * front) ? 'pull' : 'hold';
    }
    herd.mode = mode;
  },

  // Crescent around the herd area. Writes the result into _res.
  _crescent(unit, line, herd, grid, busy, combat) {
    const soldiers = unit.soldiers;
    const dir = herd.mode === 'pull' ? 1 : -1;
    const ex = herd.dirX * dir;
    const ez = herd.dirZ * dir;
    const A = H.crescentHalfDeg * DEG;
    const gap = ChargobBody.standDistance(H.crescentGap);
    const HF = herd.halfF + gap;
    const HR = herd.halfR + gap;
    herd.hHalfF = HF;
    herd.hHalfR = HR;
    herd.crescentDirX = ex;
    herd.crescentDirZ = ez;
    herd.crescentHalfRad = A;
    const fx = Math.sin(herd.f);
    const fz = Math.cos(herd.f);
    const arc = 4 * (HF + HR) * A / Math.PI;
    const nSlots = clamp(Math.round(arc / H.crescentSpacing), H.crescentMinSlots, H.crescentMaxSlots);

    // Free handlers, the ones already in the crescent preferred.
    _pool.length = 0;
    for (let i = 0; i < soldiers.length; i++) {
      const h = soldiers[i];
      if (!ChargobHandlers.usable(h) || busy.has(h.id) || (h.herdAnchorId !== null && h.herdAnchorId !== undefined)) {
        h.crescentOn = false;
        continue;
      }
      const dx = h.pos.x - herd.cx;
      const dz = h.pos.z - herd.cz;
      h.crescentKey = Math.sqrt(dx * dx + dz * dz) - (h.crescentOn ? H.crescentStick : 0);
      _pool.push(h);
    }
    _pool.sort((a, b) => a.crescentKey - b.crescentKey);

    // Slots on the inflated area edge, from -A to +A around the crescent centre.
    _safeIdx.length = 0;
    for (let i = 0; i < nSlots; i++) {
      const a = nSlots === 1 ? 0 : -A + 2 * A * i / (nSlots - 1);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const ux = ex * ca - ez * sa;
      const uz = ex * sa + ez * ca;
      const uf = Math.abs(ux * fx + uz * fz);
      const ur = Math.abs(ux * fz - uz * fx);
      const tf = uf > 1e-6 ? HF / uf : Infinity;
      const tr = ur > 1e-6 ? HR / ur : Infinity;
      const t = Math.min(tf, tr);
      const s = slotAt(i);
      s.x = herd.cx + ux * t;
      s.z = herd.cz + uz * t;
      s.a = a;
      s.safe = !enemyNear(grid, s.x, s.z, H.enemyGuardRadius, unit.teamId);
      if (s.safe) _safeIdx.push(i);
    }

    const safeCount = _safeIdx.length;
    const n = Math.min(_pool.length, safeCount);
    _chosen.length = 0;
    for (let i = 0; i < _pool.length; i++) {
      const h = _pool[i];
      if (i < n) {
        _chosen.push(h);
        h.crescentOn = true;
        const vx = h.pos.x - herd.cx;
        const vz = h.pos.z - herd.cz;
        h.crescentAng = Math.atan2(ex * vz - ez * vx, ex * vx + ez * vz);
      } else {
        h.crescentOn = false;
      }
    }
    _chosen.sort((a, b) => a.crescentAng - b.crescentAng);

    let inPos = 0;
    const moving = herd.mode === 'push' || herd.mode === 'pull';
    for (let k = 0; k < n; k++) {
      const si = n === 1
        ? _safeIdx[Math.floor(safeCount / 2)]
        : _safeIdx[Math.round(k * (safeCount - 1) / (n - 1))];
      const slot = _slots[si];
      const h = _chosen[k];
      const dx = slot.x - h.pos.x;
      const dz = slot.z - h.pos.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d <= H.readyDist) inPos++;
      h.herdSlotIdx = k;

      ChargobHandlers.tug(h, d);
      ChargobHandlers.steer(h.pos.x, h.pos.z, slot.x, slot.z, _obst, _wp);
      ChargobHandlers.walkTo(h, _wp.x, _wp.z);
      busy.add(h.id);

      // Show: the handlers hit the herd while they move it.
      if (h.herdHitCd > 0) {
        h.herdHitCd--;
      } else if (moving && combat) {
        let best = null;
        let bestD = Infinity;
        for (let i = 0; i < line.length; i++) {
          const b = line[i];
          const bx = b.pos.x - h.pos.x;
          const bz = b.pos.z - h.pos.z;
          const bd = bx * bx + bz * bz;
          if (bd < bestD) { bestD = bd; best = b; }
        }
        if (best) ChargobHandlers.hit(h, best, combat);
      }
    }

    _res.n = n;
    _res.inPos = inPos;
    _res.nSlots = nSlots;
  }
};