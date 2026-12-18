// ===== Commander.js =====
// Commanders and the commander banner (experimental; numbers in
// config/CommanderConfig.js, order delay in OrderDelay.js).
//
// A commander is soldiers[0] of a unit whose type has `commander: true`
// (the Goblin Warlord is one too: his retinue type carries it and the campaign
// builder makes soldiers[0] the champion). A type with `commanderBanner` also
// gets ONE extra soldier, the commander's bannerman (last in the formation,
// `extraSeat`, built from `commanderBanner.def` when given). `commanderBody`
// gives the commander himself a different type (the necromancer).
//
// What the banner does, for the WHOLE team of the commander:
//   up   : +carriedMorale on every soldier's activeMorale.
//   down : the effect drops to downMoraleStart and drains (like a unit banner),
//          capped at downMoraleCap, and orders are delayed (OrderDelay.js).
//   The commander routing or shattering counts as the banner being down.
//   Banner carrier dead: after pickupDelayTicks the nearest living guard of the
//   commander's unit within pickupRadius takes it (the Warlord's hobgoblins);
//   with nobody near, or once the unit routs, it is lost for good.
//   No living commander on a team: no effect at all. A commander without a
//   banner (necromancer) has no banner mechanics.
//
// The bannerman waves his banner whenever any unit of the team gets a new
// order (soldier.bannerWaveTicks, drawn by SoldierView).
import { CommanderConfig, commandersEnabled } from '../config/CommanderConfig.js';
import { UnitTypes } from '../config/UnitTypes.js';
import { rollDelaySeconds } from './OrderDelay.js';

const TICK_RATE_HZ = 15; // CombatConfig.tickRateHz

function gone(s) {
  return !s || !s.isAlive() || s.state === 'shattered';
}

function leadBroken(lead) {
  return lead.isRouting || lead.state === 'routing' || lead.state === 'shattered';
}

function unitRouted(unit) {
  let alive = 0;
  let routing = 0;
  for (const s of unit.soldiers) {
    if (!s.isAlive()) continue;
    alive++;
    if (s.state === 'routing' || s.isRouting) routing++;
  }
  return alive === 0 || routing * 2 > alive;
}

// Nearest living guard of the unit that can take the banner up.
function nearestGuard(unit, slot) {
  const limitSq = CommanderConfig.pickupRadius * CommanderConfig.pickupRadius;
  let best = null;
  let bestSq = limitSq;
  for (const s of unit.soldiers) {
    if (!s.isAlive() || s.isCommander || s.cmdBannerman || s.officer) continue;
    if (s.state === 'routing' || s.state === 'shattered' || s.isRouting) continue;
    const dx = s.pos.x - slot.x;
    const dz = s.pos.z - slot.z;
    const dSq = dx * dx + dz * dz;
    if (dSq <= bestSq) { bestSq = dSq; best = s; }
  }
  return best;
}

export const Commander = {
  // Extra soldiers (the bannerman) a unit of this type is built with.
  extraCount(typeDef) {
    return typeDef && typeDef.commander && typeDef.commanderBanner && commandersEnabled() ? 1 : 0;
  },

  // The type of the soldier at `index` of `total` (index 0 = the commander,
  // the last one = the bannerman when `extras` is 1); the unit's own otherwise.
  defAt(typeDef, index, total, extras) {
    if (!typeDef || !typeDef.commander || !commandersEnabled()) return typeDef;
    if (index === 0 && typeDef.commanderBody && UnitTypes[typeDef.commanderBody]) {
      return UnitTypes[typeDef.commanderBody];
    }
    if (extras > 0 && index === total - 1) {
      const id = typeDef.commanderBanner && typeDef.commanderBanner.def;
      if (id && UnitTypes[id]) return UnitTypes[id];
    }
    return typeDef;
  },

  // Call once after a unit's soldiers are built (FormationFactory).
  attach(unit, extras, def) {
    if (!def || !def.commander || !commandersEnabled() || unit.soldiers.length === 0) return;
    const lead = unit.soldiers[0];
    lead.isCommander = true;
    unit.commanderUnit = true;
    unit.commanderSoldier = lead;
    if (extras > 0 && unit.soldiers.length > 1) {
      const b = unit.soldiers[unit.soldiers.length - 1];
      b.cmdBannerman = true;
      b.extraSeat = true;
      unit.cmdBanner = { carrierId: b.id, downTicks: 0, lost: false, x: b.pos.x, z: b.pos.z };
    }
  },

  // The commander's bannerman (or current carrier) nearest to a point, any team.
  nearestBannerman(units, p) {
    let best = null;
    let bestD = Infinity;
    for (const u of units) {
      for (const s of u.soldiers) {
        if (!s.isAlive() || !(s.bannerman || s.cmdBannerman)) continue;
        const d = (s.pos.x - p.x) ** 2 + (s.pos.z - p.z) ** 2;
        if (d < bestD) { bestD = d; best = s; }
      }
    }
    return best;
  }
};

export class CommanderSystem {
  constructor() {
    this.teams = new Map(); // teamId -> state
  }

  _stateOf(teamId) {
    let st = this.teams.get(teamId);
    if (!st) {
      st = { active: false, down: false, downTicks: 0, effect: 0, carrier: null, link: null };
      st.link = {
        active: false,
        bannerDown: false,
        wave: () => { if (st.carrier && st.carrier.isAlive()) st.carrier.bannerWaveTicks = CommanderConfig.waveTicks; },
        delaySecondsFor: rollDelaySeconds
      };
      this.teams.set(teamId, st);
    }
    return st;
  }

  // Once per tick, after Bannerman.update and before MoraleSystem.
  update(units, soldiersById) {
    if (!commandersEnabled()) { this._clearAll(units); return; }
    const leaders = new Map(); // teamId -> commander unit
    let anyUnit = false;
    for (const u of units) {
      if (!u.commanderSoldier) continue;
      anyUnit = true;
      const cur = leaders.get(u.teamId);
      if (!cur || (gone(cur.commanderSoldier) && !gone(u.commanderSoldier))) leaders.set(u.teamId, u);
    }
    if (!anyUnit && this.teams.size === 0) return;

    for (const [teamId, st] of this.teams) {
      if (!leaders.has(teamId)) this._setTeam(units, teamId, st, false);
    }
    for (const [teamId, cu] of leaders) {
      const st = this._stateOf(teamId);
      const lead = cu.commanderSoldier;
      if (gone(lead) || !cu.cmdBanner) {
        this._setTeam(units, teamId, st, false);
        continue;
      }
      this._carry(cu, soldiersById, st);
      const slot = cu.cmdBanner;
      const bannerUp = slot.carrierId != null && !leadBroken(lead);
      const c = CommanderConfig;
      if (bannerUp) {
        st.down = false;
        st.downTicks = 0;
        st.effect = c.carriedMorale;
      } else if (!st.down) {
        st.down = true;
        st.downTicks = 0;
        st.effect = c.downMoraleStart;
      } else {
        st.downTicks++;
        const perSecond = c.drainStartPerSecond + (st.downTicks / TICK_RATE_HZ) * c.drainRampPerSecond;
        st.effect = Math.max(c.downMoraleCap, st.effect - perSecond / TICK_RATE_HZ);
      }
      st.link.bannerDown = !bannerUp;
      this._setTeam(units, teamId, st, true);
    }
  }

  // Carrier upkeep: notices a fallen bannerman, hands the banner to a guard.
  _carry(cu, soldiersById, st) {
    const slot = cu.cmdBanner;
    if (slot.lost) { st.carrier = null; return; }
    const carrier = slot.carrierId != null ? soldiersById.get(slot.carrierId) : null;
    if (slot.carrierId != null) {
      if (!gone(carrier)) {
        slot.x = carrier.pos.x;
        slot.z = carrier.pos.z;
        if (st.carrier !== carrier) {
          if (st.carrier) st.carrier.bannerWaveTicks = 0;
          st.carrier = carrier;
        }
        if (carrier.bannerWaveTicks > 0) carrier.bannerWaveTicks--;
        return;
      }
      if (carrier) { carrier.cmdBannerman = false; carrier.bannerWaveTicks = 0; slot.x = carrier.pos.x; slot.z = carrier.pos.z; }
      slot.carrierId = null;
      slot.downTicks = 0;
    }
    st.carrier = null;
    if (unitRouted(cu)) { slot.lost = true; return; }
    slot.downTicks++;
    if (slot.downTicks < CommanderConfig.pickupDelayTicks) return;
    const next = nearestGuard(cu, slot);
    if (!next) { slot.lost = true; return; }
    next.cmdBannerman = true;
    slot.carrierId = next.id;
    slot.downTicks = 0;
    st.carrier = next;
  }

  // Switches a team's commander effect on or off and writes it to its soldiers.
  _setTeam(units, teamId, st, active) {
    if (!active) {
      if (!st.active && st.effect === 0) return;
      st.effect = 0;
      st.down = false;
      st.downTicks = 0;
      st.carrier = null;
      st.link.bannerDown = false;
    }
    st.active = active;
    st.link.active = active;
    for (const u of units) {
      if (u.teamId !== teamId) continue;
      u.commanderLink = active ? st.link : null;
      for (const s of u.soldiers) s.commanderEffect = st.effect;
    }
  }

  _clearAll(units) {
    for (const [teamId, st] of this.teams) this._setTeam(units, teamId, st, false);
  }
}
