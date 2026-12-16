// ===== src/render/mesh/TrunkSculpt.js =====
// A body of revolution with muscle relief sculpted into the surface. The trunk
// radius at every (height, angle) is the bare profile plus pectoral and
// abdominal swells, so the chest and belly are one continuous skin with soft
// contours instead of ellipsoids glued onto a lathe. Added-on masses carry a
// hard rim where they meet the body (they only look like muscle from far away);
// a displaced surface has no rim at all.
//
// Used by the orc bodies (OrcBodyBuilder.js): the rank orc's shallow chest and
// the brute's top-heavy muscle shelf. The profile is smoothly interpolated
// (Catmull-Rom), so the trunk has no faceting rings at its control heights.
import * as THREE from 'three';

// Radius of a [radius, y] profile at height y, Catmull-Rom interpolated and
// clamped past both ends.
export function smoothRadius(profile, y) {
  const n = profile.length;
  if (y <= profile[0][1]) return profile[0][0];
  if (y >= profile[n - 1][1]) return profile[n - 1][0];
  let i = 0;
  while (i < n - 2 && y > profile[i + 1][1]) i++;
  const y1 = profile[i][1];
  const y2 = profile[i + 1][1];
  const t = (y - y1) / (y2 - y1);
  const p0 = profile[Math.max(0, i - 1)][0];
  const p1 = profile[i][0];
  const p2 = profile[i + 1][0];
  const p3 = profile[Math.min(n - 1, i + 2)][0];
  return 0.5 * ((2 * p1) + (-p0 + p2) * t
    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
    + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
}

// profile: [radius, y] control points from the waist up. depth: front-to-back
// squash (z scale). capY: the ring closes there. muscle(y, theta): radial
// offset in body units, theta 0 at the face, +PI/2 on +X.
export function createTrunkGeometry(profile, depth, capY, muscle) {
  const AROUND = 36;
  const RINGS = 40;
  const y0 = profile[0][1];
  const yTop = profile[profile.length - 1][1];
  const H = 1e-3;

  const radiusAt = (y, theta) => {
    if (y > yTop) {
      // Taper the last ring in to the cap, the way a lathe closes.
      const t = (y - yTop) / (capY - yTop);
      return smoothRadius(profile, yTop) * Math.max(0, 1 - t);
    }
    return smoothRadius(profile, y) + (muscle ? muscle(y, theta) : 0);
  };
  const point = (y, theta) => {
    const r = radiusAt(y, theta);
    return [r * Math.sin(theta), y, r * Math.cos(theta) * depth];
  };

  const positions = [];
  const normals = [];
  const indices = [];
  for (let i = 0; i <= RINGS; i++) {
    const y = y0 + (capY - y0) * (i / RINGS);
    for (let j = 0; j < AROUND; j++) {
      const theta = (j / AROUND) * Math.PI * 2;
      const p = point(y, theta);
      positions.push(p[0], p[1], p[2]);
      // Surface normal from the two tangents (finite differences; theta trades
      // places with theta+2PI, so the seam never splits the normal).
      const thetaA = theta + H;
      const thetaB = theta - H;
      const pa = point(y, thetaA);
      const pb = point(y, thetaB);
      const ya = point(Math.min(capY, y + H), theta);
      const yb = point(Math.max(y0, y - H), theta);
      const tx = pa[0] - pb[0], ty = pa[1] - pb[1], tz = pa[2] - pb[2];
      const ux = ya[0] - yb[0], uy = ya[1] - yb[1], uz = ya[2] - yb[2];
      let nx = ty * uz - tz * uy;
      let ny = tz * ux - tx * uz;
      let nz = tx * uy - ty * ux;
      const len = Math.hypot(nx, ny, nz);
      if (len > 1e-9) {
        nx /= len; ny /= len; nz /= len;
      } else {
        nx = 0; ny = 1; nz = 0;
      }
      normals.push(nx, ny, nz);
    }
  }
  for (let i = 0; i < RINGS; i++) {
    for (let j = 0; j < AROUND; j++) {
      const a = i * AROUND + j;
      const b = i * AROUND + ((j + 1) % AROUND);
      const c = (i + 1) * AROUND + j;
      const d = (i + 1) * AROUND + ((j + 1) % AROUND);
      indices.push(a, b, c, b, d, c);
    }
  }
  // Bottom disc: hidden inside the pelvis, but keeps the mesh closed.
  const base = positions.length / 3;
  positions.push(0, y0, 0);
  normals.push(0, -1, 0);
  for (let j = 0; j < AROUND; j++) {
    indices.push(base, (j + 1) % AROUND, j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setIndex(indices);
  return g;
}
