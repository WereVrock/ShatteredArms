// ===== BannerBuilder.js =====
// The bannerman's banner (see Bannerman.js, SoldierView.js). Human-only, so
// this never has to vary by race/body — only by unit, via `shapeKey`.
//
// A real banner is sewn to its pole along one vertical edge (the hoist) and
// streams out SIDEWAYS from the pole, not hanging straight down off the
// tip like a sock on a stick — and it reads as a flat profile silhouette
// (pole as a vertical line, cloth extending left/right from it), the way
// every reference flag icon draws it. The sheet spans local -X (away from
// the pole, the way the composer leans it) and Y (vertical), at z = 0: a
// flat banner facing the camera in a front/back view.
//
// The cloth is ONE smooth sheet (mesh/ClothSheet.js): a fine parametric
// grid whose outline comes from smooth height curves, so tapers, waves and
// the swallowtail fork are curved, not stepped, and its flapping is a
// travelling wave pinned at the hoist — no hinged segments anywhere. The
// sheet is shared by every banner of the same shape, team and phase slot.
//
// Gold trim (hoist sleeve, top/bottom borders, fly border) is painted on
// the sheet itself, on grid lines, so it bends with the cloth.
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { paint } from './MeshMerge.js';
import { clothGeometry, clothMaterial, steps } from './ClothSheet.js';

const POLE_COLOR = 0x5a3d20;
const GOLD = 0xc9a53b;

const CLOTH_LENGTH = 0.55;
const BASE_HALF_HEIGHT = 0.16;
// Parameter-space trim lines: v beyond +-BORDER_V is the top/bottom border,
// u below HOIST_U the sleeve round the pole, u beyond FLY_U the fly border.
const BORDER_V = 0.86;
const HOIST_U = 0.05;
const FLY_U = 0.94;
// How far the cloth has rolled over by its fly edge (radians); 0 at the hoist.
const TWIST_RAD = 0.7;
// Phase slots: soldiers spread over this many shared sheets so a row of
// banners does not flap in lockstep.
export const CLOTH_SLOTS = 4;

// Shapes, keyed by shapeKey. u = 0 at the hoist (pole) edge, 1 at the fly
// (loose) edge; height(u) is the half-height there. `fork` pulls the fly
// edge's middle back toward the pole (swallowtail); `flyBorder: false`
// drops the fly border where the cloth ends in a point.
const SHAPES = {
  // Square-cut banner (reference row 1 col 2 / row 2 col 5).
  rect: { height: () => BASE_HALF_HEIGHT },
  // Pennant: tapers smoothly to a single point (row 1 col 3).
  pennant: {
    height: (u) => BASE_HALF_HEIGHT * Math.pow(1 - 0.97 * u, 1.15),
    flyBorder: false
  },
  // A height that swells and narrows along the fly, so even the static
  // mesh reads as a waving flag (row 1 col 4, row 2 col 2/4).
  wave: { height: (u) => BASE_HALF_HEIGHT * (0.8 + 0.22 * Math.sin(u * Math.PI * 1.8 + 0.4)) },
  // Swallowtail: forked tail (row 1 col 6, row 2 col 3, row 3).
  swallow: { height: () => BASE_HALF_HEIGHT, fork: 0.34 }
};

const SHAPE_KEYS = Object.keys(SHAPES);

// Deterministic shape per unit type, so every soldier of a given unit type
// (and every battle) shows the same banner silhouette.
export function shapeKeyFor(unitTypeId) {
  let h = 0;
  const s = String(unitTypeId || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return SHAPE_KEYS[h % SHAPE_KEYS.length];
}

// Hand-held length — long enough that the top rises well above the head,
// like a real standard, instead of hovering at shoulder height. See
// POLE_LENGTH export: the composer needs it to place the pole's center and
// the banner's attach point relative to the hand anchor.
export const POLE_LENGTH = 1.05;
// Outward lean (radians) away from the body as the pole rises, so it
// doesn't read as merged into the torso/arm silhouette.
export const POLE_LEAN = 0.2;
// How far down from the pole's tip the banner's hoist edge sits, so the
// cloth flies from the upper portion of the pole, finial still showing
// above it, rather than starting exactly at the very top.
export const HOIST_DROP = 0.22;

function buildPole() {
  return cachedGeometry('banner.poleGeo', () =>
    paint(new THREE.CylinderGeometry(0.014, 0.018, POLE_LENGTH, 6), POLE_COLOR));
}

function bannerSpec(shapeKey, teamHex, slot) {
  const shape = SHAPES[shapeKey];
  const sinL = Math.sin(POLE_LEAN), cosL = Math.cos(POLE_LEAN);
  const phase = slot * 1.37;
  const fork = shape.fork || 0;
  return {
    us: steps(0, 1, 18, [HOIST_U, FLY_U]),
    vs: steps(-1, 1, 8, [-BORDER_V, BORDER_V]),
    phase,
    // Hoist edge runs along the (leaning) pole; the cloth streams out along
    // -X from it, sagging a little toward the fly.
    rest(u, v) {
      const h = shape.height(u);
      const reach = CLOTH_LENGTH * (1 - fork * (1 - Math.abs(v)));
      const y = v * h;
      const twist = TWIST_RAD * u;
      const up = y * Math.cos(twist);
      return [-up * sinL - u * reach, up * cosL - 0.05 * u * u, y * Math.sin(twist)];
    },
    flapDir: () => [0, 0.12, 1],
    // Travelling wave, pinned at the hoist and growing toward the fly, with
    // a faster cross-ripple so the sheet never moves as one rigid curve.
    wave(u, v, t) {
      const amp = 0.075 * Math.pow(u, 1.25);
      return amp * (Math.sin(u * 7.2 - t * 6.1 + phase)
        + 0.35 * Math.sin(u * 12.5 + v * 1.6 - t * 9.4 + phase * 1.7));
    },
    color(u, v) {
      if (Math.abs(v) > BORDER_V || u < HOIST_U) return GOLD;
      if (u > FLY_U && shape.flyBorder !== false) return GOLD;
      return teamHex;
    }
  };
}

// Returns { pole, bannerRoot }. `pole` is the staff mesh; `bannerRoot` is the
// group to attach where the hoist edge's middle should sit (partway down from
// the pole's tip — see HOIST_DROP). `slot` (0..CLOTH_SLOTS-1) picks the
// shared sheet, i.e. the banner's phase in the wind.
export function createBannerKit(teamColorHex, unitTypeId, slot = 0) {
  const shapeKey = shapeKeyFor(unitTypeId);
  slot = ((slot % CLOTH_SLOTS) + CLOTH_SLOTS) % CLOTH_SLOTS;
  const poleMat = cachedMaterial('banner.poleMat', () =>
    new THREE.MeshLambertMaterial({ vertexColors: true }));
  const poleMesh = new THREE.Mesh(buildPole(), poleMat);

  const root = new THREE.Group();
  const geo = clothGeometry(`banner.${shapeKey}.${teamColorHex}.${slot}`,
    () => bannerSpec(shapeKey, teamColorHex, slot));
  root.add(new THREE.Mesh(geo, clothMaterial()));
  return { pole: poleMesh, bannerRoot: root };
}
