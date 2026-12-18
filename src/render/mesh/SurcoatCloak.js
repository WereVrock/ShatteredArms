// ===== src/render/mesh/SurcoatCloak.js =====
// LOD 1000 cloak: a long team-colour cloth from the shoulders to the calves,
// wrapped round the back and billowing as a ClothSheet (ClothSheet.js), shared
// per team colour + phase slot. Not part of any merged kit.
import * as THREE from 'three';
import { clothGeometry, clothMaterial, steps } from './ClothSheet.js';
import { humanTorsoRadiusAt } from './HumanLook.js';

const TOP_Y = 0.89;
const LENGTH = 0.78;       // down to about the calves
const FOLDS = 5;
const YOKE = 0.12;         // v extent of the closing strip above the hoist

function cloakSpec(hex, slot) {
  const phase = slot * 1.29;
  const shade = new THREE.Color(hex).multiplyScalar(0.86).getHex();
  const R0 = humanTorsoRadiusAt(0.84) + 0.07;
  const point = (u, v0) => {
    // v < 0: closing strip from the top edge in to the nape, so looking down
    // onto the shoulders never shows the cloak's inside.
    const v = Math.max(0, v0), yoke = Math.max(0, -v0) / YOKE;
    const fold = Math.sin(u * Math.PI * FOLDS + v * 1.2);
    const R0v = R0 + 0.075 * v + 0.012 * fold * Math.min(1, v * 2);
    const R = R0v + (R0 - 0.06 - R0v) * yoke;
    const theta = u * (1.32 - 0.28 * v);
    return [R * Math.sin(theta), TOP_Y - v * LENGTH + 0.025 * yoke, -R * Math.cos(theta) - 0.02 * v];
  };
  return {
    us: steps(-1, 1, FOLDS * 4),
    vs: [-YOKE, ...steps(0, 1, 12)],
    phase,
    rest: point,
    // Out from the body (backward) and a little up: the cloak lifts behind.
    flapDir(u, v) {
      const [x, , z] = point(u, v);
      const r = Math.hypot(x, z) || 1;
      return [x / r, 0.25, z / r];
    },
    // Pinned at the shoulders (v = 0); billow and ripples grow toward the hem.
    wave(u, v, t) {
      const a = 0.07 * Math.pow(Math.max(0, v), 1.3);
      return a * (0.55 + 0.45 * Math.sin(v * 5.0 - t * 3.4 + u * 2.4 + phase)
        + 0.25 * Math.sin(u * 7 + v * 3 - t * 5.3 + phase * 1.3));
    },
    color(u, v) {
      return Math.floor((u + 1) / 2 * FOLDS * 2) % 2 ? shade : hex;
    }
  };
}

// hex: team colour. slot: any integer, picks one of three wave phases.
export function surcoatCloak(hex, slot) {
  const s = Math.abs(slot | 0) % 3;
  const mesh = new THREE.Mesh(
    clothGeometry(`surcoat.cloak.${hex}.${s}`, () => cloakSpec(hex, s)), clothMaterial());
  mesh.name = 'surcoatCloak';
  mesh.userData.noShadow = true;
  return mesh;
}
