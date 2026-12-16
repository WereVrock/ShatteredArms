// ===== src/render/mesh/GoblinClothDetail.js =====
// Small costume detail for the goblin chest outfits (GoblinLook.goblinChestRag):
// stitched patches, lacing, hem tatters, buckles, pouches, rivets, spikes.
// Pure geometry, pivot-local space like the outfits themselves (origin at the
// waist, +Y up the torso axis, +Z forward). Every piece is placed from the
// wearer's own upper-torso profile and `top` height, so short / narrow builds
// get fitted detail, not floating detail.
//
// Returns geometries grouped by material role; the caller owns the materials:
//   cloth  = the outfit's own cloth colour (tatters)
//   patch  = contrasting cloth (patches)
//   trim   = leather (stitches, lacing, buckles, pouches)
//   metal  = scrap metal (rivets, spikes, rims)
// A role with nothing to draw is null.
import * as THREE from 'three';
import { mergeGeometries, poseMatrix } from './MeshMerge.js';
import { gridGeometry, flatShade, folds } from './GoblinCloth.js';

const _up = new THREE.Vector3(0, 1, 0);
const _one = new THREE.Vector3(1, 1, 1);

function radiusAt(profile, y) {
  for (let i = 0; i < profile.length - 1; i++) {
    const a = profile[i];
    const b = profile[i + 1];
    if (b.y < y || a.y > y) continue;
    const dy = b.y - a.y;
    if (dy <= 0) continue;
    return a.x + (b.x - a.x) * ((y - a.y) / dy);
  }
  return 0;
}

// A box lying on the torso surface at height y and angle phi (0 = front,
// turning toward +X), `lift` out from the profile, facing outward.
function onSurface(profile, y, phi, lift, w, h, d, roll = 0) {
  const r = radiusAt(profile, y) + lift;
  const q = new THREE.Quaternion().setFromAxisAngle(_up, phi);
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll));
  return {
    geometry: new THREE.BoxGeometry(w, h, d),
    matrix: poseMatrix(new THREE.Vector3(r * Math.sin(phi), y, r * Math.cos(phi)), q, _one)
  };
}

// A patch with a cross of stitches over it. Returns { patch, trim } entries.
function stitchedPatch(profile, y, phi, lift, size, roll, out) {
  out.patch.push(onSurface(profile, y, phi, lift, size, size * 0.9, 0.006, roll));
  const s = size * 0.46;
  for (const a of [Math.PI / 4, -Math.PI / 4]) {
    out.trim.push(onSurface(profile, y, phi, lift + 0.004, s * 1.5, 0.004, 0.004, roll + a));
  }
}

// A small round rivet / stud.
function rivet(x, y, z, r = 0.0075) {
  return {
    geometry: new THREE.SphereGeometry(r, 5, 4),
    matrix: poseMatrix(new THREE.Vector3(x, y, z), new THREE.Quaternion(), _one)
  };
}

// A hanging ragged tail from a hem point: a thin tapered strip.
function hemTail(x, y, z, phi, len, w) {
  const g = new THREE.ConeGeometry(w, len, 3);
  g.rotateX(Math.PI); // point down
  const q = new THREE.Quaternion().setFromAxisAngle(_up, phi);
  return {
    geometry: g.scale(1, 1, 0.25),
    matrix: poseMatrix(new THREE.Vector3(x, y - len / 2, z), q, _one)
  };
}

function build(kind, profile, side) {
  const top = profile[profile.length - 1].y;
  const k = top / 0.26;
  const out = { cloth: [], patch: [], trim: [], metal: [] };
  const yAt = (f) => f * k;

  if (kind === 'vest') {
    // Edge binding up both sides of the open front, and criss-cross lacing.
    const gap = 0.55;
    for (const s of [-1, 1]) {
      out.trim.push(onSurface(profile, yAt(0.12), s * gap, 0.022, 0.012, yAt(0.20), 0.008));
    }
    const rc = radiusAt(profile, yAt(0.12)) + 0.022;
    const half = rc * Math.sin(gap);
    for (const y of [0.06, 0.11, 0.16]) {
      const yy = yAt(y);
      const r = radiusAt(profile, yy) + 0.022;
      for (const a of [0.35, -0.35]) {
        out.trim.push({
          geometry: new THREE.BoxGeometry(half * 2.1, 0.005, 0.005),
          matrix: poseMatrix(new THREE.Vector3(0, yy, r * Math.cos(gap) + 0.004),
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a), _one)
        });
      }
    }
    // Torn hem tatters round the bottom edge.
    const yh = yAt(0.02);
    for (const [phi, len] of [[1.0, 0.07], [1.6, 0.05], [2.4, 0.085], [3.14, 0.06], [-2.4, 0.075], [-1.6, 0.05], [-1.0, 0.065]]) {
      const r = radiusAt(profile, yh) + 0.02;
      out.cloth.push(hemTail(r * Math.sin(phi), yh, r * Math.cos(phi), phi, len * k, 0.016));
    }
    stitchedPatch(profile, yAt(0.12), side * 1.5, 0.021, 0.05, 0.2 * side, out);
    stitchedPatch(profile, yAt(0.16), -side * 2.6, 0.021, 0.04, -0.15 * side, out);
  } else if (kind === 'poncho') {
    let widest = 0;
    for (const p of profile) if (p.x > widest) widest = p.x;
    const w = widest / 0.100;
    // Rolled collar and a knotted neck cord with two dangling ends.
    const collar = new THREE.TorusGeometry(0.078 * w, 0.014, 5, 12);
    collar.rotateX(Math.PI / 2);
    out.cloth.push({
      geometry: collar,
      matrix: poseMatrix(new THREE.Vector3(0, 0.234 * k, 0), new THREE.Quaternion(), _one)
    });
    const zc = 0.082 * w;
    out.trim.push(rivet(0, 0.226 * k, zc, 0.011));
    for (const [dx, len] of [[-0.008, 0.08], [0.01, 0.06]]) {
      out.trim.push({
        geometry: new THREE.BoxGeometry(0.006, len * k, 0.004),
        matrix: poseMatrix(new THREE.Vector3(dx, 0.226 * k - len * k / 2, zc + 0.006),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), dx * 6), _one)
      });
    }
    // Patches on the cloth cone (slanted, so tilt them with the slope).
    const slope = Math.atan2(0.138 * w - 0.075 * w, 0.15 * k);
    for (const [phi, y, size] of [[side * 1.1, 0.13, 0.05], [-side * 2.5, 0.15, 0.04]]) {
      const t = (0.235 - y) / 0.15;
      const r = (0.075 + (0.138 - 0.075) * t) * w + 0.004;
      const q = new THREE.Quaternion().setFromAxisAngle(_up, phi);
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), slope));
      const pos = new THREE.Vector3(r * Math.sin(phi), y * k, r * Math.cos(phi));
      out.patch.push({ geometry: new THREE.BoxGeometry(size, size * 0.9, 0.006), matrix: poseMatrix(pos, q, _one) });
      for (const a of [Math.PI / 4, -Math.PI / 4]) {
        const qs = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a));
        out.trim.push({
          geometry: new THREE.BoxGeometry(size * 0.7, 0.004, 0.004),
          matrix: poseMatrix(pos.clone().addScaledVector(new THREE.Vector3(Math.sin(phi), 0, Math.cos(phi)), 0.004), qs, _one)
        });
      }
    }
  } else {
    // straps / armored: buckle where the straps cross, a hip pouch hung from
    // one strap, and stitched strap studs.
    const y0 = yAt(0.125);
    const R = radiusAt(profile, y0) + 0.011;
    out.trim.push({
      geometry: new THREE.BoxGeometry(0.03, 0.026, 0.008),
      matrix: poseMatrix(new THREE.Vector3(0, y0 - 0.034, R + 0.003), new THREE.Quaternion(), _one)
    });
    // pouch + flap + stud, hanging below the lower-going strap on one side
    const phi = side * 0.95;
    const yp = y0 - Math.abs(Math.sin(phi) * R) * 0.48 - 0.04;
    out.trim.push(onSurface(profile, yp, phi, 0.016, 0.04, 0.04, 0.022));
    out.trim.push(onSurface(profile, yp + 0.018, phi, 0.028, 0.044, 0.014, 0.006));
    out.metal.push(rivet((radiusAt(profile, yp) + 0.034) * Math.sin(phi), yp + 0.012,
      (radiusAt(profile, yp) + 0.034) * Math.cos(phi), 0.006));
    // strap studs
    for (const phs of [-0.55, 0.55, side * 1.35]) {
      const y = y0 + Math.sin(phs) * R * 0.48;
      const r = radiusAt(profile, y) + 0.02;
      out.metal.push(rivet(r * Math.sin(phs), y, r * Math.cos(phs), 0.006));
    }
    if (kind === 'armored') {
      // Rivets and a rim round the chest disc, spikes on the shoulder pad.
      const zf = R + 0.004 + 0.007;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        out.metal.push(rivet(Math.cos(a) * 0.027, y0 + Math.sin(a) * 0.027, zf, 0.0055));
      }
      out.metal.push(rivet(0, y0, zf + 0.002, 0.009));
      const rim = new THREE.TorusGeometry(0.036, 0.0035, 4, 10);
      out.metal.push({
        geometry: rim,
        matrix: poseMatrix(new THREE.Vector3(0, y0, R + 0.004 + 0.005), new THREE.Quaternion(), _one)
      });
      const chestR = radiusAt(profile, y0);
      const px = side * chestR * 0.9;
      const py = (0.205 / 0.26) * top;
      for (const [dx, dz, tilt] of [[0.018, 0.012, 0.5], [-0.018, 0.012, -0.5], [0, -0.024, 0]]) {
        const cone = new THREE.ConeGeometry(0.01, 0.034, 5);
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(dz > 0 ? 0.5 : -0.4, 0, -tilt * side));
        out.metal.push({
          geometry: cone,
          matrix: poseMatrix(new THREE.Vector3(px + dx, py + 0.04, dz), q, _one)
        });
      }
    }
  }

  const merged = {};
  for (const role of Object.keys(out)) {
    merged[role] = out[role].length ? mergeGeometries(out[role]) : null;
  }
  return merged;
}

// Team-colour sash: a wide cloth band slung diagonally across the chest from
// one shoulder to the opposite hip, knotted at the low end with two tails and
// a dark stripe of stitching along each edge. Worn by every outfit (even bare)
// so the team reads on the torso, not only at the waist. Returns
// { sash, edge }: `sash` takes the pure team material, `edge` is leather.
export function buildTeamSash(profile, side) {
  const top = profile[profile.length - 1].y;
  const k = top / 0.26;
  const tilt = 0.52 * side;
  const y0 = 0.15 * k;
  const R = radiusAt(profile, y0) + 0.017;
  const bandH = 0.044 * k;
  // Soft cloth band: ripples along its length, sagging in the middle, shade
  // darkening toward the edges so it reads as folded cloth, not a hoop.
  const ring = gridGeometry(28, 3, (u, v) => {
    const th = u * Math.PI * 2;
    const rr = R * (1 + 0.035 * folds(th, 3.1)) * (1 + 0.03 * Math.sin(v * Math.PI));
    return [rr * Math.sin(th), bandH * (0.5 - v) + bandH * 0.08 * folds(th * 2, 0.7), rr * Math.cos(th)];
  }, (u, v) => Math.max(0.5, Math.min(1, 0.70 + 0.30 * Math.sin(v * Math.PI) + 0.08 * folds(u * 6.28, 1.9))));
  ring.scale(1 / Math.cos(Math.abs(tilt)), 1, 1);
  ring.applyMatrix4(poseMatrix(new THREE.Vector3(0, y0, 0),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), tilt), _one));

  // Thin dark edge lines, same ring geometry nudged out and squashed.
  const edge = [];
  for (const dy of [bandH * 0.5, -bandH * 0.5]) {
    const e = new THREE.CylinderGeometry(R + 0.002, R + 0.002, 0.004, 14, 1, true);
    e.translate(0, dy, 0);
    e.scale(1 / Math.cos(Math.abs(tilt)), 1, 1);
    e.applyMatrix4(poseMatrix(new THREE.Vector3(0, y0, 0),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), tilt), _one));
    edge.push({ geometry: e });
  }

  // Knot + two ragged tails at the low end, on the front-side flank.
  const phi = -side * 1.05;
  const x = R * Math.sin(phi);
  const y = y0 + x * Math.tan(tilt) / 1.0 * 0.95;
  const z = R * Math.cos(phi) * 0.95;
  const knot = {
    geometry: flatShade(new THREE.SphereGeometry(0.02 * k + 0.004, 7, 6), 0.8),
    matrix: poseMatrix(new THREE.Vector3(x, y, z), new THREE.Quaternion(), _one)
  };
  const tails = [[0.04, 0.11], [-0.035, 0.08]].map(([dx, len]) => {
    const g = new THREE.ConeGeometry(0.02, len * k, 3);
    g.rotateX(Math.PI);
    g.scale(1, 1, 0.22);
    return {
      geometry: flatShade(g, 0.85),
      matrix: poseMatrix(new THREE.Vector3(x + dx, y - 0.01 - len * k / 2, z + 0.008),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), dx * 4), _one)
    };
  });

  return {
    sash: mergeGeometries([{ geometry: ring }, knot, ...tails]),
    edge: mergeGeometries(edge)
  };
}

export function buildGoblinClothDetail(kind, profile, side) {
  return build(kind, profile, side);
}
