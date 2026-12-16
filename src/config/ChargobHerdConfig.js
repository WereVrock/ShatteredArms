// Tunables of the chargob herd: beasts that handlers drive like bulls.
//
// The numbers come from a 2D prototype and are kept in ITS units (px, s, rad).
// The herd runs the prototype unchanged, in px and in prototype time:
//   distance  metres = px * metersPerPx
//   time      prototype seconds = game seconds * timeScale
//   timeScale = beast walk speed * speedMult / (marchRef * metersPerPx)
// marchRef is the speed (px/s) the prototype herd really marches at, so the
// herd marches at the beasts' walk speed. EVERY rate (turning, drag, forces,
// handler speed) is slowed by the same factor; scaling only some of them breaks
// the herd (the arc turns faster than handlers can follow). Unit stats (hp,
// damage, reach, speeds) are the game's and are not repeated here.
//
// "Force" values are accelerations (px/s^2).
export const ChargobHerdConfig = {
  metersPerPx: 0.2,
  mapMargin: 6.0,            // world units; herd targets and strays stay inside

  // --- Dials ---
  panic: 1,                  // herd resistance: pushback, handler back-push, jitter
  power: 1,                  // handler push strength
  handSpeed: 170,            // handler max speed; overrides the goblins' own pace
  handSteer: 6,              // how sharply a handler follows its slot (1/s)
  headTurn: 2.2,             // unit max turn rate (rad/s)
  turnFirst: false,          // turn on the spot before walking
  beastSpeed: 100,           // beast max speed
  marchRef: 20,              // px/s of a marching prototype herd (measured)
  speedMult: 1.0,            // whole herd faster (>1) or slower (<1)
  fearK: 1,
  noFront: true,             // handlers never cross the front opening
  fear: true,                // too few handlers: beasts shy away from enemies
  selfSave: true,            // handlers hit an enemy that reaches them
  autoFace: true,            // an idle unit in combat turns to the enemy
  combatPush: true,          // handlers keep pressing during combat
  beastFirst: true,          // enemies prefer beasts over handlers
  handlerValue: true,        // a handler death shocks the herd
  strayOn: true,             // a beast that breaks the handler line leaves

  // --- Movement ---
  arriveR: 10,
  slowR: 80,
  openAngle: 2.199,          // handler-free front opening (rad), herd at rest
  driveOpenAngle: 3.6,       // the same while driving (walk, attack, combat):
                             // the handlers gather behind the beasts
  openRate: 4,               // 1/s, how fast the opening changes
  driveSlack: 4,             // px; driving, a handler pushes no beast that is
                             // more than this behind him
  beastDrag: 2,
  cohesion: 1.5,
  sepR: 12,
  sepK: 20,
  pushR: 38,
  pushForce: 320,
  pushback: 260,             // a pushed beast widens the herd
  moveOffset: 0,             // the handler arc leads forward while walking
  backR: 20,
  backK: 4,
  jitter: 25,
  ringBins: 32,
  ringMargin: 22,

  // Going round each other (ChargobAvoid). Metres and degrees, not prototype px.
  avoid: {
    beastLook: 2.8,       // how far ahead a beast looks
    beastWidth: 1.0,      // lateral distance that counts as 'in the way'
    beastTurnStep: 25,    // bends tried for a clear way, in steps of this
    beastTurnMax: 75,     // up to this
    slowerThan: 0.1,      // only a beast ahead (nearly) standing is in the way
    herdLook: 8,          // beyond contact, how early a herd starts to bend
    herdRadiusMult: 0.85  // share of the two ring radii the herds keep apart
  },
  ringWindow: 0.35,          // rad, half window of one ring bin
  ringShrink: 6,             // 1/s
  look: 0.5,                 // handler look-ahead along the arc (rad)
  detourExtra: 6,            // extra radius while going round
  headLagRate: 6,            // 1/s, smoothing of the handler lag
  offsetRate: 4,             // 1/s
  startDiff: 0.1,            // turnFirst: walk once this well aligned (rad)
  doneDiff: 0.05,            // final turn done (rad)
  minMotion: 0.25,
  prepMotion: 0.15,
  beastRest: 3,              // slower than this and no push: stop
  beastStand: 1,             // slower than this the beast neither turns nor walks
  handRest: 2,

  // --- Calm march (a walking beast that is not in high panic keeps its lane) ---
  calmSideDamp: 8,           // 1/s, damping of the sideways velocity
  calmSideMax: 8,            // px/s, sideways speed left to a calm beast
  panicFear: 12,             // fear above this: high panic
  panicShock: 3,             // herd shock at or above this: high panic

  // --- Handlers keep out of the enemy ---
  keepOff: 22,               // px, no handler walks closer to an enemy
  keepSoft: 10,              // px outside keepOff where he already slows down

  // --- Combat ---
  engageR: 160,              // an enemy this close to the herd centre = combat
  pushMin: 0.6,
  fearR: 45,
  fearF: 30,
  fearMax: 45,
  intruderPull: 60,          // px/s^2, a beast is pulled toward an intruder
  fearBreak: 4,              // fear above this tears a fighting beast away
  ctrlNone: 1,               // handlers per beast: control 0 at or below
  ctrlFull: 2,               //                     control 1 at or above
  looseBoost: 3,
  shockAdd: 1,
  shockDecay: 0.15,
  shockFear: 0.5,
  // Enemy target score of a handler is its squared distance times this
  // while its unit has beasts in the herd (beastFirst).
  handlerTargetPenalty: 4,

  // --- Strays ---
  strayMargin: 8,
  strayTime: 0.3,
  strayOutward: 10,
  strayRunDist: 10,          // metres a stray runs before it slows to a walk
  boltPerShock: 0.03,        // chance per second and beast to bolt, per shock
  boltMax: 0.15,             // (shock = +1 per dead handler, see shockAdd)
  straySteer: 2,
  strayAvoidR: 120,
  strayDrift: 4,             // random change of a stray's heading (rad/s)
  strayAvoidTurn: 2,         // 1/s, how fast it turns away from the herd
  strayMaxSpan: 1.0,         // wider handler gaps (the front) are no line

  // --- Fetching strays (one handler per stray) ---
  fetchFrac: 0.4,            // at most this share of the handlers fetches
  fetchReach: 22,            // px, a fetcher this close leads the stray
  fetchSpeed: 45,            // speed of a led stray
  fetchEnemyR: 30,           // px, nobody fetches a stray this near an enemy

  // --- Lone beasts (no handler near): they scatter and charge off ---
  loneRange: 65,             // px
  loneDelay: 2,              // game seconds alone before it breaks loose
  loneChargePct: 6           // chance per second of a random charge
};
