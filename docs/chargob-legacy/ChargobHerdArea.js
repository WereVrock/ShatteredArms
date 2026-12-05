import { CombatConfig } from '../config/CombatConfig.js';
import { ChargobHerdConfig as H } from '../config/ChargobHerdConfig.js';
import { ChargobPack } from './ChargobPack.js';
import { ChargobBody } from './ChargobBody.js';
import { ChargobHandlers } from './ChargobHandlers.js';
import { ChargobTension } from './ChargobTension.js';
import { ChargobTurn } from './ChargobTurn.js';

// The HERD as one body. unit._herd:
//   cx, cz      centre of the herd area
//   f           frame facing (= unit._beastFacing), turns slowly after the unit
//   halfF/halfR half length / half width of the area (rectangle of beast CENTRES)
//   gx, gz      where the handler formation wants the herd to be
//   dirX, dirZ  unit vector the herd is moved along (set by ChargobUnitAI)
//   mode        'idle' | 'push' | 'pull' | 'hold' (set by ChargobUnitAI)
//   speedFrac   herd speed as a fraction of beast walk speed (set by ChargobUnitAI)
//
// The herd area is moved by the handler formation (ChargobUnitAI): the more
// handlers of the crescent stand in position, the faster it moves; the tenser
// the beasts, the more they resist. Beasts inside the area have no places:
// they push each other apart (separation), the area boundary pushes them back
// inside, and the moving area carries them along. A beast never walks sideways:
// it turns to the direction of its velocity and walks along its facing.

const DEG = Math.PI / 180;
const _pull = new Map();
const _cen = { x: 0, z: 0 };

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function running(b) {
  return (b.runTicks | 0) > 0;
}

function centroid(line, out, calmOnly) {
  let n = 0;
  let x = 0;
  let z = 0;
  for (let i = 0; i < line.length; i++) {
    const b = line[i];
    if (calmOnly && (b.beastStray || running(b))) continue;
    x += b.pos.x;
    z += b.pos.z;
    n++;
  }
  if (n === 0 && calmOnly) return centroid(line, out, false);
  out.x = n > 0 ? x / n : 0;
  out.z = n > 0 ? z / n : 0;
  return out;
}

function hold(b) {
  ChargobPack.holdPosition(b);
  b.beastWalking = false;
  b.gaitRunning = running(b);
}

function runVelocity(b) {
  const c = CombatConfig.chargob;
  const base = b.surfaceMoveSpeed * CombatConfig.movement.globalSpeedScale * c.driveSpeedFrac;
  const speed = base * H.runSpeedFrac;
  b.herdVx = b.runDirX * speed;
  b.herdVz = b.runDirZ * speed;
}

export const ChargobHerdArea = {
  // A calm beast in melee stays where it is and fights.
  fightsHere(b) {
    return b.state === 'engaged'
      && !b.beastStray
      && !running(b)
      && ChargobTension.effective(b) < H.fightTensionLimit;
  },

  // How far (world units) the point lies outside the area; negative = inside.
  overshoot(herd, x, z) {
    const dx = x - herd.cx;
    const dz = z - herd.cz;
    const fx = Math.sin(herd.f);
    const fz = Math.cos(herd.f);
    const lf = dx * fx + dz * fz;
    const lr = dx * fz - dz * fx;
    return Math.max(Math.abs(lf) - herd.halfF, Math.abs(lr) - herd.halfR);
  },

  // Distance from the centre to the area edge along the unit vector (ux, uz).
  edgeDist(herd, ux, uz) {
    const fx = Math.sin(herd.f);
    const fz = Math.cos(herd.f);
    const uf = Math.abs(ux * fx + uz * fz);
    const ur = Math.abs(ux * fz - uz * fx);
    const tf = uf > 1e-6 ? herd.halfF / uf : Infinity;
    const tr = ur > 1e-6 ? herd.halfR / ur : Infinity;
    return Math.min(tf, tr);
  },

  // Per tick, first thing. Creates / resizes the area, turns its frame, finds
  // the goal and pins the beasts' formation slots to their positions.
  // Returns the herd, or null when no beast stands in the herd.
  update(unit, line) {
    if (line.length === 0) return null;
    let herd = unit._herd;
    const lead = line[0];
    if (!herd) {
      herd = ChargobHerdArea._init(unit, line);
    } else if (herd.leadId === lead.id) {
      // ChargobPack.snap replaces the slot objects: the herd was teleported.
      if (herd.leadRef !== lead.formationSlot) herd = ChargobHerdArea._init(unit, line);
    } else {
      herd.leadId = lead.id;
      herd.leadRef = lead.formationSlot;
    }

    herd.n = line.length;
    ChargobHerdArea._turnFrame(unit, herd, line);
    ChargobHerdArea._size(unit, herd);
    for (let i = 0; i < line.length; i++) hold(line[i]);
    return herd;
  },

  _init(unit, line) {
    centroid(line, _cen, false);
    const f = typeof unit._beastFacing === 'number' ? unit._beastFacing : unit.formationFacing;
    const herd = {
      cx: _cen.x,
      cz: _cen.z,
      f,
      halfF: 3,
      halfR: 3,
      gx: _cen.x,
      gz: _cen.z,
      dirX: Math.sin(f),
      dirZ: Math.cos(f),
      moving: false,
      mode: 'idle',
      power: 0,
      speedFrac: 0,
      carry: 0,
      stuck: 0,
      pullHold: 0,
      n: line.length,
      leadId: line[0].id,
      leadRef: line[0].formationSlot
    };
    unit._herd = herd;
    unit._beastFacing = f;
    unit._beastTurn = null;
    return herd;
  },

  // The frame follows the unit's facing, but only as fast as the beasts can
  // follow: the turn slows down while beasts lag outside the area.
  _turnFrame(unit, herd, line) {
    const diff = ChargobTurn.norm(unit.formationFacing - herd.f);
    if (Math.abs(diff) > 1e-5) {
      let worst = 0;
      for (let i = 0; i < line.length; i++) {
        const b = line[i];
        if (b.beastStray || running(b) || b.state === 'engaged') continue;
        const o = ChargobHerdArea.overshoot(herd, b.pos.x, b.pos.z);
        if (o > worst) worst = o;
      }
      const k = Math.max(H.areaTurnMinFactor, 1 - Math.min(1, worst / H.strayOutside));
      const maxStep = (H.areaTurnRate / CombatConfig.tickRateHz) * k;
      herd.f += clamp(diff, -maxStep, maxStep);
    }
    unit._beastFacing = herd.f;
  },

  // Area size from the beast count, and the goal in front of the handler block.
  _size(unit, herd) {
    const cfg = CombatConfig.chargob;
    const lay = ChargobPack.layout(unit, herd.f);
    const n = Math.max(1, herd.n);
    const cols = lay.ok ? Math.min(lay.cols, n) : Math.max(1, Math.ceil(Math.sqrt(n)));
    const rows = Math.ceil(n / cols);
    const sp = ChargobBody.beastSpacing(cfg);
    const rp = ChargobBody.rowPitch(cfg);
    herd.halfR = Math.max(H.areaMinHalf, (cols - 1) * sp / 2 + H.areaMarginLat);
    herd.halfF = Math.max(H.areaMinHalf, (rows - 1) * rp / 2 + H.areaMarginFwd);

    if (lay.ok) {
      const fwd = lay.maxF + ChargobBody.frontGap(cfg) + H.goalExtra + (rows - 1) * rp / 2;
      herd.gx = lay.cx + lay.rx * lay.latCenter + lay.fx * fwd;
      herd.gz = lay.cz + lay.rz * lay.latCenter + lay.fz * fwd;
    } else {
      herd.gx = herd.cx;
      herd.gz = herd.cz;
    }
  },

  // After ChargobUnitAI: moves the area and works out every beast's velocity
  // (world units / second, stored in herdVx / herdVz, applied by apply()).
  step(unit, line, byId) {
    const herd = unit._herd;
    const n = line.length;
    if (!herd || n === 0) return;
    const c = CombatConfig.chargob;
    const dt = 1 / CombatConfig.tickRateHz;
    const scale = CombatConfig.movement.globalSpeedScale;

    let sum = 0;
    for (let i = 0; i < n; i++) sum += line[i].surfaceMoveSpeed * scale * c.driveSpeedFrac;
    const baseAvg = sum / n;

    // --- the herd area moves ---
    let sf = herd.speedFrac;
    if (sf > 0) {
      centroid(line, _cen, true);
      const lx = herd.cx - _cen.x;
      const lz = herd.cz - _cen.z;
      const lag = Math.sqrt(lx * lx + lz * lz);
      // The beasts cannot keep up (melee, blocked): the area waits for them.
      if (lag > H.areaMaxLag && (lx * herd.dirX + lz * herd.dirZ) > 0) sf = 0;
    }
    if (sf > 0) {
      herd.cx += herd.dirX * sf * baseAvg * dt;
      herd.cz += herd.dirZ * sf * baseAvg * dt;
      const bb = CombatConfig.mapBounds;
      const m = H.mapMargin;
      herd.cx = clamp(herd.cx, bb.minX + m, bb.maxX - m);
      herd.cz = clamp(herd.cz, bb.minZ + m, bb.maxZ - m);
    }
    herd.carry = sf;

    // --- fetchers pulling strays ---
    _pull.clear();
    const reach = c.pullRange + ChargobBody.rangeBonus(c);
    const reach2 = reach * reach;
    const soldiers = unit.soldiers;
    for (let i = 0; i < soldiers.length; i++) {
      const h = soldiers[i];
      if (h.herdAnchorId === null || h.herdAnchorId === undefined || !ChargobHandlers.usable(h)) continue;
      const b = byId.get(h.herdAnchorId);
      if (!b) continue;
      const dx = h.pos.x - b.pos.x;
      const dz = h.pos.z - b.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > reach2 || d2 < 1e-4) continue;
      const d = Math.sqrt(d2);
      let p = _pull.get(b.id);
      if (!p) { p = { x: 0, z: 0 }; _pull.set(b.id, p); }
      p.x += dx / d;
      p.z += dz / d;
    }

    // --- beast velocities ---
    const ax = Math.sin(herd.f);
    const az = Math.cos(herd.f);
    const rx = az;
    const rz = -ax;
    const sepR = H.sepRadius;
    for (let i = 0; i < n; i++) {
      const b = line[i];
      b.herdVx = 0;
      b.herdVz = 0;
      const baseB = b.surfaceMoveSpeed * scale * c.driveSpeedFrac;
      let fx = 0;
      let fz = 0;
      let cap = H.maxBeastFrac;

      if (running(b)) {
        runVelocity(b);
        continue;
      } else if (b.beastStray) {
        const p = _pull.get(b.id);
        if (p) {
          const l = Math.sqrt(p.x * p.x + p.z * p.z);
          if (l > 1e-6) {
            fx = p.x / l * H.fetchPullFrac;
            fz = p.z / l * H.fetchPullFrac;
          }
        }
      } else if (ChargobHerdArea.fightsHere(b)) {
        continue;
      } else {
        // carried by the moving area
        fx = herd.dirX * sf;
        fz = herd.dirZ * sf;

        // pushed back inside by the area boundary
        const dx = b.pos.x - herd.cx;
        const dz = b.pos.z - herd.cz;
        const lf = dx * ax + dz * az;
        const lr = dx * rx + dz * rz;
        const overF = Math.abs(lf) - herd.halfF;
        const overR = Math.abs(lr) - herd.halfR;
        let pf = 0;
        let pr = 0;
        if (overF > 0) pf = -Math.sign(lf) * clamp(overF / H.boundarySoft, 0, 1);
        if (overR > 0) pr = -Math.sign(lr) * clamp(overR / H.boundarySoft, 0, 1);
        fx += (pf * ax + pr * rx) * H.boundaryGain;
        fz += (pf * az + pr * rz) * H.boundaryGain;

        // pushed by the other beasts
        for (let j = 0; j < n; j++) {
          if (j === i) continue;
          const o = line[j];
          const ox = b.pos.x - o.pos.x;
          const oz = b.pos.z - o.pos.z;
          const d2 = ox * ox + oz * oz;
          if (d2 >= sepR * sepR || d2 < 1e-4) continue;
          const d = Math.sqrt(d2);
          const w = (1 - d / sepR) * H.sepGain;
          fx += ox / d * w;
          fz += oz / d * w;
        }
      }

      const mag = Math.sqrt(fx * fx + fz * fz);
      if (mag < H.restEps) continue;
      const speed = baseB * Math.min(cap, mag);
      b.herdVx = fx / mag * speed;
      b.herdVz = fz / mag * speed;
    }
  },

  // Abandoned herd: nobody herds the beasts, they only stand; runners still run.
  stepFree(line) {
    for (let i = 0; i < line.length; i++) {
      const b = line[i];
      hold(b);
      b.herdVx = 0;
      b.herdVz = 0;
      if (running(b)) runVelocity(b);
    }
  },

  // After FacingSystem: turns the beasts towards their way (rate-limited) and
  // moves them ALONG THEIR FACING. A beast that does not yet look the right
  // way turns on the spot.
  apply(unit) {
    const c = CombatConfig.chargob;
    const dt = 1 / CombatConfig.tickRateHz;
    const align = (typeof c.walkAlignDeg === 'number' ? c.walkAlignDeg : 35) * DEG;
    const companions = unit.companions;
    for (let i = 0; i < companions.length; i++) {
      const b = companions[i];
      if (!b.isAlive() || b.chargeActive || b.beastDetached) continue;
      const vx = b.herdVx;
      const vz = b.herdVz;
      if (vx === 0 && vz === 0) continue;
      b.herdVx = 0;
      b.herdVz = 0;
      if (b.chargePending) continue;

      const st = b.state;
      if (st === 'staggered' || st === 'knockedDown' || st === 'routing' || st === 'shattered') continue;
      if (b.airborneTicksLeft > 0) continue;
      if (st === 'engaged') {
        b.state = 'marching';
        b.targetId = null;
        b.disengageGraceTicksLeft = CombatConfig.disengage.graceTicks;
      }

      const runner = running(b);
      const rest = ChargobTurn.turn(b, Math.atan2(vx, vz), runner ? H.runTurnRate : c.beastTurnRate);
      b.beastKeepFacing = b.facing;
      if (rest > align) {
        b.currentSpeed = 0;
        continue;
      }

      const speed = Math.sqrt(vx * vx + vz * vz) * Math.cos(rest);
      const step = speed * dt;
      b.pos.x += Math.sin(b.facing) * step;
      b.pos.z += Math.cos(b.facing) * step;
      b.movedThisTick = true;
      b.currentSpeed = speed;
      if (runner) b.gaitRunning = true;
    }
  },

  // After FacingSystem: a standing beast keeps the facing it had, a scuffling
  // beast turns to its victim, a charging beast turns to its course.
  afterFacing(unit) {
    if (unit.companionKind !== 'chargob') return;
    const c = CombatConfig.chargob;
    const companions = unit.companions;

    for (let i = 0; i < companions.length; i++) {
      const b = companions[i];
      if (!b.isAlive()) continue;

      if (b.chargeActive) {
        ChargobTurn.turn(b, Math.atan2(b.chargeDirX, b.chargeDirZ), c.chargeTurnRate);
        continue;
      }

      if (b.state === 'routing' || b.state === 'shattered') {
        const fd = b.fleeDirection;
        if (fd && (fd.x !== 0 || fd.z !== 0)) ChargobTurn.turn(b, Math.atan2(fd.x, fd.z), c.beastTurnRate);
        continue;
      }

      if (!ChargobPack.isInLine(b)) continue;

      const v = b.scuffleTicks > 0 ? b.scuffleTarget : null;
      if (v && v.isAlive()) {
        ChargobTurn.turn(b, Math.atan2(v.pos.x - b.pos.x, v.pos.z - b.pos.z), c.beastTurnRate);
        b.beastKeepFacing = b.facing;
        continue;
      }

      const st = b.state;
      if (b.movedThisTick || b.targetId !== null
          || st === 'engaged' || st === 'staggered' || st === 'knockedDown') {
        b.beastKeepFacing = b.facing;
        continue;
      }

      b.facing = b.beastKeepFacing;
      b.desiredFacing = b.beastKeepFacing;
      b.moveFacing = b.beastKeepFacing;
    }
  },

  // Cosmetic scuffles: a beast near the rearmost beasts snaps at one of them.
  scuffle(unit, line, combat) {
    if (!combat) return;
    const cfg = CombatConfig.chargob;
    const half = Math.floor(cfg.scuffleSwingTicks / 2);

    for (let i = 0; i < line.length; i++) {
      const b = line[i];
      if (b.scuffleTicks <= 0) continue;
      b.scuffleTicks--;
      const v = b.scuffleTarget;
      if (!v || !v.isAlive()) {
        b.scuffleTicks = 0;
        b.scuffleTarget = null;
        continue;
      }
      if (b.scuffleTicks === cfg.scuffleSwingTicks - 1 || b.scuffleTicks === half) {
        combat.events.push({ type: 'attack', attackerId: b.id, defenderId: v.id });
      }
      if (b.scuffleTicks === 0) b.scuffleTarget = null;
    }

    unit._scuffleCd = (unit._scuffleCd | 0) - 1;
    if (unit._scuffleCd > 0 || line.length < 2) return;
    unit._scuffleCd = cfg.scuffleMinTicks
      + Math.floor(Math.random() * (cfg.scuffleMaxTicks - cfg.scuffleMinTicks));

    const f = typeof unit._beastFacing === 'number' ? unit._beastFacing : unit.formationFacing;
    const fx = Math.sin(f);
    const fz = Math.cos(f);
    let minF = Infinity;
    for (let i = 0; i < line.length; i++) {
      const fw = line[i].pos.x * fx + line[i].pos.z * fz;
      if (fw < minF) minF = fw;
    }
    const rear = [];
    for (let i = 0; i < line.length; i++) {
      const fw = line[i].pos.x * fx + line[i].pos.z * fz;
      if (fw <= minF + cfg.rowPitch * 0.6) rear.push(line[i]);
    }

    const swings = Math.random() < 0.5 ? 2 : 1;
    const reachSq = cfg.scuffleReach * cfg.scuffleReach;
    for (let s = 0; s < swings; s++) {
      const victim = rear[Math.floor(Math.random() * rear.length)];
      let attacker = null;
      let bestD = reachSq;
      for (let i = 0; i < line.length; i++) {
        const o = line[i];
        if (o === victim || o.scuffleTicks > 0 || o.targetId !== null) continue;
        if (o.state === 'engaged' || o.state === 'staggered' || o.state === 'knockedDown') continue;
        const dx = o.pos.x - victim.pos.x;
        const dz = o.pos.z - victim.pos.z;
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; attacker = o; }
      }
      if (!attacker) continue;
      attacker.scuffleTicks = cfg.scuffleSwingTicks;
      attacker.scuffleTarget = victim;
    }
  }
};