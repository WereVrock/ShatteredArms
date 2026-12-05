// Per-tick probe for chargob (beast + handler) headless scenarios.
//
// Logs (every logEvery ticks): the herd (phase, motion, centre, heading,
// handler lag, control, shock) and every beast.
//
// Counts (and logs the first few of) these problems EVERY tick:
//   beast-sideways     a beast moved more than 50 degrees off its facing
//   handler-in-beast   a handler stands more than 0.12 m inside a beast's body
//   soldier-thrown     a soldier of a chargob unit was thrown
import { ChargobBody } from '../../sim/ChargobBody.js';
import { CombatConfig } from '../../config/CombatConfig.js';

const TWO_PI = Math.PI * 2;
const MAX_LOGGED_PER_KIND = 25;
const SIDEWAYS_LIMIT = (50 * Math.PI) / 180;
const MIN_MOVE = 0.04;
const PENETRATION_LIMIT = 0.12;

function norm(a) {
  return ((a + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;
}
function deg(a) {
  return Math.round((norm(a) * 180) / Math.PI);
}
function f1(v) {
  return (Math.round(v * 10) / 10).toFixed(1);
}

export function createChargobProbe(opts = {}) {
  const logEvery = opts.logEvery ?? 15;
  const prev = new Map();
  const thrown = new Set();
  const counts = {};
  const first = {};
  const logged = {};
  let beastAttacks = 0;
  let handlerAttacks = 0;
  let attacksSinceLog = 0;
  let maxCharging = 0;
  let strayEvents = 0;
  const wasStray = new Set();

  function violation(kind, tick, text, log) {
    counts[kind] = (counts[kind] || 0) + 1;
    if (first[kind] === undefined) first[kind] = tick;
    logged[kind] = (logged[kind] || 0) + 1;
    if (logged[kind] <= MAX_LOGGED_PER_KIND) log(`  !! [${kind}] t${tick}: ${text}`);
    else if (logged[kind] === MAX_LOGGED_PER_KIND + 1) log(`  !! [${kind}] ... more of these are only counted`);
  }

  function beastMode(b) {
    if (b.chargeActive) return b.chargeDying ? 'CHARGE(dying)' : 'CHARGE';
    if (b.chargePending) return `PENDING(${b.chargePending})`;
    if (b.state === 'routing' || b.state === 'shattered') return 'LEAVING';
    if (b.beastStray) return 'STRAY';
    return 'HERD';
  }

  function printUnit(u, tick, log) {
    const jobs = u._pokeJobs || [];
    const herd = u._herd;
    const info = u.chargobHerdInfo();
    log(`  t${tick} [${u.id}] handlers=${u.getAliveCount()}/${u.soldiers.length} beasts herd=${info.beasts} stray=${info.strays} charging=${info.charging} control=${f1(info.control)} shock=${f1(info.shock)} wanted=${u.chargobWanted | 0} jobs=${jobs.length} order=${!!u.hasActiveOrder} attacks/s=${attacksSinceLog}`);
    if (info.charging > maxCharging) maxCharging = info.charging;
    if (herd) {
      log(`    HERD ${herd.phase} motion=${f1(herd.motion)} combat=${herd.combat ? 1 : 0} centre=(${f1(herd.cx)},${f1(herd.cz)}) goal=(${f1(herd.goalX)},${f1(herd.goalZ)}) heading=${deg(herd.f)} lag=${f1(herd.headLag)} offset=${f1(herd.offset)} meanR=${f1(herd.meanR)}px`);
    }
    for (const b of u.companions) {
      const dist = herd && b.isAlive() ? ` r=${f1(Math.hypot(b.pos.x - herd.cx, b.pos.z - herd.cz))}` : '';
      log(`    B ${b.id}${b.isAlive() ? '' : ' DEAD'} ${beastMode(b)} pos=(${f1(b.pos.x)},${f1(b.pos.z)}) face=${deg(b.facing)} ${b.state} spd=${f1(b.currentSpeed || 0)} vel=${f1(Math.hypot(b.herdVelX, b.herdVelZ))}px${dist}`);
    }
  }

  return {
    onTick({ sim, tick, meleeEvents, log }) {
      const beastIds = new Set();
      const handlerIds = new Set();
      for (const u of sim.units) {
        if (u.companionKind !== 'chargob') continue;
        for (const b of u.companions) beastIds.add(b.id);
        for (const h of u.soldiers) handlerIds.add(h.id);
      }

      for (const e of meleeEvents) {
        if (e.type !== 'attack') continue;
        if (beastIds.has(e.attackerId)) { beastAttacks++; attacksSinceLog++; }
        else if (handlerIds.has(e.attackerId)) handlerAttacks++;
      }

      const defaultRadius = CombatConfig.collision.minSeparation / 2;

      for (const u of sim.units) {
        if (u.companionKind !== 'chargob') continue;

        for (const b of u.companions) {
          if (!b.isAlive()) { prev.delete(b.id); continue; }

          if (b.beastStray && !wasStray.has(b.id)) { wasStray.add(b.id); strayEvents++; }
          else if (!b.beastStray) wasStray.delete(b.id);

          const p = prev.get(b.id);
          if (p && b.airborneTicksLeft <= 0 && b.state !== 'knockedDown') {
            const dx = b.pos.x - p.x;
            const dz = b.pos.z - p.z;
            const dist = Math.sqrt(dx * dx + dz * dz);
            if (dist > MIN_MOVE) {
              const diff = Math.abs(norm(Math.atan2(dx, dz) - b.facing));
              if (diff > SIDEWAYS_LIMIT) {
                violation('beast-sideways', tick,
                  `beast ${b.id} (${beastMode(b)}, ${b.state}) moved ${f1(dist)} m, ${deg(diff)} deg off its facing ${deg(b.facing)}`, log);
              }
            }
          }
          prev.set(b.id, { x: b.pos.x, z: b.pos.z });
        }

        for (const h of u.soldiers) {
          if (!h.isAlive()) { thrown.delete(h.id); continue; }
          const radius = h.unitTypeDef.collisionRadius ?? defaultRadius;

          for (const b of u.companions) {
            if (!b.isAlive()) continue;
            const pen = radius - ChargobBody.surfaceDistance(b, h.pos.x, h.pos.z);
            if (pen > PENETRATION_LIMIT) {
              violation('handler-in-beast', tick,
                `handler ${h.id} is ${f1(pen)} m inside beast ${b.id} (${beastMode(b)})`, log);
            }
          }

          if (h.airborneTicksLeft > 0) {
            if (!thrown.has(h.id)) {
              thrown.add(h.id);
              violation('soldier-thrown', tick,
                `handler ${h.id} was thrown at (${f1(h.pos.x)},${f1(h.pos.z)}); beasts charging: ${u.companions.filter((c) => c.isAlive() && c.chargeActive).length}`, log);
            }
          } else {
            thrown.delete(h.id);
          }
        }

        if (tick % logEvery === 0) printUnit(u, tick, log);
      }

      if (tick % logEvery === 0) attacksSinceLog = 0;
    },

    onEnd({ log }) {
      log(`  chargob probe: beast attack events=${beastAttacks} handler attack events=${handlerAttacks} max beasts charging at once=${maxCharging} beasts that became strays=${strayEvents}`);
      const kinds = Object.keys(counts);
      if (kinds.length === 0) {
        log('  chargob probe: no problems found');
        return;
      }
      for (const k of kinds) log(`  chargob probe: ${k}: ${counts[k]} (first at t${first[k]})`);
    }
  };
}