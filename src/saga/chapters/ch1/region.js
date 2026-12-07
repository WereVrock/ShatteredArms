// ===== ch1/region.js =====
// The country of chapter 1: where everything lies and how the roads run.
// Data only. x runs west to east (0..100), z north (negative) to south.
// Geography is fixed; what waits at an unnamed site is drawn per saga.

export const region = {
  // Distance the Pale Tide covers in one day, in map units.
  tideStep: 11,
  startId: 'slagmire',
  goalId: 'chapel',

  // kind -> travel cost. A ferry costs gold; without it, swimming costs a day more.
  travel: {
    road:  { days: 1, label: 'road' },
    marsh: { days: 2, label: 'marsh path' },
    hill:  { days: 2, label: 'hill track' },
    wood:  { days: 2, label: 'forest track' },
    ferry: { days: 1, gold: 10, label: 'ferry' }
  },

  river: [[-8, 6], [8, 1], [22, -2], [36, -1], [52, 0], [66, -1], [80, -3], [92, -2], [108, 0]],

  // Landmarks carry a fixed script and are known from the start.
  // Other sites draw from the pool named in `pool`.
  sites: {
    slagmire: { x: 4,  z: 11,  fixed: 'slagmire', prop: 'cairn' },
    alder:    { x: 38, z: -13, fixed: 'alder', prop: 'town' },
    bridge:   { x: 52, z: 0,   fixed: 'alder-bridge', prop: 'bridge' },
    kreel:    { x: 72, z: -21, fixed: 'kreel-camp', prop: 'camp' },
    chapel:   { x: 98, z: -6,  fixed: 'drowned-chapel', prop: 'chapel' },

    reedflats:  { x: 14, z: 22,  pool: 'A', place: 'Reed Flats' },
    southroad:  { x: 16, z: 10,  pool: 'A', place: 'The South Road' },
    heronbank:  { x: 12, z: -11, pool: 'A', place: 'Heron Bank' },
    firstknuck: { x: 23, z: -22, pool: 'A', place: 'First Knuckle' },

    eelpools:   { x: 27, z: 21,  pool: 'B', place: 'Eel Pools' },
    willows:    { x: 28, z: 9,   pool: 'B', place: 'Willow Bend' },
    tollstones: { x: 27, z: -11, pool: 'B', place: 'Toll Stones' },
    woodsedge:  { x: 41, z: 22,  pool: 'B', place: 'Crow Wood Edge' },

    lowmill:    { x: 41, z: 10,  pool: 'C', place: 'Low Mill' },
    highpasture:{ x: 48, z: -23, pool: 'C', place: 'High Pasture' },
    crowwood:   { x: 56, z: 20,  pool: 'C', place: 'Deep Crow Wood' },
    northroad:  { x: 60, z: -14, pool: 'C', place: 'The North Road' },

    saltfork:   { x: 65, z: 9,   pool: 'D', place: 'Salt Fork' },
    charcoal:   { x: 69, z: 23,  pool: 'D', place: 'Charcoal Burners' },
    redford:    { x: 73, z: -9,  pool: 'D', place: 'Red Ford' },
    sunkfields: { x: 79, z: 14,  pool: 'D', place: 'Sunken Fields' },

    gallows:    { x: 83, z: -12, pool: 'E', place: 'Gallows Rise' },
    tidepools:  { x: 86, z: 7,   pool: 'E', place: 'Tide Pools' },
    tuskpass:   { x: 87, z: -23, pool: 'E', place: 'Tusk Pass' },
    saltmarsh:  { x: 91, z: 19,  pool: 'E', place: 'Salt Marsh' }
  },

  paths: [
    ['slagmire', 'southroad', 'road'], ['slagmire', 'reedflats', 'marsh'], ['slagmire', 'heronbank', 'ferry'],
    ['reedflats', 'southroad', 'road'], ['reedflats', 'eelpools', 'marsh'], ['southroad', 'willows', 'road'],
    ['heronbank', 'firstknuck', 'hill'], ['heronbank', 'tollstones', 'road'], ['firstknuck', 'tollstones', 'road'],
    ['firstknuck', 'highpasture', 'hill'],
    ['eelpools', 'willows', 'road'], ['eelpools', 'woodsedge', 'marsh'], ['willows', 'lowmill', 'road'],
    ['willows', 'tollstones', 'ferry'],
    ['tollstones', 'alder', 'road'], ['alder', 'highpasture', 'road'], ['alder', 'bridge', 'road'],
    ['woodsedge', 'lowmill', 'road'], ['woodsedge', 'crowwood', 'wood'], ['lowmill', 'bridge', 'road'],
    ['lowmill', 'crowwood', 'road'],
    ['highpasture', 'northroad', 'hill'], ['bridge', 'northroad', 'road'], ['bridge', 'saltfork', 'road'],
    ['crowwood', 'saltfork', 'wood'], ['crowwood', 'charcoal', 'wood'],
    ['northroad', 'kreel', 'hill'], ['northroad', 'redford', 'road'], ['saltfork', 'charcoal', 'road'],
    ['saltfork', 'sunkfields', 'road'], ['charcoal', 'sunkfields', 'wood'], ['saltfork', 'redford', 'ferry'],
    ['redford', 'kreel', 'road'], ['redford', 'gallows', 'road'],
    ['kreel', 'tuskpass', 'hill'], ['kreel', 'gallows', 'road'],
    ['sunkfields', 'saltmarsh', 'road'], ['sunkfields', 'tidepools', 'road'],
    ['gallows', 'tuskpass', 'road'], ['gallows', 'tidepools', 'ferry'], ['gallows', 'chapel', 'road'],
    ['tidepools', 'saltmarsh', 'road'], ['tidepools', 'chapel', 'road'],
    ['tuskpass', 'chapel', 'hill'], ['saltmarsh', 'chapel', 'marsh']
  ],

  // Rough areas of the land: ground colour, height and what grows there.
  areas: [
    { name: 'The Slag Fens',     kind: 'marsh',  x: 19, z: 20,  rx: 21, rz: 15 },
    { name: 'The Knuckles',      kind: 'hills',  x: 20, z: -27, rx: 23, rz: 12 },
    { name: 'Alder Fields',      kind: 'fields', x: 40, z: -14, rx: 14, rz: 10 },
    { name: 'Crow Wood',         kind: 'forest', x: 55, z: 22,  rx: 21, rz: 12 },
    { name: 'Red Tusk Heights',  kind: 'hills',  x: 78, z: -28, rx: 23, rz: 11 },
    { name: 'Ashwater Lowlands', kind: 'marsh',  x: 90, z: 13,  rx: 15, rz: 15 }
  ]
};
