// The road goes round water when it can. Each stretch of the natural road
// that runs into water is tried on its own: if a dry way round it exists, the
// road bends there; if not (a river across the map), that stretch stays
// exactly as it was and gets bridged.

const MAX_OFFSET = 48;
const STEP = 0.7;         // sideways shift per z step at most
const LEAD = 70;          // z steps before and after the water to bend in
const GAP_COST = 3;       // detouring into a place where the road breaks off
const OFFSET_COST = 0.02; // per step, per unit away from the natural line
const TURN_COST = 0.3;    // per unit of sideways shift
const SMOOTH = 6;         // half window of the smoothing

// baseX[i], zs[i]: the natural road. isWet(x, z) / inGap(x, z): terrain tests.
// Returns a sideways offset per step.
export function routeAroundWater(baseX, zs, { isWet, inGap, minX, maxX }) {
  const n = zs.length;
  const offsets = new Array(n).fill(0);
  const runs = [];
  for (let i = 0; i < n; i++) {
    if (!isWet(baseX[i], zs[i])) continue;
    const last = runs[runs.length - 1];
    if (last && last.end === i - 1) last.end = i;
    else runs.push({ start: i, end: i });
  }

  let done = -1; // last step already bent by an earlier detour
  for (let r = 0; r < runs.length; r++) {
    const lo = Math.max(0, done + 1, r > 0 ? runs[r - 1].end + 1 : 0, runs[r].start - LEAD);
    const hi = Math.min(n - 1, r + 1 < runs.length ? runs[r + 1].start - 1 : n - 1, runs[r].end + LEAD);
    // The road may enter or leave the map off its line, but must otherwise
    // rejoin it at both ends of the stretch.
    const detour = dryPath(baseX, zs, lo, hi, lo > 0, hi < n - 1, { isWet, inGap, minX, maxX });
    if (!detour) continue;
    for (let i = lo; i <= hi; i++) {
      offsets[i] = detour[i - lo];
      if (offsets[i] !== 0) done = Math.max(done, i);
    }
  }
  return offsets;
}

// Cheapest offsets for steps lo..hi that never touch water, or null.
function dryPath(baseX, zs, lo, hi, pinStart, pinEnd, { isWet, inGap, minX, maxX }) {
  const mid = Math.round(MAX_OFFSET / STEP);
  const W = mid * 2 + 1;
  const len = hi - lo + 1;
  const stepCost = (i, k) => {
    const o = (k - mid) * STEP;
    const x = baseX[i] + o, z = zs[i];
    if ((o !== 0 && (x < minX || x > maxX)) || isWet(x, z)) return Infinity;
    const gap = o !== 0 && inGap(x, z) && !inGap(baseX[i], z) ? GAP_COST : 0;
    return Math.abs(o) * OFFSET_COST + gap;
  };

  let cost = new Float64Array(W);
  for (let k = 0; k < W; k++) cost[k] = pinStart && k !== mid ? Infinity : stepCost(lo, k);
  const from = new Int8Array(len * W);
  const turn = TURN_COST * STEP;
  for (let i = 1; i < len; i++) {
    const next = new Float64Array(W);
    for (let k = 0; k < W; k++) {
      let best = cost[k], d = 0;
      if (k > 0 && cost[k - 1] + turn < best) { best = cost[k - 1] + turn; d = -1; }
      if (k < W - 1 && cost[k + 1] + turn < best) { best = cost[k + 1] + turn; d = 1; }
      next[k] = best === Infinity ? Infinity : best + stepCost(lo + i, k);
      from[i * W + k] = d;
    }
    cost = next;
  }

  let k = mid;
  if (!pinEnd) for (let j = 0; j < W; j++) if (cost[j] < cost[k]) k = j;
  if (cost[k] === Infinity) return null;
  const raw = new Array(len);
  for (let i = len - 1; i >= 0; i--) {
    raw[i] = (k - mid) * STEP;
    if (i > 0) k += from[i * W + k];
  }

  // Round off the corners, unless that would put the road back in the water.
  const smooth = raw.map((_, i) => {
    const r = Math.min(SMOOTH, i, len - 1 - i);
    let sum = 0;
    for (let j = i - r; j <= i + r; j++) sum += raw[j];
    return sum / (r * 2 + 1);
  });
  return smooth.some((o, i) => isWet(baseX[lo + i] + o, zs[lo + i])) ? raw : smooth;
}
