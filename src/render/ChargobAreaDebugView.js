// Debug overlay for chargob units: draws the herd (see ChargobRing).
//   yellow  herd boundary  (ring round the herd centre)
//   red     handler arc    (the same ring, moved forward, open in front)
//
// Purely visual, reads sim state only. Visibility is decided by the caller
// (BattleRenderer feeds it the same units as FormationSlotDebugView).
import * as THREE from 'three';
import { ActiveTerrain } from '../session/ActiveTerrain.js';
import { ChargobHerdConfig as H } from '../config/ChargobHerdConfig.js';
import { ChargobRing } from '../sim/ChargobRing.js';

const LIFT = 0.15;
const HERD_COLOR = 0xffe000;
const HANDLER_COLOR = 0xff3030;
const POINTS = 48;

function makeLine(color, closed) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(POINTS * 3), 3));
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.9,
    depthTest: false
  });
  const line = closed ? new THREE.LineLoop(geo, mat) : new THREE.Line(geo, mat);
  line.renderOrder = 998;
  line.frustumCulled = false;
  line.visible = false;
  return line;
}

// Writes ring points from angle `from` over `span` radians round (cx, cz).
function writeArc(line, herd, cx, cz, from, span, closed) {
  const arr = line.geometry.attributes.position.array;
  for (let i = 0; i < POINTS; i++) {
    const a = from + span * i / (closed ? POINTS : POINTS - 1);
    const r = ChargobRing.radiusAt(herd, a) * H.metersPerPx;
    const x = cx + Math.sin(a) * r;
    const z = cz + Math.cos(a) * r;
    arr[i * 3] = x;
    arr[i * 3 + 1] = ActiveTerrain.heightAt(x, z) + LIFT;
    arr[i * 3 + 2] = z;
  }
  line.geometry.attributes.position.needsUpdate = true;
  line.geometry.computeBoundingSphere();
  line.visible = true;
}

export class ChargobAreaDebugView {
  constructor(scene) {
    this.scene = scene;
    this._entries = new Map(); // unit id -> { herd, handler }
    this._units = [];
  }

  setUnits(units) {
    this._units = units || [];
  }

  sync() {
    const seen = new Set();

    for (const unit of this._units) {
      if (unit.companionKind !== 'chargob') continue;
      const herd = unit._herd;
      if (!herd) continue;
      seen.add(unit.id);
      const entry = this._acquire(unit.id);

      writeArc(entry.herd, herd, herd.arcX, herd.arcZ, 0, Math.PI * 2, true);
      writeArc(entry.handler, herd, herd.arcX, herd.arcZ,
        herd.f + herd.open / 2, Math.PI * 2 - herd.open, false);
    }

    for (const [id, entry] of this._entries) {
      if (seen.has(id)) continue;
      entry.herd.visible = false;
      entry.handler.visible = false;
    }
  }

  _acquire(unitId) {
    let entry = this._entries.get(unitId);
    if (entry) return entry;
    entry = { herd: makeLine(HERD_COLOR, true), handler: makeLine(HANDLER_COLOR, false) };
    this.scene.add(entry.herd);
    this.scene.add(entry.handler);
    this._entries.set(unitId, entry);
    return entry;
  }

  dispose() {
    for (const entry of this._entries.values()) {
      for (const loop of [entry.herd, entry.handler]) {
        this.scene.remove(loop);
        loop.geometry.dispose();
        loop.material.dispose();
      }
    }
    this._entries.clear();
  }
}