import { ChargobHerdConfig as H } from '../config/ChargobHerdConfig.js';
import { CombatConfig } from '../config/CombatConfig.js';
import { ChargobBody } from './ChargobBody.js';
import { HoundPack } from './HoundPack.js';

// Catcher hounds of the experimental chargob (unit.catchers, one per three
// handlers). Their beasts run faster than a goblin, so a stray cannot be
// caught on foot; a hound runs faster still and does the fetching.
//
// update() runs from ChargobFetch.update, right after the strays' `strayLed`
// was cleared and before the handlers pick their strays. It
//   - gives every stray (not near an enemy) the nearest free hound,
//   - runs that hound to the herd side of the stray; once within fetchReach
//     the stray is led home (strayLed, moved by ChargobStray.step),
//   - leashes the other hounds beside their handler (like HoundSystem).
// Returns the Set of stray ids a hound has, so no handler goes after them too.
// Hounds are `beast` soldiers: TargetingSystem skips them, they do not fight.

const _claimed = new Set();
const _slot = { x: 0, z: 0 };
const _free = [];

function usable(h) {
  if (!h.isAlive()) return false;
  const st = h.state;
  return st !== 'routing' && st !== 'shattered' && st !== 'knockedDown'
    && st !== 'staggered' && !(h.airborneTicksLeft > 0);
}

function nearEnemy(b, enemies) {
  const r = H.fetchEnemyR * H.metersPerPx;
  for (let i = 0; i < enemies.length; i++) {
    const dx = enemies[i].pos.x - b.pos.x;
    const dz = enemies[i].pos.z - b.pos.z;
    if (dx * dx + dz * dz < r * r) return true;
  }
  return false;
}

function leash(unit, hound, handlersAlive) {
  hound.catchId = null;
  let anchor = null;
  const owner = unit.soldiers.find(s => s.id === hound.houndOwnerId);
  if (owner && owner.isAlive()) anchor = owner;
  else {
    let best = Infinity;
    for (let i = 0; i < handlersAlive.length; i++) {
      const s = handlersAlive[i];
      const d = (s.pos.x - hound.pos.x) ** 2 + (s.pos.z - hound.pos.z) ** 2;
      if (d < best) { best = d; anchor = s; }
    }
  }
  if (!anchor) return;
  HoundPack.slotAround(anchor, hound, 1, unit.formationFacing, _slot);
  hound.formationSlot.x = _slot.x;
  hound.formationSlot.z = _slot.z;
  const dx = _slot.x - hound.pos.x;
  const dz = _slot.z - hound.pos.z;
  const cu = CombatConfig.hound.catchUpDistance;
  hound.gaitRunning = unit.gaitRunning === true || dx * dx + dz * dz > cu * cu;
  if (hound.state === 'engaged' || hound.state === 'impetuous' || hound.state === 'marching') {
    hound.state = 'idle';
  }
}

export const ChargobCatchers = {
  update(unit, herd, strays, handlers) {
    _claimed.clear();
    const hounds = unit.catchers;
    if (!hounds || hounds.length === 0) return _claimed;
    const S = H.metersPerPx;

    _free.length = 0;
    for (let i = 0; i < hounds.length; i++) {
      const h = hounds[i];
      if (!usable(h)) continue;
      let b = null;
      if (h.catchId !== null) {
        for (let k = 0; k < strays.length; k++) if (strays[k].id === h.catchId) { b = strays[k]; break; }
        if (b && (_claimed.has(b.id) || nearEnemy(b, herd.enemies))) b = null;
      }
      if (b) _claimed.add(b.id);
      else { h.catchId = null; _free.push(h); }
    }

    for (let k = 0; k < strays.length && _free.length > 0; k++) {
      const b = strays[k];
      if (_claimed.has(b.id) || nearEnemy(b, herd.enemies)) continue;
      let bi = -1;
      let bestD = Infinity;
      for (let i = 0; i < _free.length; i++) {
        const d = (_free[i].pos.x - b.pos.x) ** 2 + (_free[i].pos.z - b.pos.z) ** 2;
        if (d < bestD) { bestD = d; bi = i; }
      }
      _free[bi].catchId = b.id;
      _claimed.add(b.id);
      _free.splice(bi, 1);
    }

    const stand = ChargobBody.standDistance(CombatConfig.chargob.pullStand);
    for (let i = 0; i < hounds.length; i++) {
      const h = hounds[i];
      if (!usable(h)) continue;
      if (h.catchId === null) { leash(unit, h, handlers); continue; }
      let b = null;
      for (let k = 0; k < strays.length; k++) if (strays[k].id === h.catchId) { b = strays[k]; break; }
      if (!b) { h.catchId = null; leash(unit, h, handlers); continue; }
      const dx = herd.cx - b.pos.x;
      const dz = herd.cz - b.pos.z;
      const len = Math.hypot(dx, dz) || 1;
      h.formationSlot.x = b.pos.x + dx / len * stand;
      h.formationSlot.z = b.pos.z + dz / len * stand;
      h.gaitRunning = true;
      h.houndMode = 'catching';
      if (Math.hypot(h.pos.x - b.pos.x, h.pos.z - b.pos.z) <= H.fetchReach * S) b.strayLed = true;
      if (h.state === 'engaged' || h.state === 'impetuous' || h.state === 'marching') h.state = 'idle';
    }
    return _claimed;
  }
};
