// Scripted "player" opponents for the AI arena (docs/ai-experimental-design.md
// section 3, M2). A bot team is NOT in the scenario's aiTeams, so the AI does not
// touch it; `tickBot` gives it orders about once a second (human reaction time).
// Bots are deliberately simple and deterministic. They stand for common player
// habits, so the AI is judged against a pool of play styles, not one opponent.
// Per-game bot state lives on `sim._bot` (a fresh sim every game).
import { CombatConfig } from '../config/CombatConfig.js';
import { unitTypeOf } from '../ai/behaviorUtils.js';
import { isCavalry, isRanged, getRangedRange } from '../config/UnitClasses.js';

const EVERY_TICKS = CombatConfig.tickRateHz; // one decision per second

function enemiesOf(sim, teamId) {
  return sim.units.filter(u => u.teamId !== teamId && !u.isDefeated());
}

function ownUnits(sim, teamId) {
  return sim.units.filter(u => u.teamId === teamId && !u.isDefeated());
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function nearest(unit, list) {
  const c = unit.getCenter();
  let best = null, bd = Infinity;
  for (const e of list) {
    const d = dist(e.getCenter(), c);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

function mean(units) {
  let x = 0, z = 0;
  for (const u of units) { const c = u.getCenter(); x += c.x; z += c.z; }
  return { x: x / units.length, z: z / units.length };
}

function kind(u) {
  const t = unitTypeOf(u);
  if (!t) return 'inf';
  if (isCavalry(t)) return 'cav';
  if (isRanged(t)) return 'arch';
  return 'inf';
}

// Battle frame from the bot's side, fixed at the first call: own centre, enemy
// centre, forward (towards the enemy) and lateral axes, facing angle.
function frame(sim, teamId) {
  if (sim._bot && sim._bot.frame) return sim._bot.frame;
  const o = mean(ownUnits(sim, teamId));
  const e = mean(enemiesOf(sim, teamId));
  const len = Math.hypot(e.x - o.x, e.z - o.z) || 1;
  const fwd = { x: (e.x - o.x) / len, z: (e.z - o.z) / len };
  const lat = { x: fwd.z, z: -fwd.x };
  sim._bot = sim._bot || {};
  sim._bot.frame = { o, e, fwd, lat, facing: Math.atan2(fwd.x, fwd.z) };
  return sim._bot.frame;
}

function at(f, base, lateral, forward) {
  return { x: base.x + f.lat.x * lateral + f.fwd.x * forward, z: base.z + f.lat.z * lateral + f.fwd.z * forward };
}

function attackNearest(u, foes) {
  const t = nearest(u, foes);
  if (t) u.issueAttackOrder(t);
}

export const PlayerBots = {
  // Every unit attacks the nearest enemy, never waits.
  straightAttack(sim, teamId, tick) {
    if (tick % EVERY_TICKS !== 0) return;
    const foes = enemiesOf(sim, teamId);
    if (!foes.length) return;
    for (const u of ownUnits(sim, teamId)) {
      const target = nearest(u, foes);
      if (target) u.issueAttackOrder(target);
    }
  },

  // Never moves: the bot stays in its starting formation and shoots what comes in range.
  holdDefence() {},

  // All infantry marches to one wing (2 units wide, stacked in depth), then
  // attacks from there. Cavalry guards the stack and joins once it is in contact;
  // archers stay where they are.
  edgeStack(sim, teamId, tick) {
    if (tick % EVERY_TICKS !== 0) return;
    const f = frame(sim, teamId);
    const foes = enemiesOf(sim, teamId);
    if (!foes.length) return;
    const units = ownUnits(sim, teamId);
    const st = sim._bot;
    if (!st.stackIds) {
      st.stackIds = units.filter(u => kind(u) === 'inf').map(u => u.id);
      st.stackFrom = tick;
    }
    const going = tick - st.stackFrom < 15 * EVERY_TICKS;
    let i = 0;
    let anyContact = false;
    for (const u of units) {
      if (st.stackIds.includes(u.id)) {
        if (u.getAliveSoldiers().some(s => s.isInMelee())) anyContact = true;
        if (going) {
          const p = at(f, f.o, 15 + (i % 2) * 5, -Math.floor(i / 2) * 4);
          if (!st.moved) u.issueMoveOrder(p.x, p.z, f.facing);
          i++;
        } else {
          attackNearest(u, foes);
        }
      }
    }
    st.moved = true;
    for (const u of units) {
      if (kind(u) !== 'cav') continue;
      if (!going && anyContact) attackNearest(u, foes);
      else if (!st.cavMoved) {
        const p = at(f, f.o, 27, -3);
        u.issueMoveOrder(p.x, p.z, f.facing);
      }
    }
    st.cavMoved = true;
  },

  // A shooting player: archers kite (step back when an enemy closes to half
  // range), infantry holds in front of them, cavalry only hits enemies that
  // come near the archers.
  skirmish(sim, teamId, tick) {
    if (tick % EVERY_TICKS !== 0) return;
    const f = frame(sim, teamId);
    const foes = enemiesOf(sim, teamId);
    if (!foes.length) return;
    const units = ownUnits(sim, teamId);
    const archers = units.filter(u => kind(u) === 'arch');
    for (const u of archers) {
      const t = nearest(u, foes.filter(e => kind(e) !== 'arch'));
      if (!t) continue;
      const range = getRangedRange(unitTypeOf(u)) || 20;
      const c = u.getCenter();
      if (dist(t.getCenter(), c) < range * 0.5) {
        const p = at(f, c, 0, -7);
        u.issueMoveOrder(p.x, p.z, f.facing);
      }
    }
    for (const u of units) {
      if (kind(u) !== 'cav') continue;
      let threat = null;
      for (const a of archers) {
        const t = nearest(a, foes);
        if (t && dist(t.getCenter(), a.getCenter()) < 12) { threat = t; break; }
      }
      if (threat) u.issueAttackOrder(threat);
    }
    // Infantry: holds, but fights anything that reaches it (sim auto-engages).
  },

  // Infantry and archers advance and attack the nearest enemy; cavalry rides
  // a wide arc round the enemy flank, then hits the rearmost enemy unit.
  flankRide(sim, teamId, tick) {
    if (tick % EVERY_TICKS !== 0) return;
    const f = frame(sim, teamId);
    const foes = enemiesOf(sim, teamId);
    if (!foes.length) return;
    const st = sim._bot;
    st.ride = st.ride || {};
    for (const u of ownUnits(sim, teamId)) {
      if (kind(u) !== 'cav') { attackNearest(u, foes); continue; }
      const c = u.getCenter();
      let r = st.ride[u.id];
      if (!r) {
        const side = ((c.x - f.o.x) * f.lat.x + (c.z - f.o.z) * f.lat.z) >= 0 ? 1 : -1;
        r = st.ride[u.id] = { side, step: 0, since: tick };
      }
      const em = mean(foes);
      const points = [at(f, em, r.side * 30, -6), at(f, em, r.side * 22, 14)];
      if (r.step < points.length && tick - r.since < 45 * EVERY_TICKS) {
        const p = points[r.step];
        if (dist(p, c) < 4) { r.step++; continue; }
        if (!r.issued || r.issued !== r.step) {
          u.issueMoveOrder(p.x, p.z, Math.atan2(p.x - c.x, p.z - c.z));
          r.issued = r.step;
        }
        continue;
      }
      // Behind the enemy: hit the rearmost unit (largest distance along fwd).
      let target = null, best = -Infinity;
      for (const e of foes) {
        const ec = e.getCenter();
        const depth = ec.x * f.fwd.x + ec.z * f.fwd.z;
        if (depth > best) { best = depth; target = e; }
      }
      if (target) u.issueAttackOrder(target);
    }
  }
};

export const BOT_NAMES = Object.keys(PlayerBots);

export function tickBot(name, sim, teamId, tick) {
  const bot = PlayerBots[name];
  if (!bot) throw new Error(`Unknown bot: ${name}`);
  bot(sim, teamId, tick);
}
