// ===== src/render/mesh/GoblinBodyBuilder.js =====
// Goblin body: a slender, forward-slouched torso built as TWO separate
// lathes meeting at a waist pivot, an oversized round head thrust forward
// of the shoulders, a long droopy nose, and two long blade-like ears
// angled down and back. Built from primitives with no external assets.
//
// POSTURE: a slouch is a bend at the WAIST. The pelvis and belly stay over
// the feet (lower lathe, vertical); the chest folds forward (upper lathe,
// parented to a pivot at the waist, tilted by GOBLIN_SLOUCH_RAD) with a
// small hump. The legs stay neutral because the walk cycle drives them.
//
// PER-GOBLIN LOOK (see GoblinLook.js)
// Skin shade, head shape (ears, nose, size, tilt) and a few dirty rags are
// rolled per goblin from a seed. The team colour stays on the waist rags
// and loincloth (the body is mostly race green, so the cloth is where team
// identity survives). The head is its own mesh (shared head-variant
// geometry) under a Group carrying the per-goblin size/tilt; it uses the
// same skin material as the body, so SoldierView tints them together.
//
// HELMETS: goblins do NOT wear helmets (see the note in UnitTypes.js).
//
// Geometries are cached (see MeshCache.js). The body material stays
// per-instance because SoldierView tints it toward black as HP drops.
import * as THREE from 'three';
import { cachedGeometry } from './MeshCache.js';
import { clothMaterial } from './GoblinCloth.js';
import { createTeamMarks } from './GoblinTeamMarks.js';
import { mergeGeometries, partMatrix } from './MeshMerge.js';
import {
  createRagMaterial,
  createWaistRags,
  createLoincloth,
  profileRadiusAt,
  BELT_RADIUS_SCALE
} from './GoblinRags.js';
import {
  GOBLIN_HEAD_RADIUS,
  rollGoblinLook,
  rollGoblinBuild,
  goblinSkinColor,
  addGoblinHead,
  goblinChestRag
} from './GoblinLook.js';
import { GOBLIN_BUILDS } from './goblinBodies/index.js';

// --- body builds -----------------------------------------------------------
// Every silhouette lives in its own file under goblinBodies/, assembled there
// into GOBLIN_BUILDS. All builds share every other per-goblin roll (skin,
// head, kit); rollGoblinBuild (GoblinLook.js) picks one per goblin, so a
// single unit shows a mixed pack. Feet stay on the ground in every build:
// hipY is always thighLength + shinLength.

// --- torso geometry --------------------------------------------------------

const GOBLIN_PELVIS_HALF_HEIGHT = 0.04;

// --- per-build derived numbers ---------------------------------------------
// Waist and torso heights are measured from the hip line, so a build with a
// lower hip keeps its proportions instead of sinking into its own legs. The
// head position is derived here and never written by hand: changing the
// slouch without moving the top would tear the head off the shoulders.
//
// The head offset and the wrap sizes live in GOBLIN_BUILDS above; only the
// offset's forward nudge is shared.

const GOBLIN_HEAD_FORWARD_EXTRA = 0.025;

// SoldierModelComposer places weapons and the quiver from a per-race anchor
// table, and those heights were authored on the stock tall build. Every body
// publishes its own factor (m.topY / TALL_TOP_Y) so a runt grips its club at
// its own hand height instead of at its ear.
export const TALL_TOP_Y = goblinBuildMetrics(GOBLIN_BUILDS.tall).topY;

export function goblinBuildMetrics(build) {
  const waistY = build.hipY + build.waistAboveHip;
  const upperHeight = build.torsoTopAboveHip - build.waistAboveHip;
  const topY = waistY + upperHeight * Math.cos(build.slouch);
  const topZ = upperHeight * Math.sin(build.slouch);
  return {
    ...build,
    waistY,
    upperHeight,
    lowerTopY: build.hipY + build.lowerTopAboveHip,
    torsoBottomY: build.hipY - GOBLIN_PELVIS_HALF_HEIGHT,
    topY,
    topZ,
    headY: topY + GOBLIN_HEAD_RADIUS * 0.60,
    headZ: topZ + GOBLIN_HEAD_FORWARD_EXTRA
  };
}

// --- lathe profiles --------------------------------------------------------

const GOBLIN_TORSO_RADIAL_SEGMENTS = 10;
const GOBLIN_TORSO_SEGMENTS_ROUND = 14;   // LOD 1000

// Radii scale with the build's torso width, the belly rings with the lower
// torso's own height: the stock build's rings sit 0.10 and 0.18 above its
// pelvis, which is most of a runt's lower torso, so a fixed offset pushed
// them past lowerTopY and folded the lathe back on itself.
export function goblinLowerProfile(m, round = false) {
  const b = m.torsoBottomY;
  const s = m.torsoScale;
  const h = m.lowerTopY - b;
  // round (LOD 1000): a domed underside, never lower than the flat one, so the
  // body seen from the side has no hard rim.
  const base = round ? [
    new THREE.Vector2(0.000, b),
    new THREE.Vector2(0.045 * s, b + 0.002),
    new THREE.Vector2(0.085 * s, b + 0.014),
    new THREE.Vector2(0.100 * s, b + 0.035)
  ] : [
    new THREE.Vector2(0.000, b),
    new THREE.Vector2(0.100 * s, b)
  ];
  return [
    ...base,
    new THREE.Vector2(0.110 * s, b + h * 0.40),
    new THREE.Vector2(0.100 * s, b + h * 0.72),
    new THREE.Vector2(0.090 * s, m.lowerTopY),
    new THREE.Vector2(0.000, m.lowerTopY)
  ];
}

export function goblinUpperProfile(m, round = false) {
  const h = m.upperHeight;
  const s = m.torsoScale;
  // round (LOD 1000): the flat base disc is tilted by the slouch and showed as
  // a hard flat edge on the back; a rounded base sinks into the belly instead.
  const base = round ? [
    new THREE.Vector2(0.000, -0.030),
    new THREE.Vector2(0.050 * s, -0.027),
    new THREE.Vector2(0.088 * s, -0.012),
    new THREE.Vector2(0.100 * s, 0.012)
  ] : [
    new THREE.Vector2(0.000, 0),
    new THREE.Vector2(0.100 * s, 0)
  ];
  return [
    ...base,
    new THREE.Vector2(0.092 * s, h * 0.25),
    new THREE.Vector2(0.080 * s, h * 0.55),
    new THREE.Vector2(0.063 * s, h * 0.85),
    new THREE.Vector2(0.050 * s, h),
    new THREE.Vector2(0.000, h)
  ];
}

// LOD 1000: the belt and loincloth start at the hips instead of the waist and
// hang past the groin. Radius is read off the belly lathe at that height.
const LOD1000_RAG_TOP = 0.52;     // fraction of waistAboveHip
const LOD1000_RAG_LENGTH = 0.80;
const LOD1000_RAG_ARC = 1.3;      // flaps wrap further round the hips  // x the build's loinclothLength (shorter: starts lower)
function ragFrame(m, lod1000) {
  if (!lod1000) return { waistY: m.waistY, waistRadius: m.waistRadius, lengthScale: m.loinclothLength, arc: m.loinclothArc };
  const waistY = Math.max(m.torsoBottomY + 0.05, m.hipY + m.waistAboveHip * LOD1000_RAG_TOP);
  const r = profileRadiusAt(goblinLowerProfile(m), waistY) || m.waistRadius;
  // The belt rides at waistRadius * BELT_RADIUS_SCALE: size it to the belly plus
  // a thin gap so it hugs the body instead of standing off it like a ring. The
  // flap length is in waistRadius units, so keep its real length.
  const wr = (r + 0.012) / BELT_RADIUS_SCALE;
  return { waistY, waistRadius: wr, lengthScale: m.loinclothLength * LOD1000_RAG_LENGTH * r / wr,
    arc: m.loinclothArc * LOD1000_RAG_ARC };
}

const HUMP_LOCAL_Z = -0.030;

// Cache prefixes live in goblinBodies/: the stock build keeps the bare
// 'goblin' namespace and every other build gets its own, so no two builds can
// share a lathe by accident.

// --- builder ---------------------------------------------------------------

// seed: any integer (SoldierView passes soldier.id). Omit for a random look.
// blocky: tier 0 faceted head (see BlockyHead.js).
export function createGoblinBody(color, seed, blocky = false, lod1000 = false) {
  const look = rollGoblinLook(seed);
  const buildName = rollGoblinBuild(seed);
  const m = goblinBuildMetrics(GOBLIN_BUILDS[buildName]);
  const cachePrefix = m.cachePrefix;
  const group = new THREE.Group();

  // Per-instance: SoldierView tints this toward black as HP drops.
  const mat = new THREE.MeshLambertMaterial({ color: goblinSkinColor(color, look) });

  // The rags are dirty scavenged cloth in the goblin's own colour; the team
  // colour rides on marks sewn onto them (GoblinTeamMarks) and the chest sash.
  const ragMat = clothMaterial(look.wrapColor);
  const teamMat = createRagMaterial(color);

  // Lower torso FIRST (the instancer's flicker audit uses the first emitted
  // mesh as the body origin), then the head group.
  addLowerTorso(group, mat, m, cachePrefix, lod1000);
  const headResult = addGoblinHead(
    group, mat, look, m.headY, m.headZ, { wrap: true, blocky });
  const extraTemplates = [...headResult.templates];

  const rag = ragFrame(m, lod1000);
  group.add(createWaistRags(ragMat, {
    waistY: rag.waistY,
    waistRadius: rag.waistRadius,
    cachePrefix,
    seed,
    kit: look.kit.rags
  }));

  group.add(createLoincloth(ragMat, {
    waistY: rag.waistY,
    waistRadius: rag.waistRadius,
    cachePrefix,
    seed,
    kit: look.kit.rags,
    lengthScale: rag.lengthScale,
    arcRad:      rag.arc,
    flare:       m.loinclothFlare,
    cover:       lod1000
  }));

  group.add(createTeamMarks(teamMat, {
    waistY: rag.waistY,
    waistRadius: rag.waistRadius,
    cachePrefix,
    seed,
    kit: look.kit.rags,
    lengthScale: rag.lengthScale,
    arcRad:      rag.arc,
    flare:       m.loinclothFlare,
    cover:       lod1000
  }));

  // Upper torso + hunch inside the slouch pivot, plus an optional rag over
  // one side of the chest (pivot-local space, follows the slouch).
  const pivot = addUpperTorsoAndHunch(group, mat, m, cachePrefix, lod1000);
  const upperProfile = goblinUpperProfile(m);
  const chest = goblinChestRag(look, upperProfile, cachePrefix, teamMat);
  if (chest) {
    pivot.add(chest.mesh);
    if (chest.template) extraTemplates.push(chest.template);
  }

  addGoblinLegs(group, mat, m, cachePrefix);

  group.userData.baseMaterial = mat;
  group.userData.ragMaterial = ragMat;
  group.userData.teamMaterial = teamMat;
  // SoldierModelComposer.attachStaticLegs bakes walk-pose legs and caches the
  // result per body shape; tall and squat legs are different lengths, so the
  // build name has to travel with the body.
  group.userData.buildName = buildName;
  // Height and width factors for the weapon/quiver anchors in
  // SoldierModelComposer: its anchor tables were authored on the stock build,
  // so both factors are exactly 1 there. Without the width one a hulk (1.38x)
  // wears its quiver inside its back and a lean build (0.86x) grips its club
  // clear of its own hand.
  group.userData.anchorScaleY = m.topY / TALL_TOP_Y;
  group.userData.anchorScaleX = m.torsoScale;
  // The officer kit (OfficerInsignia.js) is authored in the stock build's
  // frame: its harness vest, captain's plate and collar are hard-coded to a
  // 0.26-tall upper torso over a 0.40 waist. A runt's is 0.19 over 0.26, so a
  // kit cut for the tall build rides up its shortened torso and lands on its
  // head. These plain numbers let the kit re-cut itself per build — it stays
  // one cached geometry per (rank, build).
  group.userData.officerBuild = {
    name: buildName,
    waistY: m.waistY,
    upperHeight: m.upperHeight,
    torsoScale: m.torsoScale,
    slouch: m.slouch,
    headY: m.headY,
    headZ: m.headZ,
    // [body-space height, radius] pairs of the upper torso this body draws,
    // apex dropped: the harness vest lies on this profile, so it follows the
    // skin on every build instead of hovering off it.
    torso: upperProfile.slice(1, -1).map((v) => [m.waistY + v.y, v.x])
  };
  // Shared rag templates SoldierView HP-tints (see _extraTints).
  group.userData.tintTemplates = extraTemplates;
  return group;
}

// --- lower torso (body-space skin mesh) ------------------------------------

function addLowerTorso(group, mat, m, cachePrefix, round = false) {
  const geo = cachedGeometry(`${cachePrefix}.lowerSkinGeo${round ? 'Round' : ''}`, () =>
    new THREE.LatheGeometry(goblinLowerProfile(m, round),
      round ? GOBLIN_TORSO_SEGMENTS_ROUND : GOBLIN_TORSO_RADIAL_SEGMENTS));
  group.add(new THREE.Mesh(geo, mat));
}

// --- upper torso + hunch (slouch-pivot-local skin mesh) --------------------

function addUpperTorsoAndHunch(group, mat, m, cachePrefix, round = false) {
  const pivot = new THREE.Group();
  pivot.position.set(0, m.waistY, 0);
  pivot.rotation.x = m.slouch;

  const geo = cachedGeometry(`${cachePrefix}.upperSkinGeo${round ? 'Round' : ''}`, () => {
    const humpGeo = new THREE.SphereGeometry(m.humpRadius, 8, 6);
    humpGeo.scale(1.20, 0.85, 0.95);

    return mergeGeometries([
      {
        geometry: new THREE.LatheGeometry(goblinUpperProfile(m, round),
          round ? GOBLIN_TORSO_SEGMENTS_ROUND : GOBLIN_TORSO_RADIAL_SEGMENTS)
      },
      {
        geometry: humpGeo,
        matrix: partMatrix(0, m.upperHeight - 0.07, HUMP_LOCAL_Z)
      }
    ]);
  });
  pivot.add(new THREE.Mesh(geo, mat));

  group.add(pivot);
  return pivot;
}

// --- legs ------------------------------------------------------------------

function addGoblinLegs(group, mat, m, cachePrefix) {
  const thighGeo = cachedGeometry(`${cachePrefix}.thighGeo`, () =>
    new THREE.CylinderGeometry(m.legRadius, m.legRadius, m.thighLength, 5));
  const shinGeo = cachedGeometry(`${cachePrefix}.shinGeo`, () =>
    new THREE.CylinderGeometry(m.legRadius, m.legRadius, m.shinLength, 5));

  const left = buildGoblinLeg(mat, thighGeo, shinGeo, -m.hipSpacing, m);
  group.add(left.hip);

  const right = buildGoblinLeg(mat, thighGeo, shinGeo, m.hipSpacing, m);
  group.add(right.hip);

  group.userData.legLeftPivot  = left.hip;
  group.userData.legRightPivot = right.hip;
  group.userData.legLeftKnee   = left.knee;
  group.userData.legRightKnee  = right.knee;
}

function buildGoblinLeg(mat, thighGeo, shinGeo, x, m) {
  const hip = new THREE.Group();
  hip.position.set(x, m.hipY, 0);

  const thigh = new THREE.Mesh(thighGeo, mat);
  thigh.position.y = -m.thighLength / 2;
  thigh.userData.noShadow = true;
  hip.add(thigh);

  const knee = new THREE.Group();
  knee.position.y = -m.thighLength;
  hip.add(knee);

  const shin = new THREE.Mesh(shinGeo, mat);
  shin.position.y = -m.shinLength / 2;
  shin.userData.noShadow = true;
  knee.add(shin);

  return { hip, knee };
}