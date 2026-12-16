// Where a chargob unit stands in the battle line: in the middle, spearmen on
// one side of it and swordsmen on the other. The beasts break the spear wall
// facing them, and the swordsmen beside them follow the charging beasts in.
// Shared by the deployment template and BattleLineFormation. Without a
// chargob unit the list is returned untouched.
import { isSpearmen } from '../config/UnitClasses.js';
import { unitTypeOf } from './behaviorUtils.js';

export function isChargobUnit(unit) {
  return unitTypeOf(unit)?.chargob !== undefined;
}

// units: line units sorted left to right. lateralOf(unit): signed position.
export function orderLineWithChargob(units, lateralOf) {
  const herds = units.filter(isChargobUnit);
  if (herds.length === 0) return units;
  const spear = [];
  const rest = [];
  for (const u of units) {
    if (isChargobUnit(u)) continue;
    (isSpearmen(unitTypeOf(u)) ? spear : rest).push(u);
  }
  const mean = list => list.reduce((s, u) => s + lateralOf(u), 0) / list.length;
  // Each kind keeps the side it started on.
  const spearLeft = spear.length === 0 || rest.length === 0 || mean(spear) <= mean(rest);
  return spearLeft ? [...spear, ...herds, ...rest] : [...rest, ...herds, ...spear];
}
