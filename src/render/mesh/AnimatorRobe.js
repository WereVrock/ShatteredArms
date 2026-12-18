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

// Two team-colour lines down the back of the cape. The robe is a 14-sided
// lathe, so each line is a flat ribbon lying INSIDE one facet (never across a
// corner) and lifted a hair off it along the facet's own direction: a curved
// stripe on a faceted robe cut through it in pieces.
const ROBE_SEGMENTS = 14;
const LINE_LIFT = 0.025;
const LINE_HALF_WIDTH = 0.07;     // rad, half the line's width
const LINE_FROM = 0.3;
const LINE_TO = 0.72;             // the mantle starts at 0.74

function robeRadiusAt(y) {
  for (let i = 0; i < ROBE_PROFILE.length - 1; i++) {
    const a = ROBE_PROFILE[i], b = ROBE_PROFILE[i + 1];
    if (y >= a.y && y <= b.y) return a.x + (b.x - a.x) * ((y - a.y) / (b.y - a.y));
  }
  return ROBE_PROFILE[ROBE_PROFILE.length - 1].x;
}

// A ribbon in facet `facet` (0..13), centred `centre` (0..1) across it.
function facetLineGeometry(facet, centre) {
  const step = (Math.PI * 2) / ROBE_SEGMENTS;
  const a0 = facet * step;
  const a1 = a0 + step;
  const mid = (a0 + a1) / 2;
  const half = LINE_HALF_WIDTH / step;               // fraction of the facet
  const ys = [LINE_FROM, ...ROBE_PROFILE.map((p) => p.y).filter((y) => y > LINE_FROM && y < LINE_TO), LINE_TO];
  const pos = [];
  const idx = [];
  const lift = [Math.sin(mid) * LINE_LIFT, Math.cos(mid) * LINE_LIFT];
  for (const y of ys) {
    const r = robeRadiusAt(y);
    for (const t of [centre - half, centre + half]) {
      // Point on the facet's chord (lathe: x = r sin(phi), z = r cos(phi)).
      const x = r * ((1 - t) * Math.sin(a0) + t * Math.sin(a1)) + lift[0];
      const z = r * ((1 - t) * Math.cos(a0) + t * Math.cos(a1)) + lift[1];
      pos.push(x, y, z);
    }
  }
  for (let i = 0; i < ys.length - 1; i++) {
    const k = i * 2;
    idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function addTeamStripes(body, teamColor) {
  const mat = cachedMaterial(`animator.stripe.${teamColor}`, () => new THREE.MeshLambertMaterial({
    color: teamColor, side: THREE.DoubleSide
  }));
  // The back is phi = PI, the corner between facets 6 and 7: one line in each.
  for (const [key, facet] of [['animator.backLineL', 6], ['animator.backLineR', 7]]) {
    body.add(new THREE.Mesh(cachedGeometry(key, () => facetLineGeometry(facet, 0.5)), mat));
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
