import * as THREE from 'three';
import { cachedGeometry } from './MeshCache.js';

export const HERDER_HAT = 'herderHat';
export const HERDER_BRIM_Y = 0.035;
export const HERDER_BRIM_CURL = 0.035;

function herderHairGeometry(style) {
  return cachedGeometry(`herder.hair.${style}`, () => {
    const tip = [-0.145, -0.170, -0.192][style];
    // Keep the side locks over the ears and leave the cheeks open.
    const profile = [
      [0.128, tip], [0.158, tip + 0.025], [0.174, -0.045],
      [0.175, 0.005], [0.174, HERDER_BRIM_Y]
    ].map(([radius, y]) => new THREE.Vector2(radius, y));
    const opening = 1.18;
    const geometry = new THREE.LatheGeometry(profile, 16, opening, Math.PI * 2 - 2 * opening);
    const positions = geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const row = i % profile.length;
      const angle = opening + Math.floor(i / profile.length) * (Math.PI * 2 - 2 * opening) / 16;
      if (row === 0) {
        positions.setY(i, tip + 0.014 * Math.cos(angle * 7));
      } else if (row === profile.length - 1) {
        // Follow the underside of the upturned brim without crossing it.
        const side = Math.sin(angle) ** 2;
        const inner = 1 / Math.sqrt(side / 0.14 ** 2 + (1 - side) / 0.12 ** 2);
        const outer = 1 / Math.sqrt(side / 0.30 ** 2 + (1 - side) / 0.23 ** 2);
        const curl = HERDER_BRIM_CURL * side * (0.174 - inner) / (outer - inner);
        positions.setY(i, HERDER_BRIM_Y + curl - 0.002);
      }
    }
    geometry.computeVertexNormals();
    return geometry;
  });
}

export function addHerderHair(group, style, material, headY) {
  const hair = new THREE.Mesh(herderHairGeometry(style), material);
  hair.position.y = headY;
  hair.userData.goreHead = true;
  group.add(hair);
}
