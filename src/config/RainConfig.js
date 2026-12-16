// ===== RainConfig.js =====
// Per-biome rain odds. DATA ONLY, render only (the sim never reads it).
//
// Each battle rolls once: with probability `chance` a single shower happens.
// It starts after `startS` seconds (random in the range), lasts `lengthS`
// seconds, then stops for good. `early` is the odds it is already raining
// when the battle opens. `power` caps how hard it falls (0..1).
// Biomes missing here never rain.

export const RAIN_FADE_SECONDS = 9;

export const RainConfig = {
  marsh:     { chance: 0.60, startS: [5, 90],  lengthS: [70, 200], early: 0.25, power: [0.55, 1.0] },
  jungle:    { chance: 0.70, startS: [5, 70],  lengthS: [80, 220], early: 0.30, power: [0.7, 1.0] },
  woodland:  { chance: 0.45, startS: [10, 110], lengthS: [60, 180], early: 0.20, power: [0.45, 0.9] },
  river:     { chance: 0.38, startS: [10, 120], lengthS: [50, 150], early: 0.15, power: [0.4, 0.85] },
  grassland: { chance: 0.35, startS: [10, 120], lengthS: [50, 150], early: 0.15, power: [0.4, 0.85] },
  seaside:   { chance: 0.30, startS: [10, 120], lengthS: [40, 130], early: 0.15, power: [0.4, 0.8] },
  ruins:     { chance: 0.30, startS: [10, 120], lengthS: [50, 140], early: 0.10, power: [0.4, 0.85] },
  highland:  { chance: 0.25, startS: [10, 120], lengthS: [50, 140], early: 0.10, power: [0.4, 0.8] },
  steppes:   { chance: 0.10, startS: [20, 150], lengthS: [30, 80],  early: 0.05, power: [0.3, 0.6] },
  wasteland: { chance: 0.08, startS: [20, 150], lengthS: [30, 80],  early: 0.05, power: [0.3, 0.6] },
  oasis:     { chance: 0.05, startS: [20, 150], lengthS: [25, 60],  early: 0.0,  power: [0.3, 0.5] },
  arid:      { chance: 0.04, startS: [20, 150], lengthS: [25, 60],  early: 0.0,  power: [0.3, 0.5] }
  // volcanic: never (ash instead)
};
