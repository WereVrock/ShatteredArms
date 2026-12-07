// Plays many sagas with fake battle results and no screens: finds crashes,
// dead ends and unreached scenes, and gives a rough read on the tribe economy.
// Console: (await import('/tools/saga-fuzz.js')).fuzz({ games: 400 })
// `focus` = share of moves taken straight toward the chapel (the rest wander).
import { SagaFlow } from '../src/saga/SagaFlow.js';
import { SagaState } from '../src/saga/SagaState.js';
import { chapter1 } from '../src/saga/chapters/ch1/index.js';

export async function fuzz({ games = 400, focus = 0.8, pwin = 0.75 } = {}) {
  const realSave = SagaState.save;
  SagaState.save = () => {};
  const R = Math.random;
  const pick = list => list[Math.floor(R() * list.length)];
  let next = null;

  const flow = new SagaFlow({ mainMenu: { show() {} }, menuElement: document.createElement('div'), onStartBattle() {} });
  const v = flow.view;
  v.root.remove();
  v.beginScene = v.toasts = v.toast = v.hide = v.show = () => {};
  v.mapScreen = () => { next = { t: 'map' }; };
  v.playBeat = d => { next = { t: 'beat', d }; };
  v.result = d => { next = { t: 'go', f: d.onContinue }; };
  v.titleScreen = () => {};
  v.muster = d => { next = { t: 'go', f: () => d.onConfirm([...d.main], [...d.side]) }; };
  v.shop = d => { next = { t: 'shop', d }; };
  flow._closeModals = () => {};
  flow._runSide = async () => { flow.state.battle.side = { won: R() < pwin, lost: [] }; };
  flow._launch = () => {
    next = { t: 'go', f: () => {
      const won = R() < pwin;
      flow.handleBattleEnded(flow.state, {
        units: [{ teamId: 'red', isDefeated: () => won, soldiers: [], getAliveSoldiers: () => [] }],
        extractionSystem: null
      });
    } };
  };

  const seen = new Set();
  const errors = {};
  const days = [], folk = [];
  let finished = 0, over = 0, starved = 0, tideCaught = 0;

  try {
    for (let g = 0; g < games; g++) {
      flow.startNew();
      next = null;
      flow._begin();
      let hungry = false;
      try {
        for (let step = 0; step < 400; step++) {
          const s = flow.state;
          if (s.phase === 'chapter-end') { finished++; days.push(s.day); folk.push(s.folk); break; }
          if (s.phase === 'over') { over++; break; }
          if (s.food === 0) hungry = true;
          if (![s.food, s.folk, s.gold, s.gap, s.day].every(Number.isFinite)) throw new Error('NaN in state');
          const n = next;
          next = null;
          if (!n) throw new Error(`dead end: ${s.phase} ${JSON.stringify(s.current)}`);
          if (n.t === 'map') {
            let id = s.map.startId;
            if (s.pos) id = R() < focus ? flow._preview(s.map.goalId).path[1] : pick(s.map.nodes[s.pos].links);
            await flow._travel(id);
          } else if (n.t === 'beat') {
            if (s.current) seen.add(`${s.map.nodes[s.current.nodeId].script}.${s.current.beatId}`);
            const open = (n.d.choices || []).filter(c => !c.disabled);
            if (open.length) pick(open).onPick();
            else if ((n.d.choices || []).length) throw new Error(`every choice disabled: ${s.current.beatId}`);
            else n.d.onContinue();
          } else if (n.t === 'shop') {
            const d = n.d;
            const buy = d.offers.find(o => o.canBuy);
            if (d.food.canBuy && s.food < 8) d.food.onBuy();
            else if (buy && R() < 0.4) buy.onBuy();
            else d.onLeave();
          } else {
            n.f();
            await null; await null;
          }
        }
      } catch (e) {
        const key = `${e.message} ${(e.stack || '').split('\n')[1] || ''}`;
        errors[key] = (errors[key] || 0) + 1;
      }
      if (hungry) starved++;
      if (flow.state.tideLevel) tideCaught++;
    }
  } finally {
    SagaState.save = realSave;
  }

  const unseen = [];
  for (const [sid, sc] of Object.entries(chapter1.scripts)) {
    for (const [bid, beat] of Object.entries(sc.beats)) {
      if (!beat.branch && !seen.has(`${sid}.${bid}`)) unseen.push(`${sid}.${bid}`);
    }
  }
  const spread = list => {
    list.sort((a, b) => a - b);
    return [list[0], list[list.length >> 1], list[list.length - 1]];
  };
  return {
    games, finished, tribeLost: over, wentHungry: starved, caughtByTide: tideCaught,
    daysMinMidMax: spread(days), folkMinMidMax: spread(folk), errors, unseen
  };
}
