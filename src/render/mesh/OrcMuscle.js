// ===== src/render/mesh/OrcMuscle.js =====
// Muscle relief for the orc trunks: the radial offset (body units) added to
// the trunk profile at (height, angle) by TrunkSculpt.createTrunkGeometry.
// theta: 0 at the face, +PI/2 on +X.
//
// Kept in its own module because two callers need the same surface:
//   OrcBodyBuilder.js  - displaces the trunk skin with it;
//   OfficerSash.js     - fits the officer sash onto that surface (via the
//                        FITS.sashMuscle hook in OfficerInsignia), so the band
//                        lies on the sculpted shoulder/chest instead of
//                        sinking into it where the muscle bulges.
const gauss = (x, c, s) => Math.exp(-(((x - c) / s) ** 2));

function angGap(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Rank orc: a shallow chest shelf and one centred belly mass.
export function orcMuscle(y, theta) {
  if (y < 0.52 || y > 0.94) return 0;
  const lobe = gauss(angGap(theta, 0.46), 0, 0.34) + gauss(angGap(theta, -0.46), 0, 0.34);
  const groove = gauss(angGap(theta, 0), 0, 0.12);
  let r = 0.03 * gauss(y, 0.785, 0.06) * lobe * (1 - 0.4 * groove);
  // Crease under the pecs.
  r -= 0.009 * gauss(y, 0.72, 0.018) * Math.max(0, Math.cos(theta)) ** 2;
  // Single centred belly mass, not a second left/right pair.
  r += 0.016 * gauss(y, 0.69, 0.04) * gauss(angGap(theta, 0), 0, 0.55);
  return r;
}

// Brute: a huge pectoral shelf with a hard crease under it, three rows of
// abdominal muscle in two columns, plus the deltoid caps, trap slopes and the
// back hump, so shoulders and chest are one skin.
export function bruteMuscle(y, theta) {
  if (y < 0.47) return 0;
  const front = Math.max(0, Math.cos(theta));
  const lobe = gauss(angGap(theta, 0.5), 0, 0.36) + gauss(angGap(theta, -0.5), 0, 0.36);
  const groove = gauss(angGap(theta, 0), 0, 0.13);
  let r = 0.06 * gauss(y, 0.8, 0.065) * lobe * (1 - 0.45 * groove);
  // Lower-pec fold.
  r -= 0.018 * gauss(y, 0.712, 0.022) * front * front;
  for (const [cy, amp, width] of [[0.665, 0.024, 0.26], [0.588, 0.021, 0.24], [0.512, 0.017, 0.22]]) {
    const cols = gauss(angGap(theta, 0.32), 0, width) + gauss(angGap(theta, -0.32), 0, width);
    r += amp * gauss(y, cy, 0.03) * cols * (1 - 0.4 * groove);
  }
  // Deltoid caps: a round mass on each side, the widest point of the brute.
  const side = gauss(angGap(theta, Math.PI / 2), 0, 0.5) + gauss(angGap(theta, -Math.PI / 2), 0, 0.5);
  r += 0.14 * gauss(y, 0.8, 0.078) * side;
  // Traps: fill the slope from the neck out to the shoulders.
  r += 0.05 * gauss(y, 0.93, 0.055)
    * (gauss(angGap(theta, 1.15), 0, 0.45) + gauss(angGap(theta, -1.15), 0, 0.45));
  // Hunch: the high, rounded back behind the neck.
  r += 0.12 * gauss(y, 0.955, 0.06) * gauss(angGap(theta, Math.PI), 0, 0.8);
  return r;
}
