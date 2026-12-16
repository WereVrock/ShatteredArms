// ===== SagaState.js =====
// Save slot and state helpers of the experimental Saga. Its own localStorage
// key; the old campaign slot is never read or written here.
//
// Shape:
// {
//   v: 3, phase: 'intro'|'map'|'node'|'battle'|'chapter-end'|'over',
//   chapter, seed, day, gold, food, folk, roster, champion, armyRace,
//   map: { nodes, edges, slots, startId, goalId }, pos: nodeId|null,
//   gap, tideLevel, flags: {}, counters: {}, quests: [],
//   orders: { [entryId]: 'scout'|'forage'|'rearguard' },
//   away: [{ entryId, returnDay }],
//   current: { nodeId, beat, afterBattle } | null,
//   battle: { ... } | null,
//   journal: [string], score
// }
import { migrateLegacyUndead } from '../config/SkeletonMigration.js';
import { SagaConfig } from './SagaConfig.js';
import { Champion } from '../campaign/Champion.js';
import { CampaignRoster } from '../campaign/CampaignRoster.js';
import { ChampionConfig } from '../campaign/ChampionConfig.js';
import { ProfileStore } from '../profile/ProfileStore.js';

function keyFor() {
  const id = ProfileStore.getActiveId() || 'guest';
  return `${SagaConfig.saveKey}:${id}`;
}

export const SagaState = {
  load() {
    try {
      const raw = localStorage.getItem(keyFor());
      if (!raw) return null;
      const s = JSON.parse(raw);
      if (!s || s.v !== 3) return null;
      migrateLegacyUndead(s);
      if (s.champion) s.champion = Champion.fromJSON(s.champion);
      if (s.champion) CampaignRoster.syncChampionRetinue(s.roster, s.champion);
      return s;
    } catch (e) {
      return null;
    }
  },

  save(state) {
    try {
      localStorage.setItem(keyFor(), JSON.stringify(state));
    } catch (e) { /* private mode */ }
  },

  clear() {
    try { localStorage.removeItem(keyFor()); } catch (e) {}
  },

  has() {
    try { return !!localStorage.getItem(keyFor()); } catch (e) { return false; }
  },

  // A fresh saga: the Warlord and the Mudbanner's starting warband.
  create() {
    const def = ChampionConfig.goblin_warlord;
    const roster = [];
    const champion = new Champion('goblin_warlord');
    const entry = CampaignRoster.addChampionUnit(roster, def);
    champion.rosterEntryId = entry.id;
    for (const typeId of ['goblinSpearman', 'goblinSwordsman', 'goblinShortSpearman', 'goblinArcher']) {
      CampaignRoster.addUnit(roster, typeId, false);
    }
    return {
      v: 3,
      phase: 'intro',
      chapter: 1,
      seed: (Math.random() * 0xffffffff) >>> 0,
      day: 0,
      gold: SagaConfig.startingGold,
      food: SagaConfig.tribe.startingFood,
      folk: SagaConfig.tribe.startingFolk,
      roster,
      champion,
      armyRace: 'goblin',
      map: null,
      pos: null,
      gap: 4,
      tideLevel: 0,
      flags: {},
      counters: { honor: 0, fear: 0, buried: 0, cords: 0 },
      quests: [],
      orders: {},
      away: [],
      current: null,
      battle: null,
      journal: [],
      score: 0
    };
  },

  hasFlag(state, f) { return !!state.flags[f]; },
  setFlag(state, f, v = true) { state.flags[f] = v; },
  bump(state, key, n = 1) { state.counters[key] = (state.counters[key] || 0) + n; },

  // Gap of the Pale Tide, in days. Fractions are allowed.
  changeGap(state, delta) {
    state.gap = Math.max(-1, state.gap + delta);
  },

  addJournal(state, text) {
    state.journal.push(`Day ${state.day}: ${text}`);
    if (state.journal.length > 80) state.journal.shift();
  }
};
