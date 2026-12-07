// Module worker: plays one arena game off the main thread so several run in
// parallel (tools/random-armies.js runDuplicateFast). Message in:
//   { job, seed, swap, k, tier, ref, tiers: { name: { base, mods } } }
// Message out: { job, margin, text } (text = battle-analyse timeline).
import * as A from '/src/headless/AiArena.js';
import { AITierConfig } from '/src/config/AITierConfig.js';
import { duplicateScenario } from '/tools/random-armies.js';
import { analyse } from '/tools/battle-analyse.js';

function snapshot(sim, tick, frames) {
  const f = { tick, u: [] };
  const targets = new Map();
  for (const ta of (sim.battleAI ? sim.battleAI.teamAIs : [])) for (const u of ta.teamUnits) {
    const it = ta.intents._byUnitId && ta.intents._byUnitId.get(u.id);
    if (it && it.targetUnitId) targets.set(u.id, it.targetUnitId);
  }
  for (const u of sim.units) {
    const alive = u.getAliveSoldiers();
    if (!alive.length) continue;
    const c = u.getCenter();
    f.u.push({ id: u.id, team: u.teamId, x: c.x, z: c.z, fac: u.formationFacing || 0, alive: alive.length,
      fight: u.getNonRoutingAliveCount(), off: (u.officers || []).filter(o => o.isAlive() && !o.isRiderlessMount).length,
      tgt: targets.get(u.id) || null });
  }
  frames.push(f);
}

self.onmessage = async (ev) => {
  const d = ev.data;
  try {
    for (const [name, t] of Object.entries(d.tiers || {})) AITierConfig[name] = { ...AITierConfig[t.base], ...t.mods };
    const { scenario, tierTeam, buildOrder } = duplicateScenario(d.seed, d.swap, d.k);
    const frames = [];
    const run = { ...scenario, onTick(ctx) { if (ctx.tick % 10 === 0) snapshot(ctx.sim, ctx.tick, frames); } };
    const g = await A.playGameDetailed(run, d.tier, tierTeam, d.ref, { buildOrder, yieldIntervalMs: 1e9 });
    self.postMessage({ job: d.job, margin: g.margin, text: analyse(frames) });
  } catch (e) {
    self.postMessage({ job: d.job, margin: NaN, text: 'error ' + e.message + '\n' + e.stack });
  }
};
