// ===== SagaMapGen.js =====
// Builds the chapter map from its region (fixed geography) and deals the
// random content onto the sites, once, with a seeded RNG. Also the route
// helpers the flow and the map screen share.
import { makeRng } from './SagaRng.js';

function weightedPick(rng, ids, scripts, used, banTypes) {
  const pool = ids.filter(id => !used.has(id) && scripts[id]);
  const strict = pool.filter(id => !banTypes.has(scripts[id].type));
  const list = strict.length ? strict : pool;
  if (!list.length) return null;
  let total = 0;
  for (const id of list) total += scripts[id].weight ?? 1;
  let r = rng.next() * total;
  for (const id of list) {
    r -= scripts[id].weight ?? 1;
    if (r <= 0) return id;
  }
  return list[list.length - 1];
}

export function generateMap(chapter, seed) {
  const rng = makeRng(seed);
  const scripts = chapter.scripts;
  const region = chapter.region;
  const used = new Set();
  const slots = {};
  for (const [slot, variants] of Object.entries(chapter.slots || {})) {
    slots[slot] = rng.pick(variants);
  }

  // Pool name -> the sites that draw from it.
  const bySitePool = {};
  const picked = {};
  for (const [id, site] of Object.entries(region.sites)) {
    if (site.fixed) { picked[id] = site.fixed; used.add(site.fixed); continue; }
    (bySitePool[site.pool] = bySitePool[site.pool] || []).push(id);
  }
  for (const [pool, siteIds] of Object.entries(bySitePool)) {
    const ids = chapter.pools[pool] || [];
    const list = [];
    const banTypes = new Set();
    for (const tag of (chapter.guarantee && chapter.guarantee[pool]) || []) {
      const cands = ids.filter(id => !used.has(id) && (scripts[id].tags || []).includes(tag));
      if (!cands.length) continue;
      const id = rng.pick(cands);
      used.add(id);
      list.push(id);
      banTypes.add(scripts[id].type);
    }
    while (list.length < siteIds.length) {
      const id = weightedPick(rng, ids, scripts, used, banTypes);
      if (!id) break;
      used.add(id);
      list.push(id);
      banTypes.add(scripts[id].type);
    }
    rng.shuffle(siteIds).forEach((siteId, i) => { picked[siteId] = list[i] || null; });
  }

  const nodes = {};
  for (const [id, site] of Object.entries(region.sites)) {
    const script = picked[id];
    const sc = script && scripts[script];
    nodes[id] = {
      id,
      x: site.x,
      z: site.z,
      script,
      type: sc ? sc.type : 'event',
      title: sc ? sc.title : site.place,
      place: site.place || null,
      landmark: !!site.fixed,
      prop: site.prop || null,
      links: [],
      visited: false
    };
  }
  const edges = region.paths.map(([a, b, kind]) => ({ a, b, kind }));
  for (const e of edges) {
    nodes[e.a].links.push(e.b);
    nodes[e.b].links.push(e.a);
  }
  return { nodes, edges, slots, startId: region.startId, goalId: region.goalId };
}

export function edgeBetween(map, a, b) {
  return map.edges.find(e => (e.a === a && e.b === b) || (e.a === b && e.b === a)) || null;
}

// A guide (Odo) takes wild country at road pace.
function daysOf(t, guide) { return guide ? 1 : t.days; }

// Days and gold of one step along an edge, for a purse of `gold`.
export function stepCost(region, kind, gold, guide = false) {
  const t = region.travel[kind] || region.travel.road;
  const canPay = !t.gold || gold >= t.gold;
  const days = daysOf(t, guide);
  return { days: canPay ? days : days + 1, gold: canPay ? (t.gold || 0) : 0, label: t.label, swim: !canPay };
}

// Quickest road from `from` to `to` (list of node ids, both ends included).
export function shortestRoute(map, region, from, to, guide = false) {
  const dist = { [from]: 0 };
  const prev = {};
  const open = new Set([from]);
  while (open.size) {
    let cur = null;
    for (const id of open) if (cur === null || dist[id] < dist[cur]) cur = id;
    open.delete(cur);
    if (cur === to) break;
    for (const next of map.nodes[cur].links) {
      const kind = edgeBetween(map, cur, next).kind;
      const d = dist[cur] + daysOf(region.travel[kind], guide);
      if (dist[next] === undefined || d < dist[next]) {
        dist[next] = d;
        prev[next] = cur;
        open.add(next);
      }
    }
  }
  if (dist[to] === undefined) return null;
  const path = [to];
  while (path[0] !== from) path.unshift(prev[path[0]]);
  return { path, days: dist[to] };
}

// How far behind the party's spot the dead stand after taking one step.
export function gapAfterStep(region, gap, fromNode, toNode, days) {
  const g = gap + (toNode.x - fromNode.x) / region.tideStep - days;
  return Math.min(6, Math.round(g * 10) / 10);
}
