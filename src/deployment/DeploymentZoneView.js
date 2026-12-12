// ===== DeploymentZoneView.js =====
// Ground overlay: draws the deployment zone for each team as a translucent
// fill plus a border line. The fill is cut from the terrain's own triangles
// (DeploymentZoneDrape.js) so it overlays hills without clipping into them;
// the outline samples ActiveTerrain.heightAt densely along each edge.
//
// Geometry is written lazily on first show() and re-written whenever the
// active terrain changes (via mesh.onBeforeRender, same trick the field
// boundary strips use in SceneSetup). Zones are static for the whole
// deployment phase, so between terrain changes the buffers are left alone.
//
// One mesh pair per team, created on first show() and reused.
import * as THREE from 'three';
import { ActiveTerrain } from '../session/ActiveTerrain.js';
import { buildDrapedZonePositions } from './DeploymentZoneDrape.js';

// The outline is a LineLoop with this many vertices per edge.
const OUTLINE_STEPS = 256;

// Lift above terrain, in world units. The fill also uses a polygon offset
// (stronger than the terrain surface's own) to win the depth test.
const Y_FILL = 0.05;
const Y_OUTLINE = 0.06;

export class DeploymentZoneView {
  constructor(scene) {
    this.scene = scene;
    this._entries = new Map(); // teamId -> { fill, outline, zone, sampledTerrain }
  }

  show(teamId, zone, color, fillOpacity, outlineOpacity) {
    let entry = this._entries.get(teamId);
    if (!entry) {
      entry = this._createEntry();
      this._entries.set(teamId, entry);
    }

    entry.zone = zone;
    this._writeGeometry(entry);
    entry.sampledTerrain = ActiveTerrain.get();

    entry.fill.material.color.setHex(color);
    entry.fill.material.opacity = fillOpacity;
    entry.outline.material.color.setHex(color);
    entry.outline.material.opacity = outlineOpacity;

    entry.fill.visible = true;
    entry.outline.visible = true;
  }

  hide(teamId) {
    const entry = this._entries.get(teamId);
    if (!entry) return;
    entry.fill.visible = false;
    entry.outline.visible = false;
  }

  hideAll() {
    for (const teamId of this._entries.keys()) this.hide(teamId);
  }

  dispose() {
    for (const entry of this._entries.values()) {
      this.scene.remove(entry.fill);
      this.scene.remove(entry.outline);
      entry.fill.geometry.dispose();
      entry.fill.material.dispose();
      entry.outline.geometry.dispose();
      entry.outline.material.dispose();
    }
    this._entries.clear();
  }

  _createEntry() {
    // Filled in by _writeGeometry; its size depends on the terrain grid.
    const fillGeo = new THREE.BufferGeometry();

    const fillMat = new THREE.MeshBasicMaterial({
      color: 0x3a6ea5,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3
    });

    const fill = new THREE.Mesh(fillGeo, fillMat);
    fill.frustumCulled = false;
    fill.renderOrder = 900;
    this.scene.add(fill);

    const outVerts = OUTLINE_STEPS * 4;
    const outGeo = new THREE.BufferGeometry();
    outGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(outVerts * 3), 3)
    );

    const outMat = new THREE.LineBasicMaterial({
      color: 0x3a6ea5,
      transparent: true,
      opacity: 0.7,
      depthTest: false
    });

    const outline = new THREE.LineLoop(outGeo, outMat);
    outline.frustumCulled = false;
    outline.renderOrder = 901;
    this.scene.add(outline);

    const entry = { fill, outline, zone: null, sampledTerrain: undefined };

    // Lazy terrain re-projection. Fires on every render but only re-writes
    // the buffers when the active terrain has changed. Same pattern as
    // SceneSetup's field-boundary strips.
    fill.onBeforeRender = () => {
      const t = ActiveTerrain.get();
      if (t !== entry.sampledTerrain) {
        entry.sampledTerrain = t;
        this._writeGeometry(entry);
      }
    };

    return entry;
  }

  _writeGeometry(entry) {
    const zone = entry.zone;
    if (!zone) return;

    // Fill: a fresh geometry each time, as the vertex count changes. The old
    // one is disposed late because this can run inside its own onBeforeRender.
    const fillGeo = new THREE.BufferGeometry();
    fillGeo.setAttribute('position', new THREE.BufferAttribute(
      buildDrapedZonePositions(zone, ActiveTerrain.get(), Y_FILL), 3));
    const oldGeo = entry.fill.geometry;
    entry.fill.geometry = fillGeo;
    queueMicrotask(() => oldGeo.dispose());

    const depthSpan = zone.backDepth + zone.frontDepth;

    // Outline: LineLoop with OUTLINE_STEPS vertices per edge, walked back-left →
    // back-right → front-right → front-left; LineLoop closes the loop
    // automatically.
    const outPos = entry.outline.geometry.attributes.position.array;
    let v = 0;
    const writeVert = (lateral, depth) => {
      const p = zone.toWorld(lateral, depth);
      outPos[v++] = p.x;
      outPos[v++] = ActiveTerrain.heightAt(p.x, p.z) + Y_OUTLINE;
      outPos[v++] = p.z;
    };
    // Back edge (depth = -backDepth), lateral low → high.
    for (let i = 0; i < OUTLINE_STEPS; i++) {
      const lateral = -zone.halfLateral + (i / OUTLINE_STEPS) * 2 * zone.halfLateral;
      writeVert(lateral, -zone.backDepth);
    }
    // Right edge (lateral = +halfLateral), depth back → front.
    for (let i = 0; i < OUTLINE_STEPS; i++) {
      const depth = -zone.backDepth + (i / OUTLINE_STEPS) * depthSpan;
      writeVert(zone.halfLateral, depth);
    }
    // Front edge (depth = +frontDepth), lateral high → low.
    for (let i = 0; i < OUTLINE_STEPS; i++) {
      const lateral = zone.halfLateral - (i / OUTLINE_STEPS) * 2 * zone.halfLateral;
      writeVert(lateral, zone.frontDepth);
    }
    // Left edge (lateral = -halfLateral), depth front → back.
    for (let i = 0; i < OUTLINE_STEPS; i++) {
      const depth = zone.frontDepth - (i / OUTLINE_STEPS) * depthSpan;
      writeVert(-zone.halfLateral, depth);
    }
    entry.outline.geometry.attributes.position.needsUpdate = true;
    entry.outline.geometry.computeBoundingSphere();
  }
}