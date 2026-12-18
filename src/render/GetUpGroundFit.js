import { ActiveTerrain } from '../session/ActiveTerrain.js';

let clearance;
let groundY;
let sloped;
const boundsVersions = new WeakMap();

function measurePart(part) {
  const geometry = part.geometry;
  const positions = part.isMesh && geometry?.attributes.position;
  if (!positions || part.material?.visible === false) return;
  const m = part.matrixWorld.elements;
  if (!sloped) {
    if (boundsVersions.get(positions) !== positions.version) {
      geometry.computeBoundingBox();
      boundsVersions.set(positions, positions.version);
    }
    const { min, max } = geometry.boundingBox;
    const bottom = m[13] + m[1] * (m[1] < 0 ? max.x : min.x)
      + m[5] * (m[5] < 0 ? max.y : min.y) + m[9] * (m[9] < 0 ? max.z : min.z);
    if (bottom - groundY >= clearance) return;
  }
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    const floor = sloped ? ActiveTerrain.heightAt(
      m[0] * x + m[4] * y + m[8] * z + m[12],
      m[2] * x + m[6] * y + m[10] * z + m[14]) : groundY;
    const height = m[1] * x + m[5] * y + m[9] * z + m[13];
    clearance = Math.min(clearance, height - floor);
  }
}

// Fit after posing the legs and gear. A root-height estimate misses the
// shoulder, shield rim, or downhill foot as the model rolls across a slope.
export function fitGetUpToGround(group, floor, settle) {
  groundY = floor;
  sloped = ActiveTerrain.get()?.hasElevation === true;
  clearance = Infinity;
  group.updateMatrixWorld(true);
  group.traverseVisible(measurePart);
  const correction = clearance < 0 ? clearance : clearance * settle;
  if (Number.isFinite(correction) && correction !== 0) {
    group.position.y -= correction;
    group.updateMatrixWorld(true);
  }
}
