// Takes the head off a body or a horse.
//
// What a model builder marks, on direct children of the body / horse group:
//   mesh.userData.goreHead  = true   the whole node leaves with the head
//   mesh.userData.goreSplit = () => ({ stays, head })   two geometries, for a
//                                    mesh where head and torso are merged
//   group.userData.goreNeck = { y, z, headY, headZ, r, tilt }
//     y/z: the stump left behind. headY/headZ: underside of the severed head.
//     r: stump radius. tilt: forward lean of the neck.
//     frame (optional): a child group of the body that holds the head parts
//     (a troll's leaning torso); marked nodes inside a group flagged
//     userData.goreFrame are found there and keep that group's transform.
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
  const marked = (c) => c.userData.goreHead || c.userData.goreSplit;
  const nodes = host.children.filter(marked);
  const framed = [];   // [frame, node]
  for (const frame of host.children) {
    if (frame.userData.goreFrame) for (const c of frame.children) if (marked(c)) framed.push([frame, c]);
  }
  if (!neck || nodes.length + framed.length === 0) return null;

  const content = new THREE.Group();
  for (const [frame, node] of framed) {
    const wrap = new THREE.Group();
    wrap.position.copy(frame.position);
    wrap.quaternion.copy(frame.quaternion);
    wrap.add(mirror(node, applied.links));
    content.add(wrap);
    hide(applied, node);
  }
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
  if (neck.frame) {
    // Body-space point into the leaning frame's own space.
    neck.frame.updateMatrix();
    const at = new THREE.Vector3(0, neck.y, neck.z).applyMatrix4(neck.frame.matrix.clone().invert());
    addStump(applied, neck.frame, neck.r, at.x, at.y, at.z, neck.tilt, dry);
  } else {
    addStump(applied, host, neck.r, 0, neck.y, neck.z, neck.tilt, dry);
  }
  return { content, neck };
}
