// ===== SagaBattle.js =====
// Battles of the Saga. Reuses the old campaign's scenario builder and
// headless runner through a small "view state" (the front-line entries as
// the roster, the enemy entries as aiRoster), so nothing of the old
// campaign is modified.
//
//   buildSagaScenario  : the real-time battle (Main Column)
//   runSideColumn      : the simulated battle (Second Column, no rendering)
//   applyBattleToSaga  : casualties, escapees, XP, champion death
import { buildCampaignScenario } from '../campaign/CampaignBattleBuilder.js';
import { runAutoBattle } from '../campaign/AutoBattleRunner.js';
import { CampaignRoster } from '../campaign/CampaignRoster.js';
import { CampaignConfig } from '../campaign/CampaignConfig.js';
import { HoundRoster } from '../campaign/HoundRoster.js';
import { earnsUnitXp, effectiveUnitXp, unitLevelForXp } from '../campaign/UnitXp.js';
import {
  aliveRankAndFile, countAfterOfficerLosses, escapedRankAndFile, officerXpShare
} from '../campaign/OfficerOutcome.js';
import { UnitTypes } from '../config/UnitTypes.js';
import { SagaConfig } from './SagaConfig.js';

let enemySerial = 0;

// spec: [{ typeId, isUndead, n, name }]. Returns roster-shaped entries.
export function enemyEntries(spec, tag = 'e') {
  const out = [];
  for (const s of spec || []) {
    if (!UnitTypes[s.typeId]) continue;
    const size = s.n || CampaignConfig.defaultSizes[s.typeId] || 12;
    const copies = s.copies || 1;
    for (let i = 0; i < copies; i++) {
      out.push({
        id: `saga-${tag}-${enemySerial++}`,
        typeId: s.typeId,
        isUndead: !!s.isUndead,
        aliveCount: size,
        maxCount: size,
        xp: 0,
        level: s.level || 1
      });
    }
  }
  return out;
}

// Pickets of the Pale Tide that join an ordinary fight when the gap is small.
export function tidePickets(state) {
  const lvl = state.tideLevel || 0;
  const spec = [{ typeId: 'spearman', isUndead: true, n: 12 + lvl * 2 }];
  if (lvl >= 1) spec.push({ typeId: 'archer', isUndead: true, n: 10 });
  return spec;
}

// The Tide Catches You: size grows with each time it has.
export function tideBattleSpec(state) {
  const lvl = state.tideLevel || 0;
  const spec = [
    { typeId: 'spearmanNoShield', isUndead: true, n: 14 + lvl * 2 },
    { typeId: 'swordsmanNoShield', isUndead: true, n: 12 + lvl * 2 },
    { typeId: 'archer', isUndead: true, n: 10 }
  ];
  if (lvl >= 1) spec.push({ typeId: 'spearman', isUndead: true, n: 14 });
  if (lvl >= 2) spec.push({ typeId: 'horsemen', isUndead: true, n: 8 });
  return spec;
}

function viewState(state, front, enemy) {
  return {
    battleIndex: state.chapter * 10 + (state.day % 10),
    difficulty: 'normal',
    // Copies, all fielded: the builder would leave Second Army units behind.
    roster: front.map(e => ({ ...e, fielded: true })),
    aiRoster: enemy,
    champion: state.champion
  };
}

// ctx: { id, title, front: [entry], enemy: [entry], biome, ruinType }
export function buildSagaScenario(state, ctx) {
  const scenario = buildCampaignScenario(viewState(state, ctx.front, ctx.enemy));
  scenario.id = `saga-${ctx.id}`;
  scenario.name = `Saga: ${ctx.title}`;
  if (ctx.biome) scenario.terrainBiome = ctx.biome;
  if (ctx.ruinType) scenario.terrainRuinType = ctx.ruinType;
  return scenario;
}

// Second Column: fights its own battle in the background.
export async function runSideColumn(state, ctx, opts = {}) {
  const view = viewState(state, ctx.front, ctx.enemy);
  // A column that is losing pulls back with what it has; it is never
  // written off by the campaign's stalemate estimate.
  let startMen = 0;
  const run = await runAutoBattle(view, {
    playerTierName: 'best_possible',
    maxTicks: SagaConfig.autoBattle.maxTicks,
    noStalemate: true,
    shouldStop: sim => {
      let men = 0;
      for (const u of sim.units) {
        if (u.teamId === 'blue') men += u.getAliveSoldiers().length;
      }
      if (!startMen) startMen = men;
      return men < startMen * SagaConfig.autoBattle.withdrawAt;
    },
    onProgress: opts.onProgress
  });
  return applyBattleToSaga(state, run.simulation, ctx.front, { side: true });
}

function remainingPower(sim, teamId) {
  let alive = 0;
  let total = 0;
  for (const u of sim.units) {
    if (u.teamId !== teamId) continue;
    total += u.soldiers.length;
    alive += u.getAliveSoldiers().length;
  }
  return total ? alive / total : 0;
}

// Writes a finished battle back into the saga state.
// front: the roster entries that took part. Returns a summary.
export function applyBattleToSaga(state, simulation, front, { side = false } = {}) {
  const frontIds = new Set(front.map(e => e.id));
  const redUnits = simulation.units.filter(u => u.teamId === 'red');
  const playerWon = redUnits.every(u => u.isDefeated());
  const before = new Map(front.map(e => [e.id, e.aliveCount]));

  const extractions = simulation.extractionSystem
    ? simulation.extractionSystem.getExtractions() : [];

  const blueById = new Map(
    simulation.units.filter(u => u.teamId === 'blue').map(u => [u.id, u]));

  const result = {};
  for (const unit of simulation.units) {
    if (unit.teamId !== 'blue') continue;
    result[unit.id] = aliveRankAndFile(unit);
  }
  CampaignRoster.applyBattleResult(state.roster, result);

  const extracted = new Map();
  const withdrawn = new Map();
  for (const ex of extractions) {
    if (!ex || ex.teamId !== 'blue' || typeof ex.unitId === 'undefined') continue;
    if (typeof ex.escapedCount !== 'number' || ex.escapedCount <= 0) continue;
    extracted.set(ex.unitId, ex.escapedCount);
    withdrawn.set(ex.unitId, ex.withdrawnCount || 0);
  }

  for (const entry of state.roster) {
    if (!frontIds.has(entry.id)) continue;
    const escaped = escapedRankAndFile(blueById.get(entry.id), extracted.get(entry.id) || 0);
    if (escaped <= 0) continue;
    const wasFullyRouted = entry.aliveCount === 0;
    entry.aliveCount += escaped;
    const withdrew = (withdrawn.get(entry.id) || 0) > 0;
    if (wasFullyRouted && !withdrew && entry.aliveCount / entry.maxCount < 0.2) {
      entry.aliveCount = 0;
    }
  }
  for (const entry of state.roster) {
    if (!frontIds.has(entry.id)) continue;
    entry.aliveCount = countAfterOfficerLosses(blueById.get(entry.id), entry.aliveCount, entry);
  }

  // Champion.
  const championUnit = simulation.units.find(u => u.championSoldier);
  const champSoldier = championUnit ? championUnit.championSoldier : null;
  const championRawXp = champSoldier ? (champSoldier.championXpRaw || 0) : 0;
  let championDead = false;
  if (state.champion && champSoldier) {
    const extractedChamp = champSoldier.state === 'extracted';
    championDead = !champSoldier.isAlive() && !extractedChamp;
  }

  const lost = [];
  for (const e of state.roster) {
    if (!frontIds.has(e.id)) continue;
    const was = before.get(e.id) || 0;
    if (e.aliveCount < was) lost.push({ entry: e, lost: was - e.aliveCount, gone: e.aliveCount <= 0 });
  }

  state.roster = CampaignRoster.removeDestroyed(state.roster);
  HoundRoster.record(state.roster, simulation.units);

  if (!championDead) {
    if (state.champion && championRawXp > 0) state.champion.awardBattleXp(championRawXp);
    for (const entry of state.roster) {
      const unit = blueById.get(entry.id);
      if (!unit || !earnsUnitXp(entry)) continue;
      let raw = 0;
      for (const s of unit.soldiers) raw += s.championXpRaw || 0;
      if (raw <= 0) continue;
      entry.xp = (entry.xp || 0) + officerXpShare(unit, effectiveUnitXp(raw));
      const lvl = unitLevelForXp(entry.xp);
      if (lvl > (entry.level || 1)) entry.level = lvl;
    }
  }

  return {
    won: playerWon,
    championDead,
    lost,
    enemyLeft: remainingPower(simulation, 'red'),
    ownLeft: remainingPower(simulation, 'blue'),
    side
  };
}
