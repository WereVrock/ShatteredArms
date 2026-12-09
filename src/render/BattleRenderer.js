// ===== BattleRenderer.js =====
import {
  SoldierView,
  setNearSyncPeriod,
  processLodQueue,
  drainLodStats
} from './SoldierView.js';
import { ProjectileView } from './ProjectileView.js';
import { ShieldBreakView } from './ShieldBreakView.js';
import { RangeCircleView } from './RangeCircleView.js';
import { PathLineView } from './PathLineView.js';
import { CorridorDebugView } from './CorridorDebugView.js';
import { FormationSlotDebugView } from './FormationSlotDebugView.js';
import { ChargobAreaDebugView } from './ChargobAreaDebugView.js';
import { UnitOverlayView } from './UnitOverlayView.js';
import { SelectionRingFactory } from './SelectionRingFactory.js';
import { isRanged, getRangedRange } from '../config/UnitClasses.js';
import { SoldierInstancer } from './SoldierInstancer.js';
import { collectVariants, warmupJobs, buildJobModel } from './LodWarmup.js';
import { SettingsStore } from '../ui/settings/SettingsStore.js';
import * as THREE from 'three';
import { ActiveTerrain } from '../session/ActiveTerrain.js';
import { WeatherParticles } from './WeatherParticles.js';
import { ContactShadowView } from './ContactShadowView.js';
import { BiomeVisuals } from '../config/BiomeVisuals.js';
import { PerfProbe } from './PerfProbe.js';
import { GroundFxView } from './GroundFxView.js';
import { DeathEffects } from './DeathEffects.js';
import { BloodSplatterView } from './BloodEffects.js';
import { GraphicsMode } from './GraphicsMode.js';

// Owns SoldierViews, active projectiles, short-lived effect views, and
// per-unit range circles, drives per-frame sync from sim state, and
// translates combat events into visuals. No combat logic.

// Initial capacity for the instanced selection-ring pool. It grows on
// demand — the value is a starting allocation, not a hard cap.
const SELECTION_RING_CAPACITY = 512;

// Soldiers farther than this from the camera target never land inside the
// sun's 90x90 shadow frustum (half-extent 45, corner ~64), so letting them
// cast only adds shadow-pass draws. Caps the user's soldierShadowRange too.
const SHADOW_CASTER_RANGE = 66;

// Blood splatter on a landed hit (see BloodEffects.js). Hits land far more
// often than shield breaks, so unlike ShieldBreakView this is both
// rate-limited (BLOOD_SPLATTER_CHANCE) and capped (MAX_BLOOD_SPLATTERS) —
// a battle with hundreds of soldiers engaged can land dozens of hits a
// tick, and every splatter is its own draw call.
const MAX_BLOOD_SPLATTERS = 50;
const BLOOD_SPLATTER_CHANCE = 0.55;

// If main.js has not reported a sim tick for this long, the renderer falls
// back to refreshing shadows every moving frame (guest mirrors, other hosts).
const SIM_TICK_INFO_TIMEOUT_MS = 250;

// Reusable matrix + dummy object for InstancedMesh updates. Allocating
// these per frame would churn GC during long battles.
const _ringDummy = new THREE.Object3D();
_ringDummy.rotation.x = -Math.PI / 2;
_ringDummy.position.y = 0.02;

export class BattleRenderer {
  constructor(sceneSetup) {
    this.sceneSetup = sceneSetup;
    this.views = new Map();
    this.projectileViews = new Map();
    this._projectileViewPool = [];
    this.shieldBreaks = [];
    this.bloodSplatters = [];
    this.rangeCircles = new Map();

    this.debugPathLine = new PathLineView(sceneSetup.scene);
    this.corridorDebugView = new CorridorDebugView(sceneSetup.scene);
    this.formationSlotDebugView = new FormationSlotDebugView(sceneSetup.scene);
    this.chargobAreaDebugView = new ChargobAreaDebugView(sceneSetup.scene);
    this.unitOverlayView = new UnitOverlayView(sceneSetup.scene);

    // One InstancedMesh carrying every selected soldier's ring. Replaces
    // a per-soldier ring mesh, which was one scene-graph node per soldier
    // even when hidden. The pool grows on demand; `count` controls how
    // many instances actually draw each frame.
    this._selectionRingMesh = new THREE.InstancedMesh(
      SelectionRingFactory.getGeometry(),
      SelectionRingFactory.getMaterial(),
      SELECTION_RING_CAPACITY
    );
    this._selectionRingMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this._selectionRingMesh.count = 0;
    this._selectionRingMesh.frustumCulled = false;
    this._selectionRingMesh.renderOrder = 5;
    sceneSetup.scene.add(this._selectionRingMesh);

    this._debugModeOn = false;

    // Collapses every soldier's model parts into a few instanced draw
    // calls. Enabled state follows the Graphics setting and is re-checked
    // every frame in syncWithSimulation.
    this._instancer = new SoldierInstancer(
      sceneSetup.scene,
      SettingsStore.get().instancedRendering !== false
    );
    this._selectedUnitsProvider = null;
    this._deathEffects = new DeathEffects(sceneSetup.scene, this._instancer);

    // Ambient particle layer. Kind is set per biome in _syncWeather();
    // null means no particles (most biomes have none).
    this._weather = new WeatherParticles(sceneSetup.scene);
    this._groundFx = new GroundFxView(sceneSetup.scene);
    this._contactShadows = new ContactShadowView(sceneSetup.scene);
    this._currentBiomeId = undefined;
    this._particleBounds = 120;

    // Dev-only: run `__perfProbe()` in the console to measure per-group
    // render cost. Delete together with PerfProbe.js when done tuning.
    if (typeof window !== 'undefined') {
      window.__perfProbe = () => PerfProbe.run(this.sceneSetup);
      window.__sceneCensus = () => this.dumpSceneCensus();
    }
  }

  setDebugPathUnit(unit) {
    this.debugPathLine.setUnit(unit);
  }

  // Pre-builds (and pre-compiles on the GPU) every distinct soldier look's
  // LOD models ahead of need, so a mass clash never has to do it all at
  // once mid-battle (see LodWarmup.js and the lodWarmup setting comment in
  // SettingsStore.js for the full story). Call once, right after the
  // battle's units and terrain are known and before the player can see the
  // battle — main.js awaits this for 'full'/'auto', fire-and-forgets it for
  // 'background'.
  //
  //   allSoldiers     every soldier in the battle (both teams)
  //   mode            'full' | 'background' | 'auto'
  //   autoDeadlineMs  'auto' only: how long to try the eager pass before
  //                   giving up and finishing in the background
  async warmupLod(allSoldiers, mode, autoDeadlineMs = 5000) {
    const variants = collectVariants(allSoldiers);
    const jobs = warmupJobs(variants);
    if (!this._pendingWarmupGroups) this._pendingWarmupGroups = [];

    const runJob = (job) => {
      // One bad variant (a build-time exception) must never hang the whole
      // battle start — drain()/scheduleBackground() both call this from a
      // plain function with nothing upstream to catch a throw, and an
      // uncaught throw here would abandon drain()'s promise forever (see
      // the exception this guard was added for: a battle that never got
      // past "Generating battlefield").
      try {
        const group = buildJobModel(job);
        if (this._instancer.enabled) {
          this._instancer.warmUp(group);
        } else {
          // Classic (non-instanced) rendering draws each soldier's own
          // group directly, so the model has to actually be in the scene,
          // visible, for the compile() call below to reach its material.
          this.sceneSetup.scene.add(group);
          this._pendingWarmupGroups.push(group);
        }
      } catch (e) {
        console.warn('[lod-warmup] job failed, skipping:', job, e);
      }
    };

    const flushCompile = () => {
      this._instancer.forceCompileVisible(true);
      try {
        this.sceneSetup.renderer.compile(this.sceneSetup.scene, this.sceneSetup.camera);
      } catch (e) {
        // A failed warm-up compile only costs the stutter it was trying to
        // avoid — never worth blocking or crashing a battle over.
        console.warn('[lod-warmup] compile failed:', e);
      }
      this._instancer.forceCompileVisible(false);
      for (const g of this._pendingWarmupGroups) this.sceneSetup.scene.remove(g);
      this._pendingWarmupGroups.length = 0;
    };

    // Jobs per compile() call: batches the (not free) compile call instead
    // of paying it per job, while still flushing often enough that an
    // 'auto' timeout lands on a clean boundary.
    const JOBS_PER_COMPILE = 16;
    const SLICE_MS = 6;

    // Drains `jobs` in SLICE_MS chunks (so a long 'full'/'auto' pass still
    // yields to the browser between chunks) until done or `deadline` (an
    // absolute performance.now() timestamp, or 0 for "no deadline") passes.
    const drain = (deadline) => new Promise((resolve) => {
      let sinceCompile = 0;
      const step = () => {
        const sliceUntil = performance.now() + SLICE_MS;
        let r = jobs.next();
        while (!r.done) {
          runJob(r.value);
          sinceCompile++;
          if (sinceCompile >= JOBS_PER_COMPILE) { flushCompile(); sinceCompile = 0; }
          if (deadline && performance.now() >= deadline) { resolve('timeout'); return; }
          if (performance.now() >= sliceUntil) break;
          r = jobs.next();
        }
        if (r.done) {
          if (sinceCompile > 0) flushCompile();
          resolve('done');
          return;
        }
        setTimeout(step, 8);
      };
      step();
    });

    // Opportunistic continuation: a slice per idle callback (or a timed
    // fallback where requestIdleCallback doesn't exist), same budget shape
    // as BattleTerrainSetup's scheduleProgressiveUpgrade.
    const scheduleBackground = () => {
      const onIdle = () => {
        const sliceUntil = performance.now() + SLICE_MS;
        let sinceCompile = 0;
        let r = jobs.next();
        while (!r.done && performance.now() < sliceUntil) {
          runJob(r.value);
          sinceCompile++;
          r = jobs.next();
        }
        if (sinceCompile > 0) flushCompile();
        if (!r.done) {
          if (typeof requestIdleCallback === 'function') {
            requestIdleCallback(onIdle, { timeout: 2000 });
          } else {
            setTimeout(onIdle, 500);
          }
        }
      };
      if (typeof requestIdleCallback === 'function') {
        requestIdleCallback(onIdle, { timeout: 2000 });
      } else {
        setTimeout(onIdle, 500);
      }
    };

    if (mode === 'background') {
      scheduleBackground();
      return;
    }
    if (mode === 'full') {
      await drain(0);
      return;
    }
    // 'auto' (and any unrecognised value, as a safe fallback).
    const result = await drain(performance.now() + autoDeadlineMs);
    if (result === 'timeout') scheduleBackground();
  }

// Called by main.js on every frame in which the simulation really ticked.
  noteSimTick() {
    this._simTickPending = true;
    this._lastSimTickMs = performance.now();
  }

  // True when this frame must refresh the shadow map because soldier
  // positions changed. Positions only change on sim ticks (15 Hz), so while
  // tick information is flowing the refresh happens once per tick instead of
  // every rendered frame. With no tick information (guest mirror, stale
  // feed) it falls back to the old "refresh whenever unpaused" rule.
  _shadowSyncDue(deltaSeconds) {
    if (!(deltaSeconds > 0)) return false;
    const last = this._lastSimTickMs;
    const tickInfoFresh = last !== undefined &&
      (performance.now() - last) < SIM_TICK_INFO_TIMEOUT_MS;
    if (!tickInfoFresh) return true;
    if (!this._simTickPending) return false;
    this._simTickPending = false;
    return true;
  }

setPlayerTeamId(teamId) {
    this.unitOverlayView.setPlayerTeamId(teamId);
  }

  setDebugModeOn(isOn, selectedUnitsProvider) {
    this._debugModeOn = !!isOn;
    this._selectedUnitsProvider = selectedUnitsProvider || null;
    if (!this._debugModeOn) {
      this.formationSlotDebugView.setUnits([]);
    }
  }

  pushCorridorEvent(evt) {
    this.corridorDebugView.push(evt);
  }

  setDebugCorridorUnit(unit) {
    this.corridorDebugView.setWatchedUnit(unit);
  }

  syncWithSimulation(allSoldiers, unitsById, meleeEvents, rangedEvents, projectiles, deltaSeconds) {
    for (const soldier of allSoldiers) {
      if (!this.views.has(soldier.id)) {
        const view = new SoldierView(soldier, this.sceneSetup.scene);
        this.views.set(soldier.id, view);
        this._instancer.adopt(view);
      }
    }

    for (const event of meleeEvents) {
      this._applyMeleeEvent(event);
    }
    for (const event of rangedEvents) {
      this._applyRangedEvent(event);
    }

    this._updateAnimationRate();
    const cameraPos = this.sceneSetup.camera.position;
    for (const view of this.views.values()) {
      this._deathEffects.check(view);
      view.sync(cameraPos, unitsById, deltaSeconds);
    }
    this._deathEffects.update(deltaSeconds, cameraPos);
    // Rebuild LOD models nearest-first within a time budget (see SoldierView).
    processLodQueue(cameraPos, unitsById, 6);

    // Instancing: follow the Graphics toggle, then rebuild the instance
    // buckets from the poses the views just wrote. Runs after every
    // view.sync and before the renderer draws.
    const settings = SettingsStore.get();
    const wantInstancing = settings.instancedRendering !== false;
    if (wantInstancing !== this._instancer.enabled) {
      this._instancer.setEnabled(wantInstancing, this._drawables());
    }
    const shadowRange = parseFloat(settings.soldierShadowRange);
    this._instancer.update(
      this._drawables(),
      this.sceneSetup.camera,
      this.sceneSetup.cameraTarget,
      shadowRange > 0 ? Math.min(shadowRange, SHADOW_CASTER_RANGE) : SHADOW_CASTER_RANGE
    );

    // Force the shadow map to refresh whenever the sim has advanced.
    //
    // The throttle in SceneSetup.render() is fine for stationary
    // soldiers, but not for moving ones: the throttle timer and the sim
    // tick are independent clocks (both ~30 Hz but not phase-locked), so
    // a tick frame can leave the body at its new pose while the shadow
    // map still holds the previous pose. For 1-2 frames the body is
    // visibly offset from its own shadow — the "body flickers / body
    // appears behind its shadow" artifact.
    //
    // deltaSeconds is the visual delta from main.js: 0 while paused,
    // frameDelta otherwise. Any non-zero value means the sim may have
    // advanced (and the instancer has just rewritten its bucket data
    // above), so the shadow must be refreshed this frame to stay in
    // sync. When paused or between ticks, no call is made and the
    // regular throttle continues to govern the update rate.
    const shadowDue = this._shadowSyncDue(deltaSeconds);
    if (this._instancer.rebuiltLastUpdate && (shadowDue || !(deltaSeconds > 0))) {
      this.sceneSetup.markShadowsStale();
    }
    if (shadowDue) {
      this.sceneSetup.forceShadowUpdate();
    }

    this._syncProjectileViews(projectiles);

    this.shieldBreaks = this.shieldBreaks.filter(effect => {
      const alive = effect.update(deltaSeconds);
      if (!alive) effect.dispose();
      return alive;
    });
    this.bloodSplatters = this.bloodSplatters.filter(effect => {
      const alive = effect.update(deltaSeconds);
      if (!alive) effect.dispose();
      return alive;
    });

    this._syncRangeCircles(unitsById);
    this._syncSelectionRings(allSoldiers, unitsById);
    this._syncCommandGestures(unitsById);
    this.unitOverlayView.update(unitsById, deltaSeconds, this.sceneSetup.camera);
    this.debugPathLine.sync();
    this.corridorDebugView.update(deltaSeconds);

    if (this._debugModeOn && this._selectedUnitsProvider) {
      this.formationSlotDebugView.setUnits(Array.from(this._selectedUnitsProvider()));
    } else {
      this.formationSlotDebugView.setUnits([]);
    }
    this.formationSlotDebugView.sync();
    this.chargobAreaDebugView.setUnits(this.formationSlotDebugView.getUnits());
    this.chargobAreaDebugView.sync();

    this._groundFx.update(
      ActiveTerrain.get(), allSoldiers, this.sceneSetup.cameraTarget, deltaSeconds);
    this._contactShadows.update(
      ActiveTerrain.get(), allSoldiers, this.sceneSetup.cameraTarget,
      (x, z) => ActiveTerrain.heightAt(x, z));
    this._syncWeather(deltaSeconds);
  }

  // Everything the instancer draws: soldier views plus death props.
  *_drawables() {
    yield* this.views.values();
    yield* this._deathEffects.props;
  }

  // Keeps the ambient particle kind in sync with the active terrain's
  // dominant biome. Reads ActiveTerrain so no explicit setTerrain call is
  // needed — the terrain is already set on the sim by the time this runs.
  _syncWeather(deltaSeconds) {
    const terrain = ActiveTerrain.get();
    const biomeId = terrain ? terrain.dominantBiome : null;

    // Read live so the Graphics setting applies immediately. setQuality is a
    // no-op unless the value changed.
    this._weather.setQuality(SettingsStore.get().weatherQuality);

    if (biomeId !== this._currentBiomeId) {
      this._currentBiomeId = biomeId;
      const v = biomeId ? BiomeVisuals[biomeId] : null;
      const kind = v && v.particles ? v.particles : null;
      // Particle cloud bounds: roughly the terrain region's half-extent
      // so a small map does not waste particles in the void.
      if (terrain && terrain.region) {
        const w = terrain.region.maxX - terrain.region.minX;
        const h = terrain.region.maxZ - terrain.region.minZ;
        this._particleBounds = Math.max(60, Math.min(220, Math.max(w, h) * 0.4));
      } else {
        this._particleBounds = 120;
      }
      this._weather.setKind(kind, this._particleBounds);
    }

    this._weather.update(deltaSeconds, this.sceneSetup.cameraTarget,
      (x, z) => ActiveTerrain.heightAt(x, z));
  }

  // Populates the instanced selection-ring mesh from every alive soldier
  // whose unit is currently selected. One instance per soldier; `count`
  // is the number actually drawn this frame.
  //
  // The InstancedMesh's backing buffer is grown only when the live
  // selection exceeds the current capacity, so a battle where the player
  // never selects more than a few dozen soldiers allocates the initial
  // capacity once and never touches it again.
  // When a unit gets a new order, its highest-ranking living officer raises his
  // sword and points it the way.
  _syncCommandGestures(unitsById) {
    const seen = this._orderSerials || (this._orderSerials = new Map());
    for (const unit of unitsById.values()) {
      const serial = unit.orderSerial || 0;
      const before = seen.get(unit.id);
      seen.set(unit.id, serial);
      if (before === undefined || before === serial || !unit.officers) continue;
      let best = null;
      for (const s of unit.officers) {
        if (s.isRiderlessMount || !s.isAlive() || s.state === 'extracted') continue;
        if (!best || (s.officer.rank === 'captain' && best.officer.rank !== 'captain')) best = s;
      }
      const view = best && this.views.get(best.id);
      if (view) view.triggerCommandGesture();
    }
  }

  _syncSelectionRings(allSoldiers, unitsById) {
    // Early-exit when nothing is selected. Walks unitsById (cheap, tens
    // of entries) instead of allSoldiers (thousands) when the selection
    // is empty — the per-soldier walk is the hot cost this method exists
    // to avoid, and it runs every frame regardless of selection state.
    let anySelected = false;
    for (const unit of unitsById.values()) {
      if (unit.selected) { anySelected = true; break; }
    }
    if (!anySelected) {
      if (this._selectionRingMesh.count !== 0) {
        this._selectionRingMesh.count = 0;
      }
      return;
    }
    // Capacity vs drawn-count: `instanceMatrix.count` is the allocated
    // buffer size and never changes except on an explicit grow. `.count`
    // is how many instances drew LAST frame. An earlier version of this
    // method compared instanceIdx against `.count` — which is 0 on the
    // first frame and equal to the previous frame's instance count on
    // every subsequent frame, so the growth branch fired for every
    // selected soldier on every frame, doubling the buffer each time
    // until the Float32Array allocation failed.
    //
    // The fix compares against the true capacity, and grows at most once
    // per frame. allSoldiers is the entire soldier list including
    // corpses, so its length is a safe upper bound on instances needed
    // this frame: dead soldiers are skipped below, but a frame where
    // every soldier is alive and selected would need exactly that many.
    if (this._selectionRingMesh.instanceMatrix.count < allSoldiers.length) {
      this._growSelectionRingPool(allSoldiers.length);
    }

    let instanceIdx = 0;
    for (const s of allSoldiers) {
      if (s.state === 'dead') continue;
      if (s.beastDetached) continue;
      const unit = unitsById.get(s.unitId);
      if (!unit || !unit.selected) continue;

      _ringDummy.position.x = s.pos.x;
      _ringDummy.position.y = 0.04 + ActiveTerrain.heightAt(s.pos.x, s.pos.z);
      _ringDummy.position.z = s.pos.z;
      _ringDummy.updateMatrix();
      this._selectionRingMesh.setMatrixAt(instanceIdx, _ringDummy.matrix);
      instanceIdx++;
    }

    this._selectionRingMesh.count = instanceIdx;
    if (instanceIdx > 0) {
      this._selectionRingMesh.instanceMatrix.needsUpdate = true;
    }
  }

  _growSelectionRingPool(needed) {
    const old = this._selectionRingMesh;
    const newCap = Math.max(old.instanceMatrix.count * 2, needed);
    const next = new THREE.InstancedMesh(
      SelectionRingFactory.getGeometry(),
      SelectionRingFactory.getMaterial(),
      newCap
    );
    next.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    next.count = old.count;
    next.frustumCulled = false;
    next.renderOrder = 5;

    // Copy the live instances across so nothing pops.
    for (let i = 0; i < old.count; i++) {
      old.getMatrixAt(i, _ringDummy.matrix);
      next.setMatrixAt(i, _ringDummy.matrix);
    }
    next.instanceMatrix.needsUpdate = true;

    this.sceneSetup.scene.remove(old);
    this.sceneSetup.scene.add(next);
    // The geometry and material are shared with the old mesh — do not
    // dispose them here, they belong to the cache.
    old.dispose();
    this._selectionRingMesh = next;
  }

  _syncRangeCircles(unitsById) {
    const activeUnitIds = new Set();

    for (const [unitId, unit] of unitsById) {
      if (!unit.selected) continue;

      const lead = unit.getAliveSoldiers()[0];
      if (!lead) continue;
      if (!isRanged(lead.unitTypeDef)) continue;

      activeUnitIds.add(unitId);

      let circle = this.rangeCircles.get(unitId);
      if (!circle) {
        circle = new RangeCircleView(this.sceneSetup.scene);
        this.rangeCircles.set(unitId, circle);
      }

      const center = unit.getCenter();
      circle.show(center.x, center.z, getRangedRange(lead.unitTypeDef));
    }

    for (const [unitId, circle] of this.rangeCircles) {
      if (!activeUnitIds.has(unitId)) {
        circle.hide();
      }
    }
  }

  _syncProjectileViews(projectiles) {
    if (!projectiles) return;
    const seen = new Set();
    for (const p of projectiles) {
      seen.add(p.id);
      let view = this.projectileViews.get(p.id);
      if (!view) {
        view = this._projectileViewPool.pop()
          || new ProjectileView(this.sceneSetup.scene);
        view.attach(p);
        this.projectileViews.set(p.id, view);
      } else {
        view.sync(p);
      }
    }
    for (const id of Array.from(this.projectileViews.keys())) {
      if (seen.has(id)) continue;
      const view = this.projectileViews.get(id);
      view.release();
      this._projectileViewPool.push(view);
      this.projectileViews.delete(id);
    }
  }

  _applyMeleeEvent(event) {
    if (event.type === 'attack') {
      const attackerView = this.views.get(event.attackerId);
      if (attackerView) attackerView.triggerAttackAnim();
    }
    if (event.type === 'block') {
      const defenderView = this.views.get(event.defenderId);
      if (defenderView) defenderView.triggerBlockFlash();
    }
    if (event.type === 'shieldBreak') {
      this._spawnShieldBreak(event.defenderId);
    }
    if (event.type === 'hit') {
      this._spawnBloodSplatter(event.attackerId, event.defenderId);
    }
  }

  _applyRangedEvent(event) {
    if (event.type === 'fire') {
      if (event.attackerId != null) {
        const shooterView = this.views.get(event.attackerId);
        if (shooterView) shooterView.setAimTarget(event.toPos.x, event.toPos.z);
      }
    }
    if (event.type === 'block') {
      const defenderView = this.views.get(event.defenderId);
      if (defenderView) defenderView.triggerBlockFlash();
    }
    if (event.type === 'shieldBreak') {
      this._spawnShieldBreak(event.defenderId);
    }
    if (event.type === 'hit') {
      this._spawnBloodSplatter(event.attackerId, event.defenderId);
    }
  }

  _spawnBloodSplatter(attackerId, defenderId) {
    if (!GraphicsMode.showGore) return;
    if (this.bloodSplatters.length >= MAX_BLOOD_SPLATTERS) return;
    if (Math.random() > BLOOD_SPLATTER_CHANCE) return;
    const defenderView = this.views.get(defenderId);
    if (!defenderView) return;
    const dPos = defenderView.soldier.pos;

    let dirX, dirZ;
    const attackerView = attackerId != null ? this.views.get(attackerId) : null;
    if (attackerView) {
      const aPos = attackerView.soldier.pos;
      dirX = dPos.x - aPos.x;
      dirZ = dPos.z - aPos.z;
      const len = Math.sqrt(dirX * dirX + dirZ * dirZ) || 1;
      dirX /= len; dirZ /= len;
    } else {
      const angle = Math.random() * Math.PI * 2;
      dirX = Math.sin(angle); dirZ = Math.cos(angle);
    }

    this.bloodSplatters.push(
      new BloodSplatterView(dPos.x, dPos.z, dirX, dirZ, this.sceneSetup.scene)
    );
  }

  _spawnShieldBreak(defenderId) {
    const view = this.views.get(defenderId);
    if (!view || !view.soldier.isAlive()) return;
    this.shieldBreaks.push(new ShieldBreakView(
      view.soldier.pos.x,
      view.soldier.pos.z,
      this.sceneSetup.scene
    ));
  }

  // Retained for backward compatibility — anything still asking for the
  // old per-soldier pick proxies gets an empty list. Picking now runs
  // through SelectionController.pickUnitAtScreen, which projects soldier
  // positions to the screen and needs no scene geometry.
  getPickableMeshes() {
    return [];
  }

  // Decides how often near soldiers run their full sync. 'auto' switches to
  // every 2nd frame when the smoothed frame time exceeds 22 ms and back when
  // it is under 18.5 ms, but never sooner than 5 s after switching, so a
  // borderline frame rate cannot make it flap.
  _updateAnimationRate() {
    const mode = SettingsStore.get().animationRate;
    let half;
    if (mode === 'half') {
      half = true;
    } else if (mode === 'full') {
      half = false;
    } else {
      const now = performance.now();
      const ms = this.sceneSetup._frameMsEma;
      half = this._animHalf === true;
      if (ms !== undefined) {
        if (!half && ms > 22) {
          half = true;
          this._animHalfSince = now;
        } else if (half && ms < 18.5 && now - (this._animHalfSince || 0) > 5000) {
          half = false;
        }
      }
    }
    this._animHalf = half;
    setNearSyncPeriod(half ? 2 : 1);
  }

  getInstancingStats() {
    return this._instancer.describe() + ' ' + drainLodStats();
  }

  // TEMPORARY: material census. Groups every material attached to any
  // mesh/sprite in the scene by (type + side + map + color), prints the
  // top 20 groups by count. Used to find the combat-time material leak
  // (mats went 113 -> 1122 during combat; need to know which group grew).
  // Remove when done.
  dumpMaterialCensus() {
    const groups = new Map();
    this.sceneSetup.scene.traverse((o) => {
      if (!(o.isMesh || o.isSprite || o.isPoints || o.isLine)) return;
      const m = o.material;
      if (!m) return;
      const arr = Array.isArray(m) ? m : [m];
      for (const mm of arr) {
        const key = [
          mm.type,
          'side=' + mm.side,
          'map=' + (mm.map ? mm.map.uuid.slice(0, 6) : 'none'),
          'col=' + mm.color.getHexString(),
          'vtx=' + (mm.vertexColors ? 1 : 0),
          'trans=' + (mm.transparent ? 1 : 0)
        ].join('|');
        let g = groups.get(key);
        if (!g) { g = { key, count: 0, sample: mm }; groups.set(key, g); }
        g.count++;
      }
    });
    const rows = Array.from(groups.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 20)
      .map((g) => ({ count: g.count, key: g.key }));
    console.log(`[mat-census] ${groups.size} unique material groups`);
    console.table(rows);
  }

  // Dev-only: counts everything in the scene grouped by kind, to find where
  // the combat-time growth of geometries / materials comes from. Run it once
  // before combat and once during, then compare the top rows.
  dumpSceneCensus() {
    const groups = new Map();
    let total = 0;
    this.sceneSetup.scene.traverse((o) => {
      total++;
      const geo = o.geometry;
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      const parent = o.parent;
      const pos = geo && geo.attributes && geo.attributes.position;
      const key = [
        o.type,
        'vis=' + (o.visible ? 1 : 0),
        'geo=' + (geo ? geo.type + '/' + (pos ? pos.count : '?') : '-'),
        'mat=' + (mat ? mat.type : '-'),
        'order=' + o.renderOrder,
        'parent=' + (parent ? parent.type : '-'),
        'ud=' + Object.keys(o.userData || {}).slice(0, 3).join(',')
      ].join(' | ');
      let g = groups.get(key);
      if (!g) { g = { key, count: 0, geos: new Set(), mats: new Set() }; groups.set(key, g); }
      g.count++;
      if (geo) g.geos.add(geo);
      if (mat) g.mats.add(mat);
    });
    const rows = Array.from(groups.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 25)
      .map((g) => ({
        count: g.count,
        uniqueGeo: g.geos.size,
        uniqueMat: g.mats.size,
        key: g.key
      }));
    const mem = this.sceneSetup.renderer.info.memory;
    console.log(`[scene-census] objects=${total} groups=${groups.size} ` +
      `gpuGeoms=${mem.geometries} gpuTex=${mem.textures}`);
    console.table(rows);
  }

  getSoldierView(soldierId) {
    return this.views.get(soldierId);
  }

render() {
    this.sceneSetup.render();
    if (this._flickerAuditOn) this._runFlickerAudit();
  }

  // Enable/disable per-frame draw-position audit.
  //
  // When on, every render checks each visible soldier's last-drawn XZ
  // position (captured at instance-write time in SoldierInstancer) against
  // its current scene-graph position. Any MISSING soldier (was not
  // written to any bucket this frame) or WRONG-POS soldier (written at a
  // position that differs from its scene-graph position by more than
  // 0.02 world units) is reported to the console.
  //
  // MISSING = culled (frustum check excluded it from the walk entirely,
  // so no bucket got its instance data). This is the "body disappears for
  // a frame" case. Shadow throttle then keeps the shadow visible for
  // 1-3 more frames, producing the visible flicker.
  //
  // WRONG-POS should never fire in this pipeline (the write always uses
  // the current scene-graph matrixWorld), so if it does, something else
  // is modifying matrices between write and render — a much more serious
  // bug.
  //
  // Cost when ON: one Map iteration over views per render frame.
  // Cost when OFF: one boolean check per render. Safe to leave in
  // production with the flag off.
  setFlickerAudit(on) {
    this._flickerAuditOn = !!on;
    if (on) {
      this._flickerAuditFrame = 0;
      this._flickerAuditReported = new Map();
      console.log('[flicker-audit] ON. Watch for [FLICKER] lines. ' +
        'Rates: MISSING = culled, WRONG-POS = stale buffer (should not happen).');
    } else {
      console.log('[flicker-audit] OFF.');
    }
  }

_runFlickerAudit() {
    const frame = ++this._flickerAuditFrame;
    const findings = [];

    for (const [id, view] of this.views) {
      if (!view.group.visible) continue;
      const s = view.soldier;

      // Skip mounted dead soldiers.
      //
      // When a mounted soldier dies, the group rotates -π/2 around X to
      // topple. The rider group carries a local Y offset
      // (userData.riderMountHeight, 0.50 for every mount), and that
      // offset gets rotated into a WORLD-SPACE Z offset by the topple.
      // The body mesh's world XZ therefore differs from the view group's
      // XZ by exactly 0.50 for every dead mounted soldier — every frame,
      // forever. This is not a bug; it is the correct transform chain
      // doing exactly what it should. The audit was comparing the body
      // mesh's world XZ to view.group.position XZ, so it false-
      // positived on every dead mounted soldier with a 0.5 err. Killing
      // those reports is what lets real flicker stand out in the log.
      if (s.state === 'dead' && view.horseBase) continue;

      const ex = view.group.position.x;
      const ez = view.group.position.z;

      // MISSING / FLICKER-CULL.
      //
      // _auditDrawnX is cleared at the top of SoldierInstancer.update()
      // for every view (before the frustum-cull check) and set again
      // only if the view actually walks. So `undefined` here means the
      // view was CULLED THIS FRAME.
      //
      // A culled view is fine if it has been off-screen for a while —
      // that's the whole point of culling. It is SUSPICIOUS only if the
      // view was visible within the last few frames, which is the
      // signature of a boundary flip under a camera pan. Track
      // _auditVisibleAge (frames since last visible, set by
      // SoldierInstancer.update) and only report the short-cull case.
      if (view.group._auditDrawnX === undefined) {
        const age = view.group._auditVisibleAge || 0;
        if (age > 0 && age <= 3) {
          findings.push({
            kind: 'FLICKER-CULL',
            soldierId: id,
            teamId: s.teamId,
            state: s.state,
            pos: { x: +s.pos.x.toFixed(3), z: +s.pos.z.toFixed(3) },
            cullAge: age,
          });
        }
        continue;
      }

      // WRONG-POS. Should never fire for live soldiers in this
      // pipeline (the walk always records the just-composed world
      // matrix), so if it does something else is modifying matrices
      // between the instancer write and the render.
      const ddx = view.group._auditDrawnX - ex;
      const ddz = view.group._auditDrawnZ - ez;
      const err = Math.hypot(ddx, ddz);
      if (err > 0.02) {
        findings.push({
          kind: 'WRONG-POS',
          soldierId: id,
          teamId: s.teamId,
          state: s.state,
          expected: { x: +ex.toFixed(3), z: +ez.toFixed(3) },
          drawn: {
            x: +view.group._auditDrawnX.toFixed(3),
            z: +view.group._auditDrawnZ.toFixed(3),
          },
          err: +err.toFixed(3),
        });
      }
    }

    if (findings.length === 0) return;

    const toReport = [];
    for (const f of findings) {
      const last = this._flickerAuditReported.get(f.soldierId) || 0;
      if (frame - last < 30) continue;
      this._flickerAuditReported.set(f.soldierId, frame);
      toReport.push(f);
    }
    if (toReport.length === 0) return;

    console.warn(
      `[FLICKER] frame=${frame} views=${this.views.size} ` +
      `findings=${findings.length} new=${toReport.length}`
    );
    console.table(toReport);
  }
}