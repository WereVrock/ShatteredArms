// Run from tools/chargob-matchups.html. Each trial increases one enemy unit
// until the chargob unit loses. A timeout advances to the next count.
import { runScenario } from '/src/headless/HeadlessRunner.js';
import { FormationFactory } from '/src/sim/FormationFactory.js';
import { UnitTypes } from '/src/config/UnitTypes.js';
import { CampaignConfig } from '/src/campaign/CampaignConfig.js';
import { previewPower, computeUnitPrice } from '/src/campaign/UnitPreview.js';

export const OPPONENTS = [
  'eliteGoblinSwordsman', 'eliteGoblinSwordsmanNoShield',
  'eliteGoblinSpearman', 'eliteGoblinSpearmanNoShield',
  'eliteGoblinShortSpearman', 'eliteGoblinShortSpearmanNoShield', 'eliteGoblinArcher',
  'swordsman', 'swordsmanNoShield', 'spearman', 'spearmanNoShield',
  'shortSpearman', 'shortSpearmanNoShield', 'archer', 'horsemen', 'horsemenNoShield'
];
const CHARGOB = 'goblinChargob';
const countOf = type => CampaignConfig.defaultSizes[type] ?? UnitTypes[type]?.baseUnitSize;

function makeUnit(type, team, count) {
  return FormationFactory.createUnitWithCount({
    id: `${team}-${type}`, teamId: team, unitTypeDef: UnitTypes[type],
    originX: 0, originZ: team === 'blue' ? -18 : 18,
    facing: team === 'blue' ? 0 : Math.PI,
    count, spacing: 0.7
  });
}
function info(type, count) {
  const def = UnitTypes[type];
  return { type, count, power: previewPower(def, false, count),
    price: computeUnitPrice({ typeDef: def, aliveCount: count }) };
}

// Sequential search: 5-step through 200, 50-step through 500, then 100-step,
// so reported count is the
// first tested loss, and lastWin is the largest tested preceding victory.
// A timeout advances the search but is tracked separately from a victory.
export async function runChargobMatchups({ trials = 3, seed = 12000, maxTicks = 4500,
  step = 5, maxCount = 1000, opponents = OPPONENTS, onProgress = null,
  abortSignal = { aborted: false }, resume = null, trialOffset = 0 } = {}) {
  if (![trials, step, maxCount].every(n => Number.isInteger(n) && n > 0) || !Number.isInteger(seed)) throw new Error('Invalid test settings');
  if (!countOf(CHARGOB)) throw new Error('Chargob size missing; reload cached modules');
  const chargob = info(CHARGOB, countOf(CHARGOB)), rows = [], matches = [];
  const audit = window.chargobAudit = { chargob, rows, matches, done: false, stopped: false, step, maxCount };
  for (const opponent of opponents) {
    if (!UnitTypes[opponent] || !countOf(opponent)) throw new Error(`Unknown opponent: ${opponent}`);
    const row = { ...info(opponent, countOf(opponent)), trials: [] };
    rows.push(row);
    for (let trial = trialOffset; trial < trialOffset + trials; trial++) {
      const previous = resume?.[opponent]?.[trial];
      let lastWin = previous?.status === 'timeout' ? previous.timeoutCount : (previous?.lastWin ?? 0);
      const team = trial % 2 ? 'red' : 'blue';
      const result = previous ? { ...previous, trial: trial + 1, lastWin } : { trial: trial + 1, lastWin, lossCount: null, status: 'running' };
      row.trials.push(result);
      if (result.status === 'loss' || result.status === 'limit') continue;
      result.status = 'running';
      const next = n => n + (n >= 500 ? 100 : n >= 200 ? 50 : step);
      for (let count = lastWin ? next(lastWin) : step; count <= maxCount; count = next(count)) {
        if (abortSignal.aborted) { audit.stopped = true; return audit; }
        if (onProgress) onProgress({ opponent, trial: trial + 1, count, phase: 'running' });
        const scenario = {
          name: `chargob vs ${opponent} x${count}`, description: 'One unit per side',
          aiTeams: ['blue', 'red'], aiTierByTeamId: { blue: 'best_possible', red: 'best_possible' },
          build() {
            const blue = makeUnit(team === 'blue' ? CHARGOB : opponent, 'blue', team === 'blue' ? chargob.count : count);
            const red = makeUnit(team === 'red' ? CHARGOB : opponent, 'red', team === 'red' ? chargob.count : count);
            return trial % 2 ? [red, blue] : [blue, red];
          }
        };
        const gameSeed = seed + trial * 1000 + count;
        const game = await runScenario(scenario, { seed: gameSeed, maxTicks, verbose: false, abortSignal });
        if (abortSignal.aborted) { audit.stopped = true; return audit; }
        const outcome = !game.winner ? 'timeout' : game.winner === team ? 'win' : 'loss';
        matches.push({ opponent, trial: trial + 1, count, seed: gameSeed, team, outcome, ticks: game.ticks });
        if (outcome === 'win') result.lastWin = lastWin = count;
        else if (outcome === 'loss') { result.lossCount = count; result.status = 'loss'; break; }
        else { result.lastWin = lastWin = count; result.timeouts = (result.timeouts ?? 0) + 1; }
      }
      if (result.status === 'running') result.status = 'limit';
      if (result.lossCount !== null) result.lossPower = previewPower(UnitTypes[opponent], false, result.lossCount);
      if (onProgress) onProgress({ opponent, trial: trial + 1, phase: 'finished', row });
    }
  }
  audit.done = true;
  return audit;
}
