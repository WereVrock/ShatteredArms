// Chargob unit in a real battle under the team AI (both teams AI). No script:
// the probe only watches and logs. Use it to see what the AI does with the
// beasts and handlers.
import { unit, FACE_SOUTH, FACE_NORTH } from './helpers.js';
import { UnitTypes } from '../../config/UnitTypes.js';
import { createChargobProbe } from './chargobProbe.js';

function handlerTypeKey() {
  return Object.keys(UnitTypes).find((k) => UnitTypes[k] && UnitTypes[k].chargob);
}

let probe = null;

export default {
  id: 'chargob-battle-ai',
  name: 'Chargob herd: AI battle',
  description: 'Chargob unit + spearmen vs spearmen + cavalry, both teams under the team AI. Probe logs beasts/handlers and flags the usual chargob problems.',
  maxTicks: 1500,
  aiTeams: ['blue', 'red'],
  build() {
    probe = createChargobProbe({ logEvery: 15 });
    const key = handlerTypeKey();
    if (!key) throw new Error('chargobBattleAI: no unit type with a `chargob` definition found in UnitTypes');
    return [
      unit('blue-chargob', 'blue', key, 0, -16, FACE_SOUTH),
      unit('blue-spear-1', 'blue', 'spearman', -10, -16, FACE_SOUTH),
      unit('blue-spear-2', 'blue', 'spearman', 10, -16, FACE_SOUTH),
      unit('red-spear-1', 'red', 'spearman', -4, 16, FACE_NORTH),
      unit('red-spear-2', 'red', 'spearman', 6, 16, FACE_NORTH),
      unit('red-cav-1', 'red', 'horsemen', 0, 24, FACE_NORTH)
    ];
  },
  onTick(ctx) {
    probe.onTick(ctx);
  },
  onEnd(ctx) {
    probe.onEnd(ctx);
  }
};