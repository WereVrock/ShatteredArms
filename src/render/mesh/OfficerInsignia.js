// ===== src/render/mesh/OfficerInsignia.js =====
// Officer kit (see config/OfficerConfig). It is real armour, not a badge: each
// officer gets his own helmet, breastplate, pauldrons and (captain) gorget and
// cloak over the unit's body.
//   Captain:    polished steel with gold trim, a big gold fan crest that trails
//               down the back of the neck, a purple cloak, a gold gorget.
//   Lieutenant: plain steel, a low silver ridge crest, an ivory sash.
// Goblins (common and elite) look exactly like a normal soldier of their unit
// except for: a skull-pole rank marker (OfficerSkullPole.js — strapped to the
// back if the unit carries a shield, held in the free hand otherwise), and,
// for a captain only, a metal body plate. Elites additionally wear a skull
// over the head as a helmet (GoblinSkullHelm.js), common goblins do not.
// No steel helmet, crest, gorget, cloak or sash either way. A shielded goblin
// officer's shield also carries a varied emblem (ShieldBuilder.js
// createGoblinShield) instead of a plain disc.
// Both fight with a sword whatever the unit carries (officerDefOf), so the
// weapon never hides the rank. Colours avoid the team reds and blues.
//
// Each kit is ONE merged mesh with vertex colours on one shared material, built
// once per (rank, body variant) and cached.
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeColoredGeometries, paint, partMatrix } from './MeshMerge.js';
import { addSash, addOrcSash } from './OfficerSash.js';
import { addSkullPole } from './OfficerSkullPole.js';
import { addPoleHarness } from './OfficerPoleHarness.js';
import { clothGeometry, clothMaterial, steps } from './ClothSheet.js';
import { orcOfficerHelmParts } from './OrcHelm.js';
import { orcMuscle, bruteMuscle } from './OrcMuscle.js';

const STEEL = 0xa4a6b2;
const STEEL_DARK = 0x7c7e8a;
const GOLD = 0xd8b030;
const SILVER = 0xdfe3e8;
const CLOAK = 0x5a2a6e;
const CREST_LIGHT = 0xf0cf50;

// Body-space fit per body variant. Chest points are [radius, y] BEFORE the
// chest tilt; tilt rotates the upper body about the waist like the body does.
const FITS = {
  human: {
    k: 1.0, headY: 1.02, headZ: 0.0, domeR: 0.205,
    chest: [[0.19, 0.47], [0.20, 0.58], [0.196, 0.72], [0.178, 0.84], [0.13, 0.89]],
    shoulderX: 0.20, shoulderY: 0.85, pauldronR: 0.09, collarY: 0.905, collarR: 0.125,
    tilt: 0, waistY: 0.46, backZ: -0.205, frontZ: 0.20
  },
  // Elite goblins already wear their own pauldrons and collar: the officer only
  // adds a pole and a cloak or sash on top (addon), so the two kits never fight
  // over the same space.
  elite: {
    addon: true, skullPole: true,
    k: 0.66, headY: 0.72, headZ: 0.125, domeR: 0.185,
    // Slimmer than the goblin plate: the sash lies on the elite's own shirt.
    chest: [[0.114, 0.40], [0.112, 0.46], [0.105, 0.52], [0.096, 0.59], [0.09, 0.62]],
    // The body a lieutenant's harness vest lies on: the elite's t-shirt
    // (GoblinEliteGear GOBLIN_TSHIRT_PROFILE), allowing for its bulk roll.
    torso: [[0.40, 0.113], [0.46, 0.110], [0.52, 0.102], [0.59, 0.091], [0.66, 0.084]],
    shoulderX: 0.145, shoulderY: 0.60, pauldronR: 0.06, collarY: 0.66, collarR: 0.09,
    tilt: 0.40, waistY: 0.40, backZ: -0.15, frontZ: 0.14
  },
  goblin: {
    skullPole: true,
    k: 0.66, headY: 0.72, headZ: 0.125, domeR: 0.185,
    chest: [[0.135, 0.40], [0.145, 0.50], [0.135, 0.60], [0.105, 0.66]],
    // Bare skin, so the harness vest lies much closer in than the plate above:
    // GoblinBodyBuilder's own GOBLIN_UPPER_PROFILE.
    torso: [[0.40, 0.100], [0.465, 0.092], [0.543, 0.080], [0.621, 0.063], [0.66, 0.050]],
    shoulderX: 0.145, shoulderY: 0.60, pauldronR: 0.06, collarY: 0.66, collarR: 0.09,
    tilt: 0.40, waistY: 0.40, backZ: -0.15, frontZ: 0.14
  },
  hobgoblin: {
    k: 0.92, headY: 1.008, headZ: 0.077, domeR: 0.21,
    chest: [[0.165, 0.57], [0.172, 0.65], [0.162, 0.76], [0.142, 0.866], [0.11, 0.91]],
    shoulderX: 0.155, shoulderY: 0.86, pauldronR: 0.092, collarY: 0.915, collarR: 0.105,
    tilt: 0.16, waistY: 0.56, backZ: -0.19, frontZ: 0.19
  }
};

// Elves, dwarves and orcs: the human fit stretched to their trunk and head
// (see RaceBodies.RACE_LOOKS). depth flattens the chest parts front to back.
function raceFit(torso, head, depth = 1) {
  const h = FITS.human;
  return {
    ...h,
    domeR: h.domeR * head,
    chest: h.chest.map(([r, y]) => [r * torso, y]),
    shoulderX: h.shoulderX * torso,
    collarR: h.collarR * torso,
    backZ: h.backZ * torso * depth,
    frontZ: h.frontZ * torso * depth,
    depth
  };
}
FITS.elf = raceFit(0.74, 0.9);
FITS.dwarf = raceFit(1.55, 1.16, 0.83);
// Orc officers stay half-naked like their men: an iron orc helm, cloak or
// hide sash, no plate.
FITS.orc = {
  ...raceFit(1, 1.06),
  chest: [[0.17, 0.47], [0.205, 0.60], [0.268, 0.74], [0.28, 0.83], [0.2, 0.92]],
  shoulderX: 0.31, shoulderY: 0.86, backZ: -0.23, frontZ: 0.21, depth: 0.82,
  bare: true, orc: true, helmHead: 'orc', sashMuscle: orcMuscle, sashTop: 0.86
};
// The Orc Brute officer: the same bare-chested orc kit, re-cut to the brute's
// wider, hunched body (OrcBodyBuilder.js ORC_LOOKS.orcBrute). The head sits
// lower and thrust forward, so the helm and crest ride with it.
FITS.orcBrute = {
  ...FITS.orc,
  k: 1.22, domeR: 0.168,
  headY: 1.0, headZ: 0.135,
  chest: [[0.185, 0.30], [0.192, 0.46], [0.235, 0.60], [0.30, 0.72], [0.35, 0.82], [0.315, 0.89], [0.235, 0.95], [0.175, 1.00]],
  shoulderX: 0.37, shoulderY: 0.845, pauldronR: 0.12,
  collarY: 0.90, collarR: 0.20,
  tilt: 0.10, waistY: 0.46, backZ: -0.26, frontZ: 0.24, depth: 0.80,
  bare: true, orc: true, helmHead: 'orcBrute', sashMuscle: bruteMuscle, sashTop: 0.88,
  sashBodyFit: true
};

// The dwarf officer's plate, for the beard that has to lie on it (DwarfBeard.js).
export const DWARF_OFFICER_CHEST = { profile: FITS.dwarf.chest, depth: FITS.dwarf.depth };

// The stock tall build's upper torso, in the body space FITS.goblin is written
// in. Every goblin fit below is that stock fit re-cut to the build's own
// height and width: a runt's upper torso is 0.19 tall over a 0.26 waist, so a
// kit laid out for the tall build (0.26 over 0.40) put the harness vest's top
// past the shoulders and onto its head.
const GOBLIN_STOCK = { waistY: 0.40, upperHeight: 0.26 };

function goblinFit(build) {
  const stock = FITS.goblin;
  if (!build) return stock;
  const k = build.upperHeight / GOBLIN_STOCK.upperHeight;
  const s = build.torsoScale;
  const y = (stockY) => build.waistY + (stockY - GOBLIN_STOCK.waistY) * k;
  return {
    ...stock,
    waistY: build.waistY,
    tilt: build.slouch,
    // The head keeps the race's fixed radius on every build, so it is moved to
    // this body's head, never scaled.
    headY: build.headY,
    headZ: build.headZ,
    // Part sizes (plate bands, buckles) follow the body's height; the chest
    // profile follows both its height and its width.
    k: stock.k * k,
    chest: stock.chest.map(([r, y0]) => [r * s, y(y0)]),
    torso: build.torso,
    shoulderX: stock.shoulderX * s,
    shoulderY: y(stock.shoulderY),
    pauldronR: stock.pauldronR * k,
    collarY: y(stock.collarY),
    collarR: stock.collarR * s,
    backZ: stock.backZ * s,
    frontZ: stock.frontZ * s,
    // Vertical stretch for OfficerPoleHarness: its panel, belt and braces are
    // written at stock heights too and must ride the same shortened torso.
    hk: k
  };
}

function fitFor(bodyVariant, build) {
  if (bodyVariant === 'goblin' || bodyVariant === 'goblinSlave') return goblinFit(build);
  if (bodyVariant === 'elf' || bodyVariant === 'dwarf' || bodyVariant === 'orc') return FITS[bodyVariant];
  if (bodyVariant === 'orcBrute') return FITS.orcBrute;
  if (bodyVariant === 'hobgoblin') return FITS.hobgoblin;
  if (bodyVariant === 'goblinElite') return FITS.elite;
  return FITS.human;
}

function buildKit(rank, f, heldInHand, t0) {
  const captain = rank === 'captain';
  const entries = [];
  const tiltM = tiltMatrix(f);
  // add(geometry, colour, [x,y,z,rx,ry,rz], onChest). Chest parts follow the tilt.
  const add = (geo, hex, p = [0, 0, 0, 0, 0, 0], onChest = false) => {
    const m = partMatrix(...p);
    entries.push({ geometry: paint(geo, hex), matrix: onChest ? tiltM.clone().multiply(m) : m });
  };

  if (f.skullPole) {
    addSkullPole(add, captain, heldInHand, t0);
    // Without a shield the pole is carried in the hand; strapped to the back
    // it needs something to be strapped TO, so that officer wears a harness
    // vest whose board the pole is lashed against (OfficerPoleHarness.js).
    if (!heldInHand) addPoleHarness(add, f, captain);
    // Goblin and goblin-elite commanders otherwise look exactly like a
    // normal soldier: no steel helmet, crest, gorget, cloak or sash. The
    // other marks of rank are a captain's own metal body armour and, for
    // the elites only, a skull worn over the head as a helmet.
    // The elite's skull helmet is a child of his head (GoblinSkullHelm.js),
    // so it follows that goblin's own head size and nose.
    if (captain) addPlate(add, f, captain);
    return mergeColoredGeometries(entries);
  }
  if (f.orc) {
    // Orc officers wear the crude iron orc cap with a rank crest on it
    // (mesh/OrcHelm.js), not the shiny human knight helm.
    for (const helm of orcOfficerHelmParts(f.helmHead, captain)) add(helm.geometry, helm.hex);
  } else {
    addHelm(add, f, captain);
  }

  // ---- breastplate and shoulders (not for an addon kit) -------------------
  if (!f.addon && !f.bare) addPlate(add, f, captain);

  if (captain) {
    // Gold gorget (a body with its own collar keeps it). The purple cloak is
    // its own waving mesh (capeMesh), pinned under these clasps.
    if (!f.addon && !f.bare) {
      add(new THREE.TorusGeometry(f.collarR, 0.026 * f.k + 0.008, 6, 14), GOLD,
        [0, f.collarY, 0, Math.PI / 2, 0, 0], true);
    }
    // Gold clasps pin the cloak's hoist edge to the shoulders. They sit on
    // the cape's own top corners (cloakPoint at v=0, u=+-1), so a bare-chested
    // orc never has two gold balls floating over his shoulders.
    const capeR = f.shoulderX + CAPE_CLEAR;
    const pinX = capeR * Math.sin(1.45);
    const pinY = f.shoulderY + 0.03;
    const pinZ = -capeR * Math.cos(1.45);
    for (const side of [-1, 1]) {
      add(new THREE.SphereGeometry(0.024 * f.k + 0.008, 8, 6), GOLD,
        [side * pinX, pinY, pinZ], true);
    }
  } else {
    // Ivory cloth for the civilised races, cracked hide and bone for orcs.
    if (f.orc) addOrcSash(add, f); else addSash(add, f);
  }

  return mergeColoredGeometries(entries);
}

// Helmet and crest, for every officer without a skull pole.
function addHelm(add, f, captain) {
  const domeR = f.domeR * (captain ? 1.04 : 1.0);
  const theta = Math.PI * 0.42;
  const domeY = f.headY - 0.02;
  const rimY = domeY + domeR * Math.cos(theta);
  const rimR = domeR * Math.sin(theta);
  const topY = domeY + domeR;
  add(new THREE.SphereGeometry(domeR, 12, 8, 0, Math.PI * 2, 0, theta),
    captain ? STEEL : STEEL_DARK, [0, domeY, f.headZ]);
  add(new THREE.CylinderGeometry(rimR * 1.02, rimR * 1.02, 0.034 * f.k + 0.01, 12, 1, true),
    captain ? GOLD : STEEL, [0, rimY - 0.005, f.headZ]);
  for (const side of [-1, 1]) {   // cheek guards
    add(new THREE.BoxGeometry(0.03 * f.k + 0.01, 0.10 * f.k, 0.10 * f.k),
      captain ? STEEL : STEEL_DARK, [side * rimR * 0.97, rimY - 0.05 * f.k, f.headZ + 0.035 * f.k]);
  }

  if (captain) {
    // A horsehair brush crest from brow to nape, back to the original
    // direction: many thin bristle strands (not a few thick plates), each
    // following the dome's own curve so the whole brush sits flush, with
    // small per-strand jitter so it reads as hair rather than armour plate.
    // Roman transverse crest: a fan of bristles running from ear to ear over
    // the dome (in the XY plane), held by a thin gold arch, thickest on top
    // and ragged at the tips. Every bristle points radially out of the dome.
    const strands = 71;
    const half = 1.15;                        // fan half-angle from vertical (rad)
    const baseR = domeR + 0.01 * f.k;
    const depth = 0.06 * f.k + 0.008;         // brush thickness, side to side
    const step = 2 * half / (strands - 1);
    for (let i = 0; i < strands; i++) {
      const a = -half + i * step;
      const ragged = 1 + 0.12 * (((i * 7) % 5) - 2) / 2;
      const len = (0.10 + 0.10 * Math.pow(Math.cos(a * 0.9), 1.5)) * f.k * ragged;
      const r0 = baseR + len / 2;
      const w = baseR * step * 1.1 + 0.002;
      const dz = (((i * 3) % 4) - 1.5) * 0.008 * f.k;
      add(new THREE.BoxGeometry(depth, len, w),
        i % 3 === 0 ? GOLD : CREST_LIGHT,
        [dz, domeY + r0 * Math.cos(a), f.headZ + r0 * Math.sin(a), a, 0, 0]);
    }
    // Gold bar (arch) under the brush, resting on the dome from brow to nape
    // like the holder in the reference: a half ring in the front-back plane.
    add(new THREE.TorusGeometry(baseR, 0.014 * f.k + 0.005, 6, 28, 2 * half), GOLD,
      [0, domeY, f.headZ, 0, Math.PI / 2, Math.PI / 2 - half]);
  } else {
    // Low silver comb: thin segments that follow the dome's own curve from
    // brow to nape (like the captain's fan, but one smooth fin), tallest on
    // top and tapering to nothing at both ends, on a slim silver arch. The old
    // stacked boxes stood in steps and floated off the dome at the ends.
    // One smooth extruded fin (profile in the front-back plane).
    const segs = 24;
    const half = 1.05;                        // arc half-angle from vertical (rad)
    const baseR = domeR - 0.006 * f.k;        // sunk a hair into the dome
    const thick = 0.026 * f.k + 0.006;
    const outer = [], inner = [];
    for (let i = 0; i <= segs; i++) {
      const a = -half + 2 * half * i / segs;
      const h = (0.012 + 0.062 * Math.pow(Math.cos(a / half * Math.PI / 2), 0.9)) * f.k;
      outer.push(new THREE.Vector2((baseR + h) * Math.sin(a), (baseR + h) * Math.cos(a)));
      inner.push(new THREE.Vector2(baseR * Math.sin(a), baseR * Math.cos(a)));
    }
    const fin = new THREE.Shape([...outer, ...inner.reverse()]);
    const finGeo = new THREE.ExtrudeGeometry(fin, { depth: thick, bevelEnabled: false });
    finGeo.translate(0, 0, -thick / 2);
    finGeo.rotateY(-Math.PI / 2);
    add(finGeo, SILVER, [0, domeY, f.headZ]);
  }
}

// A draped cape: a curved sheet pinned at the shoulders, wrapped round the back,
// flaring toward a gold hem, in folds of alternating shade. It is a smooth
// waving cloth (ClothSheet.js) billowing out behind, shared per body fit and
// phase slot, so it is NOT part of the merged kit.
function cloakPoint(f, u0, v0) {
  // v < 0 is the yoke: a closing strip from the top edge in to the nape/back, so
  // looking down onto the shoulders never shows the cape's inside.
  const u = u0, v = Math.max(0, v0), yoke = Math.max(0, -v0) / CAPE_YOKE;
  const L = 0.72 * f.k;
  const R0 = f.shoulderX + CAPE_CLEAR;
  const fold = Math.sin(u * Math.PI * 4 + v * 1.5);
  // Clears the surcoat (up to ~0.046 proud of the torso) so the coat never
  // pokes through the cloth; the gap grows toward the hem.
  // Hoist: the centre of the top edge rises to the collar and hugs the nape
  // (no bare coat band above the cloth); it fades out over the first ~third.
  const hug = Math.max(0, 1 - Math.abs(u) * 1.15) * Math.max(0, 1 - v * 7);
  const neckR = R0 - 0.045 * f.k;   // stays outside the coat, which is proud of the torso
  const R = R0 + 0.09 * f.k * v + 0.014 * f.k * fold * Math.min(1, v * 2)
    - (R0 - neckR) * hug;
  const Rfin = R + (neckR - 0.02 * f.k - R) * yoke;
  const theta = u * (1.45 - 0.35 * v);
  const hem = 0.018 * f.k * Math.sin(u * Math.PI * 4 + 1.2) * v * v;
  const lift = 0.08 * f.k * hug;
  return [Rfin * Math.sin(theta), f.shoulderY + 0.03 + lift - v * L + hem + 0.025 * f.k * yoke, -Rfin * Math.cos(theta) - 0.02 * f.k * v];
}

const CAPE_CLEAR = 0.06; // cape radius beyond shoulderX at the hoist (clasps use it too)
const CAPE_YOKE = 0.12;   // v extent of the closing strip above the hoist
const CAPE_FOLDS = 10;
const CAPE_HEM_V = 0.94;

function tiltMatrix(f) {
  return new THREE.Matrix4()
    .makeTranslation(0, f.waistY, 0)
    .multiply(new THREE.Matrix4().makeRotationX(f.tilt))
    .multiply(new THREE.Matrix4().makeScale(1, 1, f.depth || 1))
    .multiply(new THREE.Matrix4().makeTranslation(0, -f.waistY, 0));
}

function capeSpec(f, slot) {
  const tiltM = tiltMatrix(f);
  const p = new THREE.Vector3();
  const phase = slot * 1.29;
  const amp = 0.055 * f.k;
  return {
    us: steps(-1, 1, CAPE_FOLDS * 2),
    vs: [-CAPE_YOKE, ...steps(0, 1, 10, [CAPE_HEM_V])],
    phase,
    // Returned relative to a pivot at shoulder height (see capeMesh's wrapper
    // group) so wind-yaw rotation swings the cape about the shoulders, not
    // about the body's feet-level origin.
    rest(u, v) {
      p.set(...cloakPoint(f, u, v)).applyMatrix4(tiltM);
      return [p.x, p.y - f.shoulderY, p.z];
    },
    // Out from the body (radially) and a little up: the cape lifts behind.
    flapDir(u, v) {
      const [x, , z] = cloakPoint(f, u, v);
      const r = Math.hypot(x, z) || 1;
      p.set(x / r, 0.3, z / r).transformDirection(tiltM);
      return [p.x, p.y, p.z];
    },
    // Pinned at the shoulders (v = 0), a slow billow plus ripples running
    // down to the hem and across the folds.
    wave(u, v, t) {
      const a = amp * Math.pow(Math.max(0, v), 1.4);
      return a * (0.55 + 0.45 * Math.sin(v * 5.5 - t * 3.8 + u * 2.4 + phase)
        + 0.25 * Math.sin(u * 7 + v * 3 - t * 5.9 + phase * 1.3));
    },
    color(u, v) {
      if (v > CAPE_HEM_V) return GOLD;
      if (v < 0) return CLOAK;
      const fold = Math.floor((u + 1) / 2 * CAPE_FOLDS);
      return fold % 2 ? CLOAK : 0x44205a;
    }
  };
}

// Wrapped in a group pivoted at shoulder height: SoldierView rotates this
// group's yaw to swing the cape toward the downwind direction (standing)
// or straight backward (running) — see SoldierView._applyWindYaw.
function capeMesh(f, variantKey, slot) {
  const geo = clothGeometry(`cape.${variantKey}.${slot}`, () => capeSpec(f, slot));
  const mesh = new THREE.Mesh(geo, clothMaterial());
  mesh.name = 'officerCape';
  const wrap = new THREE.Group();
  wrap.name = 'officerCapeYaw';
  wrap.position.y = f.shoulderY;
  wrap.add(mesh);
  return wrap;
}

function addPlate(add, f, captain) {
  const profile = f.chest.map(([r, y]) => new THREE.Vector2(r * (captain ? 1.02 : 1), y));
  add(new THREE.LatheGeometry(profile, 14), captain ? STEEL : STEEL_DARK, [0, 0, 0], true);
  const bottom = f.chest[0];
  // Hem band: gold on a captain, steel on a lieutenant.
  add(new THREE.CylinderGeometry(bottom[0] * 1.03, bottom[0] * 1.03, 0.04 * f.k + 0.01, 14, 1, true),
    captain ? GOLD : STEEL, [0, bottom[1] + 0.012, 0], true);
  if (captain) {
    // Centre ridge down the front.
    const mid = f.chest[Math.floor(f.chest.length / 2)];
    add(new THREE.BoxGeometry(0.035 * f.k + 0.01, 0.26 * f.k, 0.03), GOLD,
      [0, mid[1], mid[0] + 0.005], true);
  }

  // ---- shoulders ---------------------------------------------------------
  const pr = f.pauldronR * (captain ? 1.18 : 0.92);
  for (const side of [-1, 1]) {
    add(new THREE.SphereGeometry(pr, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.62),
      captain ? STEEL : STEEL_DARK,
      [side * f.shoulderX, f.shoulderY + 0.01, 0, 0, 0, side * -0.55], true);
    if (captain) {
      add(new THREE.ConeGeometry(0.02 * f.k + 0.008, 0.06 * f.k, 6), GOLD,
        [side * (f.shoulderX + 0.045), f.shoulderY + pr * 0.85, 0, 0, 0, side * -0.55], true);
      add(new THREE.TorusGeometry(pr * 0.98, 0.012 * f.k + 0.004, 5, 14), GOLD,
        [side * (f.shoulderX + 0.03), f.shoulderY - pr * 0.18, 0, Math.PI / 2, 0, side * -0.55], true);
    }
  }
}

// Insignia group in body space for `rank` ('captain' | 'lieutenant').
// `hasShield` only matters for a goblin/goblin-elite kit (f.skullPole): with
// a shield the off-hand is busy, so the trophy pole stays strapped to the
// back as before; without one it moves into the free hand.
// `tier` is the model LOD; only the skull pole reads it. Tier 0 is falsy, so compare it, never test truthiness.
// `clothSlot` picks the captain's cape's phase in the wind (ClothSheet.js).
// `coat` ({key, radius(y)}, SurcoatLook.surcoatFit) lifts the sash clear of a
// surcoat worn over the armour (LOD 1000).
export function createOfficerInsignia(rank, bodyVariant, hasShield = false, tier = 1, clothSlot = 0, build = null, coat = null) {
  // `build` is the goblin body's own proportions (GoblinBodyBuilder
  // userData.officerBuild). Unset for every other variant, which keep their
  // authored fit.
  const stock = fitFor(bodyVariant, build);
  const f = coat ? { ...stock, coatR: coat.radius } : stock;
  // Goblin kits are cut per build, so the build name is part of the key; the
  // other variants keep one kit each, found by identity as before.
  const variantKey = (bodyVariant === 'goblin' || bodyVariant === 'goblinSlave')
    ? `goblin.${build ? build.name : 'tall'}`
    : Object.keys(FITS).find(k => FITS[k] === stock);
  const kitKey = coat ? `${variantKey}.coat.${coat.key}` : variantKey;
  const heldInHand = !!f.skullPole && !hasShield;
  const t0 = !!f.skullPole && tier === 0;
  const geo = cachedGeometry(`officer.kit.${rank}.${kitKey}.${heldInHand}.${t0}`,
    () => buildKit(rank, f, heldInHand, t0));
  const material = cachedMaterial('officer.kitMat', () =>
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const group = new THREE.Group();
  group.name = `insignia.${rank}`;
  group.add(new THREE.Mesh(geo, material));
  if (rank === 'captain' && !f.skullPole) group.add(capeMesh(f, variantKey, clothSlot));
  return group;
}

// An officer fights with a sword. Derived defs are memoised so every officer
// of a type shares one object. Only what the model and animation read changes.
const _officerDefs = new WeakMap();
export function officerDefOf(typeDef) {
  if (!typeDef || typeDef.plainOfficer || (typeDef.weaponType === 'sword' && !typeDef.clubWeapon && !typeDef.weaponModel && !typeDef.rangedWeaponType)) {
    return typeDef;
  }
  let def = _officerDefs.get(typeDef);
  if (!def) {
    def = { ...typeDef, weaponType: 'sword', clubWeapon: false, weaponModel: undefined, rangedWeaponType: undefined };
    _officerDefs.set(typeDef, def);
  }
  return def;
}
