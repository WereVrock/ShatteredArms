// ===== src/render/mesh/HoundShape.js =====
// The goblin war hound's body shape, shared by the model (HoundBuilder) and
// its team gear (HoundWarKit), so paint and armour sit exactly on the hide.
// Local unscaled units, +Z forward, paws at Y = 0.

// One lofted surface from rump to nose: [z, centreY, halfWidth, halfHeight].
export const RINGS = [
  [-0.305, 0.268, 0.022, 0.026],
  [-0.270, 0.266, 0.062, 0.064],
  [-0.200, 0.264, 0.086, 0.084],   // haunch
  [-0.120, 0.264, 0.078, 0.074],
  [-0.045, 0.272, 0.068, 0.067],   // tucked waist
  [ 0.035, 0.263, 0.087, 0.092],
  [ 0.110, 0.264, 0.098, 0.110],   // deep chest, shoulder hunch
  [ 0.175, 0.275, 0.088, 0.100],
  [ 0.235, 0.306, 0.067, 0.078],   // neck
  [ 0.295, 0.346, 0.054, 0.062],
  [ 0.345, 0.378, 0.056, 0.058],
  [ 0.395, 0.393, 0.073, 0.061],   // skull
  [ 0.445, 0.392, 0.065, 0.052],
  [ 0.485, 0.377, 0.043, 0.036],   // muzzle
  [ 0.550, 0.368, 0.033, 0.028],
  [ 0.600, 0.366, 0.025, 0.022]
];
export const REAR_APEX = [-0.322, 0.268];   // [z, y]
export const NOSE_APEX = [0.616, 0.365];

// Muscle masses over the leg roots: [x, y, z, rx, ry, rz].
export const THIGHS = [
  [0.058, 0.250, 0.118, 0.046, 0.088, 0.060],
  [0.052, 0.250, -0.185, 0.047, 0.083, 0.072]
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t
    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
    + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

// RINGS subdivided `sub` times per segment with a Catmull-Rom spline.
export function densify(sub) {
  const out = [];
  const n = RINGS.length;
  for (let i = 0; i < n - 1; i++) {
    const a = RINGS[Math.max(0, i - 1)], b = RINGS[i];
    const c = RINGS[i + 1], d = RINGS[Math.min(n - 1, i + 2)];
    for (let s = 0; s < sub; s++) {
      const t = s / sub;
      out.push([0, 1, 2, 3].map((k) => catmull(a[k], b[k], c[k], d[k], t)));
    }
  }
  out.push(RINGS[n - 1].slice());
  return out;
}

const DENSE = densify(8);

// Interpolated cross-section at z (clamped to the ends).
export function ringAt(z) {
  let i = 0;
  while (i < DENSE.length - 2 && DENSE[i + 1][0] < z) i++;
  const a = DENSE[i], b = DENSE[i + 1];
  const t = Math.max(0, Math.min(1, (z - a[0]) / ((b[0] - a[0]) || 1)));
  return {
    cy: a[1] + (b[1] - a[1]) * t,
    rx: a[2] + (b[2] - a[2]) * t,
    ry: a[3] + (b[3] - a[3]) * t
  };
}

let lastZ = NaN, ring = null;
function seek(z) {
  if (z !== lastZ) { lastZ = z; ring = ringAt(z); }
  return ring;
}

// Surface description for BeastWarPaint: torso, neck, head and thighs.
export const HOUND_SURFACE = {
  rMax: 0.17,
  axisY: (z) => seek(z).cy,
  inside(x, y, z) {
    const r = seek(z);
    if (z >= RINGS[0][0] && z <= NOSE_APEX[0]
      && (x / r.rx) ** 2 + ((y - r.cy) / r.ry) ** 2 <= 1) return true;
    const ax = Math.abs(x);
    for (const t of THIGHS) {
      if (((ax - t[0]) / t[3]) ** 2 + ((y - t[1]) / t[4]) ** 2 + ((z - t[2]) / t[5]) ** 2 <= 1) return true;
    }
    return false;
  }
};
