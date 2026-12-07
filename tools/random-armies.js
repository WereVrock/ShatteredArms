// Random-army test for tools/battle-viewer.html: every game gets a fresh
// random army (seeded), matched on UnitPower. Kinds:
//   mirror  both sides the same army
//   equal   different armies, power within 3%
//   tierUp  the tested tier gets ~10% more power
//   refUp   the reference tier gets ~10% more power
// Usage (viewer page, after a reload):
//   (await import('/tools/random-armies.js')).runRandom('experimental', 'best_possible')
// Results: window.__series / window.__res, window.__done = true at the end.
import { unit, FACE_SOUTH, FACE_NORTH } from '/src/headless/scenarios/helpers.js';
import { UnitPower } from '/src/sim/UnitPower.js';
import * as S from '/src/headless/scenarios/aiArenaExperimental.js';
import { analyse } from '/tools/battle-analyse.js';

const FOOT = ['spearman', 'spearmanNoShield', 'shortSpearman', 'swordsman', 'swordsmanNoShield',
  'hobgoblinWarrior', 'hobgoblinSpearman', 'hobgoblinSwordsman'];
const ARCH = ['archer', 'hobgoblinArcher'];
const CAV = ['horsemen', 'horsemenNoShield'];

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (r, a) => a[Math.floor(r() * a.length)];
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

// recipe entries: { type, x, depth, cols }
function randomRecipe(r) {
  const nFoot = int(r, 2, 5), nArch = int(r, 0, 2), nCav = int(r, 0, 3);
  const out = [];
  for (let i = 0; i < nFoot; i++) out.push({ type: pick(r, FOOT), x: (i - (nFoot - 1) / 2) * 8, depth: 0, cols: int(r, 4, 6) });
  for (let i = 0; i < nArch; i++) out.push({ type: pick(r, ARCH), x: (i - (nArch - 1) / 2) * 9, depth: 8, cols: int(r, 4, 6) });
  const wing = (nFoot - 1) * 4 + 8;
  for (let i = 0; i < nCav; i++) {
    const side = i % 2 ? 1 : -1, row = Math.floor(i / 2);
    out.push({ type: pick(r, CAV), x: side * (wing + row * 8), depth: 4 + row * 3, cols: int(r, 4, 6) });
  }
  return out;
}

function build(team, recipe) {
  const frontZ = team === 'blue' ? -18 : 18, back = team === 'blue' ? -1 : 1;
  const face = team === 'blue' ? FACE_SOUTH : FACE_NORTH;
  return recipe.map((e, i) => unit(`${team}-${e.type}-${i + 1}`, team, e.type, e.x, frontZ + back * e.depth, face, { cols: e.cols }));
}

function power(recipe) {
  return build('blue', recipe).reduce((a, u) => a + UnitPower.compute(u).total, 0);
}

// Returns { tier, ref } recipes, tier/ref power ratio close to `ratio`.
function matchedPair(r, kind) {
  const a = randomRecipe(r);
  if (kind === 'mirror') return { tier: a, ref: a, ratio: 1 };
  const pa = power(a);
  const want = kind === 'tierUp' ? 1.10 : kind === 'refUp' ? 1 / 1.10 : 1;
  let best = null;
  for (let k = 0; k < 400; k++) {
    const b = randomRecipe(r);
    const ratio = pa / power(b);   // a = tested tier's army
    const err = Math.abs(ratio / want - 1);
    if (!best || err < best.err) best = { b, ratio, err };
    if (err < 0.015) break;
  }
  return { tier: a, ref: best.b, ratio: best.ratio };
}

export function makeGame(seed, kind) {
  const r = rng(seed);
  const p = matchedPair(r, kind);
  return { ...p, describe: rc => rc.map(e => `${e.type}x${3 * e.cols}`).join(', ') };
}

export async function runRandom(tier = 'experimental', ref = 'best_possible', { seed0 = 1000, kinds = ['mirror', 'equal', 'tierUp', 'refUp'], perKind = 4 } = {}) {
  const $ = id => document.getElementById(id);
  if (![...$('sc').options].some(o => o.value === 'random')) $('sc').add(new Option('random', 'random'));
  window.__res = []; window.__series = []; window.__done = false;
  let g = 0;
  for (const kind of kinds) {
    for (let i = 0; i < perKind; i++, g++) {
      const seed = seed0 + g;
      const game = makeGame(seed, kind);
      const tierTeam = i % 2 ? 'red' : 'blue';
      const bo = (i >> 1) % 2 ? 'redFirst' : 'blueFirst';
      const blueRc = tierTeam === 'blue' ? game.tier : game.ref;
      const redRc = tierTeam === 'blue' ? game.ref : game.tier;
      S.ARENAS.random = {
        id: 'random-' + seed, name: 'random', maxTicks: 4500, aiTeams: ['blue', 'red'],
        aiTierByTeamId: {},
        build() {
          const blue = build('blue', blueRc), red = build('red', redRc);
          return this.buildOrder === 'redFirst' ? [...red, ...blue] : [...blue, ...red];
        }
      };
      $('sc').value = 'random';
      $('blueAi').value = tierTeam === 'blue' ? tier : ref;
      $('redAi').value = tierTeam === 'blue' ? ref : tier;
      $('bo').value = bo;
      $('run').click();
      await new Promise(res => { const iv = setInterval(() => { if (!$('status').textContent.startsWith('running')) { clearInterval(iv); res(); } }, 500); });
      const st = $('status').textContent;
      const m = /margin (-?[\d.]+) for (\w+)/.exec(st);
      const margin = m ? (+m[1]) * (m[2] === tierTeam ? 1 : -1) : NaN;
      const head = `### ${g + 1} ${kind} seed ${seed} us=${tierTeam} ${bo} power ratio ${game.ratio.toFixed(2)}: our margin ${margin.toFixed(2)}\n` +
        `  us:   ${game.describe(game.tier)}\n  them: ${game.describe(game.ref)}`;
      window.__series.push({ kind, seed, tierTeam, bo, ratio: game.ratio, margin, frames: window.__frames() });
      window.__res.push(head + '\n' + analyse(window.__frames()));
    }
  }
  window.__done = true;
}

// Duplicate format: every seed makes two different armies A and B of about equal
// power; the tested tier plays A against the reference on B, then B against A.
// The pair sum cancels the army edge, so only the AI difference (and dice) stays.
// Expected pair sum for equal AIs: 0. Results: window.__dup = [{seed, games:[...], sum}].
export async function runDuplicate(tier = 'experimental', ref = 'best_possible', { seed0 = 2000, n = 24, keepFrames = false } = {}) {
  const $ = id => document.getElementById(id);
  if (![...$('sc').options].some(o => o.value === 'random')) $('sc').add(new Option('random', 'random'));
  for (const sel of ['blueAi', 'redAi']) for (const t of [tier, ref])
    if (![...$(sel).options].some(o => o.value === t)) $(sel).add(new Option(t, t));
  window.__dup = []; window.__done = false;
  for (let k = 0; k < n; k++) {
    const seed = seed0 + k;
    const game = makeGame(seed, 'equal');
    const entry = { seed, ratio: game.ratio, A: game.describe(game.tier), B: game.describe(game.ref), games: [], sum: 0 };
    for (let swap = 0; swap < 2; swap++) {
      const mine = swap ? game.ref : game.tier, theirs = swap ? game.tier : game.ref;
      const tierTeam = (k + swap) % 2 ? 'red' : 'blue';
      const bo = (k >> 1) % 2 ? 'redFirst' : 'blueFirst';
      const blueRc = tierTeam === 'blue' ? mine : theirs, redRc = tierTeam === 'blue' ? theirs : mine;
      S.ARENAS.random = {
        id: 'dup-' + seed + '-' + swap, name: 'random', maxTicks: 4500, aiTeams: ['blue', 'red'], aiTierByTeamId: {},
        build() { const b = build('blue', blueRc), r = build('red', redRc); return this.buildOrder === 'redFirst' ? [...r, ...b] : [...b, ...r]; }
      };
      $('sc').value = 'random';
      $('blueAi').value = tierTeam === 'blue' ? tier : ref;
      $('redAi').value = tierTeam === 'blue' ? ref : tier;
      $('bo').value = bo;
      $('run').click();
      await new Promise(res => { const iv = setInterval(() => { if (!$('status').textContent.startsWith('running')) { clearInterval(iv); res(); } }, 300); });
      const m = /margin (-?[\d.]+) for (\w+)/.exec($('status').textContent);
      const margin = m ? (+m[1]) * (m[2] === tierTeam ? 1 : -1) : NaN;
      const g = { swap, tierTeam, bo, margin, text: analyse(window.__frames()) };
      if (keepFrames) g.frames = window.__frames();
      entry.games.push(g); entry.sum += margin;
    }
    window.__dup.push(entry);
  }
  window.__done = true;
}

// Mean and standard error of pair sums (per game = sum / 2).
export function dupSummary(dup = window.__dup) {
  const v = dup.map(e => e.sum / 2), n = v.length, mean = v.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1));
  return { n, mean: +mean.toFixed(3), se: +(sd / Math.sqrt(n)).toFixed(3), pairs: dup.map(e => `${e.seed}:${e.games.map(g => g.margin.toFixed(2)).join('/')}`).join(' ') };
}


// Scenario for one duplicate game (seed, swap 0/1, k = pair index for side/order).
export function duplicateScenario(seed, swap, k) {
  const game = makeGame(seed, 'equal');
  const mine = swap ? game.ref : game.tier, theirs = swap ? game.tier : game.ref;
  const tierTeam = (k + swap) % 2 ? 'red' : 'blue';
  const buildOrder = (k >> 1) % 2 ? 'redFirst' : 'blueFirst';
  const blueRc = tierTeam === 'blue' ? mine : theirs, redRc = tierTeam === 'blue' ? theirs : mine;
  const scenario = {
    id: 'dup-' + seed + '-' + swap, name: 'random', maxTicks: 4500, aiTeams: ['blue', 'red'], aiTierByTeamId: {},
    build() { const b = build('blue', blueRc), r = build('red', redRc); return this.buildOrder === 'redFirst' ? [...r, ...b] : [...b, ...r]; }
  };
  return { scenario, tierTeam, buildOrder, game };
}

// Same as runDuplicate, but games run in parallel module workers.
// `tiers`: extra tier definitions { name: { base, mods } } registered in every worker.
export async function runDuplicateFast(tier, ref = 'best_possible', { seed0 = 2000, n = 24, workers = 6, tiers = {} } = {}) {
  const jobs = [];
  for (let k = 0; k < n; k++) for (let swap = 0; swap < 2; swap++) jobs.push({ job: jobs.length, seed: seed0 + k, swap, k, tier, ref, tiers });
  const res = new Array(jobs.length);
  let next = 0, doneCount = 0;
  window.__fastProgress = () => `${doneCount}/${jobs.length}`;
  await new Promise(resolve => {
    const pool = [];
    const feed = (w) => { if (next < jobs.length) w.postMessage(jobs[next++]); else w.terminate(); };
    for (let i = 0; i < Math.min(workers, jobs.length); i++) {
      const w = new Worker('/tools/arena-worker.js', { type: 'module' });
      w.onmessage = (ev) => { res[ev.data.job] = ev.data; doneCount++; if (doneCount === jobs.length) resolve(); feed(w); };
      w.onerror = (e) => { console.error(e); };
      pool.push(w); feed(w);
    }
  });
  const dup = [];
  for (let k = 0; k < n; k++) {
    const g0 = res[2 * k], g1 = res[2 * k + 1], game = makeGame(seed0 + k, 'equal');
    dup.push({ seed: seed0 + k, A: game.describe(game.tier), B: game.describe(game.ref),
      games: [{ swap: 0, margin: g0.margin, text: g0.text }, { swap: 1, margin: g1.margin, text: g1.text }], sum: g0.margin + g1.margin });
  }
  return dup;
}
