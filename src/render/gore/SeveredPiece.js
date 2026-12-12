// One severed piece: flies a short, low arc from the cut to the ground and
// stays. Same prop contract as DeathEffects' other props (group, soldierId,
// update(dt) -> still-alive, _dirty).
import * as THREE from 'three';
import { ActiveTerrain } from '../../session/ActiveTerrain.js';

export const FLIGHT_SECONDS = 0.45;
const HOP_HEIGHT = 0.22;

export class SeveredPiece {
  // content: meshes in model space. from / to: world points (to.y is computed).
  constructor(soldierId, scale, content, from, to, restRot) {
    this.soldierId = soldierId;

    this.group = new THREE.Group();
    const spin = new THREE.Group();     // rotates about the piece's middle
    const holder = new THREE.Group();   // moves that middle to the origin
    holder.add(content);
    spin.add(holder);
    spin.scale.setScalar(scale);
    this.group.add(spin);
    this.spin = spin;

    const box = new THREE.Box3().setFromObject(content);
    if (!box.isEmpty()) holder.position.copy(box.getCenter(new THREE.Vector3())).negate();

    // Lowest point at the resting rotation, so it lies ON the ground where it
    // lands, not at the height of the place it left.
    spin.rotation.copy(restRot);
    this.group.updateMatrixWorld(true);
    const rest = new THREE.Box3().setFromObject(spin);
    to.y = ActiveTerrain.heightAt(to.x, to.z) - rest.min.y - 0.01;

    this.from = from;
    this.to = to;
    this.restRot = restRot;
    this._dirty = true;
  }

  place(age) {
    const t = Math.min(1, age / FLIGHT_SECONDS);
    this.group.position.lerpVectors(this.from, this.to, t);
    this.group.position.y += Math.sin(Math.PI * t) * HOP_HEIGHT;
    const left = 1 - t;
    this.spin.rotation.set(
      this.restRot.x - left * 2.4, this.restRot.y, this.restRot.z + left * 1.2);
    this._dirty = true;
  }

  update() { return true; }   // moved by GoreCuts, which owns the clock
}
