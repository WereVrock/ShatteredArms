// ===== AnimatorRobe.js =====
// The Animator (necromancer of the Animated race) is a living man: the plain
// human body (bare head, black torso) plus a cloth cowl, a long black robe
// over the legs' top and a short mantle over the shoulders. Added after the body's first
// mesh (the torso), so the instancer's flicker audit still sees the origin.
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';

export const ANIMATOR_BLACK = 0x14131a;

// Lathe profile (radius, height): hem at the knee, narrowing to the neck.
const ROBE_PROFILE = [
  [0.31, 0.24], [0.285, 0.45], [0.25, 0.64], [0.215, 0.8], [0.18, 0.9]
].map(([r, y]) => new THREE.Vector2(r, y));

const MANTLE_PROFILE = [
  [0.27, 0.74], [0.26, 0.82], [0.215, 0.89], [0.18, 0.91]
].map(([r, y]) => new THREE.Vector2(r, y));

function blackMat(key) {
  return cachedMaterial(key, () => new THREE.MeshLambertMaterial({
    color: ANIMATOR_BLACK, side: THREE.DoubleSide
  }));
}

// Team-colour trim: a hem band, a band round the mantle edge and two narrow
// vertical stripes down the front of the robe. Slightly outside the cloth.
const STRIPE_GROW = 1.012;
function stripeProfile(from, to) {
  // Points of ROBE_PROFILE between heights `from` and `to`, interpolated at the ends.
  const at = (y) => {
    for (let i = 0; i < ROBE_PROFILE.length - 1; i++) {
      const a = ROBE_PROFILE[i], b = ROBE_PROFILE[i + 1];
      if (y >= a.y && y <= b.y) return a.x + (b.x - a.x) * ((y - a.y) / (b.y - a.y));
    }
    return ROBE_PROFILE[ROBE_PROFILE.length - 1].x;
  };
  const ys = [from, ...ROBE_PROFILE.map((p) => p.y).filter((y) => y > from && y < to), to];
  return ys.map((y) => new THREE.Vector2(at(y) * STRIPE_GROW, y));
}

function addTeamStripes(body, teamColor) {
  const mat = cachedMaterial(`animator.stripe.${teamColor}`, () => new THREE.MeshLambertMaterial({
    color: teamColor, side: THREE.DoubleSide
  }));
  const bands = [
    ['animator.stripeHem', stripeProfile(0.25, 0.33), 0, Math.PI * 2],
    ['animator.stripeNeck', stripeProfile(0.8, 0.86), 0, Math.PI * 2]
  ];
  for (const side of [-1, 1]) {
    // Front is +Z (phi 0); the stripe sits either side of the centre line.
    bands.push([`animator.stripeV${side}`, stripeProfile(0.33, 0.8), side * 0.16 - 0.045, 0.09]);
    // The same two down the back (phi PI).
    bands.push([`animator.stripeB${side}`, stripeProfile(0.33, 0.8), Math.PI + side * 0.16 - 0.045, 0.09]);
  }
  for (const [key, profile, start, len] of bands) {
    body.add(new THREE.Mesh(
      cachedGeometry(key, () => new THREE.LatheGeometry(profile, 14, start, len)), mat));
  }
}

// Cloth cowl over the head: a sphere a little wider than the head with the
// face (+Z) left open. Head centre y = 1.02 (BLOB_HEAD_Y).
const COWL_Y = 1.03;

// body: a group from createBlobBody (black torso colour, bare head; the cowl
// below is the headgear, not a helmet). The cowl is a deep hood: a shell that
// reaches down the back of the neck, a rolled rim round the face and a peak
// that falls backward.
export function addAnimatorRobe(body, teamColor = null) {
  const mat = blackMat('animator.cowlMat');
  const cowl = new THREE.Group();
  cowl.position.y = COWL_Y;
  cowl.userData.goreHead = true;

  // A closed shell set back from the head: the face pokes out of its front
  // (head r 0.16 at the origin, shell r 0.205 centred 0.06 behind), so the
  // opening is where the two spheres cross and there is never a gap.
  const shell = new THREE.Mesh(
    cachedGeometry('animator.cowlGeo.v4', () => new THREE.SphereGeometry(
      0.2, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.86)),
    mat);
  shell.position.set(0, -0.01, -0.075);
  shell.scale.set(1, 1.05, 1);
  shell.userData.goreHead = true;
  cowl.add(shell);

  // Rolled edge laid on the circle where head and shell cross.
  const rim = new THREE.Mesh(
    cachedGeometry('animator.cowlRim.v3', () => new THREE.TorusGeometry(0.149, 0.02, 6, 20)), mat);
  rim.position.set(0, -0.01, 0.059);
  rim.userData.goreHead = true;
  cowl.add(rim);

  // Peak drooping behind the head.
  const peak = new THREE.Mesh(
    cachedGeometry('animator.cowlPeak', () => new THREE.ConeGeometry(0.1, 0.24, 8)), mat);
  peak.position.set(0, 0.2, -0.1);
  peak.rotation.x = -1.0;
  peak.userData.goreHead = true;
  cowl.add(peak);
  body.add(cowl);
  const robe = new THREE.Mesh(
    cachedGeometry('animator.robeGeo', () => new THREE.LatheGeometry(ROBE_PROFILE, 14)),
    blackMat('animator.robeMat'));
  body.add(robe);
  const mantle = new THREE.Mesh(
    cachedGeometry('animator.mantleGeo', () => new THREE.LatheGeometry(MANTLE_PROFILE, 14)),
    blackMat('animator.mantleMat'));
  body.add(mantle);
  if (teamColor !== null && teamColor !== undefined) addTeamStripes(body, teamColor);
  return body;
}
