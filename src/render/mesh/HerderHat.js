import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { rollFrom } from './LookRoll.js';
import { HERDER_BRIM_Y, HERDER_BRIM_CURL } from './HerderHair.js';

const FELT_COLOURS = [0x684a2e, 0x46362d, 0x94744e, 0x625747, 0x694434];
const SHAPES = [
  { width: 0.30, depth: 0.23, sideLift: 0.035, endLift: 0, top: 0.13, height: 0.15 },
  { width: 0.26, depth: 0.21, sideLift: 0.016, endLift: 0, top: 0.164, height: 0.139 },
  { width: 0.32, depth: 0.25, sideLift: 0.058, endLift: -0.02, top: 0.113, height: 0.195 },
  { width: 0.25, depth: 0.275, sideLift: 0.02, endLift: 0.025, top: 0.145, height: 0.17 }
];

function buildBrim(shape) {
  const positions = [], indices = [];
  const segments = 20;
  for (let i = 0; i <= segments; i++) {
    const angle = i * Math.PI * 2 / segments;
    const x = Math.cos(angle), z = Math.sin(angle);
    // The inner brim is shared by every shape so it still meets the hair.
    positions.push(
      x * 0.14, 0, z * 0.12,
      x * 0.2296, HERDER_BRIM_CURL * 0.56 * x * x, z * 0.1816,
      x * shape.width, shape.sideLift * x * x + shape.endLift * z * z, z * shape.depth
    );
    if (i < segments) {
      for (let ring = 0; ring < 2; ring++) {
        const j = i * 3 + ring;
        indices.push(j, j + 1, j + 3, j + 1, j + 4, j + 3);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function buildHerderHat(headY, seed) {
  const roll = rollFrom(seed);
  const shapeIndex = roll(SHAPES.length);
  const shape = SHAPES[shapeIndex];
  const colour = FELT_COLOURS[roll(FELT_COLOURS.length)];
  const felt = cachedMaterial(`herder.felt.${colour}`, () =>
    new THREE.MeshStandardMaterial({ color: colour, roughness: 1, side: THREE.DoubleSide }));
  const group = new THREE.Group();
  group.position.y = headY + HERDER_BRIM_Y;
  const brim = cachedGeometry(`herder.brim.${shapeIndex}`, () => buildBrim(shape));
  const crown = cachedGeometry(`herder.crown.${shapeIndex}`, () => {
    const geometry = new THREE.CylinderGeometry(shape.top, 0.184, shape.height, 20);
    geometry.translate(0, shape.height / 2 - 0.005, 0);
    return geometry;
  });
  group.add(new THREE.Mesh(brim, felt), new THREE.Mesh(crown, felt));
  return group;
}
