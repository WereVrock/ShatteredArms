// ===== TerrainMountains.js =====
// Massifs for biomes that set `mountains` in BiomeConfig (highland). Added to
// the hill height inside TerrainHeightGenerator.generate, so water carving,
// ground painting and the cliff ridge pass all see the final heights.
//
// Shape: a low-frequency mask picks a few separate massifs (the rest of the
// map keeps the normal hills and flats); a ridged noise on top gives crests
// and saddles instead of smooth domes. A clearance around both armies keeps
// the deployment ground ordinary hill country: mountains are places to fight
// round, not to start on.
import { fbm } from './TerrainNoise.js';

const DEFAULT_FOCUS = { a: { x: 0, z: -55 }, b: { x: 0, z: 55 } };

function smoothstep(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export const TerrainMountains = {
  // cfg: { peak, freq, from, to, clear, clearFade }
  // scale: preset factor (open map = fewer/lower, rough = more).
  heightAt(x, z, seed, cfg, scale, focus) {
    const f = focus || DEFAULT_FOCUS;
    const d = Math.min(Math.hypot(x - f.a.x, z - f.a.z), Math.hypot(x - f.b.x, z - f.b.z));
    const away = smoothstep(cfg.clear, cfg.clear + cfg.clearFade, d);
    if (away <= 0) return 0;
    const m = fbm(x * cfg.freq, z * cfg.freq, seed * 13 + 5);
    const mask = smoothstep(cfg.from - 0.04 * (scale - 1), cfg.to - 0.04 * (scale - 1), m);
    if (mask <= 0) return 0;
    // Ridged detail: 1 on a crest line, 0 in the saddles between.
    const n = fbm(x * cfg.freq * 3.2, z * cfg.freq * 3.2, seed * 17 + 9);
    const ridged = 1 - Math.abs(2 * n - 1);
    const crest = 0.55 + 0.45 * ridged * ridged;
    return cfg.peak * scale * Math.pow(mask, 1.15) * crest * away;
  }
};
