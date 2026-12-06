// Chargob tuning sandbox: the world. It runs the GAME's own simulation
// (BattleSimulation with real UnitTypes and roster sizes), so whatever is
// tuned here is what the game does. No DOM here.
import { BattleSimulation } from '../sim/BattleSimulation.js';
import { BattleAI } from '../ai/BattleAI.js';
import { FormationFactory } from '../sim/FormationFactory.js';
import { UnitTypes } from '../config/UnitTypes.js';
import { CombatConfig } from '../config/CombatConfig.js';
import { baseSizeFor } from '../scenarios/RosterScaling.js';

export const CHARGOB_TYPE = Object.keys(UnitTypes).find((k) => UnitTypes[k].chargob);
export const EXP_TYPE = 'goblinChargobExp';
export const CHARGOB_ID = 'blue-chargob';

export const ENEMY_TYPES = Object.keys(UnitTypes).filter(
  (k) => !UnitTypes[k].chargob && !UnitTypes[k].chargobBeast && k !== 'goblinHound' && k !== 'goblinCatcherHound'
);

export function sizeOf(typeKey) {
  return baseSizeFor(UnitTypes[typeKey]);
}

// Enemy setups: type, x, z (the chargob starts at 0, -14 facing +Z).
export const PRESETS = {
  'Düşmansız': [],
  'Mızrakçı (karşıdan)': [['spearman', 0, 14]],
  'Kılıççı (karşıdan)': [['swordsman', 0, 14]],
  '2 mızrakçı + süvari': [['spearman', -6, 16], ['spearman', 8, 16], ['horsemen', 0, 26]],
  'Okçu + kılıççı': [['swordsman', 0, 14], ['archer', 0, 24]],
  'Goblin hattı': [['goblinSwordsman', -7, 14], ['goblinSpearman', 7, 14]]
};

const AUTO_CHARGE = {
  min: CombatConfig.chargob.throughMinChance,
  max: CombatConfig.chargob.throughMaxChance
};

export class World {
  constructor() {
    this.enemyMode = 'attack'; // 'hold' | 'attack' | 'ai'
    this.autoCharge = false;
    this.experimental = false; // goblinChargobExp: fast beasts + catcher hounds
    this.catchersOn = true;    // experimental only: with or without the hounds
    this.handlerCount = sizeOf(CHARGOB_TYPE);
    this.presetName = 'Düşmansız';
    this.reset();
  }

  reset() {
    const chargob = FormationFactory.createUnitWithCount({
      id: CHARGOB_ID, teamId: 'blue', unitTypeDef: UnitTypes[this.experimental ? EXP_TYPE : CHARGOB_TYPE],
      originX: 0, originZ: -14, facing: 0, count: this.handlerCount, spacing: 0.7
    });
    if (!this.catchersOn) chargob.catchers.length = 0;
    this.strayTicks = 0;
    this.strayMax = 0;
    this.sim = new BattleSimulation([chargob]);
    this.tickCount = 0;
    this._serial = 0;
    this._dead = new Set();
    this.losses = { handlers: 0, handlersFront: 0, beasts: 0, enemies: 0 };
    for (const [type, x, z] of PRESETS[this.presetName]) this.spawnEnemy(type, x, z);
    this.setEnemyMode(this.enemyMode);
  }

  get chargob() {
    return this.sim.unitsById.get(CHARGOB_ID);
  }

  get enemies() {
    return this.sim.units.filter((u) => u.teamId !== 'blue');
  }

  spawnEnemy(typeKey, x, z) {
    const c = this.chargob.getCenter();
    const unit = FormationFactory.createUnitWithCount({
      id: `red-${typeKey}-${++this._serial}`, teamId: 'red', unitTypeDef: UnitTypes[typeKey],
      originX: x, originZ: z, facing: Math.atan2(c.x - x, c.z - z),
      count: sizeOf(typeKey), spacing: 0.7
    });
    this.sim.units.push(unit);
    this.sim.unitsById.set(unit.id, unit);
    this.setEnemyMode(this.enemyMode);
    return unit;
  }

  setEnemyMode(mode) {
    this.enemyMode = mode;
    this.sim.battleAI = mode === 'ai' && this.enemies.length > 0
      ? new BattleAI(this.sim.units, ['red'])
      : null;
    if (mode === 'hold') for (const u of this.enemies) u.stopOrder();
  }

  tick() {
    const cc = CombatConfig.chargob;
    cc.throughMinChance = this.autoCharge ? AUTO_CHARGE.min : 0;
    cc.throughMaxChance = this.autoCharge ? AUTO_CHARGE.max : 0;

    if (this.enemyMode === 'attack' && this.tickCount % 15 === 0) {
      const target = this.chargob;
      if (!target.isDefeated()) {
        for (const u of this.enemies) {
          if (!u.isDefeated() && !u.focusTargetUnitId) u.issueAttackOrder(target);
        }
      }
    }
    this.sim.tick();
    this.sim.combatResolutionSystem.drainEvents();
    this.sim.projectileSystem.drainEvents();
    this.tickCount++;
    this._countLosses();
    const strays = this.chargob.companions.filter((b) => b.isAlive() && b.beastStray).length;
    this.strayTicks += strays;
    this.strayMax = Math.max(this.strayMax, strays);
  }

  // Forward distance (m) of a point from the herd centre along its heading.
  forward(p) {
    const h = this.chargob._herd;
    if (!h) return 0;
    return (p.x - h.cx) * Math.sin(h.f) + (p.z - h.cz) * Math.cos(h.f);
  }

  herdBeasts() {
    return this.chargob.companions.filter((b) => b.isAlive() && !b.beastStray && !b.beastDetached
      && !b.chargeActive && b.state !== 'routing' && b.state !== 'shattered');
  }

  _countLosses() {
    for (const unit of this.sim.units) {
      for (const list of [unit.soldiers, unit.companions]) {
        for (const s of list) {
          if (s.isAlive() || s.state === 'extracted' || this._dead.has(s.id)) continue;
          this._dead.add(s.id);
          if (unit.teamId !== 'blue') this.losses.enemies++;
          else if (list === unit.companions) this.losses.beasts++;
          else {
            this.losses.handlers++;
            if (this.forward(s.pos) > 0) this.losses.handlersFront++;
          }
        }
      }
    }
  }

  // Numbers of this instant. front = handlers ahead of the herd centre,
  // leading = handlers ahead of the foremost beast.
  metrics() {
    const unit = this.chargob;
    const herd = unit._herd;
    const beasts = this.herdBeasts();
    const handlers = unit.soldiers.filter((s) => s.isAlive());
    let beastFront = 0;
    for (const b of beasts) beastFront = Math.max(beastFront, this.forward(b.pos));
    let front = 0;
    let leading = 0;
    if (herd && beasts.length > 0) {
      for (const s of handlers) {
        const f = this.forward(s.pos);
        if (f > 0) front++;
        if (f > beastFront) leading++;
      }
    }
    return {
      seconds: this.tickCount / CombatConfig.tickRateHz,
      handlers: handlers.length,
      beasts: beasts.length,
      strays: unit.companions.filter((b) => b.isAlive() && b.beastStray).length,
      fetchers: handlers.filter((s) => s.herdFetchId !== null).length,
      hounds: unit.catchers.filter((h) => h.isAlive()).length,
      catching: unit.catchers.filter((h) => h.isAlive() && h.catchId !== null).length,
      strayMax: this.strayMax,
      strayTime: this.strayTicks / CombatConfig.tickRateHz,
      charging: unit.companions.filter((b) => b.isAlive() && b.chargeActive).length,
      front,
      leading,
      beastFront,
      phase: herd ? herd.phase : '-',
      combat: !!(herd && herd.combat),
      motion: herd ? herd.motion : 0,
      lag: herd ? herd.headLag : 0,
      control: herd ? herd.control : 0,
      shock: unit._chargobShock || 0,
      engaged: handlers.filter((s) => s.state === 'engaged').length,
      losses: this.losses
    };
  }
}
