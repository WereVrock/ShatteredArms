// Every kind of unit must get over a bridge and through a narrow wall gap as one
// body: nobody left behind, no long gap inside the column, formed up again on
// the far side. One run puts all of them on their own lane at once.
import { unit, FACE_SOUTH, FACE_NORTH } from './helpers.js';
import { TerrainMap } from '../../sim/TerrainMap.js';
import { TerrainType } from '../../config/TerrainConfig.js';
import { addBridgeParapets } from '../../sim/TerrainGenerator.js';

const LANE_SPACING = 70;
const START_Z = -30;
const GOAL_Z = 30;

export const CROSSERS = [
  ['spearman', 4, 10],
  ['swordsman', 4, 10],
  ['horsemen', 3, 8],
  ['archer', 2, 14],
  ['goblinSwordsman', 4, 10],
  ['hobgoblinSwordsman', 3, 6],
  ['goblinMegabowman', 4, 6],
  ['goblinHoundHandler', 2, 6],
  ['goblinChargob', 4, 9]
];

// A river (deep water, z in [-4, 4]) with one bridge per lane, or a long wall
// with one narrow gap per lane.
export function crossingTerrain(laneXs, kind = 'bridge', gapHalf = 2.5) {
  const t = new TerrainMap();
  if (kind === 'bridge') {
    for (let x = t.bounds.minX; x <= t.bounds.maxX; x += 1) t.fillCircle(x, 0, 4, TerrainType.DEEP_WATER);
    for (const x of laneXs) {
      for (let z = -8; z <= 8; z += 1) t.fillCircle(x, z, 4.5, TerrainType.ROAD_STONE);
      addBridgeParapets(t, { x1: x, z1: -8, x2: x, z2: 8 }, 4.5);
    }
  } else {
    let from = t.bounds.minX;
    for (const x of laneXs) {
      t.addWall(from, 0, x - gapHalf, 0);
      from = x + gapHalf;
    }
    t.addWall(from, 0, t.bounds.maxX, 0);
  }
  t.touch();
  return t;
}

// Per-tick numbers for one unit: soldiers over, longest hole inside the column
// (along z) and how far the worst soldier is from the unit's median.
export function crossingStats(u) {
  const men = u.soldiers.concat(u.companions).filter(s => s.isAlive());
  const zs = men.map(s => s.pos.z).sort((a, b) => a - b);
  const xs = men.map(s => s.pos.x).sort((a, b) => a - b);
  const mx = xs[xs.length >> 1], mz = zs[zs.length >> 1];
  let gap = 0;
  for (let i = 1; i < zs.length; i++) gap = Math.max(gap, zs[i] - zs[i - 1]);
  let far = 0;
  for (const s of men) far = Math.max(far, Math.hypot(s.pos.x - mx, s.pos.z - mz));
  return { n: men.length, over: men.filter(s => s.pos.z > 6).length, gap, far, mx, mz };
}

export function buildCrossers(list = CROSSERS, offsetX = 0) {
  const lanes = list.map((_, i) => (i - (list.length - 1) / 2) * LANE_SPACING);
  const units = list.map(([key, rows, cols], i) =>
    unit(`blue-${key}`, 'blue', key, lanes[i] + offsetX, START_Z, FACE_SOUTH, { rows, cols }));
  return { units, lanes };
}

function scenario(id, name, kind) {
  let lanes = null;
  let worst = null;
  let done = null;
  return {
    id,
    name,
    description: 'One unit of every kind per lane ordered over. Logs when each is over, the longest hole in its column and stragglers.',
    maxTicks: 2500,
    aiTeams: [],
    build() {
      const built = buildCrossers(CROSSERS, -9);
      lanes = built.lanes;
      worst = {};
      done = {};
      return built.units.concat(unit('red-far', 'red', 'spearman', 390, 390, FACE_NORTH));
    },
    onTick(ctx) {
      if (ctx.tick === 0) ctx.sim.setTerrain(crossingTerrain(lanes, kind));
      CROSSERS.forEach(([key], i) => {
        const u = ctx.sim.unitsById.get(`blue-${key}`);
        if (ctx.tick === 2) u.issueMoveOrder(lanes[i] + 4, GOAL_Z, FACE_SOUTH);
        const s = crossingStats(u);
        worst[key] = Math.max(worst[key] || 0, s.gap);
        if (done[key] === undefined && s.over === s.n) done[key] = ctx.tick;
      });
    },
    onEnd(ctx) {
      for (const [key] of CROSSERS) {
        const s = crossingStats(ctx.sim.unitsById.get(`blue-${key}`));
        ctx.log(`${done[key] === undefined ? 'FAILED' : 'OK'} ${key}: all over at t${done[key]} ` +
          `left behind=${s.n - s.over}/${s.n} worstHole=${worst[key].toFixed(1)} spreadAtEnd=${s.far.toFixed(1)}`);
      }
    }
  };
}

export const bridgeCrossing = scenario('bridge-crossing', 'Every unit crosses a bridge', 'bridge');
export const wallGapCrossing = scenario('wall-gap-crossing', 'Every unit files through a wall gap', 'wall');
