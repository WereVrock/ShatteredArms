// ===== src/render/mesh/OfficerPoleHarness.js =====
// The vest a goblin officer wears when his trophy pole is carried on his back
// (OfficerSkullPole.js, back mode — i.e. whenever his off-hand is busy with a
// shield). Without it the pole simply floated behind him.
//
// It is a carrying harness, not decoration, so every piece does a job:
//   panel    a leather back piece lying on the shoulder blades — the vest
//   belt     a strap round the chest holding the panel on
//   braces   a strap over each shoulder, from the panel's top corners down the
//            chest to the belt, with a buckle where they meet it
//   batten   a short wooden spine standing off the panel, lashed to the pole
//   struts   two arms carrying the batten clear of the goblin's hunch
//   socket   a leather cup at the foot of the pole, taking its weight, on its
//            own strut back to the small of the back
//
// Everything is built in BODY space (the frame the pole is in). Points that
// belong on the torso are written in CHEST space — the frame of the officer
// kit's tilted upper body — and pushed through toBody(), so the vest follows
// the goblin's hunch while the batten and the pole do not.
//
// add(geometry, colour, [x, y, z, rx, ry, rz]) — the kit's body-space add.
import * as THREE from 'three';
import { backPoleAxis } from './OfficerSkullPole.js';

const WOOD = 0x7a5530;          // the pole's own wood
const WOOD_DARK = 0x573a20;
const LEATHER = 0x5e4228;
const LEATHER_DARK = 0x3d2a18;
const CORD = 0xb8a06a;
const BUCKLE = 0xb09534;

const BATTEN_W = 0.085;
const BATTEN_LEN = 0.225;
const BATTEN_T = 0.018;
const BATTEN_FOOT = 0.065;     // metres up the pole where the batten starts
const STRAP_W = 0.032;
const STRAP_T = 0.011;
const PANEL_LOW = 0.435;       // chest-space span of the leather back piece
const PANEL_HIGH = 0.640;

// The heights above are the stock tall build's. A shorter build's upper torso
// is shorter, so its panel, belt and braces must ride the same FRACTION of it:
// at stock height the panel's top clears a runt's shoulders and lands on its
// head. OfficerInsignia's goblinFit() publishes the height ratio as f.hk; the
// other fits carry no hk and are already written in their own body's frame.
const STOCK_WAIST = 0.40;

function chestY(f, stockY) {
  return f.waistY + (stockY - STOCK_WAIST) * (f.hk === undefined ? 1 : f.hk);
}

// Chest space (the kit's tilted upper body) -> body space.
function toBody(f, x, y, z) {
  const ry = y - f.waistY;
  const zz = z * (f.depth || 1);
  const c = Math.cos(f.tilt);
  const s = Math.sin(f.tilt);
  return new THREE.Vector3(x, f.waistY + ry * c - zz * s, ry * s + zz * c);
}

// Radius of the outermost layer at chest height y: the officer's breastplate
// if he wears one (captain), else the body / shirt profile the fit carries.
// f.chest entries are [radius, y]; f.torso entries are [y, radius].
function surfaceR(f, captain, y) {
  const pairs = captain ? f.chest.map(([r, py]) => [py, r * 1.03]) : f.torso;
  if (y <= pairs[0][0]) return pairs[0][1];
  for (let i = 0; i < pairs.length - 1; i++) {
    const [y0, r0] = pairs[i];
    const [y1, r1] = pairs[i + 1];
    if (y <= y1) return r0 + (r1 - r0) * ((y - y0) / (y1 - y0));
  }
  return pairs[pairs.length - 1][1];
}

// A point on the torso surface at chest height y and a fraction `u` of the
// half-width across (-1..1), on the front (+1) or back (-1) face, standing
// `out` metres clear of the skin. Returned in body space.
function onTorso(f, captain, y, u, face, out = 0.010) {
  const R = surfaceR(f, captain, y) + out;
  const x = u * R;
  const z = face * Math.sqrt(Math.max(R * R - x * x, 1e-4));
  return toBody(f, x, y, z);
}

// A box stretched from a to b (both body space), `w` wide and `t` thick.
function addBar(add, a, b, w, t, hex) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 1e-4) return;
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion()
    .setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.divideScalar(len)));
  add(new THREE.BoxGeometry(w, len + t, t), hex, [mid.x, mid.y, mid.z, e.x, e.y, e.z]);
}

export function addPoleHarness(add, f, captain) {
  const { lean, radius, along } = backPoleAxis(captain);
  // Unit vectors of the pole's own frame: D up the shaft, F out in front of it
  // (toward the goblin's back).
  const D = new THREE.Vector3(0, Math.cos(lean), -Math.sin(lean));
  const F = new THREE.Vector3(0, Math.sin(lean), Math.cos(lean));
  const foot = new THREE.Vector3(...along(0));
  const at = (d, out) => foot.clone().addScaledVector(D, d).addScaledVector(F, out);

  addVest(add, f, captain);
  addBatten(add, f, captain, at, lean, radius);
}

// The vest proper: a leather back panel, the chest belt and the two shoulder
// braces that tie the panel's top corners to it.
const BELT_Y = 0.466;

// Each brace, back to front, as [chest height, fraction of the half-width,
// face]. Short hops over the torso surface, so the strap wraps the body
// instead of cutting a chord across open air in front of the chest.
const BRACE_PATH = [
  [PANEL_HIGH - 0.014, 0.52, -1],
  [PANEL_HIGH + 0.012, 0.62, -1],
  [0.656, 0.80, 0],
  [0.604, 0.60, 1],
  [0.546, 0.50, 1],
  [BELT_Y + 0.005, 0.36, 1]
];

function addVest(add, f, captain) {
  const panelLow = chestY(f, PANEL_LOW);
  const panelHigh = chestY(f, PANEL_HIGH);
  const beltY = chestY(f, BELT_Y);
  // Back panel: an open shell around the rear arc of the torso, so it curves
  // with the body instead of hovering as a slab. Three.js lays a cylinder's
  // theta 0 at +Z, so PI is dead centre of the back.
  const rLow = surfaceR(f, captain, panelLow) + 0.009;
  const rHigh = surfaceR(f, captain, panelHigh) + 0.009;
  const mid = toBody(f, 0, (panelLow + panelHigh) / 2, 0);
  add(new THREE.CylinderGeometry(rHigh, rLow, panelHigh - panelLow, 10, 1, true,
    Math.PI - 1.15, 2.3), LEATHER_DARK, [mid.x, mid.y, mid.z, f.tilt, 0, 0]);

  const beltR = surfaceR(f, captain, beltY) + 0.010;
  const beltMid = toBody(f, 0, beltY, 0);
  add(new THREE.TorusGeometry(beltR, STRAP_T * 0.55, 5, 16), LEATHER,
    [beltMid.x, beltMid.y, beltMid.z, Math.PI / 2 + f.tilt, 0, 0]);

  for (const side of [-1, 1]) {
    const pts = BRACE_PATH.map(([y, u, face]) => {
      const cy = chestY(f, y);
      return face === 0
        ? toBody(f, side * (surfaceR(f, captain, cy) + 0.008) * u, cy, 0)
        : onTorso(f, captain, cy, side * u, face, 0.011);
    });
    for (let i = 0; i < pts.length - 1; i++) {
      addBar(add, pts[i], pts[i + 1], STRAP_W, STRAP_T, LEATHER);
    }
    const end = pts[pts.length - 1];
    add(new THREE.BoxGeometry(0.024, 0.024, 0.012), BUCKLE,
      [end.x, end.y, end.z + 0.004]);
  }
}

// The wooden spine the pole is lashed to, the struts that hold it off the
// vest, the two cord lashings and the socket cup under the pole's butt.
function addBatten(add, f, captain, at, lean, radius) {
  const hk = f.hk === undefined ? 1 : f.hk;
  const panelLow = chestY(f, PANEL_LOW);
  const panelHigh = chestY(f, PANEL_HIGH);
  const mid = at(BATTEN_FOOT + BATTEN_LEN / 2, radius + BATTEN_T / 2);
  add(new THREE.BoxGeometry(BATTEN_W, BATTEN_LEN, BATTEN_T), WOOD,
    [mid.x, mid.y, mid.z, -lean, 0, 0]);

  // Struts from the batten back onto the vest panel, at the two heights where
  // it is lashed. The vest end is found by matching body height, so the strut
  // always lands on the panel however the fit is shaped — the stock build's
  // 0.47..0.66 band is stretched with the torso, or a short build's struts
  // would miss its own, lower panel entirely.
  const bandLow = f.waistY + 0.07 * hk;
  const bandSpan = 0.19 * hk;
  for (const d of [BATTEN_FOOT + 0.028, BATTEN_FOOT + BATTEN_LEN - 0.028]) {
    const outer = at(d, radius + BATTEN_T);
    const t = Math.min(1, Math.max(0, (outer.y - bandLow) / bandSpan));
    const inner = onTorso(f, captain, panelLow + (panelHigh - panelLow) * t, 0, -1, 0.012);
    addBar(add, inner, outer, 0.030, 0.014, WOOD_DARK);
  }

  // Cord loops round pole + batten. A torus's own normal is +Z, so rotating it
  // by -(PI/2 + lean) about X stands it square across the shaft; its local Y
  // then runs front-to-back, which is the way it has to stretch to take both.
  for (const d of [BATTEN_FOOT + 0.030, BATTEN_FOOT + BATTEN_LEN - 0.030]) {
    const c = at(d, (BATTEN_T + radius) / 2);
    const loop = new THREE.TorusGeometry(0.024, 0.0070, 5, 14);
    loop.scale(1, 1.7, 1);
    add(loop, CORD, [c.x, c.y, c.z, -(Math.PI / 2 + lean), 0, 0]);
  }

  // Leather socket cup taking the butt of the pole, slung off the small of the
  // back by its own short strap.
  const cup = at(0.020, 0);
  add(new THREE.CylinderGeometry(0.031, 0.025, 0.058, 7), LEATHER,
    [cup.x, cup.y, cup.z, -lean, 0, 0]);
  addBar(add, onTorso(f, captain, PANEL_LOW + 0.012, 0, -1, 0.012),
    at(0.040, 0), 0.034, 0.012, LEATHER_DARK);
}
