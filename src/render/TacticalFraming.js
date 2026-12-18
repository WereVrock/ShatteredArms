// ===== TacticalFraming.js =====
// Pure helpers for the tactical (map) view: when it takes over from the
// normal camera and how the camera frames the whole battlefield from straight
// above. No THREE, no DOM. SceneSetup moves the camera, TacticalView draws.
import { CombatConfig } from '../config/CombatConfig.js';
import { ZOOM_MAX } from './ViewRange.js';

// Camera distance where the blend towards the tactical pose starts / ends.
// Past TACTICAL_FULL the camera is the tactical camera (the player's own
// distance just means "still zoomed out"; wheel in to come back).
export const TACTICAL_START = 300;
export const TACTICAL_FULL = 380;

// Share of the screen the map may use (the rest is margin for the HUD).
const FRAME_FILL = 0.93;

// 0 = normal camera, 1 = tactical camera. Smoothstep over the distance.
export function tacticalBlendFor(distance) {
  const t = Math.max(0, Math.min(1, (distance - TACTICAL_START) / (TACTICAL_FULL - TACTICAL_START)));
  return t * t * (3 - 2 * t);
}

// The battlefield rectangle the tactical view shows: the generated terrain
// region, kept inside the playable bounds (nothing past them is real ground).
export function tacticalRect(terrain) {
  const mb = CombatConfig.mapBounds;
  const r = (terrain && terrain.region) || mb;
  const minX = Math.max(mb.minX, r.minX), maxX = Math.min(mb.maxX, r.maxX);
  const minZ = Math.max(mb.minZ, r.minZ), maxZ = Math.min(mb.maxZ, r.maxZ);
  return {
    minX, maxX, minZ, maxZ,
    cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2,
    hw: (maxX - minX) / 2, hh: (maxZ - minZ) / 2
  };
}

// Height above the field centre that fits the whole rectangle on screen when
// the view is rotated by `yaw` (screen right = (cos yaw, -sin yaw)).
export function tacticalFitDistance(rect, yaw, aspect, fovDeg) {
  // Independent of yaw: the whole field's circumscribed circle must fit, so
  // rotating the view spins the map about a fixed point without zoom pulsing.
  const R = Math.hypot(rect.hw, rect.hh);
  const tanV = Math.tan((fovDeg * Math.PI / 180) / 2);
  return R / (tanV * Math.min(1, Math.max(0.2, aspect))) / FRAME_FILL;
}

// World radius round the field centre that the tactical camera can show at
// zoom 1 (screen corners). The backdrop picture must reach at least this far.
export function tacticalCoverRadius(rect, aspect, fovDeg) {
  const d = tacticalFitDistance(rect, 0, aspect, fovDeg);
  const halfH = d * Math.tan((fovDeg * Math.PI / 180) / 2);
  return Math.hypot(halfH, halfH * aspect);
}

// Zoom inside the tactical view: 1 shows the whole field (camera distance at
// ZOOM_MAX), wheeling in raises it up to TACTICAL_ZOOM_MAX at TACTICAL_FULL.
export const TACTICAL_ZOOM_MAX = 4;
export function tacticalZoomFor(distance) {
  const t = Math.max(0, Math.min(1, (ZOOM_MAX - distance) / (ZOOM_MAX - TACTICAL_FULL)));
  return 1 + (TACTICAL_ZOOM_MAX - 1) * t;
}

// Centre the tactical camera may take so the view never leaves the field:
// `want` is the player's pan target, `height` the camera height.
export function tacticalCenter(rect, want, height, yaw, aspect, fovDeg) {
  const tanV = Math.tan((fovDeg * Math.PI / 180) / 2);
  const halfH = height * tanV, halfW = halfH * aspect;
  // Yaw-independent extent (view's circumscribed circle) so the pan limit does
  // not slide the centre while the player rotates.
  const ex = Math.hypot(halfW, halfH), ez = ex;
  const clampAxis = (v, mid, half, ext) => ext >= half ? mid : Math.max(mid - half + ext, Math.min(mid + half - ext, v));
  return { x: clampAxis(want.x, rect.cx, rect.hw, ex), z: clampAxis(want.z, rect.cz, rect.hh, ez) };
}
