// Scripted chargob test: the handler unit walks east, then west (a 180 degree
// turn), then south, then strafes east while still facing south, then goads
// beasts into a charge at a stationary enemy, then retreats north. The probe
// logs which beast / handler is where and flags sideways walking, handlers
// inside a beast, handlers that do not run while working, thrown goaders.
//
// NOTE: this file must NOT be named chargobHerd.js: on Windows that is the same
// name as src/sim/ChargobHerd.js (case-insensitive).
import { unit, FACE_SOUTH, FACE_NORTH, FACE_EAST, FACE_WEST } from './helpers.js';
import { UnitTypes } from '../../config/UnitTypes.js';
import { ChargobPoke } from '../../sim/ChargobPoke.js';
import { createChargobProbe } from './chargobProbe.js';

const UNIT_ID = 'blue-chargob';

// The handler unit type is the one that declares `chargob`.
function handlerTypeKey() {
  return Object.keys(UnitTypes).find((k) => UnitTypes[k] && UnitTypes[k].chargob);
}

let probe = null;

const TIMELINE = [
  { at: 15, text: 'march EAST', run: (u) => u.issueMoveOrder(18, -14, FACE_EAST) },
  { at: 150, text: 'march WEST (180 degree turn)', run: (u) => u.issueMoveOrder(-18, -14, FACE_WEST) },
  { at: 300, text: 'march SOUTH', run: (u) => u.issueMoveOrder(-18, 2, FACE_SOUTH) },
  { at: 420, text: 'strafe EAST while facing SOUTH', run: (u) => u.issueMoveOrder(-6, 2, FACE_SOUTH) },
  { at: 520, text: 'goad 2 beasts', run: (u) => ChargobPoke.adjust(u, 2) },
  { at: 600, text: 'goad 1 more beast', run: (u) => ChargobPoke.adjust(u, 1) },
  { at: 700, text: 'retreat NORTH', run: (u) => u.issueMoveOrder(-6, -14, FACE_NORTH) }
];

export default {
  id: 'chargob-herd-script',
  name: 'Chargob herd: turns, strafe, goad charge',
  description: 'Scripted chargob unit: 180 degree turn, strafe, goaded charges. Logs beast/handler positions and flags sideways walking, handlers inside beasts, non-running handlers, thrown goaders.',
  maxTicks: 850,
  aiTeams: [],
  build() {
    probe = createChargobProbe({ logEvery: 15 });
    const key = handlerTypeKey();
    if (!key) throw new Error('chargobHerdScript: no unit type with a `chargob` definition found in UnitTypes');
    return [
      unit(UNIT_ID, 'blue', key, 0, -14, FACE_SOUTH),
      unit('red-target', 'red', 'spearman', -6, 28, FACE_NORTH)
    ];
  },
  onTick(ctx) {
    probe.onTick(ctx);
    for (const a of TIMELINE) {
      if (a.at !== ctx.tick) continue;
      const u = ctx.sim.unitsById.get(UNIT_ID);
      if (!u) continue;
      const r = a.run(u);
      ctx.log(`  >> t${ctx.tick} ORDER: ${a.text}${r === false ? ' (refused)' : ''}`);
    }
  },
  onEnd(ctx) {
    probe.onEnd(ctx);
  }
};