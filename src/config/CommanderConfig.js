// ===== CommanderConfig.js =====
// Commanders and their banner (experimental, see sim/Commander.js).
//
// A commander is one soldier of a small unit (soldiers[0]). Types that carry
// a commander banner also get ONE extra soldier on top of the requested size
// (the commander's bannerman; free in the campaign, never counted in a roster).
// The commander's banner works for the WHOLE team, not just his own unit:
//   banner up   : every soldier of the team gets +carriedMorale on activeMorale.
//   banner down : malus like a unit banner (start, then a rising drain) capped
//                 at downMoraleCap; every order reaches its unit late.
//   commander routing counts as the banner being down.
//   no living commander (or none ever): none of this happens.
// The Warlord is a commander (his retinue, UnitTypes.goblinWarlordRetinue).
// Undead commanders (necromancer) have no banner and so no banner mechanics.

import { SettingsStore } from '../ui/settings/SettingsStore.js';

export const CommanderConfig = {
  // null = follow the Experimental features setting; true/false forces it
  // (headless scenarios and tests).
  forceEnabled: null,

  // Flat bonus on every soldier's activeMorale while the banner flies.
  carriedMorale: 3,
  // Banner down: effect starts at downMoraleStart, then drains per second at
  // drainStartPerSecond + seconds * drainRampPerSecond, never below downMoraleCap.
  downMoraleStart: -1,
  drainStartPerSecond: 1,
  drainRampPerSecond: 0.5,
  downMoraleCap: -15,

  // While the banner is down every order takes this long (seconds, uniform
  // between min and max) to reach its unit; a living captain in the ordered
  // unit takes captainReliefSeconds off it (never below minAfterRelief).
  orderDelayMinSeconds: 2,
  orderDelayMaxSeconds: 5,
  captainReliefSeconds: 1,
  minAfterRelief: 0.5,

  // Ticks the banner may lie before a guard picks it up, and how close one must be.
  pickupDelayTicks: 15,
  pickupRadius: 8,

  // The bannerman waves his banner for this many ticks when an order is given.
  waveTicks: 24
};

// True while commanders are in play: Experimental features on (or forced).
export function commandersEnabled() {
  if (CommanderConfig.forceEnabled !== null) return CommanderConfig.forceEnabled === true;
  return SettingsStore.get().enableTestFeatures === true;
}
