// ===== SagaFlow.js =====
// Controller of the experimental Saga: menu entry, map, node scripts, battles,
// the Pale Tide, detachments, shops, chapter end. Drives SagaView and keeps the
// save current. Battles themselves run in main.js (onStartBattle).
import { SagaState } from './SagaState.js';
import { SagaConfig } from './SagaConfig.js';
import { SagaView } from './SagaView.js';
import { generateMap, edgeBetween, stepCost, shortestRoute, gapAfterStep } from './SagaMapGen.js';
import { makeRng } from './SagaRng.js';
import { getChapter } from './chapters/index.js';
import { condMet, getBeat, fmt, applyEffects, expireQuests } from './SagaScript.js';
import {
  unitLabel, totalSoldiers, missingTotal, healAll, addRecruit, entrySize, MAX_WARBAND_UNITS,
  inSecondArmy
} from './SagaUnits.js';
import {
  enemyEntries, tidePickets, tideBattleSpec, runSideColumn, applyBattleToSaga
} from './SagaBattle.js';
import { UnitTypes } from '../config/UnitTypes.js';
import { isUndeadType } from '../config/RaceConfig.js';

const isDeadSpec = e => isUndeadType(UnitTypes[e.typeId]);
import { computeUnitPrice } from '../campaign/UnitPreview.js';
import { CampaignRoster } from '../campaign/CampaignRoster.js';
import { CampaignArmy } from '../campaign/CampaignArmy.js';
import { ChampionPanelView } from '../ui/ChampionPanelView.js';
import { ChampionConfig } from '../campaign/ChampionConfig.js';

// A choice you cannot afford is shown greyed out rather than hidden.
function priceCond(cond) {
  return !!cond && typeof cond === 'object' && !Array.isArray(cond) && (cond.gold != null || cond.food != null);
}

export class SagaFlow {
  constructor({ mainMenu, menuElement, onStartBattle }) {
    this.mainMenu = mainMenu;
    this.menuElement = menuElement;
    this.onStartBattle = onStartBattle;
    this.view = new SagaView();
    this.championPanel = null;
    this.state = null;
    this.rng = makeRng((Math.random() * 0xffffffff) >>> 0);
  }

  get chapter() { return getChapter(this.state.chapter); }

  // ------------------------------------------------------------------ entry
  enter() {
    this._hideMenu();
    if (SagaState.has()) {
      const saved = SagaState.load();
      if (saved && saved.phase !== 'over') {
        this.view.titleScreen({
          chapterLabel: 'Experimental',
          title: 'The Unburied',
          blurb: 'A saga of the Goblin Warlord and the Pale Tide.',
          buttons: [
            { label: 'Continue', onClick: () => this.resume(saved) },
            { label: 'New saga', cls: 'ghost', onClick: () => this._confirmNew() },
            { label: 'Back', cls: 'ghost', onClick: () => this._toMenu() }
          ]
        });
        return;
      }
    }
    this.startNew();
  }

  _confirmNew() {
    this.view.titleScreen({
      chapterLabel: 'Experimental',
      title: 'Start over?',
      blurb: 'Your saved saga will be erased.',
      buttons: [
        { label: 'Erase and begin', cls: 'danger', onClick: () => { SagaState.clear(); this.startNew(); } },
        { label: 'Keep it', cls: 'ghost', onClick: () => this.enter() }
      ]
    });
  }

  _toMenu() {
    this.view.hide();
    this.mainMenu.show();
  }

  startNew() {
    this.state = SagaState.create();
    this.state.phase = 'intro';
    this._save();
    this._intro();
  }

  _save() { if (this.state) SagaState.save(this.state); }

  // Picks the screen the saved phase belongs to.
  resume(state) {
    this.state = state;
    this._hideMenu();
    switch (state.phase) {
      case 'intro': return this._intro();
      case 'map': return this._showMap();
      case 'node': return this._enterNode(state.current && state.current.beatId);
      case 'battle': return this._resumeBattle();
      case 'result': return this._showResult();
      case 'chapter-end': return this._chapterEndScreen();
      case 'over': return this._overScreen();
      default: return this._showMap();
    }
  }

  // ------------------------------------------------------------------ intro / chapter
  _intro() {
    const ch = this.chapter;
    this.view.titleScreen({
      chapterLabel: ch.subtitle,
      title: ch.title,
      blurb: (ch.intro || []).map(l => l[1]),
      buttons: [{ label: 'Begin', onClick: () => this._begin() }]
    });
  }

  _begin() {
    const s = this.state;
    const ch = this.chapter;
    if (ch.stub) return this._chapterEndScreen();
    s.map = generateMap(ch, (s.seed + s.chapter * 7919) >>> 0);
    s.gap = ch.startGap;
    s.pos = null;
    this.view.selected = s.map.startId;
    s.phase = 'map';
    s.day = s.day || 0;
    SagaState.addJournal(s, `${ch.title} begins.`);
    this._save();
    this._showMap();
  }

  // ------------------------------------------------------------------ map
  _hud(withExit) {
    const second = this.state.roster.filter(inSecondArmy).length;
    return {
      secondArmy: second,
      onSecondArmy: withExit && second ? () => this._openSortie() : null,
      onWarband: () => this._openWarband(),
      onJournal: () => this.view.journal({ entries: this.state.journal }),
      onMenu: withExit ? () => this._saveExit() : null
    };
  }

  _scouting() {
    const s = this.state;
    if (s.flags.companion_pip) return true;
    return s.roster.some(e => s.orders[e.id] === 'scout' && e.aliveCount > 0);
  }

  // What the warband knows about a site: all of places it has stood and of
  // landmarks, the kind of the neighbouring ones; scouts see one step further.
  _siteView(n) {
    const s = this.state;
    if (n.visited || n.landmark) return { known: 'full', title: n.title };
    const nodes = s.map.nodes;
    const touched = id => id === s.pos || nodes[id].visited;
    const near = n.links.some(touched);
    if (this._scouting()) {
      if (near) return { known: 'full', title: n.title };
      if (n.links.some(id => nodes[id].links.some(touched))) return { known: 'type', title: n.place };
    }
    return { known: near ? 'type' : 'none', title: n.place };
  }

  _canGo(id) {
    const s = this.state;
    return s.pos ? s.map.nodes[s.pos].links.includes(id) : id === s.map.startId;
  }

  // The quickest way from where the warband stands, and what it would cost.
  _preview(id) {
    const s = this.state;
    const region = this.chapter.region;
    if (!s.pos) return null;
    const guide = !!s.flags.companion_odo;
    const route = shortestRoute(s.map, region, s.pos, id, guide);
    if (!route) return null;
    let gold = s.gold, gap = s.gap, days = 0;
    const steps = [];
    for (let i = 1; i < route.path.length; i++) {
      const a = s.map.nodes[route.path[i - 1]], b = s.map.nodes[route.path[i]];
      const step = stepCost(region, edgeBetween(s.map, a.id, b.id).kind, gold, guide);
      gold -= step.gold;
      days += step.days;
      gap = gapAfterStep(region, gap, a, b, step.days);
      steps.push(step);
    }
    return { path: route.path, steps, days, gapAfter: gap };
  }

  _showMap() {
    const s = this.state;
    const ch = this.chapter;
    s.phase = 'map';
    const here = s.map.nodes[s.pos || s.map.startId];
    this.view.mapScreen({
      state: s,
      chapter: ch,
      hud: this._hud(true),
      canGo: (id) => this._canGo(id),
      onTravel: (id) => this._travel(id),
      view: (n) => this._siteView(n),
      preview: (id) => this._preview(id),
      tideX: here.x - Math.max(0, s.gap) * ch.region.tideStep
    });
  }

  _saveExit() {
    this._save();
    this._toMenu();
  }

  _travel(nodeId) {
    const s = this.state;
    if (!this._canGo(nodeId)) return;
    const node = s.map.nodes[nodeId];
    const region = this.chapter.region;
    const toasts = [];
    // The first stop of a chapter is where the warband already stands.
    if (s.pos) {
      const from = s.map.nodes[s.pos];
      const step = stepCost(region, edgeBetween(s.map, s.pos, nodeId).kind, s.gold, !!s.flags.companion_odo);
      s.gold -= step.gold;
      if (step.gold) toasts.push({ kind: 'gold', text: `Ferry: -${step.gold} gold` });
      if (step.swim) toasts.push({ kind: 'hurt', text: 'No coin for the ferry. You swim, and lose a day.' });
      s.gap = gapAfterStep(region, s.gap, from, node, step.days);
      s.day += step.days;
      this._dayTick(step.days, toasts);
    }
    s.pos = nodeId;
    // Quests are judged with the warband already standing at the new place.
    s.current = { nodeId, beatId: 'start', shop: null };
    for (const q of expireQuests(s)) toasts.push({ kind: 'hurt', text: `Quest failed: ${q.title}` });
    if (s.folk <= 0) return this._tribeLost();
    const revisit = node.visited;
    node.visited = true;
    if (this.view.selected === nodeId) this.view.selected = null;
    // A place already walked has no scene left: it is only road.
    if (revisit) {
      s.current = null;
      this._endNode();
      this.view.toasts(toasts);
      return;
    }
    s.phase = 'node';
    this._save();
    const script = this.chapter.scripts[node.script];
    if (s.gap <= 0 && !script.tideAware) {
      this._startBattle(this._tideSpec(), { tide: true, after: { kind: 'node-start' } });
      this.view.toasts(toasts);
      return;
    }
    this._enterNode('start');
    this.view.toasts(toasts);
  }

  // What every passing day does: detachments work, the tribe eats.
  _dayTick(days, toasts) {
    const s = this.state;
    const cfg = SagaConfig;
    let hungry = 0;
    let trailing = 0;
    for (let d = 0; d < days; d++) {
      let gapGain = 0;
      let forage = 0;
      for (const e of s.roster) {
        const order = s.orders[e.id];
        if (!order || e.hasChampion || e.aliveCount <= 0) continue;
        if (order === 'forage') {
          forage += cfg.detachments.foragePerUnit;
          if (this.rng.next() < cfg.detachments.forageLossChance) {
            const lost = Math.max(1, Math.round(e.aliveCount * cfg.detachments.forageLossShare));
            e.aliveCount = Math.max(0, e.aliveCount - lost);
            toasts.push({ kind: 'hurt', text: `Foragers of ${unitLabel(e)} lose ${lost} to the marsh` });
          }
        } else if (order === 'rearguard') {
          gapGain += cfg.tide.rearguardGapPerDay;
          const share = cfg.tide.rearguardLossBase + cfg.tide.rearguardLossPerLevel * (s.tideLevel || 0);
          const lost = Math.max(1, Math.round(e.aliveCount * share));
          e.aliveCount = Math.max(0, e.aliveCount - lost);
          toasts.push({ kind: 'hurt', text: `Rearguard (${unitLabel(e)}) loses ${lost}` });
        }
      }
      if (s.flags.companion_skree && (s.day - d) % 2 === 0) forage += 1;
      s.food += forage;
      if (s.food > 0) s.food -= 1;
      else {
        hungry += Math.min(s.folk, cfg.tribe.hungerLoss);
        s.folk = Math.max(0, s.folk - cfg.tribe.hungerLoss);
      }
      if (s.gap <= cfg.tribe.stragglerGap) {
        trailing += Math.min(s.folk, cfg.tribe.stragglerLoss);
        s.folk = Math.max(0, s.folk - cfg.tribe.stragglerLoss);
      }
      if (gapGain) {
        gapGain = Math.min(gapGain, cfg.tide.rearguardMaxGapPerDay);
        SagaState.changeGap(s, gapGain);
        toasts.push({ kind: 'tide', text: `The rearguard buys ${gapGain} day${gapGain === 1 ? '' : 's'}` });
      }
    }
    if (hungry) toasts.push({ kind: 'hurt', text: `No food: the tribe loses ${hungry}` });
    if (trailing) toasts.push({ kind: 'hurt', text: `The Tide takes ${trailing} from the tail of the column` });
    this._pruneDestroyed();
  }

  _pruneDestroyed() {
    const s = this.state;
    const before = s.roster.length;
    s.roster = CampaignRoster.removeDestroyed(s.roster);
    if (s.roster.length !== before) {
      const ids = new Set(s.roster.map(e => e.id));
      for (const id of Object.keys(s.orders)) if (!ids.has(id)) delete s.orders[id];
    }
  }

  // ------------------------------------------------------------------ warband panel
  _openWarband(after) {
    const s = this.state;
    const redraw = () => {
      if (this._warbandModal) this._warbandModal.close();
      this._warbandModal = this.view.warband({
        entries: s.roster.map(e => ({
          id: e.id, label: unitLabel(e), alive: e.aliveCount, max: e.maxCount, level: e.level || 1,
          champion: !!e.hasChampion, points: e.hasChampion && s.champion ? s.champion.unspentPoints : 0,
          second: inSecondArmy(e)
        })),
        cap: MAX_WARBAND_UNITS,
        open: CampaignArmy.openSlots(s.roster, MAX_WARBAND_UNITS),
        onMove: (id, toSecond) => {
          if (CampaignArmy.setFielded(s.roster, id, !toSecond, MAX_WARBAND_UNITS)) this._save();
          redraw();
        },
        orders: s.orders,
        onOrder: (id, order) => {
          if (order) s.orders[id] = order; else delete s.orders[id];
          this._save();
        },
        onDismiss: (id) => {
          const e = s.roster.find(x => x.id === id);
          if (!e || e.hasChampion) return;
          // Goblins go back to walking with the tribe; others go their own way.
          if (/goblin/i.test(e.typeId)) s.folk += e.aliveCount;
          s.roster = s.roster.filter(x => x !== e);
          delete s.orders[id];
          this._save();
          redraw();
        },
        onChampion: () => {
          if (!this.championPanel) this.championPanel = new ChampionPanelView();
          this.championPanel.show(s.champion, () => { this._save(); redraw(); });
        },
        onClose: () => {
          this._warbandModal = null;
          if (after) { this._closeModals(); after(); }
          else if (s.phase === 'map') this._showMap();
        }
      });
    };
    redraw();
  }

  // ------------------------------------------------------------------ the Second Army
  _openSortie() {
    const s = this.state;
    const cfg = SagaConfig.sorties;
    const units = s.roster
      .filter(e => inSecondArmy(e) && !s.orders[e.id] && e.aliveCount > 0)
      .sort((a, b) => b.aliveCount - a.aliveCount)
      .slice(0, cfg.maxUnits);
    this.view.sortie({
      units: units.map(e => `${unitLabel(e)} (${e.aliveCount})`),
      used: s.sortieDay === s.day,
      missions: ['outriders', 'stores'].map(id => ({
        label: cfg[id].label, hint: cfg[id].hint,
        onGo: () => this._runSortie(id, units)
      }))
    });
  }

  async _runSortie(id, front) {
    const s = this.state;
    const mission = SagaConfig.sorties[id];
    this._closeModals();
    const prog = this.view.progress({ title: mission.label, sub: 'The Second Army is out without you.' });
    let sum;
    try {
      sum = await runSideColumn(s, {
        id: 'sortie', title: mission.label, front, enemy: enemyEntries(mission.enemy, 'x'), biome: 'marsh'
      }, { onProgress: (ticks) => prog.set(ticks / SagaConfig.autoBattle.maxTicks) });
    } catch (err) {
      console.error('[saga] sortie failed', err);
      prog.close();
      return this._showMap();
    }
    prog.close();
    s.sortieDay = s.day;
    this._pruneDestroyed();
    const lines = [];
    if (sum.won) {
      if (mission.gap) { SagaState.changeGap(s, mission.gap); lines.push('The Tide is a day further behind.'); }
      if (mission.food) { s.food += mission.food; lines.push(`+${mission.food} days of food.`); }
      if (mission.gold) {
        const g = mission.gold[0] + Math.floor(this.rng.next() * (mission.gold[1] - mission.gold[0] + 1));
        s.gold += g;
        lines.push(`+${g} gold.`);
      }
    }
    this._save();
    this.view.result({
      win: sum.won,
      title: sum.won ? 'They came back with it' : 'They pulled back',
      lines,
      lost: (sum.lost || []).map(l => `${unitLabel(l.entry)}: ${l.gone ? 'destroyed' : '-' + l.lost}`),
      onContinue: () => this._showMap()
    });
  }

  // ------------------------------------------------------------------ node scripts
  _enterNode(beatId) {
    const s = this.state;
    const node = s.map.nodes[s.current.nodeId];
    s.phase = 'node';
    this.view.beginScene({
      state: s, chapter: this.chapter, hud: this._hud(false),
      title: node.title, kind: node.type
    });
    this._runBeat(beatId || 'start');
  }

  _script() {
    const node = this.state.map.nodes[this.state.current.nodeId];
    return this.chapter.scripts[node.script];
  }

  _runBeat(beatId, depth = 0) {
    const s = this.state;
    const script = this._script();
    const got = getBeat(script, s, beatId);
    if (!got || depth > 12) return this._endNode();
    const { id, beat } = got;
    if (beat.branch) {
      for (const br of beat.branch) {
        if (condMet(s, br.cond)) return this._runBeat(br.goto, depth + 1);
      }
      return this._endNode();
    }
    s.current.beatId = id;
    this._save();
    const lines = (beat.lines || [])
      .filter(l => condMet(s, l[2]))
      .map(l => ({ speaker: l[0], text: fmt(s, l[1]) }));
    const choices = (beat.choices || [])
      .filter(c => condMet(s, c.cond) || priceCond(c.cond))
      .map(c => ({
        label: fmt(s, c.label),
        hint: c.hint ? fmt(s, c.hint) : '',
        disabled: !condMet(s, c.cond),
        onPick: () => this._choose(c)
      }));
    this.view.playBeat({
      lines,
      choices,
      onContinue: () => {
        if (beat.auto) this._handleOut(this._applyFx(beat.auto));
        else this._endNode();
      }
    });
  }

  _choose(choice) {
    this._handleOut(this._applyFx(choice.do));
  }

  _applyFx(effects) {
    const s = this.state;
    const dayBefore = s.day;
    const out = applyEffects(s, effects, () => this.rng.next());
    const dd = s.day - dayBefore;
    if (dd > 0) {
      this._dayTick(dd, out.toasts);
      for (const q of expireQuests(s)) out.toasts.push({ kind: 'hurt', text: `Quest failed: ${q.title}` });
    }
    this._save();
    this.view.toasts(out.toasts);
    return out;
  }

  _handleOut(out) {
    if (out.goto) return this._runBeat(out.goto);
    if (out.battle) return this._nodeBattle(out.battle);
    if (out.shop) return this._openShop(out.shop);
    if (out.chapterEnd) return this._chapterEnd();
    return this._endNode();
  }

  _endNode() {
    const s = this.state;
    s.current = null;
    s.phase = 'map';
    for (const q of expireQuests(s)) this.view.toast({ kind: 'hurt', text: `Quest failed: ${q.title}` });
    this._save();
    if (s.folk <= 0) return this._tribeLost();
    if (s.gap <= 0) {
      this._startBattle(this._tideSpec(), { tide: true, after: { kind: 'map' } });
      return;
    }
    this._showMap();
  }

  _tribeLost() {
    this.state.phase = 'over';
    this._save();
    this._overScreen();
  }

  // ------------------------------------------------------------------ shops
  _openShop(cfg) {
    const s = this.state;
    if (!s.current.shop) {
      const ids = SagaConfig.shop.kinds[cfg.kind] || SagaConfig.shop.kinds.goblin;
      const pool = ids.filter(id => UnitTypes[id]);
      const picks = this.rng.shuffle(pool).slice(0, cfg.offers || 3);
      s.current.shop = {
        offers: picks.map(typeId => ({ typeId, price: this._priceOf(typeId, cfg.kind), sold: false })),
        healUsed: false
      };
      this._save();
    }
    const shop = s.current.shop;
    const full = CampaignArmy.openSlots(s.roster, MAX_WARBAND_UNITS) === 0;
    const healPrice = Math.max(15, Math.ceil(missingTotal(s) * SagaConfig.shop.healPerSoldier));
    this.view.shop({
      title: cfg.title || 'Market',
      sub: full ? 'The warband is full. New hires join the Second Army.' : 'Hire fighters, buy food, see to the wounded.',
      gold: s.gold,
      offers: shop.offers.map(o => {
        const def = UnitTypes[o.typeId];
        return {
          label: unitLabel({ typeId: o.typeId }), desc: `${entrySize(o.typeId)} soldiers`, price: o.price,
          soldOut: o.sold,
          canBuy: !o.sold && s.gold >= o.price,
          onBuy: () => {
            s.gold -= o.price;
            o.sold = true;
            const e = addRecruit(s, { typeId: o.typeId });
            this.view.toast({ kind: 'unit', text: `${e ? unitLabel(e) : def.displayName} joins` });
            this._save();
            this._openShop(cfg);
          }
        };
      }),
      heal: cfg.heal && missingTotal(s) > 0 && !shop.healUsed ? {
        price: healPrice, canBuy: s.gold >= healPrice,
        onHeal: () => {
          s.gold -= healPrice;
          shop.healUsed = true;
          const n = healAll(s, 1);
          this.view.toast({ kind: 'heal', text: `${n} wounded back on their feet` });
          this._save();
          this._openShop(cfg);
        }
      } : null,
      food: {
        days: SagaConfig.shop.food.days, price: SagaConfig.shop.food.price, have: s.food,
        canBuy: s.gold >= SagaConfig.shop.food.price,
        onBuy: () => {
          s.gold -= SagaConfig.shop.food.price;
          s.food += SagaConfig.shop.food.days;
          this._save();
          this._openShop(cfg);
        }
      },
      onWarband: () => this._openWarband(() => this._openShop(cfg)),
      onLeave: () => this._endNode()
    });
  }

  _priceOf(typeId, kind) {
    const def = UnitTypes[typeId];
    const raw = computeUnitPrice({ typeDef: def, aliveCount: entrySize(typeId) });
    const p = Math.round(raw * SagaConfig.shop.priceScale / 5) * 5;
    return Math.max(SagaConfig.shop.minPrice, p) + (kind === 'elite' ? 20 : 0);
  }

  // ------------------------------------------------------------------ battles
  _tideSpec() {
    const s = this.state;
    return {
      title: 'The Tide Catches You',
      biome: SagaConfig.tideBiome,
      cap: 4,
      enemy: tideBattleSpec(s),
      reward: SagaConfig.rewards.tide
    };
  }

  _nodeBattle(key) {
    const script = this._script();
    const spec = script.battles && script.battles[key];
    if (!spec) return this._endNode();
    // Earlier choices can put more enemies on the field.
    const enemy = spec.enemy.slice();
    for (const x of spec.extra || []) if (condMet(this.state, x.cond)) enemy.push(...x.enemy);
    this._startBattle({ ...spec, enemy }, { scriptKey: key, after: { kind: 'node' } });
  }

  _scaled(list) {
    return (list || []).map(e => ({ ...e, n: Math.max(4, Math.round((e.n || 12) * SagaConfig.enemyScale)) }));
  }

  // Muster screen, then the (optional) second front, then the real battle.
  _startBattle(spec, meta) {
    const s = this.state;
    const twoFront = !!spec.second;
    const cap = spec.cap || SagaConfig.defaultFieldCap;
    const sideCap = twoFront ? (spec.second.cap || 2) : 0;
    const champ = s.roster.find(e => e.hasChampion);
    const free = s.roster.filter(e => !s.orders[e.id] || e.hasChampion);
    const rank = free.filter(e => !e.hasChampion && e.aliveCount > 0).sort((a, b) => b.aliveCount - a.aliveCount);
    // The default split. The Second Column has nobody to steer it, so against
    // the dead it is given the sturdiest matchups: swords first, bows last.
    const vsDead = (spec.second ? spec.second.enemy : spec.enemy).some(isDeadSpec);
    const worth = e => {
      const id = e.typeId.toLowerCase();
      if (id.includes('archer')) return 0;
      if (id.includes('shortspear')) return 1;
      return id.includes('swordsman') && vsDead ? 3 : 2;
    };
    // The Second Army goes to the second front first.
    const band = rank.filter(e => !inSecondArmy(e));
    const side = new Set();
    for (const e of rank.filter(inSecondArmy).sort((a, b) => worth(b) - worth(a))) {
      if (side.size < sideCap) side.add(e.id);
    }
    const sideSize = Math.min(sideCap, side.size + Math.floor(band.length / 2));
    for (const e of band.slice().sort((a, b) => worth(b) - worth(a))) {
      if (side.size < sideSize) side.add(e.id);
    }
    const main = new Set();
    if (champ) main.add(champ.id);
    for (const e of band) if (!side.has(e.id) && main.size < cap) main.add(e.id);
    for (const e of band) if (!main.has(e.id) && side.size < sideCap) side.add(e.id);

    const pickets = s.gap <= SagaConfig.tide.picketGap && !meta.tide && !spec.noPickets;
    const enemyLines = this._intel(spec, pickets);
    this.view.muster({
      title: spec.title,
      sub: twoFront
        ? `The enemy is on two fronts. Split the warband: the Warlord leads the Main Column in real time; the Second Column fights on its own.`
        : `Field up to ${cap} units. The rest stay in camp, safe.`,
      enemyLines,
      mainCap: cap,
      sideCap,
      mainLabel: 'Main Column',
      sideLabel: spec.second ? spec.second.title : 'Second Column',
      entries: s.roster.map(e => ({
        id: e.id, label: unitLabel(e), alive: e.aliveCount, max: e.maxCount, level: e.level || 1,
        champion: !!e.hasChampion,
        second: inSecondArmy(e),
        away: (s.orders[e.id] && !e.hasChampion) ? `On detachment: ${s.orders[e.id]}` : null
      })),
      main,
      side,
      onConfirm: (mainIds, sideIds) => this._confirmMuster(spec, meta, mainIds, sideIds, pickets)
    });
  }

  _intel(spec, pickets) {
    const total = (arr) => arr.reduce((n, e) => n + (e.n || 12), 0);
    const kinds = (arr) => [...new Set(arr.map(e => (UnitTypes[e.typeId] ? UnitTypes[e.typeId].displayName : e.typeId)))].join(', ');
    const lines = [];
    const e1 = this._scaled(spec.enemy);
    lines.push(`<b>Enemy:</b> about ${total(e1)} ${e1.some(isDeadSpec) ? 'undead' : 'soldiers'} (${kinds(e1)}).`);
    if (spec.second) {
      const e2 = this._scaled(spec.second.enemy);
      lines.push(`<b>${spec.second.title}:</b> about ${total(e2)} (${kinds(e2)}).`);
    }
    lines.push(`${SagaConfig.slaveLevy.n} goblin slaves go in beside the Warlord. They will not be there afterwards.`);
    if (pickets) lines.push('The Tide is close: its pickets will join the main fight.');
    const dead = spec.enemy.concat(spec.second ? spec.second.enemy : []).some(isDeadSpec);
    if (dead) lines.push('Bone breaks under swords. Arrows and spear points slide through it.');
    return lines.map(t => t.replace(/<\/?b>/g, '*'));
  }

  async _confirmMuster(spec, meta, mainIds, sideIds, pickets) {
    const s = this.state;
    const mainEnemy = enemyEntries(this._scaled(spec.enemy), 'm');
    if (pickets) mainEnemy.push(...enemyEntries(tidePickets(s), 'p'));
    s.battle = {
      scriptKey: meta.scriptKey || null,
      tide: !!meta.tide,
      after: meta.after || { kind: 'map' },
      title: spec.title,
      biome: spec.biome,
      ruinType: spec.ruinType || null,
      frontIds: mainIds,
      slaves: {
        id: 'saga-slaves', typeId: SagaConfig.slaveLevy.typeId,
        aliveCount: SagaConfig.slaveLevy.n, maxCount: SagaConfig.slaveLevy.n, xp: 0, level: 1
      },
      secondIds: sideIds,
      secondTitle: spec.second ? spec.second.title : null,
      enemy: mainEnemy,
      enemy2: spec.second ? enemyEntries(this._scaled(spec.second.enemy), 's') : null,
      reward: spec.reward || SagaConfig.rewards.battle,
      side: null,
      result: null
    };
    s.phase = 'battle';
    this._save();
    this._closeModals();

    if (spec.second) {
      if (!sideIds.length) {
        s.battle.side = { won: false, lost: [], none: true };
        this._save();
      } else {
        await this._runSide();
      }
    }
    this._launch();
  }

  // The panel is removed, not just hidden: the menu's backdrop and its
  // animation toggle stay up for as long as the panel exists.
  _hideMenu() {
    const panel = this.menuElement.querySelector('.main-menu-panel');
    if (panel) panel.remove();
    this.menuElement.classList.add('hidden');
  }

  _closeModals() {
    this.view.root.querySelectorAll('.saga-modal').forEach(m => m.remove());
  }

  async _runSide() {
    const s = this.state;
    const b = s.battle;
    const front = b.secondIds.map(id => s.roster.find(e => e.id === id)).filter(Boolean);
    const prog = this.view.progress({
      title: b.secondTitle || 'The Second Column',
      sub: 'The Second Column is fighting without you.'
    });
    let sum;
    try {
      sum = await runSideColumn(s, {
        id: 'side', title: b.secondTitle, front, enemy: b.enemy2, biome: b.biome, ruinType: b.ruinType
      }, { onProgress: (ticks) => prog.set(ticks / SagaConfig.autoBattle.maxTicks) });
    } catch (err) {
      console.error('[saga] side column failed', err);
      sum = { won: false, lost: [], ownLeft: 0, enemyLeft: 1 };
    }
    prog.close();
    b.side = {
      won: !!sum.won,
      lost: (sum.lost || []).map(l => ({ label: unitLabel(l.entry), lost: l.lost, gone: l.gone }))
    };
    this._save();
  }

  _launch() {
    this.view.hide();
    this.onStartBattle(this.state);
  }

  _resumeBattle() {
    const s = this.state;
    if (!s.battle) { s.phase = 'map'; return this._showMap(); }
    s.pausedInBattle = false;
    this._save();
    this._launch();
  }

  // Called by main.js when the real-time battle ends.
  handleBattleEnded(state, sim) {
    this.state = state;
    const s = state;
    const b = s.battle;
    const front = b.frontIds.map(id => s.roster.find(e => e.id === id)).filter(Boolean);
    const sum = applyBattleToSaga(s, sim, front);
    this._pruneDestroyed();
    const mainWon = !!sum.won;
    const two = !!b.secondTitle;
    const sideWon = two && b.side && b.side.won;

    let rescued = false;
    if (sum.championDead && !s.flags.wick_saved) {
      // Once, Wick drags the Warlord out by the collar. He will not do it twice.
      s.flags.wick_saved = true;
      rescued = true;
      let ce = s.roster.find(e => e.hasChampion);
      if (!ce) {
        ce = CampaignRoster.addChampionUnit(s.roster, ChampionConfig.goblin_warlord);
        s.champion.rosterEntryId = ce.id;
      }
      ce.aliveCount = Math.max(ce.aliveCount, Math.ceil(ce.maxCount / 2));
      s.gold = Math.floor(s.gold * 0.6);
      SagaState.addJournal(s, 'Wick dragged the Warlord out of the reeds by the collar.');
    }
    if (sum.championDead && !rescued) {
      s.phase = 'over';
      SagaState.addJournal(s, 'The Warlord fell.');
      this._save();
      this.view.show();
      return this._overScreen();
    }

    const script = b.tide || !b.scriptKey ? null : this._scriptOfBattle(b);
    const spec = script && script.battles ? script.battles[b.scriptKey] : null;
    const lines = [];
    let title;
    let key = null;
    let reward = 0;
    const rr = b.reward || SagaConfig.rewards.battle;
    const rollReward = () => rr[0] + Math.floor(this.rng.next() * (rr[1] - rr[0] + 1));
    let nextBeat = null;
    let fx = [];

    if (b.tide) {
      s.tideLevel = (s.tideLevel || 0) + 1;
      if (mainWon) {
        title = 'The Tide is thrown back';
        s.gap = SagaConfig.tide.gapAfterCatch;
        reward = rollReward();
        const taken = Math.min(s.folk, SagaConfig.tribe.tideWinLoss);
        s.folk -= taken;
        lines.push(`The line holds long enough for the tribe to get clear. ${taken} did not. It will come again, and larger.`);
      } else {
        title = 'The Tide swallows the column';
        s.gap = 1;
        const lostGold = Math.floor(s.gold * 0.3);
        s.gold -= lostGold;
        const taken = Math.min(s.folk, SagaConfig.tribe.tideDefeatLoss);
        s.folk -= taken;
        lines.push(`The line breaks. The dead walk into the tribe: ${taken} are lost, and ${lostGold} gold with the carts.`);
      }
    } else if (two) {
      key = mainWon && sideWon ? 'both' : mainWon ? 'main' : sideWon ? 'side' : 'none';
      title = { both: 'Both fronts held', main: 'The main front held', side: 'Only the second front held', none: 'Both fronts lost' }[key];
      const mult = { both: 1, main: 0.6, side: 0.6, none: 0 }[key];
      reward = Math.round(rollReward() * mult);
      if (spec) {
        nextBeat = spec.outcomes ? spec.outcomes[key] : null;
        fx = (spec.outcomeFx && spec.outcomeFx[key]) || [];
      }
      if (b.side && !b.side.none) {
        lines.push(`*${b.secondTitle}:* ${b.side.won ? 'held' : 'could not hold and pulled back'}.`);
        for (const l of b.side.lost) lines.push(`${l.label}: ${l.gone ? 'destroyed' : '-' + l.lost}`);
      } else if (b.side && b.side.none) {
        lines.push(`*${b.secondTitle}:* nobody was sent. It fell.`);
      }
    } else {
      title = mainWon ? 'Victory' : 'Defeat';
      if (mainWon) {
        reward = rollReward();
        nextBeat = spec ? spec.onWin : null;
      } else {
        nextBeat = spec ? spec.onLoss : null;
        SagaState.changeGap(s, -1);
        lines.push('The retreat costs a day. The Tide gains.');
      }
    }
    if (rescued) {
      lines.unshift('*Brakk went down.* Wick and the bearers dragged him out. There will be no second time. 40% of the purse was lost on the way.');
    }
    if (reward) {
      s.gold += reward;
      lines.push(`Spoils: +${reward} gold.`);
    }
    const lost = sum.lost.map(l => `${unitLabel(l.entry)}: ${l.gone ? 'destroyed' : '-' + l.lost}`);
    SagaState.addJournal(s, `${b.title}: ${title}.`);
    s.battle.result = {
      win: b.tide ? mainWon : two ? key !== 'none' : mainWon,
      title,
      sub: b.title,
      lines,
      lost: lost.length ? ['*Casualties of the Main Column:*', ...lost] : ['No losses in the Main Column.'],
      nextBeat,
      fx
    };
    s.phase = 'result';
    this._save();
    this.view.show();
    this._showResult();
  }

  _scriptOfBattle() {
    const s = this.state;
    if (!s.current) return null;
    return this._script();
  }

  _showResult() {
    const s = this.state;
    const r = s.battle && s.battle.result;
    if (!r) { s.phase = 'map'; return this._showMap(); }
    this.view.result({
      win: r.win, title: r.title, sub: r.sub, lines: r.lines, lost: r.lost,
      onContinue: () => this._afterBattle()
    });
  }

  _afterBattle() {
    const s = this.state;
    const b = s.battle;
    const r = b.result;
    s.battle = null;
    if (r.fx && r.fx.length) this._applyFx(r.fx);
    this._save();
    if (b.tide) {
      if (b.after && b.after.kind === 'node-start') {
        if (!s.current) return this._showMap();
        return this._enterNode('start');
      }
      return this._endNodeOrMap();
    }
    if (r.nextBeat) return this._enterNode(r.nextBeat);
    return this._endNode();
  }

  _endNodeOrMap() {
    const s = this.state;
    s.current = null;
    s.phase = 'map';
    this._save();
    this._showMap();
  }

  // ------------------------------------------------------------------ chapter end / game over
  _chapterEnd() {
    const s = this.state;
    s.phase = 'chapter-end';
    s.chapter += 1;
    SagaState.addJournal(s, 'Chapter One ends.');
    this._save();
    this._chapterEndScreen();
  }

  _chapterEndScreen() {
    const s = this.state;
    const c = s.counters || {};
    const next = getChapter(s.chapter);
    const lines = [
      `Day ${s.day}. *${s.folk}* of the tribe stand on the salt, with ${totalSoldiers(s)} fighters.`,
      `Cords recovered: ${c.cords || 0} of 9.`
    ];
    if (s.flags.folk_with_kreel) lines.push('Forty more are behind Kreel\'s wall. No word has come from there.');
    if (s.flags.left_old) lines.push('Thirty stayed in the reeds at Slagmire.');
    if (s.flags.alder_saved) lines.push('Alder still stands.');
    else if (s.flags.alder_lost || s.flags.alder_missed) lines.push('Alder was counted.');
    if ((c.fear || 0) > (c.honor || 0)) lines.push('On the road they say the Mudbanner takes what it wants.');
    else if ((c.honor || 0) > (c.fear || 0)) lines.push('On the road they say the Mudbanner does not leave its own.');
    if (next) lines.push(`Next: ${next.title}. ${next.blurb || ''}`);
    this.view.titleScreen({
      chapterLabel: 'Chapter complete',
      title: next && next.stub ? 'To be continued' : 'The road goes on',
      blurb: lines,
      buttons: [
        { label: 'Main menu', onClick: () => this._toMenu() },
        { label: 'Erase saga', cls: 'danger', onClick: () => { SagaState.clear(); this._toMenu(); } }
      ]
    });
  }

  _overScreen() {
    const noTribe = this.state && this.state.folk <= 0;
    this.view.titleScreen({
      chapterLabel: 'The saga ends',
      title: noTribe ? 'There is no one left to lead' : 'The Warlord has fallen',
      blurb: [noTribe
        ? 'The warband still has its spears. Nobody walks behind it.'
        : 'Brakk Thistlemaw does not get up. The column stands in the road, waiting for someone to say which way.'],
      buttons: [
        { label: 'Begin again', onClick: () => { SagaState.clear(); this.startNew(); } },
        { label: 'Main menu', cls: 'ghost', onClick: () => { SagaState.clear(); this._toMenu(); } }
      ]
    });
  }
}
