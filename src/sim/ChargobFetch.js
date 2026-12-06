import { CombatConfig } from '../config/CombatConfig.js';
import { ChargobHerdConfig as H } from '../config/ChargobHerdConfig.js';
import { ChargobHandlers } from './ChargobHandlers.js';
import { ChargobCharge } from './ChargobCharge.js';
import { ChargobRing } from './ChargobRing.js';
import { ChargobBody } from './ChargobBody.js';
import { ChargobCatchers } from './ChargobCatchers.js';
import { rand } from './Rng.js';

// Beasts away from the handlers.
//
// update()  one handler per stray (beast.beastStray) walks to the herd side of
//           it and leads it back (beast.strayLed, moved by ChargobStray.step).
//           Back among the beasts it belongs to the herd again. Fetchers carry
//           handler.herdFetchId, have no arc slot and never fetch a stray that
//           is near an enemy.
// lone()    a beast with no handler within loneRange for loneDelay seconds
//           scatters (turns stray) and may charge off in a random direction.

const _obst = [];
const _wp = { x: 0, z: 0 };
const _byBeast = new Map();

function nearEnemy(b, enemies) {
  const r = H.fetchEnemyR * H.metersPerPx;
  for (let i = 0; i < enemies.length; i++) {
    const dx = enemies[i].pos.x - b.pos.x;
    const dz = enemies[i].pos.z - b.pos.z;
    if (dx * dx + dz * dz < r * r) return true;
  }
  return false;
}

function isBack(herd, b) {
  const S = H.metersPerPx;
  const dx = (b.pos.x - herd.arcX) / S;
  const dz = (b.pos.z - herd.arcZ) / S;
  const own = Math.hypot(b.pos.x - herd.cx, b.pos.z - herd.cz) / S;
  return own <= herd.meanR + H.sepR
    || Math.hypot(dx, dz) <= ChargobRing.radiusAt(herd, Math.atan2(dx, dz)) - H.ringMargin * 0.5;
}

function handlerNear(unit, b, r2) {
  const soldiers = unit.soldiers;
  for (let i = 0; i < soldiers.length; i++) {
    const s = soldiers[i];
    if (!s.isAlive() || s.state === 'routing' || s.state === 'shattered') continue;
    const dx = s.pos.x - b.pos.x;
    const dz = s.pos.z - b.pos.z;
    if (dx * dx + dz * dz <= r2) return true;
  }
  return false;
}

export const ChargobFetch = {
  release(unit) {
    const soldiers = unit.soldiers;
    for (let i = 0; i < soldiers.length; i++) soldiers[i].herdFetchId = null;
    for (const b of unit.companions) b.strayLed = false;
  },

  // Per tick, after the arc update and before ChargobRing.drive. Strays that
  // are home move from `strays` to `beasts`.
  update(unit, herd, beasts, strays, handlers, kv, walkSpeed, dt) {
    const S = H.metersPerPx;
    if (beasts.length > 0) {
      for (let i = strays.length - 1; i >= 0; i--) {
        const b = strays[i];
        if (!b.strayLed || !isBack(herd, b)) continue;
        b.beastStray = false;
        b.strayLed = false;
        b.strayOutTime = 0;
        strays.splice(i, 1);
        beasts.push(b);
      }
    }

    _byBeast.clear();
    for (let i = 0; i < strays.length; i++) {
      strays[i].strayLed = false;
      _byBeast.set(strays[i].id, strays[i]);
    }
    // Catcher hounds (experimental chargob) take the strays they run down.
    for (const id of ChargobCatchers.update(unit, herd, strays, handlers)) _byBeast.delete(id);

    const busy = unit._busyHandlers;
    const soldiers = unit.soldiers;
    const max = Math.max(1, Math.floor(handlers.length * H.fetchFrac));
    let have = 0;
    for (let i = 0; i < soldiers.length; i++) {
      const h = soldiers[i];
      if (h.herdFetchId === null) continue;
      const b = _byBeast.get(h.herdFetchId);
      if (b && have < max && ChargobHandlers.usable(h) && !busy.has(h.id) && !nearEnemy(b, herd.enemies)) {
        _byBeast.delete(b.id);
        busy.add(h.id);
        have++;
      } else {
        h.herdFetchId = null;
      }
    }

    for (const b of _byBeast.values()) {
      if (have >= max) break;
      if (nearEnemy(b, herd.enemies)) continue;
      let best = null;
      let bestD = Infinity;
      for (let i = 0; i < handlers.length; i++) {
        const h = handlers[i];
        if (!ChargobHandlers.usable(h) || busy.has(h.id)) continue;
        const d = (h.pos.x - b.pos.x) ** 2 + (h.pos.z - b.pos.z) ** 2;
        if (d < bestD) { bestD = d; best = h; }
      }
      if (!best) break;
      best.herdFetchId = b.id;
      busy.add(best.id);
      have++;
    }

    if (have === 0) return;
    ChargobHandlers.obstacles(unit, _obst);
    const stand = ChargobBody.standDistance(CombatConfig.chargob.pullStand);
    for (let i = 0; i < soldiers.length; i++) {
      const h = soldiers[i];
      if (h.herdFetchId === null) continue;
      let b = null;
      for (let k = 0; k < strays.length; k++) {
        if (strays[k].id === h.herdFetchId) { b = strays[k]; break; }
      }
      if (!b) { h.herdFetchId = null; continue; }
      const dx = herd.cx - b.pos.x;
      const dz = herd.cz - b.pos.z;
      const len = Math.hypot(dx, dz) || 1;
      const tx = b.pos.x + dx / len * stand;
      const tz = b.pos.z + dz / len * stand;
      ChargobHandlers.steer(h.pos.x, h.pos.z, tx, tz, _obst, _wp);
      if (Math.hypot(h.pos.x - b.pos.x, h.pos.z - b.pos.z) <= H.fetchReach * S) b.strayLed = true;
      ChargobHandlers.glide(h,
        (_wp.x - h.pos.x) / S * H.handSteer, (_wp.z - h.pos.z) / S * H.handSteer,
        herd.enemies, kv, dt, walkSpeed);
    }
  },

  // `list` is shortened by the beasts that charge off. tick in game seconds;
  // `orphans` = nobody counts as near (abandoned beasts).
  lone(unit, list, grid, tick, orphans = false) {
    const r = H.loneRange * H.metersPerPx;
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i];
      if (b.state === 'engaged' || (!orphans && handlerNear(unit, b, r * r))) {
        b.loneTime = 0;
        continue;
      }
      b.loneTime += tick;
      if (b.loneTime < H.loneDelay) continue;
      if (H.strayOn) b.beastStray = true;
      if (rand() * 100 >= H.loneChargePct * tick) continue;
      b.loneTime = 0;
      ChargobCharge.start(b, 'wild', grid);
      list.splice(i, 1);
    }
  }
};
