// ===== src/render/mesh/OrcHelm.js =====
// Orc headgear. Heavy, crude iron rather than bright knight steel: a riveted
// cap that sits on the crown and leaves the brow, eyes, nose and tusks bare,
// so a helmeted orc still reads as an orc face. Three soldier silhouettes
// (plain cap, nasal guard, spiked cap) keep the rank and file varied; orc
// officers wear the same cap with a rank crest on it.
//
// The human HelmetFactory silhouettes are deliberately not reused: they are
// fitted to the smooth human skull and read as fancy knight kit on an orc.
//
// Body-local space. ORC_HELM_HEADS carries the head cage of both orc builds
// (skull centre, radii, rim height, padding). A soldier helmet is one merged
// vertex-coloured mesh; the officer version returns [geometry, colour] parts
// for the officer kit's single merged mesh (OfficerInsignia.buildKit).
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeColoredGeometries, paint, partMatrix } from './MeshMerge.js';
import { limb } from './RaceBodyParts.js';

const IRON = 0x6f6f78;
const IRON_DARK = 0x4c4c55;
const IRON_BRIGHT = 0x9c9ca6;
// STEEL / STEEL_DARK / GOLD / SILVER for the officer version carry the same
// values as OfficerInsignia's palette.
const OFFICER_STEEL = 0xa4a6b2;
const OFFICER_STEEL_DARK = 0x7c7e8a;
const OFFICER_GOLD = 0xd8b030;
const OFFICER_SILVER = 0xdfe3e8;

// Skull centre / radii and where the helmet's lower edge sits. rimY is just
// above the eyes, so the brow and everything below it stays bare: the face
// (and the tusks) still read under the cap.
export const ORC_HELM_HEADS = {
  orc: { y: 1.02, z: 0, rx: 0.148, ry: 0.142, rz: 0.16, rimY: 1.08, lift: 0.028 },
  orcBrute: { y: 1.0, z: 0.135, rx: 0.148, ry: 0.142, rz: 0.16, rimY: 1.06, lift: 0.028 }
};

// Radius of the cap's cut edge, and the polar angle it was cut at.
function rimRadii(head, lift = head.lift) {
  const cr = (head.rimY - head.y) / (head.ry + lift);
  const s = Math.sqrt(Math.max(0.02, 1 - cr * cr));
  return {
    rx: (head.rx + lift) * s,
    rz: (head.rz + lift) * s,
    phi: Math.acos(Math.max(-0.95, Math.min(0.95, cr)))
  };
}

// Skull dome, cut off at rimY.
function domeGeo(head, lift = head.lift, extra = 0) {
  const { phi } = rimRadii(head, lift);
  const g = new THREE.SphereGeometry(1, 16, 9, 0, Math.PI * 2, 0, phi);
  g.scale(head.rx + lift + extra, head.ry + lift + extra, head.rz + lift + extra);
  g.translate(0, head.y, head.z);
  return g;
}

// Rim band. thetaStart 0 is the +Z (face) side, so a partial band is a brow
// guard across the front.
function rimGeo(head, lift, height, thick, thetaStart = 0, thetaLength = Math.PI * 2) {
  const { rx, rz } = rimRadii(head, lift);
  const g = new THREE.CylinderGeometry(1, 1, height, 16, 1, true, thetaStart, thetaLength);
  g.scale(rx + thick, 1, rz + thick);
  g.translate(0, head.rimY + 0.002, head.z);
  return g;
}

function rivets(head, hex) {
  const { rx, rz } = rimRadii(head);
  const out = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    out.push({
      geometry: paint(new THREE.SphereGeometry(0.013, 6, 5), hex),
      matrix: partMatrix(rx * Math.sin(a), head.rimY + 0.001, head.z + rz * Math.cos(a))
    });
  }
  return out;
}

function topKnob(head, hex, r = 0.034) {
  return {
    geometry: paint(new THREE.CylinderGeometry(r, r * 1.35, 0.045, 8), hex),
    matrix: partMatrix(0, head.y + (head.ry + head.lift) - 0.008, head.z)
  };
}

// One side-swept horn as a tapered, bent cone (two segments), body space.
function horn(head, side, up, out, low = 0.034) {
  const base = [side * (head.rx + head.lift) * 0.7, head.rimY + 0.015, head.z - 0.01];
  const mid = [base[0] + side * out * 0.55, base[1] + up * 0.6, base[2] - 0.02];
  const tip = [base[0] + side * out, base[1] + up, base[2] - 0.06];
  const a = limb(base, mid, low, low * 0.72, 7);
  const b = limb(mid, tip, low * 0.72, 0.006, 6);
  return [a, b];
}

function soldierHelmParts(style, simple) {
  const head = ORC_HELM_HEADS.orc;
  const entries = [
    { geometry: paint(domeGeo(head), IRON), matrix: new THREE.Matrix4() },
    { geometry: paint(rimGeo(head, head.lift, simple ? 0.036 : 0.03, 0.007), IRON_DARK), matrix: new THREE.Matrix4() }
  ];
  if (simple) return entries;
  entries.push(...rivets(head, IRON_BRIGHT));
  entries.push(topKnob(head, IRON_DARK));
  const { rz } = rimRadii(head);
  if (style === 1) {
    // Nasal guard: a brow band with a short strip down the nose bridge.
    entries.push({ geometry: paint(rimGeo(head, head.lift + 0.005, 0.055, 0.009, -0.8, 1.6), IRON), matrix: new THREE.Matrix4() });
    entries.push({
      geometry: paint(new THREE.BoxGeometry(0.042, 0.09, 0.024), IRON_BRIGHT),
      matrix: partMatrix(0, head.rimY - 0.058, head.z + rz * 0.95, -0.1)
    });
  } else if (style === 2) {
    // Spiked cap: a short iron spike on top and two stub horns.
    entries.push({
      geometry: paint(new THREE.ConeGeometry(0.034, 0.1, 6), IRON_BRIGHT),
      matrix: partMatrix(0, head.y + (head.ry + head.lift) + 0.045, head.z)
    });
    for (const side of [-1, 1]) {
      for (const seg of horn(head, side, 0.11, 0.1, 0.028)) {
        entries.push({ geometry: paint(seg.geometry, IRON), matrix: seg.matrix });
      }
    }
  }
  return entries;
}

// Soldier helmet: one merged, vertex-coloured mesh in body space.
export function createOrcHelm(style, simple = false) {
  const geo = cachedGeometry(`orc.helm.s${style}${simple ? '.low' : ''}`,
    () => mergeColoredGeometries(soldierHelmParts(style, simple)));
  const mat = cachedMaterial('orc.helm.mat', () =>
    new THREE.MeshLambertMaterial({ vertexColors: true }));
  return new THREE.Mesh(geo, mat);
}

// Orc officer kit: the same cap with rank marks, as [geometry, colour] parts in
// body space for OfficerInsignia's merged, vertex-coloured kit mesh.
//   captain    — gold trim, two big swept horns and a gold iron crest fin.
//   lieutenant — silver trim and a low silver ridge along the crown.
export function orcOfficerHelmParts(kind, captain) {
  const head = ORC_HELM_HEADS[kind];
  const lift = head.lift + 0.006;
  const parts = [{ geometry: domeGeo(head, lift), hex: OFFICER_STEEL }];
  const band = captain ? OFFICER_GOLD : OFFICER_SILVER;
  parts.push({ geometry: rimGeo(head, lift, 0.036, 0.008), hex: band });
  const { rx, rz } = rimRadii(head, lift);
  // Cheek plates, clear of the tusks.
  for (const side of [-1, 1]) {
    const g = new THREE.BoxGeometry(0.03, 0.11, 0.1);
    g.rotateZ(-side * 0.1);
    g.translate(side * (rx + 0.018), head.rimY - 0.07, head.z + 0.01);
    parts.push({ geometry: g, hex: OFFICER_STEEL_DARK });
  }
  // Rivets on the rim.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const g = new THREE.SphereGeometry(0.014, 6, 5);
    g.translate(rx * Math.sin(a), head.rimY + 0.002, head.z + rz * Math.cos(a));
    parts.push({ geometry: g, hex: band });
  }
  const topY = head.y + (head.ry + lift);
  if (captain) {
    for (const side of [-1, 1]) {
      for (const seg of horn(head, side, 0.2, 0.14, 0.038)) {
        const g = seg.geometry.clone().applyMatrix4(seg.matrix);
        parts.push({ geometry: g, hex: OFFICER_STEEL_DARK });
      }
    }
    // Gold crest fin along the crown, front to back.
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const a = -0.8 + t * 1.6;
      const footY = head.y + (head.ry + lift) * Math.cos(a);
      const footZ = head.z - (head.rz + lift) * Math.sin(a);
      const h = 0.05 + 0.05 * Math.sin(Math.PI * (0.1 + 0.8 * t));
      const g = new THREE.BoxGeometry(0.026, h, 0.06);
      g.translate(0, footY + h / 2 - 0.01, footZ);
      parts.push({ geometry: g, hex: i % 2 ? OFFICER_GOLD : OFFICER_SILVER });
    }
    const knob = topKnob(head, OFFICER_GOLD, 0.03);
    parts.push({ geometry: knob.geometry.clone().applyMatrix4(knob.matrix), hex: OFFICER_GOLD });
  } else {
    // Low silver ridge along the crown.
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      const a = -0.7 + t * 1.4;
      const footY = head.y + (head.ry + lift) * Math.cos(a);
      const footZ = head.z - (head.rz + lift) * Math.sin(a);
      const g = new THREE.BoxGeometry(0.03, 0.035, 0.07);
      g.translate(0, footY + 0.004, footZ);
      parts.push({ geometry: g, hex: OFFICER_SILVER });
    }
  }
  return parts;
}
