// AI arena: plays a scenario for many rounds (unseeded), once with each side
// holding the candidate tier (mirrored, so side/map bias cancels), and reports
// the candidate's record. From the browser console on headless.html:
//   const { runSuite } = await import('/src/headless/AiArena.js');
//   const S = await import('/src/headless/scenarios/aiArenaExperimental.js');
//   await runSuite('experimental', [S.arenaMixed, S.arenaCavalry], 5);
//
// Verdict: elimination wins outright. If time runs out (survivors fled and
// nobody can finish them), the side with clearly more non-routing soldiers
// wins; within `decisiveMargin` of each other it is a draw.
import { runScenario } from './HeadlessRunner.js';

const DEFAULT_MARGIN = 0.25;
const DEFAULT_MAX_TICKS = 3000;

function standing(sim, teamId) {
  let n = 0;
  for (const u of sim.units) {
    if (u.teamId === teamId && !u.isDefeated()) n += u.getNonRoutingAliveCount();
  }
  return n;
}

// Returns 'win' | 'loss' | 'draw' from the candidate's point of view.
export async function playGame(scenario, candidate, candidateTeam, reference = 'best_possible', opts = {}) {
  const other = candidateTeam === 'blue' ? 'red' : 'blue';
  const margin = opts.decisiveMargin ?? DEFAULT_MARGIN;
  let own = 0, theirs = 0;
  const run = {
    ...scenario,
    maxTicks: opts.maxTicks ?? DEFAULT_MAX_TICKS,
    aiTeams: ['blue', 'red'],
    aiTierByTeamId: { [candidateTeam]: candidate, [other]: reference },
    onEnd(ctx) {
      own = standing(ctx.sim, candidateTeam);
      theirs = standing(ctx.sim, other);
    }
  };
  let marginOut = 0;
  const res = await runScenario(run, { verbose: false, yieldIntervalMs: opts.yieldIntervalMs ?? 1500 }); // a hidden tab costs ~1s per yield and only runs while a page call is open
  const total = own + theirs;
  // Soldier-count margin, -1..1 from the candidate's view. Small tier edges
  // show here long before they flip a win/loss.
  marginOut = total > 0 ? (own - theirs) / total : 0;
  if (opts.marginSink) opts.marginSink.push(marginOut);
  if (res.winner === candidateTeam) return 'win';
  if (res.winner === other) return 'loss';
  if (total > 0 && Math.abs(marginOut) >= margin) return marginOut > 0 ? 'win' : 'loss';
  return 'draw';
}

// gamesPerSide games with the candidate on blue, the same number on red.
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
