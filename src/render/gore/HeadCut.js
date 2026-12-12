// Takes the head off a body or a horse.
//
// What a model builder marks, on direct children of the body / horse group:
//   mesh.userData.goreHead  = true   the whole node leaves with the head
//   mesh.userData.goreSplit = () => ({ stays, head })   two geometries, for a
//                                    mesh where head and torso are merged
//   group.userData.goreNeck = { y, z, headY, headZ, r, tilt }
//     y/z: the stump left behind. headY/headZ: underside of the severed head.
//     r: stump radius. tilt: forward lean of the neck.
// A model without these just stays whole.
import * as THREE from 'three';
import { makeCap, mirror, hide, attach, addStump } from './GoreParts.js';

export const NECK_HUMAN = { y: 1.052, z: 0, headY: 0.875, headZ: 0, r: 0.078, tilt: 0 };
export const NECK_HORSE = { y: 0.667, z: 0.329, headY: 0.69, headZ: 0.34, r: 0.072, tilt: 0.75 };

function partOf(mesh, geometry, links) {
  const part = new THREE.Mesh(geometry, mesh.material);
  part.position.copy(mesh.position);
  part.quaternion.copy(mesh.quaternion);
  part.scale.copy(mesh.scale);
  part.castShadow = false;
  links.push([mesh, part]);
  return part;
}

// Returns { content, neck } (content: the severed head, in `host` space) or null.
export function takeHead(host, applied, dry) {
  const neck = host.userData.goreNeck;
  const nodes = host.children.filter((c) => c.userData.goreHead || c.userData.goreSplit);
  if (!neck || nodes.length === 0) return null;

  const content = new THREE.Group();
  for (const node of nodes) {
    if (node.userData.goreSplit) {
      const { stays, head } = node.userData.goreSplit();
      attach(applied, host, partOf(node, stays, applied.links));
      content.add(partOf(node, head, applied.links));
    } else {
      content.add(mirror(node, applied.links));
    }
    hide(applied, node);
  }
  const under = makeCap(neck.r * 0.95, dry);
  under.position.set(0, neck.headY, neck.headZ);
  under.rotation.x = neck.tilt;
  content.add(under);
  addStump(applied, host, neck.r, 0, neck.y, neck.z, neck.tilt, dry);
  return { content, neck };
}
