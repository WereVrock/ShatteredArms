// Two chargob units march head-on through each other's position. They must go
// round instead of blocking each other: both have to reach their goal.
//
// NOTE: do not rename to a src/sim/Chargob*.js name (Windows ignores case).
import { unit, FACE_EAST, FACE_WEST, FACE_NORTH } from './helpers.js';
import { UnitTypes } from '../../config/UnitTypes.js';

const GOALS = { 'blue-east': { x: 18, z: -10 }, 'blue-west': { x: -18, z: -9.5 } };
let arrived = null;

export default {
  id: 'chargob-crossing',
  name: 'Chargob herds cross head-on',
  description: 'Two chargob units swap places. Logs herd centres and the tick each one gets within 8 m of its goal.',
  maxTicks: 900,
  aiTeams: [],
  build() {
    arrived = {};
    const key = Object.keys(UnitTypes).find((k) => UnitTypes[k] && UnitTypes[k].chargob);
    return [
      unit('blue-east', 'blue', key, -18, -10, FACE_EAST),
      unit('blue-west', 'blue', key, 18, -9.5, FACE_WEST),
      unit('red-far', 'red', 'spearman', 40, 40, FACE_NORTH)
    ];
  },
  onTick(ctx) {
    for (const [id, goal] of Object.entries(GOALS)) {
      const u = ctx.sim.unitsById.get(id);
      if (!u) continue;
      if (ctx.tick === 5) u.issueMoveOrder(goal.x, goal.z, id === 'blue-east' ? FACE_EAST : FACE_WEST);
      const h = u._herd;
      if (!h) continue;
      const d = Math.hypot(h.cx - goal.x, h.cz - goal.z);
      if (ctx.tick > 5 && d < 8 && arrived[id] === undefined) arrived[id] = ctx.tick;
      if (ctx.tick % 60 === 0) {
        ctx.log(`t${ctx.tick} ${id} centre=(${h.cx.toFixed(1)}, ${h.cz.toFixed(1)}) toGoal=${d.toFixed(1)}`);
      }
    }
  },
  onEnd(ctx) {
    for (const id of Object.keys(GOALS)) {
      ctx.log(`${id}: ${arrived[id] === undefined ? 'FAILED to arrive' : 'arrived at t' + arrived[id]}`);
    }
  }
};
