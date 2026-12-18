// ===== src/render/mesh/GoblinClothSway.js =====
// Soft cloth motion for the goblin waist fringe and loincloth.
//
// The garments are shared cached geometries (one per body shape), drawn by the
// SoldierInstancer. Like ClothSheet, this module rewrites those geometries'
// vertices once per animation frame from its own rAF loop, so views and the
// instancer need no per-soldier work. Each vertex has a hang weight: 0 at the
// belt (never moves), 1 at the free hem. The hem swings OUTWARD only (never
// into the body, so nothing clips the legs) and ripples along its width.
//
// Goblins that share a body shape would sway in lockstep, so a garment is
// built in a few phase SLOTS (picked from the soldier seed). Slots are only
// made while the setting is on; with it off every goblin shares slot 0.
//
// Switch: Settings -> Graphics -> Cloth physics = On (GraphicsMode.goblinClothPhysics;
// 'flags' and 'none' keep them still). Static cloth or disabled animations = rest pose.
import { GraphicsMode } from '../GraphicsMode.js';

export const SWAY_SLOTS = 3;

const _entries = [];
let _loopRunning = false;
let _lastT = null;
let _atRest = false;

export function swayEnabled() {
  return GraphicsMode.goblinClothPhysics
    && !GraphicsMode.staticCloth && !GraphicsMode.disableAnimations;
}

// Phase slot for a soldier seed (0 when the setting is off, so no extra
// geometry copies are made).
export function swaySlot(seed) {
  if (!GraphicsMode.goblinClothPhysics) return 0;
  const s = Number.isFinite(seed) ? Math.abs(seed | 0) : 0;
  return s % SWAY_SLOTS;
}

// opts: attachY (height above which cloth is fixed), hang (distance below
// attachY where the weight reaches 1), amp (outward swing at the hem, model
// units), slot (phase offset). Remembers the rest pose; returns geometry.
export function registerSway(geometry, { attachY, hang, amp, slot = 0 }) {
  const pos = geometry.attributes.position;
  const n = pos.count;
  const rest = new Float32Array(pos.array);          // copy: the rest pose
  const weight = new Float32Array(n);
  const dir = new Float32Array(n * 2);               // outward xz
  const phase = new Float32Array(n);
  let moving = 0;
  for (let i = 0; i < n; i++) {
    const x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2];
    const w = Math.max(0, Math.min(1, (attachY - y) / hang));
    weight[i] = w * (0.35 + 0.65 * w);               // soft curve: stiff at the belt, free at the hem
    if (weight[i] > 0.001) moving++;
    const len = Math.hypot(x, z) || 1;
    dir[i * 2] = x / len; dir[i * 2 + 1] = z / len;
    phase[i] = slot * 2.09 + Math.atan2(x, z) * 1.3 + y * 9;
  }
  if (!moving) return geometry;
  _entries.push({ geometry, rest, weight, dir, phase, amp });
  geometry.computeBoundingSphere();
  if (geometry.boundingSphere) geometry.boundingSphere.radius += amp * 1.5;
  startLoop();
  return geometry;
}

function writeFrame(e, t) {
  const pa = e.geometry.attributes.position.array;
  const { rest, weight, dir, phase, amp } = e;
  const n = weight.length;
  for (let i = 0; i < n; i++) {
    const w = weight[i];
    const k = i * 3;
    if (w < 0.001) continue;
    const a = phase[i];
    // Two beats plus a slow gust: reads as cloth in a breeze, not as breathing.
    const gust = 0.5 + 0.5 * Math.sin(t * 0.55 + a * 0.4);
    const out = amp * w * (0.25 + 0.40 * Math.sin(t * 2.4 + a) * 0.5 + 0.40 * gust
      + 0.25 * Math.sin(t * 5.3 + a * 1.9) * 0.5 + 0.10);
    const side = amp * 0.65 * w * Math.sin(t * 3.1 + a * 1.7 + 1.0);
    const nx = dir[i * 2], nz = dir[i * 2 + 1];
    pa[k] = rest[k] + nx * out + nz * side;
    pa[k + 1] = rest[k + 1] + out * 0.35;            // hem lifts as it swings out
    pa[k + 2] = rest[k + 2] + nz * out - nx * side;
  }
  e.geometry.attributes.position.needsUpdate = true;
}

function writeRest(e) {
  e.geometry.attributes.position.array.set(e.rest);
  e.geometry.attributes.position.needsUpdate = true;
}

// Writes every registered garment for time `seconds`. The loop calls it;
// previews on a hidden page can call it directly.
export function stepGoblinCloth(seconds) {
  if (!swayEnabled()) {
    if (!_atRest) { for (const e of _entries) writeRest(e); _atRest = true; }
    return;
  }
  if (seconds === _lastT && !_atRest) return;        // already done this frame
  _lastT = seconds;
  _atRest = false;
  for (const e of _entries) writeFrame(e, seconds);
}

function tick(nowMs) {
  stepGoblinCloth(nowMs / 1000);
  requestAnimationFrame(tick);
}

function startLoop() {
  if (_loopRunning || typeof requestAnimationFrame !== 'function') return;
  _loopRunning = true;
  requestAnimationFrame(tick);
}
