// Humans rout as a unit, goblins (SELFISH_ROUT) one by one. Two small units
// are pincered; every tick the human unit is checked for a mix of fleeing and
// fighting soldiers, which must never happen.
import { unit, FACE_SOUTH, FACE_NORTH } from './helpers.js';
import { UnitTypes } from '../../config/UnitTypes.js';

let stats = null;

export default {
  id: 'group-rout-check',
  name: 'Group rout vs selfish rout',
  description: 'Human spearmen and goblin spearmen are each overrun. Counts ticks with a partly routing unit: 0 expected for humans.',
  maxTicks: 900,
  aiTeams: [],
  build() {
    stats = {};
    const goblin = Object.keys(UnitTypes).find((k) => UnitTypes[k].race === 'goblin' && /spear/i.test(k));
    return [
      unit('blue-human', 'blue', 'spearman', -20, 0, FACE_SOUTH),
      unit('blue-goblin', 'blue', goblin, 20, 0, FACE_SOUTH),
      unit('red-h1', 'red', 'swordsman', -20, 7, FACE_NORTH, { rows: 5, cols: 8 }),
      unit('red-h2', 'red', 'swordsman', -20, -7, FACE_SOUTH, { rows: 4, cols: 8 }),
      unit('red-g1', 'red', 'swordsman', 20, 7, FACE_NORTH, { rows: 5, cols: 8 }),
      unit('red-g2', 'red', 'swordsman', 20, -7, FACE_SOUTH, { rows: 4, cols: 8 })
    ];
  },
  onTick(ctx) {
    for (const id of ['blue-human', 'blue-goblin']) {
      const u = ctx.sim.unitsById.get(id);
      if (!u) continue;
      if (ctx.tick === 5) {
        for (const red of id === 'blue-human' ? ['red-h1', 'red-h2'] : ['red-g1', 'red-g2']) {
          ctx.sim.unitsById.get(red).issueAttackOrder(u);
        }
      }
      const alive = u.getAliveSoldiers();
      if (alive.length === 0) continue;
      const fleeing = alive.filter((s) => s.state === 'routing' || s.state === 'shattered').length;
      const st = stats[id] || (stats[id] = { mixed: 0, first: null });
      if (fleeing > 0 && fleeing < alive.length) st.mixed++;
      if (fleeing > 0 && st.first === null) {
        st.first = ctx.tick;
        ctx.log(`t${ctx.tick} ${id}: first rout, ${fleeing}/${alive.length} fleeing`);
      }
    }
  },
  onEnd(ctx) {
    for (const [id, st] of Object.entries(stats)) {
      ctx.log(`${id}: first rout t${st.first}, ticks partly routing: ${st.mixed}`);
    }
  }
};
