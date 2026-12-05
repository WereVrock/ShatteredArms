// Tunables of the chargob herd / handler-formation system.
// (The old chargob keys in CombatConfig that this system no longer reads can be deleted later.)
export const ChargobHerdConfig = {
  // HERD STRAY switch. true: a beast pushed out of the herd area, with no
  // handler (formation) near it, becomes a stray. false: it is only pushed
  // back inside. Can also be switched off at runtime in the browser console:
  //   window.__chargobNoStray = true
  strayEnabled: true,

  // --- Herd area (rectangle of beast CENTRES, in the herd frame) ---
  areaMarginLat: 2.5,
  areaMarginFwd: 2.0,
  areaMinHalf: 2.5,
  // Frame turn rate (rad/s). The turn slows down while beasts lag outside the area.
  areaTurnRate: 0.7,
  areaTurnMinFactor: 0.1,
  // The area stops if it gets farther than this from its beasts.
  areaMaxLag: 5.0,
  mapMargin: 6.0,
  // Extra distance in front of the handler block where the herd wants to be.
  goalExtra: 1.0,
  goalStart: 2.0,
  goalStop: 0.8,

  // --- Herd vs handler formation (the contest) ---
  // Speed of the area as a fraction of beast walk speed at full push / pull.
  herdSpeedFrac: 0.9,
  pullSpeedFrac: 0.3,
  // Fraction of a full crescent that already gives full push power.
  powerFullFrac: 0.5,
  // The tenser the herd, the more it resists: net = power / (1 + resistGain * avgTension01).
  resistGain: 1.2,

  // --- Beasts inside the area ---
  boundarySoft: 1.5,
  boundaryGain: 1.0,
  sepRadius: 2.8,
  sepGain: 0.5,
  restEps: 0.06,
  maxBeastFrac: 1.1,
  // A beast in melee keeps fighting while its tension is below this.
  fightTensionLimit: 70,

  // --- Handler crescent ---
  crescentHalfDeg: 110,
  crescentGap: 1.0,
  crescentSpacing: 1.8,
  crescentMinSlots: 3,
  crescentMaxSlots: 24,
  crescentStick: 3.0,
  readyDist: 1.8,
  // Crescent slots / push spots closer than this to an enemy are not used:
  // the formation does not walk into enemy melee range.
  enemyGuardRadius: 3.2,
  // Push needs this many ticks with (almost) nobody in position before the
  // AI switches to PULL for pullHoldTicks.
  pushStuckTicks: 90,
  pullHoldTicks: 120,

  // --- Strays ---
  strayOutside: 2.5,
  strayOutTicks: 20,
  strayHandlerRadius: 6.0,
  strayReturnMargin: 1.0,
  strayMinTicks: 45,
  fetchPullFrac: 0.8,
  maxFetchFrac: 0.35,
  fetchEnemyRadius: 3.0,

  // --- Tension (0..100 per beast) ---
  tensionBiasRange: 10,
  tensionDamageScale: 120,
  tensionEngagedPerSec: 1.5,
  tensionBeastDeath: 5,
  tensionBeastDeathRadius: 10,
  tensionHandlerDeath: 8,
  tensionHandlerDeathRadius: 8,
  tensionLossFloor: 50,
  tensionCalmTicks: 45,
  tensionDecayCalm: 4,
  tensionDecayHandler: 6,
  calmHandlerRadius: 4.0,
  // Above actionStart the chance per second of a charge / a run grows with
  // ((t - start) / (100 - start)) ^ actionExp, up to the max values.
  actionStart: 35,
  actionExp: 1.5,
  chargeMaxPerSec: 0.35,
  runMaxPerSec: 0.45,

  // --- Run (a tense beast flees for a while, stops, becomes a stray) ---
  runTicksMin: 30,
  runTicksMax: 60,
  runSpeedFrac: 1.6,
  runTurnRate: 3.0,
  runEnemyRadius: 12,
  runCenterWeight: 0.6,
  runRelief: 0.5
};