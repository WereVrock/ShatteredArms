// 100 elite goblin swordsmen, no shield, vs one chargob unit. Both teams run
// the team AI. The chargob probe logs beasts/handlers and flags the usual
// chargob problems.
import { unit, FACE_SOUTH, FACE_NORTH } from './helpers.js';
import { UnitTypes } from '../../config/UnitTypes.js';
import { FormationFactory } from '../../sim/FormationFactory.js';
import { createChargobProbe } from './chargobProbe.js';

// Total soldiers in the blue unit, officers included. createGridUnit would
// double rows x cols for goblins (unitSizeMultiplier 2.0), so the unit is
// built by count instead: 99 swordsmen + 1 lieutenant (officerLevel 0).
// globalThis.__eliteCount lets a sweep page set the size without editing this file.
// Read inside build(), not at load, so each run picks up the current value.
const BLUE_OFFICERS_AT_LEVEL_0 = 1;
function blueTotal() { return globalThis.__eliteCount ?? 100; }

function chargobTypeKey() {
  return Object.keys(UnitTypes).find((k) => UnitTypes[k] && UnitTypes[k].chargob);
}

let probe = null;

export default {
  id: 'elite-noshield-swordsmen-vs-chargob',
  name: 'Elite swordsmen (no shield) x100 vs chargob',
  description: '100 elite goblin swordsmen without shields against one chargob unit, both teams under the team AI.',
  maxTicks: 2700,
  aiTeams: ['blue', 'red'],
  build() {
    probe = createChargobProbe({ logEvery: 30 });
    const key = chargobTypeKey();
    if (!key) throw new Error('eliteNoShieldVsChargob: no unit type with a `chargob` definition found in UnitTypes');
    return [
      FormationFactory.createUnitWithCount({
        id: 'blue-esword-noshield',
        teamId: 'blue',
        unitTypeDef: UnitTypes.eliteGoblinSwordsmanNoShield,
        originX: 0,
        originZ: -14,
        facing: FACE_SOUTH,
        count: blueTotal() - BLUE_OFFICERS_AT_LEVEL_0,
        spacing: 0.7,
        officerLevel: 0
      }),
      unit('red-chargob', 'red', key, 0, 16, FACE_NORTH)
    ];
  },
  onTick(ctx) {
    probe.onTick(ctx);
  },
  onEnd(ctx) {
    probe.onEnd(ctx);
  }
};
