// ===== src/render/mesh/HobgoblinArmor.js =====
// Structured metal armor for hobgoblins. Replaces the tattered cloth that
// goblins wear: a cuirass, shoulder pauldrons, a metal belt, a hanging
// cloth skirt, and a metal helmet. Team colour lives on the cloth skirt,
// matching the goblin convention that the cloth carries team identity.
//
// WHY A SEPARATE MODULE
// HobgoblinBodyBuilder owns anatomy: proportions, posture, silhouette.
// Armor is costume and must not know a hobgoblin's leg length. This module
// therefore asks the wearer for measurements only — the waist line, the
// chest profile, the head anchor — and can dress any biped with them.
//
// WHY TWO ENTRY POINTS FOR THE METAL PIECES
// The hobgoblin torso is two lathes: a vertical pelvis and a tilted chest
// (see HobgoblinBodyBuilder). The cuirass and pauldrons belong to the
// tilted chest and are returned in the slouch pivot's LOCAL space. The
// belt and helmet belong to the vertical frame and are returned in body
// space. The caller parents each piece to the right group — this module
// never guesses at the wearer's rig.
//
// MERGE STRATEGY
// Cuirass + pauldrons share the metal material and merge into one mesh in
// the pivot's local frame. Belt + helmet share the metal material and are
// both in body space, so they merge into a second mesh. The cloth skirt is
// a single mesh in body space. Net: three armor meshes per hobgoblin, not
// seven.
//
// Geometries are cached (see MeshCache.js). Materials are cached too — the
// metal is uniform across every hobgoblin, and there are only two team
// colours in the game. This means rebuildModel() does NOT need to dispose
// anything here, matching the shared-resource discipline MeshCache enforces.
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeGeometries, partMatrix } from './MeshMerge.js';
import { flat } from './BlockyHead.js';

// --- materials -------------------------------------------------------------

// Dark steel. Flat Lambert; the read at battle zoom is "military kit", not
// metal specularity.
export function getHobgoblinMetalMaterial(hex = 0x50505a) {
  return cachedMaterial(`hobgoblin.metalMat.${hex}`, () =>
    new THREE.MeshLambertMaterial({ color: hex }));
}

// Team-coloured cloth for the skirt. Slightly darkened so it reads as dyed
// wool, not as a bright banner. Double-sided because the skirt is an open
// shell.
export function getHobgoblinClothMaterial(teamColor, shade = 0.82) {
  return cachedMaterial(`hobgoblin.clothMat.${teamColor}.${shade}`, () =>
    new THREE.MeshLambertMaterial({
      color: new THREE.Color(teamColor).multiplyScalar(shade),
      side: THREE.DoubleSide
    }));
}

// --- torso armor (pivot-local space) ---------------------------------------

// Cuirass + pauldrons, merged into one mesh in the slouch pivot's local
// frame. The cuirass is a partial lathe that follows the wearer's own
// chest profile, so it hugs a tapering torso exactly. phiStart/phiLength
// leave the back open — the skin shows through, which reads as
// armor-over-cloth rather than a solid metal barrel.
//
// profile is the wearer's UPPER profile (pivot-local), the same array the
// body lathe is built from. yFrom/yTo are pivot-local heights.
//
// Pauldrons sit on the shoulders at the top of the profile, one per side.
// Each is a squashed hemisphere tilted outward so it reads as a pad, not a
// ball.
export function createHobgoblinTorsoArmor(metalMat, {
  profile, pad, yFrom, yTo,
  pauldronY, pauldronX, pauldronRadius,
  cachePrefix
}) {
  const geo = cachedGeometry(`${cachePrefix}.torsoArmorGeo`, () => {
    const entries = [];

    const slice = offsetProfileSlice(profile, yFrom, yTo, pad);
    if (slice.length >= 2) {
      entries.push({
        // Full wrap: the back is plated too, so the skin never shows there.
        geometry: new THREE.LatheGeometry(slice, 24)
      });
    }

    for (const side of [-1, 1]) {
      entries.push({
        geometry: new THREE.SphereGeometry(
          pauldronRadius, 10, 6,
          0, Math.PI * 2, 0, Math.PI * 0.62
        ),
        // Sits on the shoulder, outside the cuirass edge, so it never cuts
        // into the chest or the arm line.
        matrix: partMatrix(side * (pauldronX + 0.012), pauldronY + 0.01, 0, 0, 0, side * -0.55)
      });
    }

    return mergeGeometries(entries);
  });
  return new THREE.Mesh(geo, metalMat);
}

// --- body-space armor (belt + helmet) --------------------------------------

// Metal belt and helmet, merged into one mesh in body space. Both share the
// metal material and neither rotates with the chest pivot, so they can be
// merged without a transform seam.
//
// headY / headRadius / headZ describe the head anchor; the helmet seats a
// hemisphere cap on the head with a brow ridge above the eyes. Ears are
// left exposed — the cheek flare stops short of them.
//
// NO NASAL GUARD. The hobgoblin has a prominent nose that reaches well
// below the helmet dome; a nasal guard plate along the face would
// intersect it. The brow ridge is the only facial trim, and it sits
// above the eyes with clearance.
export function createHobgoblinBodyArmor(metalMat, {
  beltY, beltRadius,
  headY, headRadius, headZ,
  cachePrefix,
  helm = 'plain',
  blocky = false
}) {
  // Tier 0: the flat brow box poked out of the faceted dome as small blocks on
  // its sides. A faceted rim band round the dome takes its place, and the cheek
  // plates (if any) sit against the block head.
  const key = `${cachePrefix}.bodyArmorGeo.${helm}`;
  // The belt is first; everything after it is the helmet.
  const build = () => {
    const brow = blocky
      ? {
        geometry: flat(new THREE.CylinderGeometry(headRadius + 0.027, headRadius + 0.027, 0.03, 10, 1, true)),
        matrix: partMatrix(0, headY + 0.016, headZ)
      }
      : {
        geometry: new THREE.BoxGeometry(0.200, 0.026, 0.040),
        matrix: partMatrix(0, headY + 0.035, headZ + headRadius * 0.85)
      };
    return [
      // Belt: a solid ring at the waist, slightly proud of the torso.
      {
        geometry: new THREE.CylinderGeometry(
          beltRadius, beltRadius, 0.06, 10, 1, true
        ),
        matrix: partMatrix(0, beltY, 0)
      },
      ...helmFitting(helm, headY, headRadius, headZ, blocky),
      // Helmet dome, seated on the head.
      {
        geometry: new THREE.SphereGeometry(
          headRadius + 0.022, 10, 6,
          0, Math.PI * 2, 0, Math.PI / 2
        ),
        matrix: partMatrix(0, headY, headZ)
      },
      // Brow ridge: a thin band above the eyes.
      brow
    ];
  };
  const mesh = new THREE.Mesh(cachedGeometry(key, () => mergeGeometries(build())), metalMat);
  mesh.userData.goreSplit = () => ({
    stays: cachedGeometry(`${key}.belt`, () => mergeGeometries(build().slice(0, 1))),
    head: cachedGeometry(`${key}.helm`, () => mergeGeometries(build().slice(1)))
  });
  return mesh;
}

// Small helmet fittings that tell one soldier from the next without changing
// the silhouette: a low crest ridge, hinged cheek plates, or a short spike.
function helmFitting(helm, headY, headRadius, headZ, blocky = false) {
  const top = headY + headRadius + 0.022;
  if (helm === 'crest') {
    return [{
      geometry: new THREE.BoxGeometry(0.030, 0.050, 0.220),
      matrix: partMatrix(0, top + 0.005, headZ)
    }];
  }
  if (helm === 'spike') {
    return [{
      geometry: new THREE.ConeGeometry(0.024, 0.085, 5),
      matrix: partMatrix(0, top + 0.030, headZ)
    }];
  }
  if (helm === 'cheeks') {
    return [-1, 1].map(side => ({
      geometry: new THREE.BoxGeometry(0.026, 0.085, 0.075),
      matrix: partMatrix(side * (blocky ? 0.158 : headRadius + 0.012), headY - 0.045, headZ + 0.050)
    }));
  }
  return [];
}

// --- cloth skirt (team-colour carry) ---------------------------------------

// Team-coloured cloth skirt hanging from the belt. A short tapered open
// cylinder — shorter and cleaner than the goblin loincloth, so it reads as
// a uniform tunic rather than as rags. Front-and-back coverage only:
// phiStart/phiLength leave the sides open so the legs swing free.
export function createHobgoblinSkirt(clothMat, {
  beltY, beltRadius, length, flare, cachePrefix
}) {
  const geo = cachedGeometry(`${cachePrefix}.skirtGeo`, () =>
    new THREE.CylinderGeometry(
      beltRadius * 1.02, beltRadius * flare,
      length, 10, 1, true,
      -Math.PI * 0.65, Math.PI * 1.3
    ));
  const mesh = new THREE.Mesh(geo, clothMat);
  mesh.position.y = beltY - length / 2 - 0.02;
  return mesh;
}

// --- profile helpers -------------------------------------------------------

// Radius of a lathe profile at an arbitrary height, by linear interpolation
// between the two vertices that bracket it. Returns 0 outside the profile.
function profileRadiusAt(profile, y) {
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

// Slice the profile between two heights and push every point outward by
// `pad`. The endpoints are interpolated so the drape's top and bottom edges
// land exactly where the caller asked. Zero-radius vertices (the profile's
// closed caps) are dropped.
function offsetProfileSlice(profile, yFrom, yTo, pad) {
  const slice = [new THREE.Vector2(profileRadiusAt(profile, yFrom) + pad, yFrom)];
  for (const point of profile) {
    if (point.y > yFrom && point.y < yTo && point.x > 0) {
      slice.push(new THREE.Vector2(point.x + pad, point.y));
    }
  }
  slice.push(new THREE.Vector2(profileRadiusAt(profile, yTo) + pad, yTo));
  return slice;
}