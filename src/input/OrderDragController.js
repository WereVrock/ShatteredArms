// ===== OrderDragController.js =====
import * as THREE from 'three';
import { CombatConfig } from '../config/CombatConfig.js';
import { ActiveTerrain } from '../session/ActiveTerrain.js';
import { SettingsStore } from '../ui/settings/SettingsStore.js';
import { setAttackCursor } from '../ui/MedievalTheme.js';
import { Gait } from '../sim/Gait.js';
import { CrewPairing } from '../sim/CrewPairing.js';

const LINE_GAP_BETWEEN_UNITS = 1.0;

const DRAG_CORNER_THRESHOLD = 0.3;

const HOLD_TIME_MS = 1000;

const RIGHT_DOUBLE_CLICK_MS = 350;
const RIGHT_DOUBLE_CLICK_PX = 6;

// Floor on how far the lateral gaps between units of a multi-unit selection
// may shrink while the line is narrowed. Applies to the GAPS only, never to
// a unit's own width, so any unit can still be dragged as narrow as the
// player wants.
const MIN_LATERAL_SCALE = 0.3;

// Right-click-and-hold-drag: Total-War style formation drag.
//
// Order routing on right-mouse-down:
//   - selected unit          -> fall through to drag (formation change)
//   - friendly unselected    -> move the group to that unit's center
//   - enemy unit             -> attack order (persistent chase of that unit)
//   - empty ground           -> start a formation drag
//
// Corner-anchored drag: once the cursor moves more than DRAG_CORNER_THRESHOLD
// from the initial click, the formation line is laid out BETWEEN the click
// point and the cursor.
//
// PICKING
// Unit picking is delegated to SelectionController.pickUnitAtScreen, which
// projects each unit's live center to screen space and returns the nearest
// within a small screen radius. The shared raycaster on SelectionController
// is still aimed (aimRaycasterFromEvent) because this controller needs it
// for the GROUND-PLANE hit — but the raycaster is no longer used to resolve
// which unit was clicked.
export class OrderDragController {
  constructor(canvas, sceneSetup, selectionController, orderPreviewView, deploymentPhase) {
    this.canvas = canvas;
    this.sceneSetup = sceneSetup;
    this.selectionController = selectionController;
    this.orderPreviewView = orderPreviewView;
    this.deploymentPhase = deploymentPhase || null;

    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.isOrderDragging = false;
    this._deploymentDrag = false;
    this.destinationPoint = null;
    this.anchorPoint = null;
    this._dragExceededThreshold = false;
    this._rightDownTime = 0;
    this.previewFacing = 0;
    this.previewWidthUnits = 0;
    this.defaultWidthByUnit = new Map();

    this._cursorOffset = { x: 0, z: 0 };

    // Spatially-sorted selection, captured once at right-mouse-down and
    // reused for the rest of the drag. See _sortByLateralPosition.
    this._orderedSelection = null;

    // Rigid-body layout snapshot, captured once at right-mouse-down.
    // Holds each selected unit's offset from the selection centroid in
    // the frame of the selection's average facing at drag start.
    //
    // This is what makes the group move as a rigid body: the drag
    // rotates that snapshot to the drag's facing and translates it to
    // the destination, so a unit that started in front stays in front
    // and a unit that started behind stays behind. See
    // _captureGroupLayout / _computePreservedPlacements.
    //
    // Null outside a drag, and cleared on _abortDrag. When null,
    // _computeLinePlacements falls back to the legacy line layout.
    this._preserveLayout = null;

    this.leftButtonDown = false;

    const MIN_WIDTH_UNITS = 0.6;
    this.minWidthUnits = MIN_WIDTH_UNITS;

    this._lastRightDownTime = 0;
    this._lastRightDownScreenX = 0;
    this._lastRightDownScreenY = 0;
    this._isDoubleClick = false;

    // True while the themed attack (sword) cursor is showing on the
    // canvas. Kept as a local mirror of the <html>.attack-cursor class so
    // a per-mousemove storm of identical "should be on" answers does not
    // re-toggle a class on the root every frame. Only written by
    // _setAttackCursor.
    this._attackCursorOn = false;

    // RAF throttle for the enemy-hover check. Mousemove fires up to 60-120+
    // times per second while the pointer moves; the pick
    // (pickUnitAtScreen) is a per-unit screen-space projection, so
    // coalescing to one check per animation frame caps the worst case at
    // 60 Hz regardless of mouse rate. `_lastAttackCursorEvent` holds the
    // latest position; the RAF callback reads and clears it. Both null
    // when idle.
    this._attackCursorRafId = null;
    this._lastAttackCursorEvent = null;

    this._bindEvents();
  }

  _bindEvents() {
    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        this.leftButtonDown = true;
        if (this.isOrderDragging) this._abortDrag();
        return;
      }
      if (e.button !== 2) return;
      if (this.leftButtonDown) return;

      const now = performance.now();
      const directMarchEnabled = SettingsStore.get().doubleClickDirectMarch !== false;
      this._isDoubleClick = directMarchEnabled &&
        (now - this._lastRightDownTime) < RIGHT_DOUBLE_CLICK_MS &&
        Math.abs(e.clientX - this._lastRightDownScreenX) < RIGHT_DOUBLE_CLICK_PX &&
        Math.abs(e.clientY - this._lastRightDownScreenY) < RIGHT_DOUBLE_CLICK_PX;
      this._lastRightDownTime = now;
      this._lastRightDownScreenX = e.clientX;
      this._lastRightDownScreenY = e.clientY;

      // Rooted units take no walking orders (deployment drags still move them).
      const deploying = !!(this.deploymentPhase && this.deploymentPhase.isActive());
      const rawSelection = Array.from(this.selectionController.selectedUnits)
        .filter(u => deploying || !u.rootIntent);
      if (rawSelection.length === 0) return;

      // Mirroring fix. The raw selection Set iterates in insertion order
      // — for box-select that is the master units array order, for
      // individual picks it is click order — neither of which is spatial.
      // Feeding that order into _computeLinePlacements assigns the
      // leftmost slot to whichever unit happens to be earliest in the
      // Set, which is the exact "right unit goes left, left unit goes
      // right" mirroring the player sees.
      //
      // Sort once, here, by each unit's lateral projection onto the
      // formation's right axis (derived from the current average facing).
      // The sorted array is cached on _orderedSelection and reused for
      // the rest of the drag so the ghost preview, the committed order,
      // and the post-commit flash all agree on which unit takes which
      // slot. Re-sorting per mousemove would let the order flip mid-drag
      // as the drag's facing rotates, which reads as a bug.
      const initialFacing = this._averageFacing(rawSelection);
      const selected = this._sortByLateralPosition(rawSelection, initialFacing);
      this._orderedSelection = selected;

      // Rigid-body snapshot. Captures every selected unit's offset from
      // the selection centroid, in the frame of the selection's average
      // facing at this instant. Replayed (rotated + scaled) for the rest
      // of the drag so the group moves as a body — front stays front.
      //
      // Captured BEFORE the virtual-cursor block below so the snapshot
      // is taken against the units' actual field positions, not against
      // any drag-time cursor offset.
      // With the command bar's "keep layout" toggle off, no snapshot is taken
      // and the units are lined up side by side (_computeLinePlacements).
      this._preserveLayout = SettingsStore.get().keepGroupLayout === false
        ? null
        : this._captureGroupLayout(selected, initialFacing);

      const inDeployment = !!(this.deploymentPhase && this.deploymentPhase.isActive());

      // Aim the shared raycaster from THIS click — OrderDragController
      // needs it below for the ground-plane hit.
      this.selectionController.aimRaycasterFromEvent(e);

      if (!inDeployment) {
        // Unit hit resolution is now screen-space projected, so pass the
        // raw client coordinates of the click. See
        // SelectionController.pickUnitAtScreen for the full rationale.
        const clickedUnitId = this.selectionController.pickUnitAtScreen(
          e.clientX, e.clientY, selected[0].teamId);
        if (clickedUnitId) {
          const clickedUnit = this.selectionController.unitsById.get(clickedUnitId);
          if (clickedUnit && !selected.includes(clickedUnit)) {
            if (clickedUnit.teamId === selected[0].teamId) {
              const center = clickedUnit.getCenter();
              const issued = this._issueGroupOrder(
                selected, center.x, center.z, undefined, null, this._resolveDirectMarch()
              );
              if (issued) {
                this._flashFormationCommit(selected, center.x, center.z, undefined, null);
              }
            } else {
              this._issueAttackOrder(selected, clickedUnit,
                this.selectionController.lastPickHound, this.selectionController.lastPickPart);
            }
            e.preventDefault();
            return;
          }
        }
      }

      const groundPoint = this._groundPickFromEvent(e);
      if (!groundPoint) return;

      this.anchorPoint = { x: groundPoint.x, z: groundPoint.z };
      this.destinationPoint = { x: groundPoint.x, z: groundPoint.z };
      // Reuse the facing captured before the sort — recomputing from the
      // sorted array would read selected[0].formationFacing, which is a
      // different unit's facing than the raw selection's first entry.
      this.previewFacing = initialFacing;

      for (const u of selected) {
        this.defaultWidthByUnit.set(u.id, u.currentWidthUnits || 3);
      }
      this.previewWidthUnits = this._totalDefaultWidth(selected);

      const useVirtualCursor =
        SettingsStore.get().virtualCursorDragEnabled !== false;
      if (useVirtualCursor) {
        this._cursorOffset.x = -this.previewWidthUnits * Math.cos(this.previewFacing);
        this._cursorOffset.z =  this.previewWidthUnits * Math.sin(this.previewFacing);
        document.body.style.cursor = 'none';
      } else {
        this._cursorOffset.x = 0;
        this._cursorOffset.z = 0;
      }

      this.isOrderDragging = true;
      this._deploymentDrag = inDeployment;
      this._dragExceededThreshold = false;
      this._rightDownTime = performance.now();
      e.preventDefault();
    });

    // Enemy-hover cursor. Two O(1) guards fire before the per-unit pick
    // is even attempted:
    //
    //   1. isOrderDragging — while a drag runs, the drag path owns the
    //      pointer; virtual-cursor mode sets body.cursor = 'none' and the
    //      !important canvas rule for the sword would otherwise defeat
    //      it.
    //   2. e.target !== this.canvas — the pointer is on the army bar, a
    //      menu, a tooltip, etc., so nothing is hovered. This skips the
    //      pick entirely for the majority of mousemove events (the
    //      pointer spends most of its time on UI, not canvas).
    //
    // When either guard fires, any pending RAF is cancelled too: a
    // check scheduled a frame earlier against a canvas position must not
    // complete after the pointer has already moved off canvas (it would
    // re-show the sword based on stale coordinates).
    //
    // Only when both guards pass is the throttled check scheduled.
    window.addEventListener('mousemove', (e) => {
      if (this.isOrderDragging || e.target !== this.canvas) {
        this._cancelPendingAttackCursorCheck();
        this._setAttackCursor(false);
        this._setHoverHighlight(null);
        return;
      }
      this._scheduleAttackCursorCheck(e);
    });

    // Pointer left the canvas entirely (moved to another window, or off
    // the page). No further mousemoves will fire against the canvas, so
    // nothing would turn the sword off. Cancel any pending check and
    // drop it here.
    this.canvas.addEventListener('mouseleave', () => {
      this._cancelPendingAttackCursorCheck();
      this._setAttackCursor(false);
      this._setHoverHighlight(null);
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.isOrderDragging || !this.anchorPoint) return;
      // Use the spatially-sorted selection captured at mousedown. Re-reading
      // the raw Set here would revert to insertion order and reintroduce
      // the mirroring in the ghost preview the player sees while dragging.
      const selected = this._orderedSelection;
      if (!selected || selected.length === 0) return;

      const groundPoint = this._groundPickFromEvent(e);
      if (!groundPoint) return;

      const realDx = groundPoint.x - this.anchorPoint.x;
      const realDz = groundPoint.z - this.anchorPoint.z;
      const realDragDist = Math.sqrt(realDx * realDx + realDz * realDz);

      const virtX = groundPoint.x + this._cursorOffset.x;
      const virtZ = groundPoint.z + this._cursorOffset.z;
      const dx = virtX - this.anchorPoint.x;
      const dz = virtZ - this.anchorPoint.z;
      const dragDist = Math.sqrt(dx * dx + dz * dz);

      const elapsedMs = performance.now() - this._rightDownTime;
      const exceededByDist = realDragDist > DRAG_CORNER_THRESHOLD;
      const exceededByTime = elapsedMs >= HOLD_TIME_MS;

      if (exceededByDist || exceededByTime) {
        this._dragExceededThreshold = true;

        if (exceededByDist) {
          this.previewFacing = Math.atan2(dx, dz) + Math.PI / 2;
          this.previewWidthUnits = Math.max(this.minWidthUnits, dragDist);

          this.destinationPoint = {
            x: (this.anchorPoint.x + virtX) / 2,
            z: (this.anchorPoint.z + virtZ) / 2
          };
        } else {
          this.previewWidthUnits = this._totalDefaultWidth(selected);
          this.destinationPoint = {
            x: (this.anchorPoint.x + virtX) / 2,
            z: (this.anchorPoint.z + virtZ) / 2
          };
        }

        this.orderPreviewView.show(
          this.destinationPoint.x,
          this.destinationPoint.z,
          this.previewFacing
        );
        this.orderPreviewView.showUnitHighlights(selected.map(u => u.getCenter()));
        this._updateGhostPreview(selected);
      } else {
        this.previewWidthUnits = this._totalDefaultWidth(selected);
        this.destinationPoint = { x: this.anchorPoint.x, z: this.anchorPoint.z };
        this._dragExceededThreshold = false;
        this.orderPreviewView.hide();
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.leftButtonDown = false;
        return;
      }
      if (e.button !== 2 || !this.isOrderDragging) return;

      // Same cached order the ghost preview has been showing — commits
      // the line in the same left-to-right arrangement the player saw.
      const selected = this._orderedSelection;
      if (selected && selected.length > 0 && this.destinationPoint) {
        if (this._deploymentDrag) {
          this._issueDeploymentOrder(selected);
        } else if (this._dragExceededThreshold) {
          this._issueGroupOrder(
            selected,
            this.destinationPoint.x,
            this.destinationPoint.z,
            this.previewFacing,
            this.previewWidthUnits,
            this._resolveDirectMarch()
          );
        } else {
          const issued = this._issueGroupOrder(
            selected,
            this.anchorPoint.x,
            this.anchorPoint.z,
            undefined,
            null,
            this._resolveDirectMarch()
          );
          if (issued) {
            this._flashFormationCommit(
              selected,
              this.anchorPoint.x,
              this.anchorPoint.z,
              undefined,
              null
            );
          }
        }
      }

      this._abortDrag();
    });
  }

  _abortDrag() {
    this.isOrderDragging = false;
    this._deploymentDrag = false;
    this.destinationPoint = null;
    this.anchorPoint = null;
    this.defaultWidthByUnit.clear();
    this._orderedSelection = null;
    this._preserveLayout = null;
    this._dragExceededThreshold = false;
    this._rightDownTime = 0;
    this._cursorOffset.x = 0;
    this._cursorOffset.z = 0;
    if (document.body.style.cursor === 'none') {
      document.body.style.cursor = '';
    }
    this.orderPreviewView.hide();
  }

// Aims the shared raycaster at the click and returns the world (x, z)
  // where the ray hits the ground, or null on a miss. Elevation-aware:
  // when the battle has terrain, this calls into TerrainRayQuery.groundPick
  // and walks the heightfield. On flat maps (or no terrain) it falls back
  // to the pre-elevation ray-plane intersect against y = 0.
  //
  // The previous inline `intersectPlane` had a latent miss bug: it passed
  // a Vector3 target, which three.js MUTATES to the hit point on success
  // and leaves untouched on miss, returning either `target` or null. The
  // caller checked `if (!groundPoint)` against the Vector3 itself — always
  // truthy — so on a miss the anchor was silently (0, 0, 0). That made
  // off-map right-clicks issue orders to world origin. This helper returns
  // null explicitly on a miss so the caller can bail cleanly.
  _groundPickFromEvent(e) {
    this.selectionController.aimRaycasterFromEvent(e);
    const ray = this.selectionController.raycaster.ray;
    const terrain = ActiveTerrain.get();

    if (terrain && terrain.hasElevation) {
      // maxDist: comfortably longer than any plausible camera-to-ground
      // ray at the game's zoom range. groundPick steps at 1.0 world units
      // and refines with 8 bisections, so a generous bound costs a few
      // extra no-op iterations on a miss and nothing on a hit.
      const out = { x: 0, y: 0, z: 0 };
      if (terrain.rays.groundPick(
          ray.origin.x, ray.origin.y, ray.origin.z,
          ray.direction.x, ray.direction.y, ray.direction.z,
          2000, out)) {
        return out;
      }
      return null;
    }

    // Flat ground: original ray-plane intersect. Same return shape.
    const v = new THREE.Vector3();
    if (!ray.intersectPlane(this.groundPlane, v)) return null;
    return { x: v.x, y: v.y, z: v.z };
  }

// --- enemy-hover attack cursor -------------------------------------------

  // Schedules an attack-cursor check for the next animation frame.
  //
  // Multiple mousemoves in the same frame collapse to one check: the
  // first call schedules the RAF and stores the position; subsequent
  // calls just update the stored position. The RAF callback reads the
  // latest position and clears it. This caps the pick cost at 60 Hz
  // regardless of mouse polling rate. Combined with the guards in the
  // mousemove listener (which already skip everything that isn't a
  // canvas hover), the pick only runs when the pointer is genuinely
  // over the canvas AND the player has a selection.
  _scheduleAttackCursorCheck(e) {
    this._lastAttackCursorEvent = { clientX: e.clientX, clientY: e.clientY };
    if (this._attackCursorRafId !== null) return;
    this._attackCursorRafId = requestAnimationFrame(() => {
      this._attackCursorRafId = null;
      const ev = this._lastAttackCursorEvent;
      this._lastAttackCursorEvent = null;
      if (!ev) return;
      this._evaluateAttackCursor(ev);
    });
  }

  // Cancels a pending check and drops its stored position. Called when
  // the pointer leaves the canvas or a drag starts — a check scheduled a
  // frame earlier against a canvas position must not complete after the
  // pointer has already moved off (it would re-show the sword from stale
  // coordinates and overwrite the immediate _setAttackCursor(false)).
  _cancelPendingAttackCursorCheck() {
    if (this._attackCursorRafId !== null) {
      cancelAnimationFrame(this._attackCursorRafId);
      this._attackCursorRafId = null;
    }
    this._lastAttackCursorEvent = null;
  }

  // Recomputes whether the themed attack (sword) cursor should show for
  // the pointer's current position. Runs at most once per animation
  // frame, only when the pointer is on the canvas and no drag is
  // running (both filtered before this method is reached).
  //
  // Rules, in order:
  //   - no selection -> no attack is possible -> off.
  //   - pointer not over a unit -> off.
  //   - pointer over a unit on a team none of the selection belongs to
  //     -> the sword (this click will issue an attack).
  //   - otherwise (over a friendly) -> off.
  //
  // Using the selection's full team set (not selected[0].teamId) means a
  // selection that happens to span both teams — impossible in SP, possible
  // momentarily in local MP — treats a unit on EITHER selected team as
  // friendly, so the sword only shows for an actually-hostile target.
  _evaluateAttackCursor(ev) {
    const sc = this.selectionController;
    const selection = sc.selectedUnits;
    const hasSelection = !!selection && selection.size > 0;

    // The pick also feeds the soldier highlight, so it runs without a
    // selection too (then "friendly" = a team the player controls).
    const attackerTeam = hasSelection
      ? selection.values().next().value.teamId
      : (sc.controllableTeamIds ? sc.controllableTeamIds.values().next().value : null);
    const hoveredId = sc.pickUnitAtScreen(ev.clientX, ev.clientY, attackerTeam ?? null);
    const part = sc.lastPickPart;
    const houndsOnly = sc.lastPickHound;
    const hovered = (hoveredId === null || hoveredId === undefined)
      ? null : sc.unitsById.get(hoveredId);
    if (!hovered) {
      this._setAttackCursor(false);
      this._setHoverHighlight(null);
      return;
    }

    const friendlyTeams = new Set();
    if (hasSelection) for (const u of selection) friendlyTeams.add(u.teamId);
    else if (sc.controllableTeamIds) for (const t of sc.controllableTeamIds) friendlyTeams.add(t);

    const hostile = !friendlyTeams.has(hovered.teamId);
    this._setAttackCursor(hasSelection && hostile);
    // Friendly or nothing selected: the whole unit. Hostile with a
    // selection: only what the attack order would hit.
    this._setHoverHighlight({
      unit: hovered,
      kind: hostile ? 'enemy' : 'friend',
      part,
      houndsOnly,
      onlyTarget: hostile && hasSelection
    });
  }

  _setHoverHighlight(spec) {
    const r = this.selectionController.battleRenderer;
    if (r && r.setHoverHighlight) r.setHoverHighlight(spec);
    this._setArmyCardHover(spec && spec.unit ? spec.unit.id : null);
  }

  // Mirror the hovered unit onto its army bar card (same look as mouse-over).
  _setArmyCardHover(unitId) {
    if (unitId === this._cardHoverId) return;
    this._cardHoverId = unitId;
    if (this._cardHoverEl) { this._cardHoverEl.classList.remove('hover-link'); this._cardHoverEl = null; }
    if (unitId === null || unitId === undefined) return;
    const el = document.querySelector(`#armyBar .army-card[data-unit-id="${unitId}"]`);
    if (el) { el.classList.add('hover-link'); this._cardHoverEl = el; }
  }

  // Idempotent wrapper around MedievalTheme's setAttackCursor. The local
  // `_attackCursorOn` mirror makes a per-mousemove storm of identical
  // answers a no-op instead of a class toggle on <html> every frame.
  _setAttackCursor(on) {
    if (on === this._attackCursorOn) return;
    this._attackCursorOn = on;
    setAttackCursor(on);
  }

  _resolveDirectMarch() {
    const rushMode = SettingsStore.get().rushMode === true;
    return rushMode || this._isDoubleClick;
  }

  _issueDeploymentOrder(selected) {
    if (!this.deploymentPhase) return;

    const defaultTotal = this._totalDefaultWidth(selected);
    const isFormationDrag = Math.abs(this.previewWidthUnits - defaultTotal) > 0.01;

    const moves = [];

    if (isFormationDrag) {
      const placements = this._computeLinePlacements(
        selected,
        this.previewFacing,
        this.previewWidthUnits,
        this.destinationPoint.x,
        this.destinationPoint.z
      );
      for (const p of placements) {
        moves.push({
          unit: p.unit,
          x: p.cx,
          z: p.cz,
          facing: this.previewFacing,
          widthUnits: p.width
        });
      }
    } else {
      let cx = 0, cz = 0;
      for (const u of selected) {
        const c = u.getCenter();
        cx += c.x;
        cz += c.z;
      }
      cx /= selected.length;
      cz /= selected.length;

      const dx = this.destinationPoint.x - cx;
      const dz = this.destinationPoint.z - cz;

      for (const u of selected) {
        const c = u.getCenter();
        moves.push({
          unit: u,
          x: c.x + dx,
          z: c.z + dz,
          facing: u.formationFacing
        });
      }
    }

    this.deploymentPhase.tryPlayerMoveBatch(moves);
  }

  _computeLinePlacements(selectedUnits, facing, totalWidthUnits, originX, originZ) {
    const n = selectedUnits.length;
    if (n === 0) return [];

    // Rigid-body move. When a layout snapshot exists (i.e. this call is
    // part of a drag that started at mousedown), replay the captured
    // relative offsets instead of recomputing a line. This is what
    // preserves the front/back/left/right arrangement the player
    // selected: the group travels and rotates as a body, it does not
    // reflow into a fresh line.
    //
    // The line-placement path below is still reached for callers that
    // never captured a snapshot — the deployment-drag issue path when
    // the drag was started by MPDeploymentPhase (which has its own
    // controller), and any future caller that wants the old behaviour.
    if (this._preserveLayout) {
      return this._computePreservedPlacements(
        selectedUnits, facing, totalWidthUnits, originX, originZ
      );
    }

    const naturalWidths = selectedUnits.map(u =>
      this.defaultWidthByUnit.get(u.id) || u.currentWidthUnits || 3
    );
    const naturalTotal = naturalWidths.reduce((a, b) => a + b, 0);

    let widths = naturalWidths;
    if (totalWidthUnits && naturalTotal > 0) {
      const scale = totalWidthUnits / naturalTotal;
      widths = naturalWidths.map(w => w * scale);
    }

    const rightX = Math.cos(facing);
    const rightZ = -Math.sin(facing);

    const lineTotal = widths.reduce((a, b) => a + b, 0) + LINE_GAP_BETWEEN_UNITS * (n - 1);

    const placements = [];
    let cursor = -lineTotal / 2;
    for (let i = 0; i < n; i++) {
      const w = widths[i];
      const offset = cursor + w / 2;
      placements.push({
        unit: selectedUnits[i],
        cx: originX + rightX * offset,
        cz: originZ + rightZ * offset,
        width: w
      });
      cursor += w + LINE_GAP_BETWEEN_UNITS;
    }
    return placements;
  }

// Snapshot each unit's offset from the selection centroid, projected
  // onto the selection's local axes at `facing`. Called once, at drag
  // start, so the offsets reflect the units' positions on the field and
  // not any drag-time movement.
  //
  // right  = ( cos(facing), -sin(facing) )  — lateral, left/right
  // forward = ( sin(facing),  cos(facing) )  — depth, back/front
  //
  // Same axis conventions _computeLinePlacements uses for the line, so
  // a preserved-layout placement and a line placement agree on what
  // "left" and "forward" mean at any given facing.
  //
  // The captured offsets are the raw field truth: a unit standing behind
  // another has a positive forward offset, and it will keep a positive
  // forward offset in the target layout. Nothing here re-sorts or
  // normalises — the shape is whatever the player had on the field.
  _captureGroupLayout(units, facing) {
    const n = units.length;
    if (n === 0) return null;

    let cx = 0;
    let cz = 0;
    const centers = new Array(n);
    for (let i = 0; i < n; i++) {
      const c = units[i].getCenter();
      centers[i] = c;
      cx += c.x;
      cz += c.z;
    }
    cx /= n;
    cz /= n;

    const rightX = Math.cos(facing);
    const rightZ = -Math.sin(facing);
    const forwardX = Math.sin(facing);
    const forwardZ = Math.cos(facing);

    const offsets = new Map();
    for (let i = 0; i < n; i++) {
      const dx = centers[i].x - cx;
      const dz = centers[i].z - cz;
      offsets.set(units[i].id, {
        lateral: dx * rightX + dz * rightZ,
        forward: dx * forwardX + dz * forwardZ
      });
    }

    return {
      centroid: { x: cx, z: cz },
      initialFacing: facing,
      offsets
    };
  }

  // Replay the captured layout at (originX, originZ) with the given
  // facing. Each unit lands at:
  //
  //   dest = origin + right(facing) * lateral * widthScale
  //                + forward(facing) * forward
  //
  // widthScale = totalWidthUnits / naturalTotal, matching the line
  // path's own width scaling, so a drag that widens the group widens
  // the preserved layout by the same ratio. Clamped to [0.3, 3.0] so a
  // twitch-drag cannot collapse the group to a point or explode it.
  //
  // No sorting, no reordering. A unit whose captured forward offset is
  // positive (in front of the centroid at drag start) lands in front of
  // the new centroid at the new facing; a unit behind lands behind. A
  // unit on the left lands on the left. This is the whole point.
  //
  // A unit that entered the selection after the snapshot was taken
  // (there is no path to that today — the selection is frozen at
  // mousedown — but the guard keeps this robust) falls back to the
  // centroid so it at least does not land at a stale position.
  _computePreservedPlacements(selectedUnits, facing, totalWidthUnits, originX, originZ) {
    const layout = this._preserveLayout;
    const n = selectedUnits.length;
    if (n === 0) return [];

    const naturalWidths = selectedUnits.map(u =>
      this.defaultWidthByUnit.get(u.id) || u.currentWidthUnits || 3
    );
    const naturalTotal = naturalWidths.reduce((a, b) => a + b, 0);

    // Unit widths follow the drag exactly. They used to be clamped to
    // 0.3..3.0 x the unit's CURRENT width, so a wide formation could not be
    // dragged narrower than 30% of its last ordered width.
    let widthScale = 1.0;
    if (totalWidthUnits && naturalTotal > 0) {
      widthScale = totalWidthUnits / naturalTotal;
    }
    const lateralScale = Math.max(MIN_LATERAL_SCALE, widthScale);

    const rightX = Math.cos(facing);
    const rightZ = -Math.sin(facing);
    const forwardX = Math.sin(facing);
    const forwardZ = Math.cos(facing);

    const placements = [];
    for (let i = 0; i < n; i++) {
      const unit = selectedUnits[i];
      const off = layout.offsets.get(unit.id);
      if (!off) {
        placements.push({
          unit,
          cx: originX,
          cz: originZ,
          width: naturalWidths[i]
        });
        continue;
      }
      const lat = off.lateral * lateralScale;
      const fwd = off.forward;
      placements.push({
        unit,
        cx: originX + rightX * lat + forwardX * fwd,
        cz: originZ + rightZ * lat + forwardZ * fwd,
        width: naturalWidths[i] * widthScale
      });
    }
    return placements;
  }

// Sort a selection into left-to-right order along the formation's right
  // axis, derived from `facing`.
  //
  // This is the fix for the group-move mirroring bug. The selection Set
  // iterates in insertion order (master units array order for box-select,
  // click order for individual picks), which is unrelated to where the
  // units actually stand on the field. Feeding that order into
  // _computeLinePlacements assigns the leftmost slot to whichever unit
  // happens to be earliest in the Set — producing the "right unit goes
  // left, left unit goes right" mirroring.
  //
  // Sorts by each unit's current center projected onto the formation's
  // right axis, ascending: the unit furthest "left" relative to the
  // formation's facing gets the most negative placement offset, which is
  // the leftmost slot in _computeLinePlacements' output.
  //
  // Intended to run ONCE, at drag start, against the initial average
  // facing — not per mousemove. The drag's own facing is derived from the
  // cursor and rotates during the drag; re-sorting against a live-
  // rotating axis would let the order flip mid-drag. A stable assignment
  // for the whole drag is what the player expects.
  //
  // Tie-break on unit id for determinism — two units whose centers
  // project to the same value (exactly collinear along the facing axis)
  // must still get a consistent relative order across frames.
// Sort a selection into left-to-right order along the formation's right
  // axis, derived from `facing`. Secondary key is depth along the
  // formation's forward axis; tertiary is unit id.
  //
  // This is the fix for the group-move mirroring bug. The selection Set
  // iterates in insertion order (master units array order for box-select,
  // click order for individual picks), which is unrelated to where the
  // units actually stand on the field. Feeding that order into
  // _computeLinePlacements assigns the leftmost slot to whichever unit
  // happens to be earliest in the Set — producing the "right unit goes
  // left, left unit goes right" mirroring.
  //
  // Keys, in order:
  //   1. Lateral projection onto right axis. The unit physically on the
  //      LEFT of the selection (from the formation's frame at `facing`)
  //      sorts first and therefore takes the leftmost slot in
  //      _computeLinePlacements' output. This is what preserves the
  //      relative left/right arrangement of the selected units.
  //   2. Depth projection onto forward axis. Only fires on a lateral
  //      tie — two units stacked directly in front/behind each other
  //      along the drag's forward axis. Ordering back-most first keeps
  //      the arrangement deterministic and matches the field reading
  //      order, instead of falling through to an id tiebreak on
  //      floating-point-equal lateral projections.
  //   3. Id. Full determinism for the (rare) case of two units at the
  //      same lateral AND same depth projection.
  //
  // Intended to run ONCE, at drag start, against the initial average
  // facing — not per mousemove. The drag's own facing is derived from the
  // cursor and rotates during the drag; re-sorting against a live-
  // rotating axis would let the order flip mid-drag. A stable assignment
  // for the whole drag is what the player expects.
  //
  // NOTE on what is NOT preserved: depth stagger. A shallow V or a
  // front/back-staggered selection collapses to a straight line at the
  // destination, because the target formation is a line. Depth is only
  // used as a tiebreak key here; it is not a target position. Preserving
  // a non-line shape requires a template-based formation mode, which is
  // a separate feature from this fix.
  _sortByLateralPosition(units, facing) {
    const rightX = Math.cos(facing);
    const rightZ = -Math.sin(facing);
    const forwardX = Math.sin(facing);
    const forwardZ = Math.cos(facing);

    return [...units].sort((a, b) => {
      const ca = a.getCenter();
      const cb = b.getCenter();

      const lateralA = ca.x * rightX + ca.z * rightZ;
      const lateralB = cb.x * rightX + cb.z * rightZ;
      if (lateralA !== lateralB) return lateralA - lateralB;

      const depthA = ca.x * forwardX + ca.z * forwardZ;
      const depthB = cb.x * forwardX + cb.z * forwardZ;
      if (depthA !== depthB) return depthA - depthB;

      const ida = String(a.id);
      const idb = String(b.id);
      if (ida < idb) return -1;
      if (ida > idb) return 1;
      return 0;
    });
  }

_updateGhostPreview(selectedUnits) {
    if (!this.destinationPoint) return;

    const placements = this._computeLinePlacements(
      selectedUnits,
      this.previewFacing,
      this.previewWidthUnits,
      this.destinationPoint.x,
      this.destinationPoint.z
    );

    const allSlots = [];
    for (const p of placements) {
      allSlots.push(...p.unit.previewFormationSlots(p.cx, p.cz, this.previewFacing, p.width));
    }

    this.orderPreviewView.showGhostSlots(allSlots, this.previewFacing);
  }

  _totalDefaultWidth(units) {
    let total = 0;
    for (const u of units) {
      total += this.defaultWidthByUnit.get(u.id) || u.currentWidthUnits || 3;
    }
    return total || 3;
  }

  // A right double-click is a run order: the units that can run switch Run on
  // (the command bar's Run button shows it), crew units keep their own switch.
  _runIfDoubleClick(units) {
    if (!this._isDoubleClick) return;
    for (const u of units) {
      if (!CrewPairing.isCrewUnit(u) && Gait.unitCanRun(u)) u.setRunEnabled(true);
    }
  }

  _issueGroupOrder(selection, x, z, facing, totalWidthUnits, directMarch = false) {
    // Rooted units stay put and leave no gap in the line the others form.
    const selectedUnits = selection.filter(u => !u.rootIntent);
    if (selectedUnits.length === 0) return false;
    this._runIfDoubleClick(selectedUnits);
    const explicitFacing = facing !== undefined && facing !== null;
    // byPlayer: the unit itself decides if its discipline forces a direct march.
    const opts = { directMarch: directMarch, forceFacing: explicitFacing, byPlayer: true };

    if (selectedUnits.length === 1) {
      if (!this._isInsideBounds(x, z)) return false;
      if (totalWidthUnits) {
        selectedUnits[0].issueFormationOrder(x, z, facing, totalWidthUnits, opts);
      } else {
        selectedUnits[0].issueMoveOrder(x, z, facing, opts);
      }
      return true;
    }

    const resolvedFacing = explicitFacing
      ? facing
      : this._averageFacing(selectedUnits);

    const placements = this._computeLinePlacements(
      selectedUnits, resolvedFacing, totalWidthUnits, x, z
    );

    for (const p of placements) {
      if (!this._isInsideBounds(p.cx, p.cz)) return false;
    }

    for (const p of placements) {
      if (totalWidthUnits) {
        p.unit.issueFormationOrder(p.cx, p.cz, resolvedFacing, p.width, opts);
      } else {
        p.unit.issueMoveOrder(p.cx, p.cz, resolvedFacing, opts);
      }
    }
    return true;
  }

  _flashFormationCommit(selection, x, z, facing, totalWidthUnits) {
    const selected = selection.filter(u => !u.rootIntent);
    if (selected.length === 0) return;
    const resolvedFacing = (facing !== undefined && facing !== null)
      ? facing
      : this._averageFacing(selected);

    const placements = this._computeLinePlacements(
      selected, resolvedFacing, totalWidthUnits, x, z
    );

    const slots = [];
    for (const p of placements) {
      slots.push(...p.unit.previewFormationSlots(p.cx, p.cz, resolvedFacing, p.width));
    }

    this.orderPreviewView.flashFormation(x, z, resolvedFacing, slots);
  }

  _isInsideBounds(x, z) {
    const b = CombatConfig.mapBounds;
    return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
  }

  // houndsOnly: the click landed on one of the enemy's hounds, so the
  // attackers go for the hounds, not the handlers.
  // part: which part of a chargob unit was clicked (FocusPart).
  _issueAttackOrder(selectedUnits, enemyUnit, houndsOnly = false, part = null) {
    this._runIfDoubleClick(selectedUnits);
    let issued = false;
    for (const unit of selectedUnits) {
      if (unit.id === enemyUnit.id) continue;
      if (unit.teamId === enemyUnit.teamId) continue;
      unit.issueAttackOrder(enemyUnit, houndsOnly, part);
      issued = true;
    }
    if (issued) {
      this.orderPreviewView.flashAttackPart(enemyUnit, part, houndsOnly);
    }
  }

  _averageFacing(units) {
    return units[0] ? units[0].formationFacing : 0;
  }
}