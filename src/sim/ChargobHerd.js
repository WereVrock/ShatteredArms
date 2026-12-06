import { CombatConfig } from '../config/CombatConfig.js';
import { ChargobHerdConfig as H } from '../config/ChargobHerdConfig.js';
import { ChargobBeasts } from './ChargobBeasts.js';
import { ChargobRing } from './ChargobRing.js';
import { ChargobFear } from './ChargobFear.js';
import { ChargobStray } from './ChargobStray.js';
import { ChargobHandlers } from './ChargobHandlers.js';
import { ChargobTurn } from './ChargobTurn.js';
import { ChargobFetch } from './ChargobFetch.js';
import { ChargobAvoid } from './ChargobAvoid.js';
import { ChargobFile } from './ChargobFile.js';

// A chargob unit as ONE herd. The player only picks a target position and a
// facing; everything else follows from here.
//
// While unit._herd exists the herd owns the unit's orders: Unit does not march
// its anchor (see Unit.update), and the order is read from
// unit._marchDestination / focusTargetUnitId.
//
// Phases:  idle -> move (walk to the target) -> turn (to the final facing)
//          -> idle.  An attack order keeps moving at the enemy.
//
// unit._herd: cx, cz     herd centre (world)
//             f          heading (= unit._beastFacing)
//             phase      'idle' | 'move' | 'turn'
//             motion     0..1, how hard the handlers push
//             combat     an enemy within engageR; focusX / focusZ its centre
//             control    0..1, handler control over the beasts
//             drive      walking, attacking or in combat: the handlers gather
//                        behind the beasts (open = current front opening)
//             enemies    enemies within engageR; no handler walks into them
//             offset     px the handler arc leads forward
//             file       set while filing through a narrow place (ChargobFile)
//             headLag    rad, how far the handlers lag behind their slots
//             ring       herd boundary radii (px), see ChargobRing

const _beasts = [];
const _strays = [];
const _handlers = [];
const _pushers = [];
const _enemies = [];
const _query = [];

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

// Speed scale of the unit: the beast walk, metres per second of one px/s (kv)
// and the prototype seconds per game second (see ChargobHerdConfig).
function speedOf(beasts) {
  const scale = CombatConfig.movement.globalSpeedScale;
  let sum = 0;
  for (let i = 0; i < beasts.length; i++) sum += beasts[i].surfaceMoveSpeed * scale;
  const walk = beasts.length > 0 ? sum / beasts.length : 0;
  const kv = walk * H.speedMult / H.marchRef;
  return { walk, kv, timeScale: kv / H.metersPerPx };
}

function create(unit, beasts, anchors) {
  let x = 0;
  let z = 0;
  for (let i = 0; i < beasts.length; i++) ChargobBeasts.stop(beasts[i]);
  for (let i = 0; i < anchors.length; i++) {
    x += anchors[i].pos.x;
    z += anchors[i].pos.z;
  }
  const f = unit.formationFacing;
  const herd = {
    cx: x / anchors.length,
    cz: z / anchors.length,
    drive: false,
    open: H.openAngle,
    enemies: [],
    f,
    phase: 'idle',
    walking: false,
    motion: 0,
    combat: false,
    focusX: 0,
    focusZ: 0,
    control: 1,
    offset: 0,
    headLag: 0,
    ring: new Float32Array(H.ringBins),
    meanR: 0,
    avoidSide: 0,
    arcX: 0,
    arcZ: 0,
    crew: [],
    seenDest: null,
    seenFocus: null,
    goalX: 0,
    goalZ: 0,
    finalF: f
  };
  unit._herd = herd;
  return herd;
}

function scanEnemies(unit, herd, grid) {
  _enemies.length = 0;
  const r = H.engageR * H.metersPerPx;
  const cells = Math.ceil(r / grid.cellSize) + 1;
  const near = grid.queryNearbyIntoExcludingTeam(_query, herd.cx, herd.cz, cells, unit.teamId);
  let x = 0;
  let z = 0;
  for (let i = 0; i < near.length; i++) {
    const o = near[i];
    if (!o.isAlive() || o.state === 'routing' || o.state === 'shattered') continue;
    const dx = o.pos.x - herd.cx;
    const dz = o.pos.z - herd.cz;
    if (dx * dx + dz * dz > r * r) continue;
    _enemies.push(o);
    x += o.pos.x;
    z += o.pos.z;
  }
  herd.enemies.length = 0;
  for (let i = 0; i < _enemies.length; i++) herd.enemies.push(_enemies[i]);
  herd.combat = _enemies.length > 0;
  if (herd.combat) {
    herd.focusX = x / _enemies.length;
    herd.focusZ = z / _enemies.length;
  }
}

// Picks up new / cancelled orders.
function readOrder(unit, herd, unitsById) {
  const focusId = unit.focusTargetUnitId || null;
  const focus = focusId && unitsById ? unitsById.get(focusId) : null;
  if (focus && !focus.isDefeated()) {
    const c = focus.getCenter();
    if (herd.seenFocus !== focusId) {
      herd.seenFocus = focusId;
      herd.phase = 'move';
      herd.walking = false;
    }
    herd.goalX = c.x;
    herd.goalZ = c.z;
    if (herd.phase !== 'move') herd.phase = 'move';
    return;
  }
  if (herd.seenFocus !== null) {
    herd.seenFocus = null;
    herd.phase = 'idle';
  }

  const dest = unit._marchDestination;
  if (dest === herd.seenDest) {
    if (herd.phase === 'turn') herd.finalF = unit.formationFacing;
    return;
  }
  herd.seenDest = dest;
  if (!dest) {
    herd.phase = 'idle';
    return;
  }
  const bb = CombatConfig.mapBounds;
  const m = H.mapMargin;
  herd.goalX = clamp(dest.x, bb.minX + m, bb.maxX - m);
  herd.goalZ = clamp(dest.z, bb.minZ + m, bb.maxZ - m);
  herd.finalF = unit.formationFacing;
  herd.phase = 'move';
  herd.walking = false;
}

function finishOrder(unit, herd) {
  herd.phase = 'idle';
  unit.hasActiveOrder = false;
  unit.orderTarget = null;
  unit._marchDestination = null;
  herd.seenDest = null;
}

// Phase logic: sets herd.motion, the arc offset and turns the heading.
function steerUnit(unit, herd, units, dt, terrain, tick) {
  const S = H.metersPerPx;
  let want = null;
  let motion = 0;
  let moving = false;
  let waiting = false;

  if (herd.phase === 'move') {
    const dx = herd.goalX - herd.cx;
    const dz = herd.goalZ - herd.cz;
    const dist = Math.hypot(dx, dz) / S;
    if (dist <= H.arriveR && herd.seenFocus === null) {
      herd.phase = 'turn';
      herd.finalF = unit.formationFacing;
    } else {
      // Round water and rocks: head for the next corner of a terrain path.
      const w = ChargobFile.waypoint(herd, terrain, tick);
      want = Math.atan2(w.x - herd.cx, w.z - herd.cz);
      if (units) want = ChargobAvoid.detour(unit, herd, want, units);
      if (!herd.walking) {
        herd.walking = !H.turnFirst || Math.abs(ChargobTurn.norm(want - herd.f)) <= H.startDiff;
      }
      if (herd.walking) {
        // An attack does not slow down: the beasts are driven onto the enemy.
        motion = herd.seenFocus !== null ? 1 : clamp(dist / H.slowR, H.minMotion, 1);
        if (dist <= H.arriveR) want = herd.f;
        moving = true;
      } else {
        waiting = true;
        motion = H.turnFirst ? 0 : H.prepMotion;
      }
    }
  }
  if (herd.phase === 'turn') {
    want = herd.finalF;
    motion = H.prepMotion;
    if (Math.abs(ChargobTurn.norm(want - herd.f)) < H.doneDiff) {
      finishOrder(unit, herd);
      motion = 0;
    }
  }
  if (herd.phase === 'idle' && herd.combat && H.autoFace) {
    want = Math.atan2(herd.focusX - herd.cx, herd.focusZ - herd.cz);
  }
  if (herd.combat && H.combatPush && !(waiting && H.turnFirst)) motion = Math.max(motion, H.pushMin);
  herd.motion = motion;

  herd.drive = herd.phase === 'move' || herd.combat;
  const open = herd.drive ? Math.max(H.openAngle, H.driveOpenAngle) : H.openAngle;
  herd.open += (open - herd.open) * (1 - Math.exp(-H.openRate * dt));

  const diff = want === null ? 0 : ChargobTurn.norm(want - herd.f);
  const lead = moving ? H.moveOffset * Math.max(0, Math.cos(diff)) : 0;
  herd.offset += (lead - herd.offset) * (1 - Math.exp(-H.offsetRate * dt));

  if (want !== null) {
    const step = H.headTurn / (1 + herd.headLag * 2) * dt;
    herd.f += clamp(diff, -step, step);
  }
  unit._beastFacing = herd.f;
}

export const ChargobHerd = {
  speedOf,

  // Ends the herd: the handlers form up where they are.
  release(unit) {
    if (!unit._herd) return;
    unit._herd = null;
    ChargobFetch.release(unit);
    unit.stopOrder();
  },

  // Per tick. `line` = the living beasts that belong to the unit (strays
  // included). Returns the beasts that stand in the herd.
  update(unit, line, unitsById, byId, grid, combat, units, terrain = null, tickNo = 0) {
    const tick = 1 / CombatConfig.tickRateHz;
    const strayOn = ChargobStray.enabled();
    _beasts.length = 0;
    _strays.length = 0;
    for (let i = 0; i < line.length; i++) {
      const b = line[i];
      ChargobBeasts.hold(b);
      if (b.beastStray && !strayOn) b.beastStray = false;
      (b.beastStray ? _strays : _beasts).push(b);
    }

    const soldiers = unit.soldiers;
    _handlers.length = 0;
    let alive = 0;
    for (let i = 0; i < soldiers.length; i++) {
      const s = soldiers[i];
      s.herdSelfSave = false;
      if (!s.isAlive()) continue;
      const st = s.state;
      if (st === 'routing' || st === 'shattered') continue;
      alive++;
      if (st !== 'knockedDown') _handlers.push(s);
    }
    const speed = speedOf(line);
    // Movement runs in prototype time; shock follows the combat, in game time.
    const dt = tick * speed.timeScale;
    ChargobFear.updateShock(unit, tick);
    if (alive === 0 || (_beasts.length === 0 && _strays.length === 0)) {
      ChargobHerd.release(unit);
      // Not a single handler left: the beasts scatter and break loose.
      for (let i = 0; i < _beasts.length; i++) {
        if (strayOn) _beasts[i].beastStray = true;
        _strays.push(_beasts[i]);
      }
      _beasts.length = 0;
      ChargobStray.step(null, _strays, speed.kv, dt);
      ChargobFetch.lone(unit, _strays, grid, tick);
      return _beasts;
    }

    // With every beast astray the herd centre is the handlers'.
    const anchors = _beasts.length > 0 ? _beasts : _handlers.length > 0 ? _handlers : _strays;
    const herd = unit._herd || create(unit, _beasts, anchors);
    let x = 0;
    let z = 0;
    for (let i = 0; i < anchors.length; i++) {
      x += anchors[i].pos.x;
      z += anchors[i].pos.z;
    }
    herd.cx = x / anchors.length;
    herd.cz = z / anchors.length;
    herd.control = ChargobFear.control(alive, _beasts.length);
    unit.formationMarchOrigin = { x: herd.cx, z: herd.cz };

    scanEnemies(unit, herd, grid);
    readOrder(unit, herd, unitsById);
    if (ChargobFile.update(unit, herd, _beasts, _strays, _handlers, terrain, speed, dt, tickNo)) {
      if (H.selfSave) ChargobHandlers.markSelfSave(_handlers, _enemies);
      return _beasts;
    }
    steerUnit(unit, herd, units, dt, terrain, tickNo);
    ChargobRing.update(herd, _beasts, dt);
    ChargobFetch.update(unit, herd, _beasts, _strays, _handlers, speed.kv, speed.walk, dt);
    ChargobRing.drive(unit, herd, _beasts, speed.kv, speed.walk, combat);
    if (H.selfSave) ChargobHandlers.markSelfSave(_handlers, _enemies);

    // Catcher hounds (experimental chargob) that are not chasing a stray push
    // the beasts like handlers do.
    _pushers.length = 0;
    for (let i = 0; i < _handlers.length; i++) _pushers.push(_handlers[i]);
    const catchers = unit.catchers;
    for (let i = 0; i < catchers.length; i++) {
      const h = catchers[i];
      if (!h.isAlive() || h.catchId !== null || h.state === 'knockedDown'
          || h.state === 'routing' || h.state === 'shattered') continue;
      // Only from outside the herd: a hound inside would push beasts out of it.
      const out = Math.hypot(h.pos.x - herd.cx, h.pos.z - herd.cz) / H.metersPerPx;
      if (out >= herd.meanR) _pushers.push(h);
    }
    ChargobBeasts.step(unit, herd, _beasts, _pushers, _enemies, byId, speed.kv, dt);
    ChargobStray.detect(herd, _beasts, dt);
    ChargobStray.step(herd, _strays, speed.kv, dt);
    ChargobFetch.lone(unit, _beasts, grid, tick);
    ChargobFetch.lone(unit, _strays, grid, tick);
    ChargobBeasts.scuffle(unit, _beasts, combat);
    return _beasts;
  },

  // After FacingSystem: standing handlers look into the herd.
  faceHandlers(unit) {
    const herd = unit._herd;
    if (!herd) return;
    const soldiers = unit.soldiers;
    for (let i = 0; i < soldiers.length; i++) {
      const s = soldiers[i];
      if (!s.isAlive() || s.movedThisTick || s.herdWalkSet !== true || s.state !== 'idle') continue;
      const a = Math.atan2(herd.cx - s.pos.x, herd.cz - s.pos.z);
      s.facing = a;
      s.desiredFacing = a;
      s.moveFacing = a;
    }
  },

  // Numbers for the UI.
  summary(unit) {
    let beasts = 0;
    let strays = 0;
    let charging = 0;
    for (const b of unit.companions) {
      if (!b.isAlive()) continue;
      if (b.beastDetached || b.chargeActive) charging++;
      else if (b.state === 'routing' || b.state === 'shattered') continue;
      else if (b.beastStray) strays++;
      else beasts++;
    }
    return {
      beasts,
      strays,
      charging,
      control: ChargobFear.control(unit.getAliveCount(), beasts),
      shock: unit._chargobShock || 0
    };
  }
};
