// ===== SagaView.js =====
// DOM of the Saga: map, dialogue scenes, modal panels. No game rules here;
// SagaFlow decides what happens and calls these with plain data.
import { injectSagaStyles } from './SagaStyles.js';
import { portraitSvg } from './SagaPortrait.js';
import { speakerOf } from './chapters/Characters.js';
import { SagaMap3D } from './SagaMap3D.js';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// Escapes text and turns *word* into <em>.
function richHtml(text) {
  const esc = String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc.replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

const NODE_STYLE = {
  story:     { color: '#c9a54a', glyph: '⚑', label: 'Story' },
  battle:    { color: '#a04030', glyph: '⚔', label: 'Battle' },
  elite:     { color: '#8a2a7a', glyph: '☠', label: 'Elite battle' },
  boss:      { color: '#c0392b', glyph: '♛', label: 'Chokepoint' },
  camp:      { color: '#3a7a4a', glyph: '⌂', label: 'Camp' },
  market:    { color: '#a8883a', glyph: '⚖', label: 'Market' },
  shrine:    { color: '#4a6aa8', glyph: '✦', label: 'Shrine' },
  event:     { color: '#6a6a7e', glyph: '?', label: 'Event' },
  companion: { color: '#3a8a8a', glyph: '☺', label: 'Stranger' }
};

export class SagaView {
  constructor() {
    injectSagaStyles();
    this.root = el('div', 'saga-root');
    document.body.appendChild(this.root);
    this.toastBox = null;
    this._keyHandler = null;
    this.selected = null;
    this.map3d = null;
  }

  show() { this.root.classList.add('on'); }
  hide() { this.root.classList.remove('on'); this._setKey(null); }
  clear() { this.root.innerHTML = ''; this.toastBox = null; this._setKey(null); }

  _setKey(fn) {
    if (this._keyHandler) document.removeEventListener('keydown', this._keyHandler, true);
    this._keyHandler = fn;
    if (fn) document.addEventListener('keydown', fn, true);
  }

  // ----------------------------------------------------------- toasts
  toast(t) {
    if (!this.toastBox || !this.toastBox.isConnected) {
      this.toastBox = el('div', 'saga-toasts');
      this.root.appendChild(this.toastBox);
    }
    const d = el('div', `saga-toast ${t.kind || ''}`, t.text);
    this.toastBox.appendChild(d);
    setTimeout(() => d.remove(), 4200);
  }
  toasts(list) { (list || []).forEach((t, i) => setTimeout(() => this.toast(t), i * 260)); }

  // ----------------------------------------------------------- title screen
  titleScreen({ chapterLabel, title, blurb, buttons }) {
    this.clear();
    const box = el('div', 'saga-title-screen');
    if (chapterLabel) box.appendChild(el('div', 'chap', chapterLabel));
    box.appendChild(el('h1', '', title));
    if (blurb) {
      const b = el('div', 'blurb');
      b.innerHTML = Array.isArray(blurb) ? blurb.map(richHtml).join('<br><br>') : richHtml(blurb);
      box.appendChild(b);
    }
    const row = el('div');
    row.style.cssText = 'display:flex;gap:12px;flex-wrap:wrap;justify-content:center;margin-top:10px';
    for (const bt of buttons || []) {
      const b = el('button', `saga-btn big ${bt.cls || ''}`, bt.label);
      b.onclick = bt.onClick;
      row.appendChild(b);
    }
    box.appendChild(row);
    this.root.appendChild(box);
    this.show();
  }

  // ----------------------------------------------------------- top bar
  _topbar(state, chapter, hud) {
    const top = el('div', 'saga-top');
    top.appendChild(el('div', 'saga-chapter', `${chapter.subtitle || ''}: ${chapter.title}`));
    const day = el('div', 'saga-stat');
    day.innerHTML = `Day <b>${state.day}</b>`;
    top.appendChild(day);
    const gold = el('div', 'saga-stat');
    gold.innerHTML = `Gold <b>${state.gold}</b>`;
    top.appendChild(gold);
    const food = el('div', `saga-stat${state.food <= 2 ? ' tide-near' : ''}`);
    food.title = 'Days of food. Every day on the road costs 1. At 0 the tribe starts dying.';
    food.innerHTML = `Food <b>${state.food}</b>`;
    top.appendChild(food);
    const folk = el('div', 'saga-stat');
    folk.title = 'Those who cannot fight and walk behind the warband. They are what you are saving, and your only replacements.';
    folk.innerHTML = `Tribe <b>${state.folk}</b>`;
    top.appendChild(folk);
    const gap = Math.max(0, Math.floor(state.gap));
    const tide = el('div', `saga-stat ${gap <= 2 ? 'tide-near' : 'tide-far'}`);
    tide.title = 'Days of road between you and the vanguard of the Pale Tide. Lingering shrinks it. At 0 the Tide catches you.';
    tide.innerHTML = `Pale Tide <b>${gap}</b> day${gap === 1 ? '' : 's'} behind${state.tideLevel ? ` · caught you ${state.tideLevel}×` : ''}`;
    top.appendChild(tide);
    const c = state.counters || {};
    const vir = el('div', 'saga-stat');
    vir.title = 'The stolen name-rolls you have taken back.';
    vir.innerHTML = `Cords <b>${c.cords || 0}</b>/9`;
    top.appendChild(vir);
    top.appendChild(el('div', 'saga-spacer'));
    if (hud) {
      const mk = (label, fn, cls) => { const b = el('button', `saga-btn ${cls || ''}`, label); b.onclick = fn; top.appendChild(b); return b; };
      if (hud.onWarband) mk('Warband', hud.onWarband);
      if (hud.onSecondArmy) mk(`Second Army (${hud.secondArmy})`, hud.onSecondArmy);
      if (hud.onJournal) mk('Journal', hud.onJournal);
      if (hud.onMenu) mk('Save & Exit', hud.onMenu, 'ghost');
    }
    return top;
  }

  // ----------------------------------------------------------- map
  // opts: { state, chapter, hud, canGo(id), onTravel(id), view(node), preview(id), tideX }
  // view(node) -> { known: 'full'|'type'|'none', title }
  // preview(id) -> { path, days, steps:[{label,days,gold,swim}], gapAfter }
  mapScreen(opts) {
    const { state, chapter, hud } = opts;
    this.clear();
    this.root.appendChild(this._topbar(state, chapter, hud));
    const body = el('div', 'saga-body');
    const side = el('div', 'saga-side');
    if (!this.map3d) this.map3d = new SagaMap3D();
    body.appendChild(this.map3d.host);
    body.appendChild(side);
    this.root.appendChild(body);
    this.show();
    this._drawMap(opts, side);
  }

  _drawMap(opts, side) {
    const { state } = opts;
    const map = state.map;
    const sel = this.selected && map.nodes[this.selected] && this.selected !== state.pos ? this.selected : null;
    const preview = sel ? opts.preview(sel) : null;
    const nodes = Object.values(map.nodes).map(n => {
      const v = opts.view(n);
      const style = NODE_STYLE[n.type] || NODE_STYLE.event;
      const here = state.pos === n.id;
      const next = opts.canGo(n.id);
      let glyph = v.known === 'none' ? '·' : style.glyph;
      if (n.visited && !here) glyph = '✓';
      if (n.x < opts.tideX && !here) glyph = '☠';
      return {
        id: n.id,
        glyph,
        color: n.visited && !here ? '#5a5040' : v.known === 'none' ? '#6a6458' : style.color,
        label: v.known === 'full' ? v.title : next || n.id === sel ? (n.place || v.title) : '',
        sub: v.known === 'type' && (next || n.id === sel) ? style.label : '',
        state: here ? 'here' : next ? 'next' : v.known === 'none' ? 'dim' : 'seen'
      };
    });
    const gap = Math.max(0, Math.floor(state.gap));
    this.map3d.update({
      map,
      region: opts.chapter.region,
      nodes,
      posId: state.pos,
      route: preview ? preview.path : null,
      tideX: opts.tideX,
      tideLabel: `The Pale Tide · ${gap} day${gap === 1 ? '' : 's'}`,
      onPick: (id) => { this.selected = id; this._drawMap(opts, side); }
    });
    this._fillSide(side, opts, sel, preview);
  }

  _fillSide(side, opts, sel, preview) {
    const { state } = opts;
    side.innerHTML = '';
    if (sel) {
      const n = state.map.nodes[sel];
      const style = NODE_STYLE[n.type] || NODE_STYLE.event;
      const v = opts.view(n);
      const sc = opts.chapter.scripts[n.script];
      side.appendChild(el('h3', '', opts.canGo(sel) ? 'Next stop' : 'Route'));
      const card = el('div', 'saga-quest');
      const head = v.known === 'full' ? v.title : (n.place || v.title);
      const info = n.visited ? 'You have been here.'
        : v.known === 'full' && sc ? sc.blurb || ''
        : v.known === 'type' ? `${style.label}. A scout would learn more.`
        : 'Unexplored. Nobody knows what waits there.';
      card.innerHTML = `<b>${richHtml(head)}</b><br>${richHtml(info)}`;
      if (sc && sc.two && v.known === 'full' && !n.visited) {
        const t = el('div', 'dl', 'Two fronts: the warband must be split.');
        t.style.color = '#8ac8f0';
        card.appendChild(t);
      }
      side.appendChild(card);
      if (preview) {
        const r = el('div', 'saga-hint');
        const legs = preview.steps.map(s => `${s.label} (${s.days}d${s.gold ? `, ${s.gold} gold` : ''}${s.swim ? ', swim' : ''})`);
        const after = preview.gapAfter <= 0 ? 'it catches you' : `${Math.floor(preview.gapAfter)} days behind`;
        r.innerHTML = `Quickest way: <b>${preview.days} day${preview.days === 1 ? '' : 's'}</b>: ${legs.join(' → ')}.<br>` +
          `Food: <b style="color:${preview.days > state.food ? '#f08a8a' : '#e0d0f0'}">${preview.days} of your ${state.food}</b><br>` +
          `Tide on arrival: <b style="color:${preview.gapAfter <= 1 ? '#f08a8a' : '#e0d0f0'}">${after}</b>`;
        side.appendChild(r);
      }
      const first = preview && preview.path.length > 1 ? preview.path[1] : sel;
      if (opts.canGo(first)) {
        const direct = first === sel;
        const step = preview ? preview.steps[0] : null;
        const label = !state.pos ? 'Begin here'
          : direct ? `Travel here (${step.days} day${step.days === 1 ? '' : 's'})`
          : `Set out (first: ${state.map.nodes[first].place || state.map.nodes[first].title})`;
        const b = el('button', 'saga-btn big', label);
        b.style.width = '100%';
        b.onclick = () => { this.selected = direct ? null : sel; opts.onTravel(first); };
        side.appendChild(b);
      }
    } else {
      side.appendChild(el('h3', '', state.pos ? 'The road' : 'Where to?'));
      side.appendChild(el('div', 'saga-hint',
        state.pos ? 'Click any place to see the way there. Roads take 1 day, wild country 2, ferries cost gold. Every day eats 1 food and the Tide walks east behind you: detours let it closer.'
          : 'Start at Slagmire. The salt lies past the Drowned Chapel, far to the east. The way there is yours to choose.'));
    }

    side.appendChild(el('h3', '', 'Quests'));
    const quests = state.quests.filter(q => q.status === 'active' || q.shown !== false).slice(-6);
    if (!quests.length) side.appendChild(el('div', 'saga-hint', 'None yet.'));
    for (const q of quests) {
      const c = el('div', `saga-quest ${q.status}`);
      let dl = '';
      if (q.status === 'active' && q.deadlineDay != null) {
        const left = q.deadlineDay - state.day;
        dl = `<div class="dl">Deadline: day ${q.deadlineDay} (${left >= 0 ? left + ' day' + (left === 1 ? '' : 's') + ' left' : 'passed'})</div>`;
        if (left <= 2) c.classList.add('late');
      } else if (q.status !== 'active') {
        dl = `<div class="dl">${q.status === 'done' ? 'Done' : 'Failed'}</div>`;
      }
      c.innerHTML = `<b>${richHtml(q.title)}</b><br>${richHtml(q.text || '')}${dl}`;
      side.appendChild(c);
    }

    side.appendChild(el('h3', '', 'Legend'));
    const lg = el('div', 'saga-legend');
    for (const k of ['battle', 'elite', 'camp', 'market', 'shrine', 'event', 'companion', 'boss']) {
      const st = NODE_STYLE[k];
      const sp = el('span');
      sp.innerHTML = `<span style="color:${st.color}">${st.glyph}</span> ${st.label}`;
      lg.appendChild(sp);
    }
    side.appendChild(lg);
    side.appendChild(el('div', 'saga-hint', 'Drag to look around, wheel to zoom. Solid lines are roads, dashed are wild country, blue are ferries.'));
  }

  // ----------------------------------------------------------- scenes (dialogue)
  // beginScene creates the card; playBeat appends lines and then choices.
  beginScene({ state, chapter, hud, title, kind }) {
    this.clear();
    this.root.appendChild(this._topbar(state, chapter, hud));
    const sc = el('div', 'saga-scene');
    const card = el('div', 'saga-card');
    const head = el('div', 'saga-card-head');
    head.appendChild(el('div', 'saga-card-title', title));
    head.appendChild(el('div', 'saga-card-kind', (NODE_STYLE[kind] || {}).label || ''));
    card.appendChild(head);
    this._log = el('div', 'saga-log');
    this._foot = el('div', 'saga-foot');
    card.appendChild(this._log);
    card.appendChild(this._foot);
    sc.appendChild(card);
    this.root.appendChild(sc);
    this.show();
  }

  // lines: [{ speaker, text }]; choices: [{ label, hint, disabled, onPick }];
  // afterLines: called when there are no choices (adds a Continue button).
  playBeat({ lines, choices, continueLabel, onContinue }) {
    let i = 0;
    const log = this._log;
    const foot = this._foot;
    foot.innerHTML = '';
    const showNext = () => {
      log.querySelectorAll('.saga-line.fresh').forEach(x => x.classList.remove('fresh'));
      const l = lines[i++];
      const sp = speakerOf(l.speaker);
      const row = el('div', `saga-line fresh${sp.narration ? ' narr' : ''}`);
      const por = el('div', 'saga-portrait');
      por.innerHTML = portraitSvg(sp.look, sp.color);
      const col = el('div');
      if (sp.name) {
        const who = el('div', 'saga-who', sp.name);
        who.style.color = sp.color;
        col.appendChild(who);
      }
      const tx = el('div', 'saga-text');
      tx.innerHTML = richHtml(l.text);
      col.appendChild(tx);
      row.appendChild(por);
      row.appendChild(col);
      log.appendChild(row);
      renderFoot();
      // After the foot has grown: choices shrink the log and would hide this line.
      log.scrollTop = log.scrollHeight;
    };
    const renderFoot = () => {
      foot.innerHTML = '';
      this._setKey(null);
      if (i < lines.length) {
        const b = el('button', 'saga-btn saga-continue', 'Continue ▸');
        b.onclick = showNext;
        foot.appendChild(b);
        this._setKey((e) => {
          if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); showNext(); }
        });
        return;
      }
      if (choices && choices.length) {
        choices.forEach((c, idx) => {
          const b = el('button', 'saga-choice');
          b.disabled = !!c.disabled;
          const lab = el('div', '', `${idx + 1}. ${c.label}`);
          b.appendChild(lab);
          if (c.hint) b.appendChild(el('div', 'hint', c.hint));
          b.onclick = () => { this._setKey(null); c.onPick(); };
          foot.appendChild(b);
        });
        this._setKey((e) => {
          const n = parseInt(e.key, 10);
          if (n >= 1 && n <= choices.length && !choices[n - 1].disabled) {
            e.preventDefault(); e.stopPropagation(); this._setKey(null); choices[n - 1].onPick();
          }
        });
      } else {
        const b = el('button', 'saga-btn big saga-continue', continueLabel || 'Continue ▸');
        b.onclick = () => { this._setKey(null); onContinue(); };
        foot.appendChild(b);
        this._setKey((e) => {
          if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); this._setKey(null); onContinue(); }
        });
      }
    };
    if (lines.length) showNext(); else renderFoot();
  }

  // ----------------------------------------------------------- modal helper
  modal(buildFn) {
    const m = el('div', 'saga-modal');
    const p = el('div', 'saga-panel');
    m.appendChild(p);
    const handle = { root: m, panel: p, close: () => m.remove() };
    buildFn(p, handle);
    this.root.appendChild(m);
    return handle;
  }

  // ----------------------------------------------------------- warband
  // data: { entries, orders, onOrder(id, order), onChampion, onClose, awayLabel }
  warband(data) {
    return this.modal((p, h) => {
      p.appendChild(el('h2', '', 'The Warband'));
      const second = data.entries.filter(e => e.second).length;
      p.appendChild(el('div', 'sub',
        `Warband ${data.entries.length - second}/${data.cap}${second ? ` · Second Army ${second}` : ''}. The Second Army never fights beside the Warlord: it holds a second front, or raids once a day.`));
      p.appendChild(el('div', 'sub',
        'A unit on a detachment order does not fight in battles. Scouts show more of the map. Foragers bring 1 food a day, at some risk. A rearguard slows the Tide and loses soldiers doing it. Dismissed goblins walk with the tribe again.'));
      const grid = el('div', 'saga-units');
      for (const e of data.entries) {
        const t = el('div', 'saga-unit');
        const nm = el('div', 'nm');
        nm.innerHTML = `${richHtml(e.label)} <span class="lv">${e.level > 1 ? 'Lv ' + e.level : ''}</span>`;
        t.appendChild(nm);
        const bar = el('div', `saga-bar${e.alive / Math.max(1, e.max) < 0.4 ? ' low' : ''}`);
        const i = el('i');
        i.style.width = `${Math.round(100 * e.alive / Math.max(1, e.max))}%`;
        bar.appendChild(i);
        t.appendChild(bar);
        t.appendChild(el('div', '', `${e.alive} / ${e.max} soldiers`));
        if (e.champion) {
          t.appendChild(el('span', 'saga-tag', 'The Warlord: always in the line'));
          const b = el('button', 'saga-btn', e.points > 0 ? `Skills (${e.points} point${e.points > 1 ? 's' : ''})` : 'Skills');
          b.onclick = () => data.onChampion();
          t.appendChild(b);
        } else {
          const sel = el('select');
          for (const [v, l] of [['', 'With the column'], ['scout', 'Scout ahead'], ['forage', 'Forage'], ['rearguard', 'Rearguard']]) {
            const o = el('option', '', l);
            o.value = v;
            if ((data.orders[e.id] || '') === v) o.selected = true;
            sel.appendChild(o);
          }
          sel.onchange = () => data.onOrder(e.id, sel.value);
          t.appendChild(sel);
          if (e.second) t.appendChild(el('span', 'saga-tag', 'Second Army'));
          const mv = el('button', 'saga-btn ghost', e.second ? 'To the warband' : 'To the Second Army');
          mv.disabled = e.second && data.open <= 0;
          mv.onclick = () => data.onMove(e.id, !e.second);
          t.appendChild(mv);
          // Two clicks, so a unit is not lost to a slip of the mouse.
          const dis = el('button', 'saga-btn ghost', 'Dismiss');
          let armed = false;
          dis.onclick = () => {
            if (!armed) { armed = true; dis.textContent = 'Click again to dismiss'; return; }
            data.onDismiss(e.id);
          };
          t.appendChild(dis);
        }
        grid.appendChild(t);
      }
      p.appendChild(grid);
      const row = el('div', 'row');
      const c = el('button', 'saga-btn big', 'Close');
      c.onclick = () => { h.close(); data.onClose && data.onClose(); };
      row.appendChild(c);
      p.appendChild(row);
    });
  }

  journal({ entries, onClose }) {
    return this.modal((p, h) => {
      p.appendChild(el('h2', '', 'Journal'));
      const box = el('div', 'saga-journal');
      if (!entries.length) box.appendChild(el('p', '', 'Nothing yet.'));
      for (const t of entries.slice().reverse()) {
        const d = el('p');
        d.innerHTML = richHtml(t);
        box.appendChild(d);
      }
      p.appendChild(box);
      const row = el('div', 'row');
      const c = el('button', 'saga-btn big', 'Close');
      c.onclick = () => { h.close(); onClose && onClose(); };
      row.appendChild(c);
      p.appendChild(row);
    });
  }

  // ----------------------------------------------------------- second army
  // d: { units:[label], used, missions:[{label, hint, onGo}] }
  sortie(d) {
    return this.modal((p, h) => {
      p.appendChild(el('h2', '', 'The Second Army'));
      p.appendChild(el('div', 'sub', d.units.length
        ? `Ready: ${d.units.join(', ')}. One raid a day; it costs no time. They fight on their own.`
        : 'No unit of the Second Army is free to go.'));
      if (d.used) p.appendChild(el('div', 'saga-enemy', 'They have already been out today.'));
      for (const m of d.missions) {
        const b = el('button', 'saga-btn', m.label);
        b.disabled = d.used || !d.units.length;
        b.onclick = () => m.onGo();
        p.appendChild(b);
        p.appendChild(el('div', 'sub', m.hint));
      }
      const row = el('div', 'row');
      const c = el('button', 'saga-btn big', 'Close');
      c.onclick = () => h.close();
      row.appendChild(c);
      p.appendChild(row);
    });
  }

  // ----------------------------------------------------------- muster
  // d: { title, sub, enemyLines, mainCap, sideCap, mainLabel, sideLabel, entries, main:Set, side:Set, onConfirm(mainIds, sideIds) }
  muster(d) {
    const main = new Set(d.main);
    const side = new Set(d.side || []);
    return this.modal((p) => {
      const draw = () => {
        p.innerHTML = '';
        p.appendChild(el('h2', '', d.title));
        const sub = el('div', 'sub');
        sub.innerHTML = richHtml(d.sub || '');
        p.appendChild(sub);
        if (d.enemyLines && d.enemyLines.length) {
          const en = el('div', 'saga-enemy');
          en.innerHTML = d.enemyLines.map(richHtml).join('<br>');
          p.appendChild(en);
        }
        const counts = el('div', 'sub');
        counts.innerHTML = `<b>${richHtml(d.mainLabel || 'Main Column')}</b> ${main.size}/${d.mainCap}` +
          (d.sideCap ? ` &nbsp;·&nbsp; <b>${richHtml(d.sideLabel || 'Second Column')}</b> ${side.size}/${d.sideCap}` : '');
        p.appendChild(counts);
        const grid = el('div', 'saga-units');
        for (const e of d.entries) {
          const inMain = main.has(e.id);
          const inSide = side.has(e.id);
          const t = el('div', `saga-unit${inMain ? ' sel' : ''}${inSide ? ' sel2' : ''}`);
          const nm = el('div', 'nm');
          nm.innerHTML = `${richHtml(e.label)} <span class="lv">${e.level > 1 ? 'Lv ' + e.level : ''}</span>`;
          t.appendChild(nm);
          const bar = el('div', `saga-bar${e.alive / Math.max(1, e.max) < 0.4 ? ' low' : ''}`);
          const i = el('i');
          i.style.width = `${Math.round(100 * e.alive / Math.max(1, e.max))}%`;
          bar.appendChild(i);
          t.appendChild(bar);
          t.appendChild(el('div', '', `${e.alive} / ${e.max} soldiers`));
          const btns = el('div', 'btns');
          if (e.away) {
            btns.appendChild(el('span', 'saga-tag', e.away));
          } else if (e.champion) {
            btns.appendChild(el('span', 'saga-tag', 'The Warlord leads the Main Column'));
          } else {
            if (e.second) {
              btns.appendChild(el('span', 'saga-tag', d.sideCap ? 'Second Army' : 'Second Army: not in this fight'));
            } else {
              const bm = el('button', 'saga-btn', inMain ? 'In Main ✓' : 'Main');
              bm.disabled = !inMain && main.size >= d.mainCap;
              bm.onclick = () => { if (inMain) main.delete(e.id); else { side.delete(e.id); main.add(e.id); } draw(); };
              btns.appendChild(bm);
            }
            if (d.sideCap) {
              const bs = el('button', 'saga-btn', inSide ? 'In Second ✓' : 'Second');
              bs.disabled = !inSide && side.size >= d.sideCap;
              bs.onclick = () => { if (inSide) side.delete(e.id); else { main.delete(e.id); side.add(e.id); } draw(); };
              btns.appendChild(bs);
            }
          }
          t.appendChild(btns);
          grid.appendChild(t);
        }
        p.appendChild(grid);
        const row = el('div', 'row');
        const warn = el('div', 'sub');
        warn.style.cssText = 'margin:0;flex:1;text-align:left';
        if (d.sideCap && side.size === 0) warn.textContent = 'Nobody in the Second Column: that front will fall unopposed.';
        row.appendChild(warn);
        const go = el('button', 'saga-btn big', 'To battle');
        go.onclick = () => d.onConfirm([...main], [...side]);
        row.appendChild(go);
        p.appendChild(row);
      };
      draw();
    });
  }

  // ----------------------------------------------------------- progress / result
  progress({ title, sub }) {
    let bar;
    const h = this.modal((p) => {
      p.appendChild(el('h2', '', title));
      const s = el('div', 'sub', sub || '');
      p.appendChild(s);
      const pr = el('div', 'saga-progress');
      bar = el('i');
      pr.appendChild(bar);
      p.appendChild(pr);
    });
    h.set = (f) => { bar.style.width = `${Math.round(Math.min(1, Math.max(0, f)) * 100)}%`; };
    return h;
  }

  // d: { win, title, sub, lines:[string], lost:[string], onContinue, continueLabel }
  result(d) {
    return this.modal((p, h) => {
      const big = el('div', `saga-result-big ${d.win ? 'win' : 'loss'}`, d.title);
      p.appendChild(big);
      if (d.sub) {
        const s = el('div', 'sub');
        s.innerHTML = richHtml(d.sub);
        p.appendChild(s);
      }
      for (const group of [d.lines, d.lost]) {
        if (!group || !group.length) continue;
        const box = el('div', 'saga-lostlist');
        box.innerHTML = group.map(richHtml).join('<br>');
        p.appendChild(box);
      }
      const row = el('div', 'row');
      const b = el('button', 'saga-btn big', d.continueLabel || 'Continue');
      b.onclick = () => { h.close(); d.onContinue(); };
      row.appendChild(b);
      p.appendChild(row);
    });
  }

  // ----------------------------------------------------------- shop
  // d: { title, sub, gold, offers:[{label, desc, price, canBuy, onBuy}], heal:{price, canBuy, onHeal, label}|null, onLeave }
  shop(d) {
    return this.modal((p, h) => {
      p.appendChild(el('h2', '', d.title));
      const sub = el('div', 'sub');
      sub.innerHTML = `${richHtml(d.sub || '')} <b style="color:#f4d268">Gold: ${d.gold}</b>`;
      p.appendChild(sub);
      const grid = el('div', 'saga-shop-grid');
      for (const o of d.offers) {
        const c = el('div', 'saga-offer');
        const nm = el('div', 'nm');
        nm.innerHTML = `<b style="color:#f2dca0">${richHtml(o.label)}</b>`;
        c.appendChild(nm);
        c.appendChild(el('div', '', o.desc || ''));
        c.appendChild(el('div', 'price', `${o.price} gold`));
        const b = el('button', 'saga-btn', o.soldOut ? 'Sold' : 'Hire');
        b.disabled = !o.canBuy;
        b.onclick = () => { h.close(); o.onBuy(); };
        c.appendChild(b);
        grid.appendChild(c);
      }
      if (d.heal) {
        const c = el('div', 'saga-offer');
        c.appendChild(el('div', '', d.heal.label || 'Field surgeon'));
        c.appendChild(el('div', '', d.heal.desc || 'Patches up the wounded of every unit.'));
        c.appendChild(el('div', 'price', `${d.heal.price} gold`));
        const b = el('button', 'saga-btn', 'Pay');
        b.disabled = !d.heal.canBuy;
        b.onclick = () => { h.close(); d.heal.onHeal(); };
        c.appendChild(b);
        grid.appendChild(c);
      }
      if (d.food) {
        const c = el('div', 'saga-offer');
        c.appendChild(el('div', '', 'Food'));
        c.appendChild(el('div', '', `${d.food.days} days. You have ${d.food.have}.`));
        c.appendChild(el('div', 'price', `${d.food.price} gold`));
        const b = el('button', 'saga-btn', 'Buy');
        b.disabled = !d.food.canBuy;
        b.onclick = () => { h.close(); d.food.onBuy(); };
        c.appendChild(b);
        grid.appendChild(c);
      }
      p.appendChild(grid);
      const row = el('div', 'row');
      if (d.onWarband) {
        const w = el('button', 'saga-btn ghost', 'Warband');
        w.onclick = () => { h.close(); d.onWarband(); };
        row.appendChild(w);
      }
      const b = el('button', 'saga-btn big', 'Leave');
      b.onclick = () => { h.close(); d.onLeave(); };
      row.appendChild(b);
      p.appendChild(row);
    });
  }
}
