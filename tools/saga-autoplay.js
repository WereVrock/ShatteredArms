// Dev helper: plays the Saga by itself in the page (battles via the headless runner).
// Console: const m = await import('/tools/saga-autoplay.js'); await m.install(); sagaFlow.enter(); m.run();
export async function install() {
  const { runAutoBattle } = await import('../src/campaign/AutoBattleRunner.js');
  window.__log = [];
  sagaFlow.onStartBattle = async (state) => {
    const b = state.battle;
    const front = b.frontIds.map(id => state.roster.find(e => e.id === id)).filter(Boolean);
    const run = await runAutoBattle({ battleIndex: 11, difficulty: 'normal', roster: front, aiRoster: b.enemy, champion: state.champion },
      { playerTierName: 'best_possible', maxTicks: 2500 });
    window.__log.push('battle ' + b.title + ' ticks=' + run.ticks);
    sagaFlow.view.show();
    sagaFlow.handleBattleEnded(state, run.simulation);
  };
}

export async function run(maxSteps = 600, choiceFn) {
  const log = window.__log;
  for (let i = 0; i < maxSteps; i++) {
    await new Promise(r => setTimeout(r, 40));
    const root = document.querySelector('.saga-root');
    if (!root.classList.contains('on')) { await new Promise(r => setTimeout(r, 500)); continue; }
    const modal = root.querySelector('.saga-modal');
    if (modal) {
      const btn = [...modal.querySelectorAll('button')].find(b => !b.disabled && /To battle|^(Leave|Continue|Close)$/.test(b.innerText.trim()));
      if (btn) { log.push('modal: ' + modal.innerText.slice(0, 120).replace(/\n/g, ' | ')); btn.click(); }
      continue;
    }
    const ch = [...root.querySelectorAll('.saga-choice')].filter(b => !b.disabled);
    if (ch.length) { const k = choiceFn ? choiceFn(ch) : 0; log.push('choice: ' + ch[Math.min(k, ch.length - 1)].innerText.split('\n')[0]); ch[Math.min(k, ch.length - 1)].click(); continue; }
    const cont = [...root.querySelectorAll('.saga-continue')].filter(b => !b.disabled);
    if (cont.length) { cont[0].click(); continue; }
    const st = sagaFlow.state;
    if (st && st.phase === 'map' && root.querySelector('.saga-map3d')) {
      // Mostly heads for the chapel, sometimes wanders.
      const links = st.pos ? st.map.nodes[st.pos].links : [st.map.startId];
      const route = st.pos && sagaFlow._preview(st.map.goalId);
      const id = route && Math.random() < 0.7 ? route.path[1] : links[Math.floor(Math.random() * links.length)];
      log.push(`travel -> ${id} (day ${st.day}, gap ${st.gap})`);
      sagaFlow._travel(id);
      continue;
    }
    const bt = [...root.querySelectorAll('button')].find(b => /^Begin$/.test(b.innerText.trim()));
    if (bt) { bt.click(); continue; }
    log.push('END: ' + root.innerText.slice(0, 200).replace(/\n/g, ' | '));
    return 'end';
  }
  return 'steps';
}
