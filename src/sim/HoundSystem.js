import { CombatConfig } from '../config/CombatConfig.js';
import { HoundPack } from './HoundPack.js';
import { FocusPart } from './FocusPart.js';
import { rand } from './Rng.js';

// Per-tick behaviour of goblin hounds (unit.companions, see HoundPack).
// Runs after the spatial grid is rebuilt and BEFORE TargetingSystem, which
// skips hounds entirely (unitTypeDef.beast). The only things written here
// are the hound's state, targetId, formationSlot, houndWaypoint and
// gaitRunning; movement, facing, contact attacks and melee resolution are
// the normal systems.
//
// Modes (soldier.houndMode):
//   leashed   - stands beside its owner (or follows another hound, see
//               HoundPack.anchorFor); walks with the unit, runs when the unit
//               runs or when it falls behind. Leashed hounds are released
//               automatically at an enemy that fights the unit at close range
//               (see _autoUnleash).
//   attacking - sent at an enemy unit. ALWAYS runs. Circles round to the
//               target's flank or rear when the way is free (houndWaypoint,
//               read by MovementSystem), then runs at it and fights it.
//               Nobody steers it. Returns to its owner when the target unit
//               is gone, or when recalled.
//   rogue     - every handler is dead: runs in one random direction,
//               attacking any soldier close by (friendlies included), and
//               leaves through the map edge.

const _slot = { x: 0, z: 0 };
const DEG = Math.PI / 180;
// Flank stages: 0 undecided, 1 to the flank, 2 behind the rear, 3 done.
const FLANK_DONE = 4;

export class HoundSystem {
  constructor(spatialGrid) {
    this.spatialGrid = spatialGrid;
    // Set by BattleSimulation.setTerrain.
    this.terrain = null;
    this._buf = [];
    this._tick = 0;
    this._wp = { x: 0, z: 0 };
    this._shapes = new Map();
  }

  update(units, unitsById, soldiersById) {
    this._tick++;
    for (let i = 0; i < units.length; i++) {
      const unit = units[i];
      if (unit.companions.length === 0 || unit.companionKind === 'chargob' || unit.companionKind === 'horse') continue;
      this._updateUnit(unit, unitsById, soldiersById);
    }
  }

  _updateUnit(unit, unitsById, byId) {
    const perHandler = unit.soldiers[0]?.unitTypeDef.hounds?.perHandler ?? 1;
    const handlersAlive = unit.getAliveCount() > 0;

    if (unit.houndAutoSuppress > 0) {
      unit.houndAutoSuppress--;
    } else if (handlersAlive && !unit.leavingBattle && (this._tick % 3) === 0) {
      this._autoUnleash(unit, unitsById, byId);
    }

    for (const hound of unit.companions) {
      if (!hound.isAlive()) continue;
      const st = hound.state;
      if (st === 'routing' || st === 'shattered' || st === 'knockedDown' || st === 'staggered') continue;
      if (hound.airborneTicksLeft > 0) continue;

      if (!handlersAlive) {
        this._rogue(hound);
        continue;
      }
      if (hound.houndMode === 'attacking' && this._attack(hound, unitsById, byId, unit)) continue;
      this._leash(hound, unit, perHandler, byId);
    }
  }

  // Releases the leashed hounds at an enemy unit that fights the unit at
  // close range: a handler in melee, or an enemy near a leashed hound.
  _autoUnleash(unit, unitsById, byId) {
    const cfg = CombatConfig.hound;
    const companions = unit.companions;
    let leashed = false;
    for (let i = 0; i < companions.length; i++) {
      if (companions[i].isAlive() && companions[i].houndMode === 'leashed') { leashed = true; break; }
    }
    if (!leashed) return;

    const soldiers = unit.soldiers;
    for (let i = 0; i < soldiers.length; i++) {
      const s = soldiers[i];
      if (!s.isAlive() || s.state !== 'engaged' || s.targetId === null) continue;
      const t = byId.get(s.targetId);
      if (t && t.isAlive() && t.teamId !== unit.teamId) {
        unit.unleashHounds(t.unitId);
        return;
      }
    }

    const r2 = cfg.autoUnleashRadius * cfg.autoUnleashRadius;
    const cells = Math.ceil(cfg.autoUnleashRadius / this.spatialGrid.cellSize);
    for (let i = 0; i < companions.length; i++) {
      const h = companions[i];
      if (!h.isAlive() || h.houndMode !== 'leashed') continue;
      const near = this.spatialGrid.queryNearbyIntoExcludingTeam(
        this._buf, h.pos.x, h.pos.z, cells, h.teamId);
      let best = null;
      let bestD = r2;
      for (let k = 0; k < near.length; k++) {
        const o = near[k];
        if (!o.isAlive()) continue;
        const dx = o.pos.x - h.pos.x;
        const dz = o.pos.z - h.pos.z;
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = o; }
      }
      if (best) {
        const enemyUnit = unitsById.get(best.unitId);
        if (enemyUnit && !enemyUnit.isDefeated()) {
          unit.unleashHounds(enemyUnit.id);
          return;
        }
      }
    }
  }

  // Returns true when the hound is (still) attacking.
  _attack(hound, unitsById, byId, owner) {
    const targetUnit = unitsById.get(hound.houndTargetUnitId);
    const part = hound.houndTargetPart ?? null;
    if (!targetUnit || FocusPart.gone(targetUnit, part)) {
      this._stopAttack(hound);
      return false;
    }
    if (part !== null) return this._attackPart(hound, targetUnit, part);

    let target = hound.targetId !== null ? byId.get(hound.targetId) : null;
    if (!target || !target.isAlive() || target.unitId !== targetUnit.id) {
      target = this._nearestOf(hound, targetUnit);
    }
    if (!target) {
      this._stopAttack(hound);
      return false;
    }

    hound.targetId = target.id;
    hound.gaitRunning = true;

    // The flank is planned once per attacked UNIT.
    if (hound.houndFlankTarget !== targetUnit.id) {
      hound.houndFlankTarget = targetUnit.id;
      hound.houndFlankStage = 0;
      hound.houndFlankSide = 0;
      hound.houndFlankTicks = 0;
      hound.houndWaypoint = null;
    }

    if (hound.houndFlankStage < FLANK_DONE) {
      this._planFlank(hound, targetUnit, target, owner);
      if (hound.houndFlankStage === FLANK_DONE) {
        // Round the corner: bite whoever is nearest now.
        target = this._nearestOf(hound, targetUnit);
        hound.targetId = target.id;
      }
    }

    if (!hound.houndWaypoint) {
      const dx = target.pos.x - hound.pos.x;
      const dz = target.pos.z - hound.pos.z;
      const engage = CombatConfig.engagementRange;
      if (dx * dx + dz * dz <= engage * engage) {
        hound.state = 'engaged';
        return true;
      }
    }

    // While circling, the hound is 'marching' toward its waypoint; otherwise
    // it runs at its target.
    hound.state = hound.houndWaypoint ? 'marching' : 'impetuous';
    return true;
  }

  // Sent at chargob beasts (FocusPart): runs straight at the nearest one.
  _attackPart(hound, targetUnit, part) {
    let target = null;
    let best = Infinity;
    for (const b of FocusPart.members(targetUnit, part)) {
      const d = (b.pos.x - hound.pos.x) ** 2 + (b.pos.z - hound.pos.z) ** 2;
      if (d < best) { best = d; target = b; }
    }
    const engage = CombatConfig.engagementRange;
    hound.targetId = target.id;
    hound.gaitRunning = true;
    hound.houndWaypoint = null;
    hound.state = best <= engage * engage ? 'engaged' : 'impetuous';
    return true;
  }

  _stopAttack(hound) {
    hound.houndMode = 'leashed';
    hound.houndTargetUnitId = null;
    hound.houndTargetPart = null;
    hound.targetId = null;
    hound.houndWaypoint = null;
    hound.houndFlankTarget = null;
  }

  _finishFlank(hound) {
    hound.houndFlankStage = FLANK_DONE;
    hound.houndWaypoint = null;
  }

  // Extent of a target unit in its own frame, cached for the current tick.
  _shapeOf(unit) {
    let s = this._shapes.get(unit.id);
    if (s && s.tick === this._tick) return s;
    if (!s) { s = {}; this._shapes.set(unit.id, s); }
    s.tick = this._tick;
    const c = unit.getCenter();
    s.x = c.x;
    s.z = c.z;
    s.fx = Math.sin(unit.formationFacing);
    s.fz = Math.cos(unit.formationFacing);
    s.halfWidth = 0;
    s.halfDepth = 0;
    const list = unit.getAliveSoldiers();
    for (let i = 0; i < list.length; i++) {
      const dx = list[i].pos.x - c.x;
      const dz = list[i].pos.z - c.z;
      s.halfWidth = Math.max(s.halfWidth, Math.abs(dx * s.fz - dz * s.fx));
      s.halfDepth = Math.max(s.halfDepth, Math.abs(dx * s.fx + dz * s.fz));
    }
    return s;
  }

  // Walks the hound round the target unit: first level with its flank, then
  // behind its rear rank. Gives up (frontal attack) when other enemies block
  // both sides or the way takes too long.
  _planFlank(hound, targetUnit, nearest, owner) {
    const cfg = CombatConfig.hound;
    if (++hound.houndFlankTicks > cfg.flankMaxTicks) {
      this._finishFlank(hound);
      return;
    }
    const s = this._shapeOf(targetUnit);
    const dx = hound.pos.x - s.x;
    const dz = hound.pos.z - s.z;
    const ahead = dx * s.fx + dz * s.fz;
    const lateral = dx * s.fz - dz * s.fx;

    if (hound.houndFlankStage === 0) {
      const angle = Math.abs(Math.atan2(lateral, ahead));
      const ndx = nearest.pos.x - hound.pos.x;
      const ndz = nearest.pos.z - hound.pos.z;
      // Already behind it, or released right on top of it: just attack.
      if (angle >= cfg.flankMinAngleDeg * DEG ||
          ndx * ndx + ndz * ndz < cfg.flankCommitDistance * cfg.flankCommitDistance) {
        this._finishFlank(hound);
        return;
      }
      // The whole pack goes round the same side: judged by where the pack
      // as a whole stands, so it never splits in two.
      let sum = lateral;
      let n = 1;
      for (const o of owner ? owner.companions : []) {
        if (o === hound || !o.isAlive() || o.houndMode !== 'attacking' ||
            o.houndTargetUnitId !== targetUnit.id) continue;
        sum += (o.pos.x - s.x) * s.fz - (o.pos.z - s.z) * s.fx;
        n++;
      }
      const pref = sum / n >= 0 ? 1 : -1;
      if (this._routeClear(hound, targetUnit, s, pref)) hound.houndFlankSide = pref;
      else if (this._routeClear(hound, targetUnit, s, -pref)) hound.houndFlankSide = -pref;
      else {
        this._finishFlank(hound);
        return;
      }
      hound.houndFlankStage = 1;
    }

    let wp = this._wpPoint(s, hound.houndFlankSide, hound.houndFlankStage);
    const wx = wp.x - hound.pos.x;
    const wz = wp.z - hound.pos.z;
    if (wx * wx + wz * wz < cfg.flankReach * cfg.flankReach) {
      if (++hound.houndFlankStage >= FLANK_DONE) {
        this._finishFlank(hound);
        return;
      }
      wp = this._wpPoint(s, hound.houndFlankSide, hound.houndFlankStage);
    }
    if (!hound.houndWaypoint) hound.houndWaypoint = { x: 0, z: 0 };
    hound.houndWaypoint.x = wp.x;
    hound.houndWaypoint.z = wp.z;
  }

  // Waypoint 1 lies off the flank, slightly ahead of the middle; waypoint 2
  // behind the rear rank.
  _wpPoint(s, side, stage) {
    // Stage 1: wide round the front corner; 2: off the flank; 3: behind the
    // rear rank (stage 4 = done).
    const gap = CombatConfig.hound.flankGap;
    const lateral = side * (stage <= 2 ? s.halfWidth + gap : s.halfWidth * 0.4);
    const ahead = stage === 1 ? s.halfDepth + gap
      : stage === 2 ? 0
      : -(s.halfDepth + gap);
    this._wp.x = s.x + s.fz * lateral + s.fx * ahead;
    this._wp.z = s.z - s.fx * lateral + s.fz * ahead;
    return this._wp;
  }

  // True when no enemy outside the target unit stands at either waypoint.
  _routeClear(hound, targetUnit, s, side) {
    const cfg = CombatConfig.hound;
    const b = CombatConfig.mapBounds;
    const r2 = cfg.flankClearRadius * cfg.flankClearRadius;
    const cells = Math.ceil(cfg.flankClearRadius / this.spatialGrid.cellSize);
    for (let stage = 1; stage < FLANK_DONE; stage++) {
      const wp = this._wpPoint(s, side, stage);
      const x = wp.x;
      const z = wp.z;
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return false;
      if (this.terrain && this.terrain.isBlocked(x, z)) return false;
      const near = this.spatialGrid.queryNearbyIntoExcludingTeam(
        this._buf, x, z, cells, hound.teamId);
      for (let i = 0; i < near.length; i++) {
        const o = near[i];
        if (!o.isAlive() || o.unitId === targetUnit.id) continue;
        const dx = o.pos.x - x;
        const dz = o.pos.z - z;
        if (dx * dx + dz * dz < r2) return false;
      }
    }
    return true;
  }

  _nearestOf(hound, unit) {
    const list = unit.getAliveSoldiers();
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < list.length; i++) {
      const dx = list[i].pos.x - hound.pos.x;
      const dz = list[i].pos.z - hound.pos.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = list[i]; }
    }
    return best;
  }

  _leash(hound, unit, perHandler, byId) {
    const cfg = CombatConfig.hound;
    hound.houndMode = 'leashed';
    hound.targetId = null;
    hound.houndWaypoint = null;
    hound.houndFlankTarget = null;

    const anchor = HoundPack.anchorFor(hound, unit, byId);
    if (anchor === null) {
      this._rogue(hound);
      return;
    }

    HoundPack.slotAround(anchor, hound, perHandler, unit.formationFacing, _slot);
    hound.formationSlot.x = _slot.x;
    hound.formationSlot.z = _slot.z;

    const dx = _slot.x - hound.pos.x;
    const dz = _slot.z - hound.pos.z;
    // Runs with a running unit, and to catch up when it falls behind.
    hound.gaitRunning = unit.gaitRunning === true
      || (dx * dx + dz * dz) > cfg.catchUpDistance * cfg.catchUpDistance;

    if (hound.state === 'engaged' || hound.state === 'impetuous' || hound.state === 'marching') {
      hound.state = 'idle';
    }
  }

  _rogue(hound) {
    const cfg = CombatConfig.hound;
    hound.houndMode = 'rogue';
    hound.gaitRunning = true;
    hound.houndWaypoint = null;

    if (!hound.houndRogueDir) {
      const a = rand() * Math.PI * 2;
      hound.houndRogueDir = { x: Math.sin(a), z: Math.cos(a) };
    }
    const dir = hound.houndRogueDir;

    // Leaving through the map edge.
    const b = CombatConfig.mapBounds;
    const m = cfg.rogueEdgeMargin;
    if (hound.pos.x < b.minX + m || hound.pos.x > b.maxX - m ||
        hound.pos.z < b.minZ + m || hound.pos.z > b.maxZ - m) {
      hound.state = 'shattered';
      hound.targetId = null;
      hound.fleeDirection = { x: dir.x, z: dir.z };
      return;
    }

    // Bites the nearest soldier of ANY team close by.
    const candidates = this.spatialGrid.queryNearbyInto(this._buf, hound.pos.x, hound.pos.z, 1);
    const r2 = cfg.rogueVictimRadius * cfg.rogueVictimRadius;
    const engage2 = CombatConfig.engagementRange * CombatConfig.engagementRange;
    let best = null;
    let bestD = r2;
    for (let i = 0; i < candidates.length; i++) {
      const o = candidates[i];
      if (o === hound || !o.isAlive()) continue;
      const dx = o.pos.x - hound.pos.x;
      const dz = o.pos.z - hound.pos.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = o; }
    }

    if (best) {
      hound.targetId = best.id;
      hound.state = bestD <= engage2 ? 'engaged' : 'impetuous';
      return;
    }

    hound.targetId = null;
    hound.formationSlot.x = hound.pos.x + dir.x * 8;
    hound.formationSlot.z = hound.pos.z + dir.z * 8;
    hound.state = 'idle';
  }
}
