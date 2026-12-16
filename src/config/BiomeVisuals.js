// ===== BiomeVisuals.js =====
// Per-biome visual identity. DATA ONLY.
//
// Density values are RELATIVE: high = thicker fog. The actual fog
// distance is computed by SceneSetup (in-game) or the test page (in
// test) from the CURRENT camera-to-target distance, so a zoomed-out
// overview still sees the whole map while a closeup has depth. Higher
// density shrinks that distance proportionally.
//
// `rock`: sRGB colour of boulders and rock ridges (DEFAULT_ROCK if absent).
// `ground.grass` is painted per cell, so mosaic maps keep each biome's grass.

export const DEFAULT_ROCK = 0x8b867c;

// Reference: 0.0015 (seaside) reads as a faint haze at the horizon.
// 0.0035 (jungle/marsh) reads as a soft atmosphere that does not hide
// the battlefield. Above 0.005 starts to obscure, which is not wanted.

export const BiomeVisuals = {
  // Bare patches read as dry earth, not beach sand.
  grassland: {
    ground: {
      sand: { color: [0x7e, 0x71, 0x47], alpha: 0.8 }
    }
  },

  woodland: {
    rock: 0x74786a,
    ground: {
      grass:       { color: [0x30, 0x4a, 0x22], alpha: 0.75 },
      forestFloor: { color: [0x1e, 0x2e, 0x14], alpha: 0.95 }
    },
    treeStyle: 'standard',
    water: { deep: [0x1c, 0x34, 0x3c], shallow: [0x3c, 0x5c, 0x58], sky: 0x7894a4, clarity: 0.45 },
    fog: { color: 0x2a3038, density: 0.0025 },
    sky: 0x18202a
  },

  marsh: {
    rock: 0x62664f,
    ground: {
      grass: { color: [0x44, 0x52, 0x30], alpha: 0.7 },
      mud:   { color: [0x3a, 0x30, 0x20], alpha: 0.95 }
    },
    treeStyle: 'standard',
    water: { deep: [0x20, 0x2a, 0x18], shallow: [0x45, 0x50, 0x2c], sky: 0x6e7a58, clarity: 0.12 },
    fog: { color: 0x3a4030, density: 0.0035 },
    sky: 0x2a3020,
    particles: 'marsh-bugs'
  },

  highland: {
    rock: 0x8d9094,
    ground: {
      grass: { color: [0x5a, 0x62, 0x48], alpha: 0.7 },
      rocky: { color: [0x8a, 0x88, 0x80], alpha: 0.9 }
    },
    treeStyle: 'standard',
    snowHeight: 9.0,
    water: { deep: [0x1c, 0x34, 0x44], shallow: [0x45, 0x66, 0x70], sky: 0x95a4bc, clarity: 0.7 },
    fog: { color: 0x6a7080, density: 0.0030 },
    sky: 0x505870,
    particles: 'snow'
  },

  arid: {
    rock: 0xa47b56,
    ground: {
      grass: { color: [0x94, 0x80, 0x52], alpha: 0.88 },
      sand:  { color: [0xc0, 0xa0, 0x70], alpha: 0.9 },
      rocky: { color: [0x9a, 0x80, 0x60], alpha: 0.9 },
      roadStone: { color: [0xa8, 0x90, 0x70], alpha: 0.92 }
    },
    treeStyle: 'standard',
    water: { deep: [0x30, 0x50, 0x60], shallow: [0x40, 0x60, 0x70] },
    fog: { color: 0x9a8060, density: 0.0020 },
    sky: 0x706050,
    particles: 'sand'
  },

  ruins: {
    rock: 0x8c857a,
    ground: {
      grass: { color: [0x4a, 0x48, 0x38], alpha: 0.7 },
      rocky: { color: [0x82, 0x7a, 0x70], alpha: 0.9 }
    },
    treeStyle: 'standard',
    water: { deep: [0x1e, 0x28, 0x30], shallow: [0x30, 0x3a, 0x42] },
    fog: { color: 0x4a4840, density: 0.0028 },
    sky: 0x3a3830
  },

  river: {
    rock: 0x7f827c,
    ground: {
      sand:  { color: [0x8c, 0x7e, 0x56], alpha: 0.85 },
      grass: { color: [0x42, 0x5a, 0x32], alpha: 0.75 }
    },
    treeStyle: 'standard',
    water: { deep: [0x1e, 0x48, 0x62], shallow: [0x45, 0x7c, 0x88], sky: 0x8fb2cc, clarity: 0.7 },
    fog: { color: 0x303840, density: 0.0020 },
    sky: 0x283848
  },

  steppes: {
    rock: 0x928566,
    ground: {
      grass:       { color: [0x8e, 0x85, 0x4c], alpha: 0.88 },
      forestFloor: { color: [0x80, 0x78, 0x48], alpha: 0.9 },
      sand:        { color: [0xab, 0x96, 0x66], alpha: 0.9 },
      rocky:       { color: [0x90, 0x88, 0x78], alpha: 0.9 }
    },
    treeStyle: 'dead',
    water: { deep: [0x30, 0x48, 0x50], shallow: [0x40, 0x58, 0x60] },
    fog: { color: 0x9a9060, density: 0.0025 },
    sky: 0x806040,
    particles: 'sand'
  },

  jungle: {
    rock: 0x55604a,
    ground: {
      grass:       { color: [0x27, 0x44, 0x20], alpha: 0.85 },
      forestFloor: { color: [0x1b, 0x2f, 0x17], alpha: 0.95 },
      mud:         { color: [0x28, 0x24, 0x18], alpha: 0.95 }
    },
    treeStyle: 'standard',
    water: { deep: [0x10, 0x2a, 0x1c], shallow: [0x2e, 0x50, 0x32], sky: 0x4a6a52, clarity: 0.15 },
    fog: { color: 0x1a2418, density: 0.0035 },
    sky: 0x0e1810,
    particles: 'mist'
  },

  wasteland: {
    rock: 0x7c6350,
    ground: {
      grass: { color: [0x68, 0x58, 0x40], alpha: 0.8 },
      sand:  { color: [0x90, 0x78, 0x58], alpha: 0.9 },
      rocky: { color: [0x72, 0x62, 0x50], alpha: 0.9 }
    },
    treeStyle: 'dead',
    water: { deep: [0x28, 0x28, 0x28], shallow: [0x38, 0x36, 0x34] },
    fog: { color: 0x6a5040, density: 0.0030 },
    sky: 0x4a3020
  },

  oasis: {
    rock: 0xb09068,
    ground: {
      grass: { color: [0x40, 0x70, 0x30], alpha: 0.85 },
      sand:  { color: [0xc8, 0xb0, 0x80], alpha: 0.9 },
      road:      { color: [0xa8, 0x88, 0x5c], alpha: 0.9 },
      roadStone: { color: [0xb4, 0x9a, 0x74], alpha: 0.9 }
    },
    treeStyle: 'standard',
    water: { deep: [0x14, 0x52, 0x66], shallow: [0x3e, 0x9a, 0x98], sky: 0x9cc4cc, clarity: 0.55 },
    fog: { color: 0x7a6850, density: 0.0015 },
    sky: 0x504030
  },

  seaside: {
    rock: 0x9a9484,
    ground: {
      grass: { color: [0x50, 0x68, 0x38], alpha: 0.75 },
      sand:  { color: [0xd8, 0xc8, 0x9a], alpha: 0.98 }
    },
    treeStyle: 'standard',
    water: { deep: [0x10, 0x42, 0x6c], shallow: [0x3c, 0x90, 0xa0], sky: 0x9cc6e4, clarity: 1 },
    fog: { color: 0x6090a0, density: 0.0012 },
    sky: 0x5080a8
  },

  // Volcanic Caldera. Black basalt + ash + scorched scrub. The fog is
  // a warm reddish-brown that reads as "ash haze" — combined with the
  // dark red sky it makes the biome immediately distinct from wasteland
  // (which is brown-grey) without needing any shader work. Ground
  // colours are deliberately near-black so the basalt columns stand
  // out as lighter formations against the field.
  volcanic: {
    rock: 0x4b4345,
    // Multiplies stone wall colour (bridge parapets).
    wallShade: 0.4,
    // Glowing cracks in the ground (render only, see TerrainSurfaceView).
    embers: true,
    ground: {
      grass:       { color: [0x3c, 0x34, 0x30], alpha: 0.92 },
      rocky:       { color: [0x47, 0x38, 0x33], alpha: 0.95 },
      sand:        { color: [0x42, 0x38, 0x36], alpha: 0.95 },
      mud:         { color: [0x24, 0x16, 0x12], alpha: 0.95 },
      forestFloor: { color: [0x36, 0x28, 0x28], alpha: 0.94 },
      // Under and around the lava.
      shallowWater: { color: [0x30, 0x14, 0x0c], alpha: 0.97 },
      deepWater:    { color: [0x30, 0x14, 0x0c], alpha: 0.97 },
      volcano:      { color: [0x33, 0x28, 0x27], alpha: 0.97 },
      // Basalt roads and crossings.
      road:         { color: [0x57, 0x49, 0x42], alpha: 0.92 },
      roadStone:    { color: [0x6a, 0x5c, 0x55], alpha: 0.95 }
    },
    treeStyle: 'dead',
    fog: { color: 0x3a1808, density: 0.0035 },
    sky: 0x2a1008,
    particles: 'ash'
  }
};

export const TERRAIN_TYPE_KEY = [
  'grass',        // 0 GRASS
  'road',         // 1 ROAD
  'mud',          // 2 MUD
  'sand',         // 3 SAND
  'shallowWater', // 4 SHALLOW_WATER
  'forestFloor',  // 5 FOREST_FLOOR
  'rocky',        // 6 ROCKY
  'deepWater',    // 7 DEEP_WATER
  'roadStone',    // 8 ROAD_STONE
  'volcano',      // 9 VOLCANO
  'bridgeWood',   // 10 BRIDGE_WOOD
  'rocky'         // 11 CLIFF (looks like rocky ground)
];