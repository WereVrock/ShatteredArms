// ===== src/render/mesh/GoblinTeamMarks.js =====
// Team identity for a goblin whose rags are plain dirty cloth. Two team-colour
// marks sewn onto the rags (one mesh, the pure team material):
//   - a stripe down the front flap, ending in a point (a patch sewn on it);
//   - a swallow-tailed pennant hung from the belt at the right hip.
// The stripe lies on the SAME surface as the front flap (GoblinRags
// `loinclothPanelPoint`) and is registered with the SAME sway parameters, so
// the two move together and the stripe never floats off the cloth.
import * as THREE from 'three';
import { cachedGeometry } from './MeshCache.js';
import { mergeGeometries } from './MeshMerge.js';
import { gridGeometry, flatShade } from './GoblinCloth.js';
import { registerSway, swaySlot } from './GoblinClothSway.js';
import {
  BELT_RADIUS_SCALE, SWAY_AMP_PANEL, loinclothDims, loinclothPanelPoint, panelBasis
} from './GoblinRags.js';

const STRIPE_HALF_ANGLE = 0.24;   // rad either side of the flap's centre
const STRIPE_LIFT = 0.011;        // stands off the cloth so it never z-fights
const PENNANT_ANGLE = -0.85;      // right hip, a little in front

export function createTeamMarks(teamMat, {
  waistY, waistRadius, cachePrefix, seed, kit = 0,
  lengthScale = 1.9, arcRad = 1.10, flare = 1.35, cover = false
}) {
  const slot = swaySlot(seed);
  const key = `${cachePrefix}.teamMarks1.k${kit | 0}.${waistY.toFixed(3)}.${waistRadius.toFixed(3)}`
    + `.${lengthScale}.${arcRad}.${flare}${cover ? '.cover' : ''}.s${slot}`;
  const geo = cachedGeometry(key, () => registerSway(
    buildMarksGeometry({ waistY, waistRadius, lengthScale, arcRad, flare, kit: kit | 0, cover }),
    // Same attach / hang / amplitude as the loincloth, so the stripe follows it.
    { attachY: waistY - waistRadius * 0.15, hang: waistRadius * lengthScale,
      amp: waistRadius * SWAY_AMP_PANEL, slot }));
  const mesh = new THREE.Mesh(geo, teamMat);
  mesh.userData.noShadow = true;
  return mesh;
}

function buildMarksGeometry({ waistY, waistRadius, lengthScale, arcRad, flare, kit, cover }) {
  const dims = loinclothDims({ waistY, waistRadius, lengthScale, arcRad, flare, kit, cover });
  const panel = loinclothPanelPoint(dims.front, 0.0);
  const halfU = Math.min(0.45, STRIPE_HALF_ANGLE / dims.front.arc);

  // Stripe: v runs down, the lower end is a point (centre reaches lowest).
  const stripe = gridGeometry(4, 8, (s, t) => {
    const mid = 1 - Math.abs(2 * s - 1);
    const v = 0.10 + t * (0.50 + 0.20 * mid);
    const p = panel(0.5 + (s - 0.5) * 2 * halfU, v);
    const len = Math.hypot(p[0], p[2]) || 1;
    const k = (len + STRIPE_LIFT) / len;
    return [p[0] * k, p[1], p[2] * k];
  }, (s, t) => 0.98 - 0.22 * t * t);

  // Pennant on a short cord at the right hip. Local +Y hangs, +Z faces out.
  const beltRadius = waistRadius * BELT_RADIUS_SCALE;
  const L = waistRadius * 1.75;
  const w = waistRadius * 0.62;
  const pennant = gridGeometry(4, 7, (u, v) => {
    const hw = w * 0.5 * (1 - 0.30 * v);
    const notch = 1 - Math.abs(2 * u - 1);         // 1 at the centre: swallow-tail
    const y = L * v * (1 - 0.32 * notch * v * v);
    return [(u - 0.5) * 2 * hw, y, L * 0.06 * v * v];
  }, (u, v) => 0.98 - 0.25 * v * v);

  const out = new THREE.Vector3(Math.sin(PENNANT_ANGLE), 0, Math.cos(PENNANT_ANGLE));
  const down = new THREE.Vector3(0, -1, 0).multiplyScalar(0.97).addScaledVector(out, 0.2).normalize();
  const quat = new THREE.Quaternion().setFromRotationMatrix(panelBasis(down, out));
  const base = new THREE.Vector3(out.x * beltRadius * 1.04, waistY - waistRadius * 0.20, out.z * beltRadius * 1.04);

  // Toggle where the pennant is tied on.
  const toggle = new THREE.SphereGeometry(waistRadius * 0.13, 6, 5);
  toggle.scale(1, 0.8, 1);

  return mergeGeometries([
    { geometry: stripe },
    { geometry: pennant, matrix: new THREE.Matrix4().compose(base, quat, new THREE.Vector3(1, 1, 1)) },
    {
      geometry: flatShade(toggle, 0.85),
      matrix: new THREE.Matrix4().makeTranslation(
        out.x * beltRadius * 1.04, waistY + waistRadius * 0.02, out.z * beltRadius * 1.04)
    }
  ]);
}
