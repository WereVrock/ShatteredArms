// ===== SagaScript.js =====
// Interpreter of node scripts: conditions, effects, text templating.
// Pure logic on the saga state, no DOM. The flow controller drives the UI
// from what these functions return.
//
// A script is { title, type, beats: { id: beat }, battles: { id: spec } }.
// A beat is { lines: [[speaker, text]], choices: [{ label, hint, cond, do }], auto }.
// `do` / `auto` are lists of effects (one key each, see applyEffects).
// A beat id of the form "slot:name" resolves through state.map.slots.
import { SagaState } from './SagaState.js';
import { addRecruit, inSecondArmy, healAll, healWorst, hurtRandom, draftFromFolk, unitLabel } from './SagaUnits.js';

export function condMet(state, cond) {
  if (!cond) return true;
  if (Array.isArray(cond)) return cond.every(c => condMet(state, c));
  if (cond.flag) return !!state.flags[cond.flag];
  if (cond.not) return !state.flags[cond.not];
  if (cond.food != null) return state.food >= cond.food;
  if (cond.any) return cond.any.some(c => condMet(state, c));
  if (cond.gold != null) return state.gold >= cond.gold;
  if (cond.counter) {
    return Object.entries(cond.counter).every(([k, v]) => (state.counters[k] || 0) >= v);
  }
  if (cond.gapAtMost != null) return state.gap <= cond.gapAtMost;
  if (cond.gapAtLeast != null) return state.gap >= cond.gapAtLeast;
  if (cond.dayAtMost != null) return state.day <= cond.dayAtMost;
  if (cond.dayAtLeast != null) return state.day >= cond.dayAtLeast;
  if (cond.questActive) return state.quests.some(q => q.id === cond.questActive && q.status === 'active');
  if (cond.questStatus) {
    const [id, st] = cond.questStatus;
    return state.quests.some(q => q.id === id && q.status === st);
  }
  return true;
}

export function resolveBeatId(state, id) {
  if (typeof id === 'string' && id.startsWith('slot:')) {
    return state.map.slots[id.slice(5)] || id;
  }
  return id;
}

export function getBeat(script, state, id) {
  const real = resolveBeatId(state, id);
  const beat = script.beats[real];
  return beat ? { id: real, beat } : null;
}

export function fmt(state, text) {
  return String(text)
    .replace(/\{day\}/g, String(state.day))
    .replace(/\{gold\}/g, String(state.gold))
    .replace(/\{food\}/g, String(state.food))
    .replace(/\{folk\}/g, String(state.folk))
    .replace(/\{gap\}/g, String(Math.max(0, Math.floor(state.gap))))
    .replace(/\{deadline:([a-z0-9_-]+)\}/gi, (m, id) => {
      const q = state.quests.find(x => x.id === id);
      return q && q.deadlineDay != null ? String(q.deadlineDay) : '?';
    })
    .replace(/\{daysLeft:([a-z0-9_-]+)\}/gi, (m, id) => {
      const q = state.quests.find(x => x.id === id);
      return q && q.deadlineDay != null ? String(Math.max(0, q.deadlineDay - state.day)) : '?';
    });
}

// Passes `days` days. Lingering is what lets the Tide close in.
export function passDays(state, days, toasts) {
  if (!days) return;
  state.day += days;
  SagaState.changeGap(state, -days);
  toasts.push({ kind: 'tide', text: `${days} day${days > 1 ? 's' : ''} pass${days > 1 ? '' : 'es'}. The Tide gains.` });
}

// Applies a list of effects. Returns { goto, battle, shop, end, chapterEnd, toasts }.
// Flow effects (goto / battle / shop / end / chapterEnd) stop the list.
export function applyEffects(state, effects, rng = Math.random) {
  const out = { toasts: [], goto: null, battle: null, shop: null, end: false, chapterEnd: false, panel: null };
  for (const fx of effects || []) {
    if (fx.cond && !condMet(state, fx.cond)) continue;
    if (fx.gold != null) {
      state.gold = Math.max(0, state.gold + fx.gold);
      out.toasts.push({ kind: 'gold', text: `${fx.gold >= 0 ? '+' : ''}${fx.gold} gold` });
    }
    if (fx.food != null) {
      state.food = Math.max(0, state.food + fx.food);
      out.toasts.push({ kind: fx.food >= 0 ? 'heal' : 'hurt', text: `${fx.food >= 0 ? '+' : ''}${fx.food} food` });
    }
    if (fx.folk != null) {
      state.folk = Math.max(0, state.folk + fx.folk);
      out.toasts.push({ kind: fx.folk >= 0 ? 'heal' : 'hurt',
        text: fx.folk >= 0 ? `${fx.folk} join the tribe` : `The tribe loses ${-fx.folk}` });
    }
    if (fx.draft) {
      const n = draftFromFolk(state, fx.draft);
      out.toasts.push({ kind: 'unit', text: n ? `${n} take up spears from the tribe` : 'No goblin unit needs replacements' });
    }
    if (fx.flag) SagaState.setFlag(state, fx.flag);
    if (fx.unflag) delete state.flags[fx.unflag];
    if (fx.counter) {
      // Honor and fear stay unannounced: the road shows them later.
      for (const [k, v] of Object.entries(fx.counter)) {
        SagaState.bump(state, k, v);
        if (k === 'cords') out.toasts.push({ kind: 'quest', text: `+${v} of the Nine Cords` });
      }
    }
    if (fx.linger) passDays(state, fx.linger, out.toasts);
    if (fx.gap) {
      SagaState.changeGap(state, fx.gap);
      out.toasts.push({ kind: 'tide', text: `The Tide ${fx.gap > 0 ? 'falls back' : 'closes in'} (${fx.gap > 0 ? '+' : ''}${fx.gap} gap)` });
    }
    if (fx.recruit) {
      const e = addRecruit(state, fx.recruit);
      if (e) out.toasts.push({ kind: 'unit', text: `${unitLabel(e)} joins${inSecondArmy(e) ? ' the Second Army' : ''}` });
    }
    if (fx.healAll != null) {
      const n = healAll(state, fx.healAll);
      if (n > 0) out.toasts.push({ kind: 'heal', text: `${n} wounded back on their feet` });
    }
    if (fx.healWorst) {
      const e = healWorst(state);
      if (e) out.toasts.push({ kind: 'heal', text: `${unitLabel(e)} restored to full` });
    }
    if (fx.hurt) {
      const r = hurtRandom(state, fx.hurt, rng);
      if (r) out.toasts.push({ kind: 'hurt', text: `${unitLabel(r.entry)} loses ${r.lost}` });
    }
    if (fx.xp && state.champion) {
      state.champion.awardBattleXp(fx.xp);
      out.toasts.push({ kind: 'xp', text: 'The Warlord learns something' });
    }
    if (fx.point && state.champion) {
      state.champion.unspentPoints += fx.point;
      out.toasts.push({ kind: 'xp', text: `+${fx.point} skill point` });
    }
    if (fx.quest) {
      const q = { ...fx.quest, status: 'active', startedDay: state.day };
      if (q.deadlineIn != null) q.deadlineDay = state.day + q.deadlineIn;
      state.quests = state.quests.filter(x => x.id !== q.id);
      state.quests.push(q);
      out.toasts.push({ kind: 'quest', text: `Quest: ${q.title}` });
    }
    if (fx.questDone) setQuest(state, fx.questDone, 'done', out);
    if (fx.questFail) setQuest(state, fx.questFail, 'failed', out);
    if (fx.journal) SagaState.addJournal(state, fx.journal);
    if (fx.toast) out.toasts.push({ kind: 'info', text: fx.toast });
    if (fx.goto) { out.goto = fx.goto; break; }
    if (fx.battle) { out.battle = fx.battle; break; }
    if (fx.shop) { out.shop = fx.shop; break; }
    if (fx.panel) { out.panel = fx.panel; break; }
    if (fx.chapterEnd) { out.chapterEnd = true; break; }
    if (fx.end) { out.end = true; break; }
  }
  return out;
}

function setQuest(state, id, status, out) {
  const q = state.quests.find(x => x.id === id);
  if (!q || q.status !== 'active') return;
  q.status = status;
  out.toasts.push({ kind: status === 'done' ? 'quest' : 'hurt', text: `Quest ${status === 'done' ? 'complete' : 'failed'}: ${q.title}` });
}

// Marks active quests whose deadline day has passed, unless the warband stands
// in the very scene that settles them. Returns the failed quests.
export function expireQuests(state) {
  const failed = [];
  const here = state.current && state.map && state.map.nodes[state.current.nodeId];
  for (const q of state.quests) {
    if (q.status !== 'active' || q.deadlineDay == null || state.day <= q.deadlineDay) continue;
    if (here && here.script === 'alder-bridge' && q.id.startsWith('alder')) continue;
    q.status = 'failed';
    for (const fx of q.onFail || []) if (fx.flag) SagaState.setFlag(state, fx.flag);
    failed.push(q);
  }
  return failed;
}
