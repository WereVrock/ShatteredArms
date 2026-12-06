// Console helper for the AI arena: `await import('/src/headless/arenaConsole.js')` on
// headless.html puts these on `window`:
//   tier(name, flags)        register a temporary tier = experimental + flags
//   start(job, tierName, scenarios, sets, ref)   candidate vs reference tier, in the background
//   startBot(job, tierName, scenarios, bot, sets) candidate vs a scripted player bot
//   jobs[job].done / .res / .err                  poll these
//   ALL                      the four arena scenarios
import * as A from './AiArena.js';
import * as S from './scenarios/aiArenaExperimental.js';
import { AITierConfig } from '../config/AITierConfig.js';

const f = x => ({ m: +x.mean.toFixed(3), sd: +x.sd.toFixed(2), ci: +x.ci95.toFixed(3), n: x.n });
const fmt = r => ({
  games: r.games, margin: f(r.margin), tally: r.tally,
  per: Object.fromEntries(Object.entries(r.per).map(([k, v]) => [k, { m: +v.margin.mean.toFixed(2), w: v.win, l: v.loss, d: v.draw }])),
  metrics: Object.fromEntries(Object.entries(r.metrics).map(([k, v]) => [k, f(v)]))
});

window.A = A;
window.S = S;
window.ALL = [S.arenaMixed, S.arenaCavalry, S.arenaArchers, S.arenaInfantry];
window.jobs = {};
window.tier = (name, flags) => { AITierConfig[name] = { ...AITierConfig.experimental, ...flags }; return name; };
function run(job, p) {
  window.jobs[job] = { done: false };
  p.then(r => { window.jobs[job].res = fmt(r); window.jobs[job].done = true; })
   .catch(e => { window.jobs[job].err = String(e.stack || e); window.jobs[job].done = true; });
}
window.start = (job, cand, sc, sets, ref) => run(job, A.runSets(cand, sc, sets, ref || 'best_possible'));
window.startBot = (job, cand, sc, bot, sets) => run(job, A.runBotSets(cand, sc, bot, sets));
