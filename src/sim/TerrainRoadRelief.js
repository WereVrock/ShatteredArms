// Choose a long, gradual route across hilly ground before the water-detour
// pass. The road can bend across a broad corridor, but pays for length,
// sharp turns, climbing and water; unavoidable crossings remain bridgeable.
export function routeOverRelief(zs, centerX, terrain, { isWet, inGap, minX, maxX }) {
  const stride = 8, half = 160, cols = Math.floor(half * 2 / stride) + 1;
  const samples = [];
  for (let i = 0; i < zs.length; i += stride) samples.push(i);
  if (samples[samples.length - 1] !== zs.length - 1) samples.push(zs.length - 1);
  const rows = samples.length, states = cols * 3;
  const nodes = [];
  for (const i of samples) {
    const row = [];
    for (let k = 0; k < cols; k++) {
      const x = centerX + (k - (cols - 1) / 2) * stride, z = zs[i];
      row.push({ x, h: terrain.height.heightAt(x, z),
        invalid: x < minX || x > maxX,
        penalty: (isWet(x, z) ? 300 : 0) + (inGap(x, z) ? 3000 : 0) });
    }
    nodes.push(row);
  }
  let cost = new Float64Array(states).fill(Infinity);
  for (let k = 0; k < cols; k++) if (!nodes[0][k].invalid)
    cost[k * 3 + 1] = Math.abs(nodes[0][k].x - centerX) * 0.02;
  const previous = new Int32Array(rows * states).fill(-1);
  for (let r = 1; r < rows; r++) {
    const next = new Float64Array(states).fill(Infinity);
    const dz = zs[samples[r]] - zs[samples[r - 1]];
    for (let k = 0; k < cols; k++) {
      const node = nodes[r][k];
      if (node.invalid) continue;
      for (let dir = -1; dir <= 1; dir++) {
        const oldK = k - dir;
        if (oldK < 0 || oldK >= cols) continue;
        const old = nodes[r - 1][oldK];
        const length = Math.hypot(dz, dir * stride);
        const grade = Math.abs(node.h - old.h) / length;
        const travel = length + length * grade * grade * 24 + node.penalty + Math.abs(node.x - centerX) * 0.003;
        const state = k * 3 + dir + 1;
        for (let oldDir = -1; oldDir <= 1; oldDir++) {
          const prev = oldK * 3 + oldDir + 1;
          const value = cost[prev] + travel + Math.abs(dir - oldDir) * 4;
          if (value < next[state]) { next[state] = value; previous[r * states + state] = prev; }
        }
      }
    }
    cost = next;
  }
  let state = 0;
  for (let i = 1; i < states; i++) if (cost[i] < cost[state]) state = i;
  if (!Number.isFinite(cost[state])) return null;
  const xs = new Array(rows);
  for (let r = rows - 1; r >= 0; r--) {
    xs[r] = nodes[r][Math.floor(state / 3)].x;
    if (r > 0) state = previous[r * states + state];
  }
  const result = new Array(zs.length);
  for (let r = 0; r + 1 < rows; r++) {
    const a = samples[r], b = samples[r + 1];
    for (let i = a; i <= b; i++) result[i] = xs[r] + (xs[r + 1] - xs[r]) * (i - a) / (b - a);
  }
  return result;
}
