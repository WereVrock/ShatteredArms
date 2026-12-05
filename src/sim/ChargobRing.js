import { ChargobHerdConfig as H } from '../config/ChargobHerdConfig.js';
import { CombatConfig } from '../config/CombatConfig.js';
import { ChargobHandlers } from './ChargobHandlers.js';
import { ChargobTurn } from './ChargobTurn.js';

// The handler arc round the herd.
//
// update()  the arc centre (herd centre led forward by herd.offset) and the
//           boundary: ringBins radii round that centre, each the farthest
//           beast near that angle plus ringMargin. Grows at once, shrinks
//           smoothly.
// drive()   every handler owns one of the equally spaced slots on the arc, in
//           unit.soldiers order; the arc leaves openAngle free in front. A
//           handler far from its slot goes round along the arc, outside the
//           herd; with noFront never across the front. The opening (herd.open)
//           widens while the herd is driven, and no handler walks into an
//           enemy (ChargobHandlers.glide). Fetchers have no slot. Beasts shove
//           handlers that stand too close back out. herd.crew keeps them in
//           slot order (the line of ChargobStray).
//
// herd.cx / cz / arcX / arcZ are world units, herd.ring and herd.meanR are px.

const TWO_PI = Math.PI * 2;

function wrapPositive(a) {
  return ((a % TWO_PI) + TWO_PI) % TWO_PI;
}

// Ring radius (px) at world angle `ang`, interpolated between the bins.
function radiusAt(herd, ang) {
  const n = herd.ring.length;
  const t = wrapPositive(ang) / TWO_PI * n;
  const i = Math.floor(t) % n;
  const k = t - Math.floor(t);
  return herd.ring[i] * (1 - k) + herd.ring[(i + 1) % n] * k;
}

const _raw = new Float32Array(H.ringBins);

export const ChargobRing = {
  radiusAt,

  // Deployment: puts the handlers of a freshly placed unit straight on their
  // arc slots round the beasts, so the battle starts with the herd enclosed.
  place(unit, beasts) {
    const n = unit.soldiers.length;
    if (beasts.length === 0 || n === 0) return;
    const S = H.metersPerPx;
    const f = unit.formationFacing;
    let cx = 0;
    let cz = 0;
    for (let i = 0; i < beasts.length; i++) {
      cx += beasts[i].pos.x;
      cz += beasts[i].pos.z;
    }
    const herd = {
      cx: cx / beasts.length,
      cz: cz / beasts.length,
      ring: new Float32Array(H.ringBins),
      meanR: 0
    };
    herd.f = f;
    herd.offset = 0;
    herd.open = H.openAngle;
    ChargobRing.update(herd, beasts, 1);
    const span = TWO_PI - H.openAngle;
    for (let i = 0; i < n; i++) {
      const h = unit.soldiers[i];
      const ang = f + H.openAngle / 2 + (n > 1 ? span * i / (n - 1) : span / 2);
      const r = radiusAt(herd, ang) * S;
      h.pos.x = herd.cx + Math.sin(ang) * r;
      h.pos.z = herd.cz + Math.cos(ang) * r;
      h.terrainSafeX = h.pos.x;
      h.terrainSafeZ = h.pos.z;
      h.formationSlot = { x: h.pos.x, z: h.pos.z };
      const look = ang + Math.PI;
      h.facing = look;
      h.desiredFacing = look;
      h.moveFacing = look;
    }
  },

  update(herd, beasts, dt) {
    const S = H.metersPerPx;
    const n = herd.ring.length;
    let sum = 0;
    for (let i = 0; i < beasts.length; i++) {
      sum += Math.hypot(beasts[i].pos.x - herd.cx, beasts[i].pos.z - herd.cz) / S;
    }
    const mean = beasts.length > 0 ? sum / beasts.length : 0;
    herd.meanR = mean;
    herd.arcX = herd.cx + Math.sin(herd.f) * herd.offset * S;
    herd.arcZ = herd.cz + Math.cos(herd.f) * herd.offset * S;

    for (let i = 0; i < n; i++) _raw[i] = 0.6 * mean;
    for (let k = 0; k < beasts.length; k++) {
      const dx = (beasts[k].pos.x - herd.arcX) / S;
      const dz = (beasts[k].pos.z - herd.arcZ) / S;
      const d = Math.hypot(dx, dz);
      const a = Math.atan2(dx, dz);
      for (let i = 0; i < n; i++) {
        if (Math.abs(ChargobTurn.norm(i / n * TWO_PI - a)) < H.ringWindow && d > _raw[i]) _raw[i] = d;
      }
    }

    const shrink = Math.min(1, H.ringShrink * dt);
    for (let i = 0; i < n; i++) {
      const want = Math.max(_raw[(i + n - 1) % n], _raw[i], _raw[(i + 1) % n]) + H.ringMargin;
      if (want > herd.ring[i]) herd.ring[i] = want;
      else herd.ring[i] += (want - herd.ring[i]) * shrink;
    }
  },

  // Moves the handlers of `unit` that are free for arc work. kv = metres per
  // second of one px/s; dt = this tick in prototype seconds.
  drive(unit, herd, beasts, kv, walkSpeed, combat) {
    const S = H.metersPerPx;
    const tick = 1 / CombatConfig.tickRateHz;
    const dt = tick * kv / S;
    const busy = unit._busyHandlers;
    const soldiers = unit.soldiers;
    const ax = herd.arcX;
    const az = herd.arcZ;

    const span = TWO_PI - herd.open;
    const start = herd.f + herd.open / 2;
    const back = herd.f + Math.PI;

    const crew = herd.crew;
    crew.length = 0;
    for (let i = 0; i < soldiers.length; i++) {
      const s = soldiers[i];
      if (!s.isAlive() || s.state === 'routing' || s.state === 'shattered') continue;
      if (s.herdFetchId !== null) continue;
      crew.push(s);
    }

    const n = crew.length;
    let lagSum = 0;
    for (let i = 0; i < n; i++) {
      const h = crew[i];
      const slot = start + (n > 1 ? span * i / (n - 1) : 0);
      const ox = (h.pos.x - ax) / S;
      const oz = (h.pos.z - az) / S;
      const ang = Math.atan2(ox, oz);
      // noFront: never across the front. The way to the slot goes round the
      // back; a handler in the opening leaves it along his own side.
      const diff = H.noFront
        ? ChargobTurn.norm(slot - back) - ChargobTurn.norm(ang - back)
        : ChargobTurn.norm(slot - ang);
      lagSum += Math.abs(diff);
      if (!ChargobHandlers.usable(h) || busy.has(h.id)) continue;

      const near = Math.abs(diff) < H.look;
      const wa = near ? slot : ang + Math.sign(diff) * H.look;
      const wr = near
        ? radiusAt(herd, wa)
        : Math.max(radiusAt(herd, wa), radiusAt(herd, ang), herd.meanR + H.ringMargin + H.detourExtra);

      // Velocity in px/s: towards the target, capped, then the shove of the
      // beasts that stand too close.
      let vx = (Math.sin(wa) * wr - ox) * H.handSteer;
      let vz = (Math.cos(wa) * wr - oz) * H.handSteer;
      const v = Math.hypot(vx, vz);
      if (v > H.handSpeed) {
        vx *= H.handSpeed / v;
        vz *= H.handSpeed / v;
      }
      for (let k = 0; k < beasts.length; k++) {
        const dx = (h.pos.x - beasts[k].pos.x) / S;
        const dz = (h.pos.z - beasts[k].pos.z) / S;
        const d = Math.hypot(dx, dz);
        if (d >= H.backR || d < 0.01) continue;
        const f = (H.backR - d) * H.panic * H.backK;
        vx += dx / d * f;
        vz += dz / d * f;
      }

      ChargobHandlers.glide(h, vx, vz, herd.enemies, kv, dt, walkSpeed);

      if (herd.motion > 0 && beasts.length > 0) ChargobRing._show(h, beasts, combat);
    }

    const lag = n > 0 ? lagSum / n : 0;
    herd.headLag += (lag - herd.headLag) * Math.min(1, H.headLagRate * dt);
  },

  // Show only: a handler now and then whacks the beast beside it.
  _show(h, beasts, combat) {
    if (h.herdHitCd > 0) {
      h.herdHitCd--;
      return;
    }
    const reach = CombatConfig.chargob.hitReach + 2;
    for (let k = 0; k < beasts.length; k++) {
      const b = beasts[k];
      const dx = b.pos.x - h.pos.x;
      const dz = b.pos.z - h.pos.z;
      if (dx * dx + dz * dz > reach * reach) continue;
      ChargobHandlers.hit(h, b, combat, reach);
      return;
    }
  }
};
