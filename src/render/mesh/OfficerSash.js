// ===== src/render/mesh/OfficerSash.js =====
// The lieutenant's ivory sash: a cloth band that wraps the chest from the right
// shoulder to the left hip and back round, creased along its length, knotted at
// the hip with two loose tails. Part of the merged officer kit
// (OfficerInsignia.js); everything is built in the kit's chest frame.
import * as THREE from 'three';
import { smoothRadius } from './TrunkSculpt.js';

const IVORY = 0xe8e0c8;
const IVORY_SHADE = 0xc9bd9a;
const TRIM = 0x9a8248;

// Cross-section of the band, top edge to bottom: [position across, lift off the
// chest]. Neighbouring stripes share an edge, so no slit shows from above.
const SECTION = [
  [0.00, 0.009], [0.12, 0.017], [0.32, 0.022], [0.50, 0.014],
  [0.68, 0.022], [0.88, 0.017], [1.00, 0.009]
];
// One colour per stripe between them; the shaded one is the crease.
const STRIPE_COLOURS = [TRIM, IVORY, IVORY_SHADE, IVORY, IVORY, TRIM];

// Radius of a [radius, y] lathe profile at height y (clamped at both ends).
export function profileRadius(profile, y) {
  if (y <= profile[0][1]) return profile[0][0];
  for (let i = 1; i < profile.length; i++) {
    const [r1, y1] = profile[i];
    if (y > y1) continue;
    const [r0, y0] = profile[i - 1];
    return r0 + (r1 - r0) * (y - y0) / (y1 - y0);
  }
  return profile[profile.length - 1][0];
}

// A strip of quads: point(i / cols, j / rows) -> [x, y, z].
function sheet(cols, rows, point) {
  const pos = [];
  const idx = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) pos.push(...point(i / cols, j / rows));
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// add(geometry, colour, placement, onChest), f = the officer body fit.
export function addSash(add, f) {
  const low = f.chest[0][1] + 0.05 * f.k;
  const high = f.chest[f.chest.length - 1][1];
  const width = 0.085 * f.k + 0.008;
  // Over a surcoat (f.coatR) the band rides on the coat, not the armour under it.
  const chestR = (y) => Math.max(profileRadius(f.chest, y), f.coatR ? f.coatR(y) : 0);
  // theta 0 = front, +PI/2 = left side (+X). Linear in sin, so the band reads
  // as one straight diagonal from the front and from behind.
  const centreY = (theta) => (low + high) / 2 - (high - low) / 2 * Math.sin(theta);
  const at = (theta, y, lift) => {
    const r = chestR(y) + lift;
    return [r * Math.sin(theta), y, r * Math.cos(theta)];
  };
  const put = (geo, hex) => add(geo, hex, [0, 0, 0, 0, 0, 0], true);

  STRIPE_COLOURS.forEach((hex, i) => {
    const [from, liftFrom] = SECTION[i];
    const [to, liftTo] = SECTION[i + 1];
    put(sheet(32, 1, (u, v) => {
      const theta = u * Math.PI * 2;
      return at(theta, centreY(theta) + width * (0.5 - (from + (to - from) * v)),
        liftFrom + (liftTo - liftFrom) * v);
    }), hex);
  });

  // Knot on the left hip, toward the front.
  const knotTheta = 1.0;
  const knotY = centreY(knotTheta);
  const knot = new THREE.SphereGeometry(width * 0.46, 8, 6);
  knot.scale(1, 0.85, 0.7);
  const [kx, ky, kz] = at(knotTheta, knotY, 0.026);
  add(knot, IVORY_SHADE, [kx, ky, kz, 0, knotTheta, 0], true);

  // Two tails of unequal length, flaring and swinging apart, trimmed ends.
  for (const [swing, length, hex] of [[-0.22, 0.19, IVORY], [0.16, 0.14, IVORY_SHADE]]) {
    const L = length * f.k;
    const tail = (v0, v1, colour) => put(sheet(4, 3, (u, v) => {
      const t = v0 + (v1 - v0) * v;
      const half = (0.18 + 0.20 * t) * width / f.chest[0][0];
      const theta = knotTheta + swing * t + (u - 0.5) * 2 * half;
      const y = knotY - t * L - (t > 0.99 ? Math.abs(u - 0.5) * -0.05 * f.k : 0);
      const fold = Math.sin(u * Math.PI * 2) * 0.006 * t;
      const r = chestR(y) + 0.024 + 0.02 * t + fold;
      return [r * Math.sin(theta), y, r * Math.cos(theta)];
    }), colour);
    tail(0, 0.82, hex);
    tail(0.82, 1, TRIM);
  }
}

// ---------------------------------------------------------------------------
// Orc lieutenant's sash
// ---------------------------------------------------------------------------

// Same wrapped, knotted shape as the human sash, but a broad cracked-hide band
// with bone tooth studs and a bone clasp instead of ivory cloth.
//
// The band is laid flat ON the body surface: its centre line follows a
// diagonal path over the trunk (radius from the fit's chest profile plus the
// sculpted muscle swell), each cross-section is laid out along the surface
// NORMAL and its width runs along the surface, perpendicular to the band's
// direction. A vertical ribbon (the human sash's construction) cuts into the
// shoulder dome on the orc builds; a normal-laid band cannot.
const HIDE = 0x3f2f1e;
const HIDE_LIGHT = 0x584230;
const HIDE_DARK = 0x2c2014;
const BONE = 0xe6dcc0;
const BONE_SHADE = 0xc7b78f;

export function addOrcSash(add, f) {
  const low = f.sashBodyFit ? 0.53 : f.chest[0][1] + 0.06 * f.k;
  const high = (f.sashTop || f.chest[f.chest.length - 1][1]) - 0.02;
  const width = f.sashBodyFit ? 0.105 : 0.12 * f.k + 0.012;
  const muscle = f.sashMuscle || null;
  // Opposite diagonal to the team baldric, or the two bands would lie on top
  // of each other.
  const centreY = (theta) => (low + high) / 2 + (high - low) / 2 * Math.sin(theta);

  // Body surface in the kit's chest space (added with onChest=true, so the
  // kit's tilt matrix supplies the Z depth squash - no depth here).
  const surface = (theta, y) => {
    const swell = muscle ? Math.max(0, muscle(y, theta)) : 0;
    const r = (f.sashBodyFit ? smoothRadius(f.chest, y) : profileRadius(f.chest, y)) + swell;
    return [r * Math.sin(theta), y, r * Math.cos(theta) * (f.sashBodyFit ? 0.78 : 1)];
  };
  const H = 1e-3;
  const normalAt = (theta, y) => {
    const a = surface(theta + H, y);
    const b = surface(theta - H, y);
    const c = surface(theta, y + H);
    const d = surface(theta, y - H);
    const tx = a[0] - b[0], ty = a[1] - b[1], tz = a[2] - b[2];
    const ux = c[0] - d[0], uy = c[1] - d[1], uz = c[2] - d[2];
    let nx = ty * uz - tz * uy;
    let ny = tz * ux - tx * uz;
    let nz = tx * uy - ty * ux;
    const len = Math.hypot(nx, ny, nz) || 1;
    return [nx / len, ny / len, nz / len];
  };
  const pathPoint = (theta) => surface(theta, centreY(theta));
  const pathNormal = (theta) => normalAt(theta, centreY(theta));
  const pathTangent = (theta) => {
    const a = pathPoint(theta + H);
    const b = pathPoint(theta - H);
    const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    return [dx / len, dy / len, dz / len];
  };
  // Across the band, on the surface: normal x tangent.
  const pathWidth = (theta) => {
    const n = pathNormal(theta);
    const t = pathTangent(theta);
    let wx = n[1] * t[2] - n[2] * t[1];
    let wy = n[2] * t[0] - n[0] * t[2];
    let wz = n[0] * t[1] - n[1] * t[0];
    const len = Math.hypot(wx, wy, wz) || 1;
    return [wx / len, wy / len, wz / len];
  };
  // One point of the band: `u` across its width, `lift` along the normal.
  const bandPoint = (theta, u, lift) => {
    const p = pathPoint(theta);
    const n = pathNormal(theta);
    const w = pathWidth(theta);
    const s = (u - 0.5) * width;
    if (f.sashBodyFit) {
      const x = p[0] + w[0] * s, y = p[1] + w[1] * s, z = p[2] + w[2] * s;
      const angle = Math.atan2(x, z / 0.78);
      const q = surface(angle, y), normal = normalAt(angle, y);
      return q.map((v, i) => v + normal[i] * lift);
    }
    return [p[0] + n[0] * lift + w[0] * s,
      p[1] + n[1] * lift + w[1] * s,
      p[2] + n[2] * lift + w[2] * s];
  };
  const put = (geo, hex) => add(geo, hex, [0, 0, 0, 0, 0, 0], !f.sashBodyFit);
  const detail = (geo, hex) => f.sashBodyFit ? put(geo, hex) : add(geo, hex);

  // Five hide strips across the width, alternating shade; the centre is
  // lighter, so the band reads as one strip of hide with a crease down it.
  const SEGMENTS = f.sashBodyFit ? 144 : 44;
  const LIFT = f.sashBodyFit ? 0.045 : 0.024;
  const COLOURS = [HIDE_DARK, HIDE, HIDE_LIGHT, HIDE, HIDE_DARK];
  for (let i = 0; i < 5; i++) {
    const u0 = i / 5;
    const u1 = (i + 1) / 5;
    put(sheet(SEGMENTS, f.sashBodyFit ? 3 : 1, (u, v) => bandPoint(u * Math.PI * 2, u0 + (u1 - u0) * v, LIFT)),
      COLOURS[i]);
  }

  // Bone teeth as studs on the front of the band only.
  const teeth = 5;
  for (let i = 0; i < teeth; i++) {
    const theta = -0.65 + (i / (teeth - 1)) * 1.3;
    const p = bandPoint(theta, 0.5, LIFT + 0.014);
    const n = pathNormal(theta);
    const g = new THREE.ConeGeometry(0.014, 0.05, 5);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0), new THREE.Vector3(...n)));
    g.translate(...p);
    detail(g, i % 2 ? BONE : BONE_SHADE);
  }

  // Bone clasp at the hip the band climbs from (-X side), wrapped in a hide
  // ring, with two ragged hide ends hanging down the hip.
  const knotTheta = -1.05;
  const knotPos = bandPoint(knotTheta, 0.5, LIFT + 0.012);
  const knotNormal = pathNormal(knotTheta);
  const knotQ = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 0, 1), new THREE.Vector3(...knotNormal));
  const clasp = new THREE.SphereGeometry(width * 0.34, 8, 6);
  clasp.scale(1.25, 0.9, 0.8);
  clasp.applyQuaternion(knotQ);
  clasp.translate(knotPos[0], knotPos[1], knotPos[2]);
  detail(clasp, BONE_SHADE);
  const ring = new THREE.TorusGeometry(width * 0.3, 0.012, 5, 12);
  ring.applyQuaternion(knotQ);
  ring.translate(knotPos[0], knotPos[1], knotPos[2]);
  detail(ring, HIDE_DARK);
  for (const [swing, length, hex] of [[-0.2, 0.2, HIDE], [0.17, 0.15, HIDE_LIGHT]]) {
    const L = length * f.k;
    const tailBase = centreY(knotTheta);
    put(sheet(4, 3, (u, v) => {
      const tailWidth = (0.14 + 0.18 * v) * width;
      const theta = knotTheta + swing * v + (u - 0.5) * 2 * tailWidth
        / Math.max(0.08, profileRadius(f.chest, tailBase - v * L));
      const y = tailBase - v * L;
      // Torn tip: the outer columns hang shorter than the middle.
      const tear = v > 0.97 ? Math.abs(u - 0.5) * 0.07 * f.k : 0;
      const swell = muscle ? Math.max(0, muscle(y, theta)) : 0;
      const r = (f.sashBodyFit ? smoothRadius(f.chest, y) : profileRadius(f.chest, y)) + swell + 0.032 + 0.02 * v;
      return [r * Math.sin(theta), y + tear, r * Math.cos(theta) * (f.sashBodyFit ? 0.78 : 1)];
    }), hex);
  }
}
