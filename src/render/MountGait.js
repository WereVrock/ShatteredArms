// Gallop (run) cycle for horses, skeleton horses, beast mounts and war
// hounds: pure pose maths, writes only the transforms it is handed.
// Chargobs keep their own heavy walk and are not listed here.

// stride: ground covered per gallop cycle (world units).
// front / hind: leg swing (rad). tuck: leg shortening while swinging forward
// (reads as a bent knee). pitch: body rocking (rad). bob: body lift.
const PROFILES = {
  horse: { stride: 1.45, front: 0.90, hind: 0.78, tuck: 0.30, pitch: 0.10, bob: 0.11 },
  hound: { stride: 0.95, front: 1.15, hind: 1.05, tuck: 0.32, pitch: 0.17, bob: 0.10 },
  beast: { stride: 1.60, front: 0.70, hind: 0.60, tuck: 0.20, pitch: 0.08, bob: 0.08 }
};

const MAX_STRIDES_PER_SECOND = 3.2;
// The two legs of one pair land slightly apart, not as one.
const PAIR_SPLIT = 0.45;
const FRONT_LAG = 0.35;

export function gaitProfileFor(mountType) {
  if (mountType === 'hound') return PROFILES.hound;
  if (mountType === 'beast') return PROFILES.beast;
  return PROFILES.horse;
}

export function advanceGallopPhase(phase, profile, speed, dt) {
  const rate = Math.min(MAX_STRIDES_PER_SECOND, speed / profile.stride);
  return phase + rate * dt * Math.PI * 2;
}

const _out = { pitch: 0, bob: 0 };

// Blends the gallop over whatever the legs already hold (the trot).
// g: 0 = trot only, 1 = full gallop. Returns the body pitch and lift.
export function applyGallop(legs, phase, g, profile) {
  if (legs) {
    leg(legs.fl, phase - FRONT_LAG, -profile.front, g, profile);
    leg(legs.fr, phase - FRONT_LAG - PAIR_SPLIT, -profile.front, g, profile);
    leg(legs.bl, phase, profile.hind, g, profile);
    leg(legs.br, phase - PAIR_SPLIT, profile.hind, g, profile);
  }
  // Nose dips as the front legs take the weight; highest while gathered.
  _out.pitch = g * profile.pitch * Math.cos(phase - 0.3);
  _out.bob = g * profile.bob * Math.max(0, -Math.sin(phase - 0.2));
  return _out;
}

function leg(pivot, phase, swing, g, profile) {
  if (!pivot) return;
  const target = Math.sin(phase) * swing;
  pivot.rotation.x += (target - pivot.rotation.x) * g;
  // Rotation falling = foot travelling forward: that leg is folded.
  const forward = Math.max(0, -Math.cos(phase) * Math.sign(swing));
  pivot.scale.y = 1 - profile.tuck * forward * g;
}
