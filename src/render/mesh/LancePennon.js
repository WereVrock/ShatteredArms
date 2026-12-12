// ===== src/render/mesh/LancePennon.js =====
// The small team-coloured pennon near a cavalry lance's head. Only about one
// lance in five carries one (lancePennonSlot), and it is a smooth waving
// pennant sheet (mesh/ClothSheet.js), shared by every pennon of the same team
// and phase slot. Used by LanceBuilder (detailed) and MediumModels (medium).
//
// Lance frame: the shaft runs along +Z, the head near z = 1.9. The pennon is
// sewn to the shaft along Z (its hoist) and streams out sideways (-X),
// tapering to a point, drooping a little and trailing back as if blown by
// the charge.
import * as THREE from 'three';
import { clothGeometry, clothMaterial, steps } from './ClothSheet.js';

const HOIST_FRONT_Z = 1.86;
const HOIST_LEN = 0.2;
const FLY_LEN = 0.36;
const SLOTS = 4;
// How far the cloth has rolled over by its point (radians); 0 at the hoist.
const TWIST_RAD = 1.1;
// One lance in KEEP_ONE_IN keeps its pennon.
const KEEP_ONE_IN = 5;

// Pennon phase slot for a soldier seed, or null when this lance has none.
// Unseeded builds (icons, thumbnails, previews) always show the pennon.
export function lancePennonSlot(seed) {
  if (seed === undefined || seed === null || !Number.isFinite(seed)) return 0;
  const h = Math.imul((seed | 0) ^ 0x2c1b3c6d, 2654435761) >>> 0;
  if ((h >>> 8) % KEEP_ONE_IN !== 0) return null;
  return Math.abs(seed | 0) % SLOTS;
}

const HOIST_MID_Z = HOIST_FRONT_Z - HOIST_LEN / 2;

function pennonSpec(teamColor, slot) {
  const phase = slot * 1.61 + 0.4;
  return {
    us: steps(0, 1, 12),
    vs: steps(-1, 1, 4),
    phase,
    // u: hoist (0) to point (1); v: across, -1 rear of the hoist, +1 front.
    // Relative to a pivot at the hoist (HOIST_MID_Z): see the wrapper group
    // below, which SoldierView turns around the shaft toward the downwind
    // side, so the hoist never leaves the shaft.
    rest(u, v) {
      const w = Math.pow(1 - 0.98 * u, 1.1);
      const across = v * w * HOIST_LEN / 2;
      const twist = TWIST_RAD * u;
      return [-u * FLY_LEN, -0.05 * u * u + across * Math.sin(twist),
        across * Math.cos(twist) - 0.1 * u];
    },
    flapDir: () => [0, 1, 0.1],
    wave(u, v, t) {
      const amp = 0.06 * Math.pow(u, 1.2);
      return amp * (Math.sin(u * 8.5 - t * 7.4 + phase)
        + 0.3 * Math.sin(u * 14 + v * 1.2 - t * 11.3 + phase * 1.9));
    },
    color: () => teamColor
  };
}

export function createLancePennon(teamColor, slot) {
  const geo = clothGeometry(`pennon.${teamColor}.${slot}`, () => pennonSpec(teamColor, slot));
  const mesh = new THREE.Mesh(geo, clothMaterial());
  mesh.name = 'lancePennon';
  const wrap = new THREE.Group();
  wrap.name = 'lancePennonYaw';
  wrap.position.z = HOIST_MID_Z;
  wrap.add(mesh);
  return wrap;
}
