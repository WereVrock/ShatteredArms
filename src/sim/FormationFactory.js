import { Soldier } from './Soldier.js';
import { Unit } from './Unit.js';
import { raceOf } from '../config/RaceConfig.js';
import { CombatConfig } from '../config/CombatConfig.js';
import { FormationGrid } from './FormationGrid.js';
import { CrewPairing } from './CrewPairing.js';
import { HoundPack } from './HoundPack.js';
import { CrewFormation } from './CrewFormation.js';
import { ChargobPack } from './ChargobPack.js';
import { Officers } from './Officers.js';
import { Animators } from './Animators.js';
import { Bannerman } from './Bannerman.js';
import { Commander } from './Commander.js';
import { HorseHerd } from './HorseHerd.js';

// Builds a Unit with soldiers arranged in a grid formation. Whether the unit
// is skeleton comes from its unit type's race, not from a flag.
//
// Spacing: a unit type may declare formationSpacing (cavalry does, because
// mounts are longer than a footman's footprint). When present it overrides
// the caller's spacing argument, so every scenario builder gets the right
// grid without knowing about per-type spacing. Unit.getFormationSpacing
// reads the same field, so spawn positions and later re-layouts agree.
//
// Officers (see Officers.js) are built on top of the requested size.
//
// Race unit-size: a unit type's RACE may declare unitSizeMultiplier (see
// RaceConfig.js). When present, createGridUnit expands the rows x cols
// template to build a bigger unit — the scenario still declares a STANDARD
// size and the race does the rest. This is intentionally NOT applied by
// createUnitWithCount, where the caller passes an explicit surviving count
// (campaign path) and a multiplier would silently double it.
export class FormationFactory {
static createGridUnit({ id, teamId, unitTypeDef, originX, originZ, facing, rows, cols, spacing: requestedSpacing }) {
    const spacing = unitTypeDef.formationSpacing ?? requestedSpacing;
    const unit = new Unit({ id, teamId, formationFacing: facing, unitTypeDef });

    // Race unit-size multiplier. rows x cols is a STANDARD-size template —
    // "what a human unit of this archetype looks like". A race may build
    // larger units from the same template (goblins, unitSizeMultiplier
    // 2.0, build units with twice the soldiers). Applied by EXPANDING
    // COLUMNS first — rows are the formation's depth axis and the
    // scenario author chose that depth deliberately.
    //
    // The discipline clamp below then applies on top of the race
    // expansion: a low-discipline unit may be rebalanced so it is not
    // narrower than minFormationCols and not shallower than
    // minFormationRows, with no stub back row. The final column count
    // and the derived row count are what the placement loop below uses,
    // so a scenario-deployed unit starts in the shape it will fight in —
    // no post-deploy reformation.
    const sizeMult = unitTypeDef.gridSizeMultiplier ?? raceOf(unitTypeDef).unitSizeMultiplier;
    const size = Math.max(1, Math.round(rows * cols * sizeMult));
    const officers = Officers.plan(unitTypeDef, size);
    const hasBanner = Bannerman.eligible(unitTypeDef, size);
    // Animated units: Animators first (back row), then the skeletons.
    const animatorDef = Animators.animatorDefOf(unitTypeDef);
    const animatorCount = animatorDef ? Animators.plan(unitTypeDef, size) : 0;
    const bannerCount = hasBanner ? Bannerman.countFor(unitTypeDef, size) : 0;
    const cmdExtra = Commander.extraCount(unitTypeDef);
    const totalSoldiers = animatorCount + size + officers.length + bannerCount + cmdExtra;
    if (unitTypeDef.crew) {
      return FormationFactory._createCrewUnit(unit, {
        id, teamId, unitTypeDef, originX, originZ, facing, count: totalSoldiers, spacing, officers
      });
    }
    const baseCols = Math.max(1, Math.ceil(totalSoldiers / rows));

    const effectiveCols = FormationGrid.constrainColsForDiscipline(
      baseCols, totalSoldiers, unitTypeDef, CombatConfig
    );
    const effectiveRows = Math.ceil(totalSoldiers / effectiveCols);

    // Rows are laid out in the unit's own frame (row 0 = back) and turned by
    // `facing`, as createUnitWithCount does. Without the turn, a unit facing
    // away from +z had its rows reversed (front rank at the back), which
    // starved the side facing north in every scenario (found by the AI arena:
    // the unit at -z facing south won even 1-vs-1 with no AI).
    const cos = Math.cos(facing);
    const sin = Math.sin(facing);
    let placed = 0;
    for (let r = 0; r < effectiveRows && placed < totalSoldiers; r++) {
      const remaining = totalSoldiers - placed;
      const rowCols = Math.min(effectiveCols, remaining);
      for (let c = 0; c < rowCols; c++) {
        const localX = (c - (rowCols - 1) / 2) * spacing;
        const localZ = r * spacing;
        const x = originX + localX * cos + localZ * sin;
        const z = originZ - localX * sin + localZ * cos;
        const soldier = new Soldier({
          unitId: id,
          teamId,
          unitTypeDef: placed < animatorCount ? animatorDef
            : Commander.defAt(unitTypeDef, placed, totalSoldiers, cmdExtra),
          x,
          z,
          facing
        });
        unit.addSoldier(soldier);
        placed++;
      }
    }

    unit.formationOrigin = { x: originX, z: originZ };
    unit.finalizeFormationOffsets(effectiveCols);
    Animators.attach(unit, animatorCount);
    Officers.attach(unit, officers, { hasBanner });
    if (hasBanner) Bannerman.attach(unit, bannerCount);
    Commander.attach(unit, cmdExtra, unitTypeDef);
    ChargobPack.attach(unit);
    CrewPairing.assignInitialRoles(unit);
    HoundPack.attach(unit);
    HorseHerd.attach(unit);

    return unit;
  }

  // Same grid-formation idea as createGridUnit, but for an arbitrary soldier
  // count that may not factor into a clean rows x cols rectangle. Rows are
  // built left-to-right, and the final row may be shorter — each row is
  // individually centred on its own width so the formation stays symmetric.
  // Used by the campaign to deploy depleted units at their surviving count.
  //
  // Does NOT apply the race unit-size multiplier: `count` here is an
  // explicit number (typically a surviving soldier count read back from the
  // extraction record) and doubling it would be wrong. A goblin unit
  // deployed at 30 survivors deploys with 30 goblins.
static createUnitWithCount({ id, teamId, unitTypeDef, originX, originZ, facing, count: size, spacing: requestedSpacing, officerLevel, officersMissing }) {
    const spacing = unitTypeDef.formationSpacing ?? requestedSpacing;
    const unit = new Unit({ id, teamId, formationFacing: facing, unitTypeDef });
    if (size <= 0) {
      unit.formationOrigin = { x: originX, z: originZ };
      return unit;
    }
    const officers = Officers.plan(unitTypeDef, size, officerLevel, officersMissing);
    const hasBanner = Bannerman.eligible(unitTypeDef, size);
    const animatorDef = Animators.animatorDefOf(unitTypeDef);
    const animatorCount = animatorDef ? Animators.plan(unitTypeDef, size) : 0;
    const bannerCount = hasBanner ? Bannerman.countFor(unitTypeDef, size, officerLevel) : 0;
    const cmdExtra = Commander.extraCount(unitTypeDef);
    const count = animatorCount + size + officers.length + bannerCount + cmdExtra;

    if (unitTypeDef.crew) {
      return FormationFactory._createCrewUnit(unit, {
        id, teamId, unitTypeDef, originX, originZ, facing, count, spacing, officers
      });
    }

    // Column count (preferredRows / square-ish default, then the
    // discipline clamp) is resolved by columnsForCount, which depthForCount
    // shares so layout code can predict this unit's footprint.
    const cols = FormationFactory.columnsForCount(count, unitTypeDef);

    const cos = Math.cos(facing);
    const sin = Math.sin(facing);

    for (let i = 0; i < count; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const rowCount = Math.min(cols, count - r * cols);
      const localX = (c - (rowCount - 1) / 2) * spacing;
      const localZ = r * spacing;

      const rotatedX = localX * cos + localZ * sin;
      const rotatedZ = -localX * sin + localZ * cos;

      const soldier = new Soldier({
        unitId: id,
        teamId,
        unitTypeDef: i < animatorCount ? animatorDef : Commander.defAt(unitTypeDef, i, count, cmdExtra),
        x: originX + rotatedX,
        z: originZ + rotatedZ,
        facing
      });
      soldier.formationOffset = { x: localX, z: localZ };
      unit.addSoldier(soldier);
    }

    unit.formationOrigin = { x: originX, z: originZ };
    // finalizeFormationOffsets re-runs the clamp (idempotent — the
    // incoming cols are already clamped) and lays out the grid, setting
    // formationCols and currentWidthUnits. Using the shared method
    // rather than setting the fields manually keeps every caller on the
    // same code path.
    unit.finalizeFormationOffsets(cols);
    Animators.attach(unit, animatorCount);
    Officers.attach(unit, officers, { hasBanner });
    if (hasBanner) Bannerman.attach(unit, bannerCount);
    Commander.attach(unit, cmdExtra, unitTypeDef);
    CrewPairing.assignInitialRoles(unit);
    HoundPack.attach(unit);
    ChargobPack.attach(unit);
    HorseHerd.attach(unit);
    return unit;
  }

  // Crew-served units (goblin megabowman): soldiers are laid out as cells,
  // one shooter + one carrier per cell (see CrewFormation). `unit` is the
  // empty Unit the caller already created.
  static _createCrewUnit(unit, { id, teamId, unitTypeDef, originX, originZ, facing, count, spacing, officers }) {
    unit.formationOrigin = { x: originX, z: originZ };
    if (count <= 0) return unit;

    for (let i = 0; i < count; i++) {
      unit.addSoldier(new Soldier({
        unitId: id, teamId, unitTypeDef, x: originX, z: originZ, facing
      }));
    }

    // Officers first: the crew layout leaves them out of the pairs.
    Officers.attach(unit, officers);
    const cols = FormationFactory.columnsForCount(count - (officers?.length ?? 0), unitTypeDef);
    unit.finalizeFormationOffsets(cols);
    CrewPairing.assignInitialRoles(unit);

    const cos = Math.cos(facing);
    const sin = Math.sin(facing);
    for (const s of unit.soldiers) {
      const lx = s.formationOffset.x;
      const lz = s.formationOffset.z;
      s.pos.x = originX + lx * cos + lz * sin;
      s.pos.z = originZ + (-lx * sin + lz * cos);
      s.terrainSafeX = s.pos.x;
      s.terrainSafeZ = s.pos.z;
      s.formationSlot = { x: s.pos.x, z: s.pos.z };
    }
    return unit;
  }

  // Column count createUnitWithCount uses for `count` soldiers.
  //
  // A unit type may declare a preferred row count (e.g. archers fight
  // better in a wide, shallow line), in which case
  // cols = ceil(count / preferredRows). Otherwise the square-ish default
  // applies: cols = ceil(sqrt(1.6 x count)), with no upper limit.
  //
  // Discipline clamp: low-discipline units cannot be narrower than
  // minFormationCols or shallower than minFormationRows; when the row
  // floor applies, rows are rebalanced so there is no stub back row.
  // This overrides preferredRows — a low-discipline archer that
  // declares preferredRows: 2 is still widened to satisfy the row
  // floor. Same rule as the deployment path and the reshape path, so
  // scenario and campaign units deploy identically.
  static columnsForCount(count, unitTypeDef) {
    if (unitTypeDef.crew) return CrewFormation.columnsForCount(count, unitTypeDef);
    let baseCols;
    if (unitTypeDef.preferredRows && unitTypeDef.preferredRows > 0) {
      baseCols = Math.max(1, Math.ceil(count / unitTypeDef.preferredRows));
    } else {
      baseCols = Math.max(1, Math.ceil(Math.sqrt(count * 1.6)));
    }
    return FormationGrid.constrainColsForDiscipline(
      baseCols, count, unitTypeDef, CombatConfig
    );
  }

  // Front-row to back-row distance of a unit of `count` soldiers built by
  // createUnitWithCount. Lets a layout planner space ranks before any
  // unit exists. 0 for a single row (or fewer than two soldiers).
  static depthForCount(count, unitTypeDef, requestedSpacing) {
    if (count <= 1) return 0;
    const spacing = unitTypeDef.formationSpacing ?? requestedSpacing;
    const cols = FormationFactory.columnsForCount(count, unitTypeDef);
    if (unitTypeDef.crew) return CrewFormation.depth(Math.ceil(count / 2), cols, spacing);
    const rows = Math.ceil(count / cols);
    return (rows - 1) * spacing;
  }

  // Side-to-side width of the widest row of a unit of `count` soldiers
  // built by createUnitWithCount. Lets a layout planner keep neighbouring
  // units from overlapping before any unit exists. 0 for fewer than two
  // soldiers.
  static widthForCount(count, unitTypeDef, requestedSpacing) {
    if (count <= 1) return 0;
    const spacing = unitTypeDef.formationSpacing ?? requestedSpacing;
    const cols = FormationFactory.columnsForCount(count, unitTypeDef);
    const wide = unitTypeDef.crew ? Math.ceil(count / 2) : count;
    return (Math.min(cols, wide) - 1) * spacing;
  }
}
