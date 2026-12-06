// AI arena: plays a scenario for many rounds (unseeded). From the browser
// console on headless.html:
//   const A = await import('/src/headless/AiArena.js');
//   const S = await import('/src/headless/scenarios/aiArenaExperimental.js');
//   await A.runSets('experimental', [S.arenaMixed], 4);          // vs best, 4-way mirror
//   await A.runBotSets('experimental', [S.arenaMixed], 'straightAttack', 4);
//
// Four-way mirror ("a set" = 4 games): candidate on {blue, red} x scenario build
// order {blue first, red first}. The sim resolves soldiers in array order, so the
// side listed first gets a systematic edge; the set cancels it (design doc M1).
//
// Verdict: elimination wins outright. If time runs out (survivors fled and
// nobody can finish them), the side with clearly more non-routing soldiers
// wins; within `decisiveMargin` of each other it is a draw. `margin` (-1..1,
// soldier count) is the main number: it keeps small edges visible.
import { runScenario } from './HeadlessRunner.js';
import { ArenaMetrics } from './ArenaMetrics.js';
import { tickBot } from './PlayerBots.js';

const DEFAULT_MARGIN = 0.25;
const DEFAULT_MAX_TICKS = 4500;

function standing(sim, teamId) {
  let n = 0;
  for (const u of sim.units) {
    if (u.teamId === teamId && !u.isDefeated()) n += u.getNonRoutingAliveCount();
  }
  return n;
}

// One game. `opts.bot` (name from PlayerBots) makes the other side a scripted
// player instead of an AI tier. `opts.buildOrder`: 'blueFirst' | 'redFirst'.
// Returns { verdict, margin, metrics } from the candidate's point of view.
export async function playGameDetailed(scenario, candidate, candidateTeam, reference = 'best_possible', opts = {}) {
  const other = candidateTeam === 'blue' ? 'red' : 'blue';
  const decisive = opts.decisiveMargin ?? DEFAULT_MARGIN;
  const metrics = new ArenaMetrics(['blue', 'red']);
  let own = 0, theirs = 0, endTick = 0;
  const run = {
    ...scenario,
    buildOrder: opts.buildOrder ?? 'blueFirst',
    maxTicks: opts.maxTicks ?? DEFAULT_MAX_TICKS,
    aiTeams: opts.bot ? [candidateTeam] : ['blue', 'red'],
    aiTierByTeamId: opts.bot
      ? { [candidateTeam]: candidate }
      : { [candidateTeam]: candidate, [other]: reference },
    onTick(ctx) {
      if (opts.bot) tickBot(opts.bot, ctx.sim, other, ctx.tick);
      metrics.sample(ctx.sim, ctx.tick);
      endTick = ctx.tick;
      if (scenario.onTick) scenario.onTick(ctx);
    },
    onEnd(ctx) {
      own = standing(ctx.sim, candidateTeam);
      theirs = standing(ctx.sim, other);
      run._finalMetrics = metrics.result(ctx.sim, endTick, candidateTeam);
    }
  };
  const res = await runScenario(run, { verbose: false, yieldIntervalMs: opts.yieldIntervalMs ?? 1500 });
  const total = own + theirs;
  const margin = total > 0 ? (own - theirs) / total : 0;
  let verdict;
  if (res.winner === candidateTeam) verdict = 'win';
  else if (res.winner === other) verdict = 'loss';
  else if (total > 0 && Math.abs(margin) >= decisive) verdict = margin > 0 ? 'win' : 'loss';
  else verdict = 'draw';
  return { verdict, margin, metrics: run._finalMetrics || null };
}

// Backward-compatible: just the verdict.
export async function playGame(scenario, candidate, candidateTeam, reference = 'best_possible', opts = {}) {
  const r = await playGameDetailed(scenario, candidate, candidateTeam, reference, opts);
  if (opts.marginSink) opts.marginSink.push(r.margin);
  return r.verdict;
}

export function summarize(values) {
  const v = values.filter(x => x !== null && x !== undefined && !Number.isNaN(x));
  const n = v.length;
  if (!n) return { n: 0, mean: 0, sd: 0, ci95: 0 };
  const mean = v.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0;
  return { n, mean, sd, ci95: n > 1 ? 1.96 * sd / Math.sqrt(n) : 0 };
}

const METRIC_KEYS = ['lossRatio', 'ownLossFrac', 'contactSpreadSec', 'firstContactSec', 'gapMax', 'firstEnemyRoutSec', 'timeToDecisionSec',
  'ownCavLost', 'ownArchLost', 'ownInfLost', 'foeCavLost', 'foeArchLost', 'foeInfLost'];

// `sets` sets of 4 games per scenario. Returns per-scenario and overall
// summaries of margin and every process metric (mean, sd, 95% CI).
async function runSetsCore(candidate, scenarios, sets, reference, opts) {
  const margins = [];
  const perMetric = Object.fromEntries(METRIC_KEYS.map(k => [k, []]));
  const per = {};
  const tally = { win: 0, loss: 0, draw: 0 };
  for (const sc of scenarios) {
    const sMargins = [];
    const sTally = { win: 0, loss: 0, draw: 0 };
    for (let s = 0; s < sets; s++) {
      for (const side of ['blue', 'red']) {
        for (const buildOrder of ['blueFirst', 'redFirst']) {
          const g = await playGameDetailed(sc, candidate, side, reference, { ...opts, buildOrder });
          sMargins.push(g.margin); margins.push(g.margin);
          sTally[g.verdict]++; tally[g.verdict]++;
          if (g.metrics) for (const k of METRIC_KEYS) perMetric[k].push(g.metrics[k]);
          if (opts.onGame) opts.onGame(sc.id, g, side, buildOrder);
        }
      }
    }
    per[sc.id] = { margin: summarize(sMargins), ...sTally };
  }
  const metrics = Object.fromEntries(METRIC_KEYS.map(k => [k, summarize(perMetric[k])]));
  return { games: margins.length, margin: summarize(margins), tally, per, metrics };
}

// Candidate vs a reference AI tier (default best_possible).
export function runSets(candidate, scenarios, sets = 4, reference = 'best_possible', opts = {}) {
  return runSetsCore(candidate, scenarios, sets, reference, opts);
}

// Candidate vs a scripted player bot (name from PlayerBots).
export function runBotSets(candidate, scenarios, botName, sets = 4, opts = {}) {
  return runSetsCore(candidate, scenarios, sets, null, { ...opts, bot: botName });
}

// Older entry point, kept: gamesPerSide games per side, no order mirror.
export async function runSuite(candidate, scenarios, gamesPerSide = 3, reference = 'best_possible', opts = {}) {
  const total = { win: 0, loss: 0, draw: 0 };
  const per = {};
  const margins = [];
  opts = { ...opts, marginSink: margins };
  for (const sc of scenarios) {
    const r = { win: 0, loss: 0, draw: 0 };
    for (let g = 0; g < gamesPerSide * 2; g++) {
      const side = g % 2 ? 'red' : 'blue';
      const v = await playGame(sc, candidate, side, reference, opts);
      r[v]++; total[v]++;
      if (opts.onGame) opts.onGame(sc.id, v, r, total);
    }
    per[sc.id] = r;
  }
  const games = total.win + total.loss + total.draw;
  const avgMargin = margins.length ? margins.reduce((a, b) => a + b, 0) / margins.length : 0;
  return { per, total, games, avgMargin, winRate: games ? (total.win + total.draw / 2) / games : 0 };
}
