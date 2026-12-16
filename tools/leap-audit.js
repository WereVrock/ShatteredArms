// Browser regression checks: import runLeapAudit() from the dev console.
import { unit } from '../src/headless/scenarios/helpers.js';
import { CombatConfig } from '../src/config/CombatConfig.js';
import { BattleSimulation } from '../src/sim/BattleSimulation.js';
import { RangedCombatSystem } from '../src/sim/RangedCombatSystem.js';
import { unitIconSvg } from '../src/ui/UnitIcon.js';
import { UnitTypes } from '../src/config/UnitTypes.js';

export function runLeapAudit() {
  const results = [];
  const check = (name, value) => { if (!value) throw new Error(name); results.push(name); };
  const make = (id, team, type, x, z) => unit(id, team, type, x, z, 0, { rows: 1, cols: 1 });
  const elf = make('elf', 'blue', 'elfSwordsman', 0, 0);
  const goblin = make('goblin', 'red', 'goblinSwordsman', .4, 0);
  const human = make('human', 'red', 'swordsman', -.4, 0);
  const bone = make('bone', 'red', 'skeletonSwordsman', 0, .4);
  const friend = make('friend', 'blue', 'goblinSwordsman', 0, -.4);
  const far = make('far', 'red', 'goblinSwordsman', 3, 0);
  const units = [elf, goblin, human, bone, friend, far];
  const sim = new BattleSimulation(units);
  const all = units.flatMap(u => u.soldiers);
  const e = elf.soldiers[0], g = goblin.soldiers[0], h = human.soldiers[0], b = bone.soldiers[0];
  const before = new Map(all.map(s => [s.id, s.hp]));
  sim.spatialGrid.rebuild(all);
  sim.leapSystem._land(e, CombatConfig.leap, sim.combatResolutionSystem);
  check('Goblin takes 3.2 blast damage', Math.abs(before.get(g.id) - g.hp - 3.2) < 1e-8);
  check('Goblin is thrown outward and knocked down', g.airborneTicksLeft > 0 && g.knockbackVel.x > 0 && g.knockedDownTicksLeft > 0);
  check('Human is unaffected', h.hp === before.get(h.id) && h.state !== 'knockedDown' && h.staggerTicksLeft === 0);
  check('Light skeleton also gets thrown', b.hp < before.get(b.id) && b.airborneTicksLeft > 0);
  check('Friendly and distant soldiers are unaffected', [friend, far].every(u => u.soldiers.every(s => s.hp === before.get(s.id) && !s.airborneTicksLeft)));
  check('Landing resets elf attack cooldown', e.attackCooldownTicks === 0);
  check('Landing emits hit and knockdown events', sim.combatResolutionSystem.events.some(x => x.type === 'hit') && sim.combatResolutionSystem.events.some(x => x.type === 'knockdown'));
  g.hp = .1; g.pos = { ...e.pos }; g.state = 'routing';
  sim.spatialGrid.rebuild(all);
  sim.leapSystem._land(e, CombatConfig.leap, sim.combatResolutionSystem);
  check('Coincident blast has an outward velocity', Math.hypot(g.knockbackVel.x, g.knockbackVel.z) > 0);
  check('Lethal blast credits the elf', g.state === 'dead' && e.killsThisBattle > 0);

  const enemy = make('enemy', 'red', 'swordsman', 0, .5);
  const targetSim = new BattleSimulation([elf, enemy]);
  const a = enemy.soldiers[0];
  targetSim.spatialGrid.rebuild([e, a]);
  targetSim.proximityMap.rebuild([e, a]);
  e.leapUntargetableTicks = 20;
  check('New target acquisition blocked', targetSim.targetingSystem._findNearestEnemy(a, 5) === null);
  e.leapUntargetableTicks = 0;
  check('Target acquisition resumes', targetSim.targetingSystem._findNearestEnemy(a, 5) === e);
  let swings = 0;
  targetSim.combatResolutionSystem._resolveAttack = () => swings++;
  a.state = 'engaged'; a.targetId = e.id; a.attackCooldownTicks = 0;
  e.leaping = true;
  targetSim.combatResolutionSystem.update([a, e], targetSim.unitsById);
  check('Airborne elf cannot be hit in melee', swings === 0);
  e.leaping = false; e.leapUntargetableTicks = 5;
  // Stop the defender attacking for this check.
  e.state = 'idle';
  a.targetId = e.id; a.state = 'engaged';
  targetSim.combatResolutionSystem.update([a, e], targetSim.unitsById);
  check('Landing grace blocks melee', swings === 0);
  e.leapUntargetableTicks = 0;
  targetSim.combatResolutionSystem.update([a, e], targetSim.unitsById);
  check('Melee resumes when grace expires', swings > 0);

  const bow = make('bow', 'red', 'archer', 0, 12);
  const archer = bow.soldiers[0];
  let arrows = 0;
  const ranged = new RangedCombatSystem({ spawn() { arrows++; } });
  const rangedUnits = new Map([[bow.id, bow], [elf.id, elf]]);
  const shoot = () => {
    archer.state = 'ranged'; archer.targetId = e.id; archer.attackCooldownTicks = 0;
    ranged.unitsWithShootersLastTick.add(bow.id); ranged.volleyCooldownByUnit.set(bow.id, 0);
    ranged.update([archer, e], rangedUnits);
  };
  e.leapUntargetableTicks = 20; e.leaping = true; shoot();
  check('No arrow released on takeoff tick with a stale target', arrows === 0);
  e.leaping = false; e.leapUntargetableTicks = 3; shoot();
  check('No new arrow during landing grace', arrows === 0);
  e.leapUntargetableTicks = 0; shoot();
  check('Arrows resume after protection', arrows > 0);

  // Exercise the real leap timer, including a flight longer than its default.
  for (const flightTicks of [CombatConfig.leap.durationTicks, 35]) {
    const jumper = make('timer-elf', 'blue', 'elfSwordsman', 0, 0);
    const timing = new BattleSimulation([jumper]);
    const j = jumper.soldiers[0];
    const step = () => timing.leapSystem.update([j], timing.unitsById, null, timing.deltaSeconds, timing.combatResolutionSystem);
    timing.leapSystem._jump(j, { pos: { x: 0, z: 3 } }, null, timing.deltaSeconds, CombatConfig.leap);
    for (let remaining = flightTicks; remaining > 0; remaining--) {
      j.airborneTicksLeft = remaining;
      step();
      check(`Flight ${flightTicks}: protection stays full at ${remaining}`, j.leapUntargetableTicks === CombatConfig.tickRateHz);
    }
    j.airborneTicksLeft = 0;
    step();
    check(`Flight ${flightTicks}: landing starts a full second`, !j.leaping && j.leapUntargetableTicks === CombatConfig.tickRateHz);
    for (let elapsed = 1; elapsed < CombatConfig.tickRateHz; elapsed++) {
      step();
      check(`Flight ${flightTicks}: still protected ${elapsed} ticks after landing`, j.leapUntargetableTicks === CombatConfig.tickRateHz - elapsed);
    }
    step();
    check(`Flight ${flightTicks}: protection expires one second after landing`, j.leapUntargetableTicks === 0);
  }

  const blue = unit('battle-elf', 'blue', 'elfSwordsman', 0, 0, 0, { rows: 2, cols: 4 });
  const red = unit('battle-goblin', 'red', 'goblinSwordsman', 0, 4, Math.PI, { rows: 3, cols: 4 });
  blue.focusTargetUnitId = red.id; red.focusTargetUnitId = blue.id;
  const battle = new BattleSimulation([blue, red]);
  let landings = 0, blastHits = 0;
  const land = battle.leapSystem._land.bind(battle.leapSystem);
  battle.leapSystem._land = (...args) => {
    landings++;
    const start = battle.combatResolutionSystem.events.length;
    land(...args);
    blastHits += battle.combatResolutionSystem.events.slice(start).filter(e => e.type === 'hit').length;
  };
  for (let tick = 0; tick < 360; tick++) battle.tick();
  check('Full battle: elves actually land and blast enemies', landings > 0 && blastHits > 0);
  check('Full battle: positions and HP stay finite', [blue, red].every(u => u.soldiers.every(s => Number.isFinite(s.hp + s.pos.x + s.pos.z))));

  for (const type of Object.values(UnitTypes)) {
    for (const undead of [false, true]) {
      const svg = unitIconSvg(type, undead);
      check(`${type.id}${undead ? ' undead' : ''}: one bottom-right race badge`,
        (svg.match(/data-race-badge=/g) || []).length === 1 && svg.includes('translate(62 62)'));
    }
  }
  return results;
}
