// Single source of truth for the game version. Bump these two values
// when you cut a release; nothing else needs to change.
//
//   name   — human-readable product name (matches the main-menu title)
//   number — semantic version string, rendered as `v<number>`
export const VERSION = {
  name: ' Columbus Edition',
  number: '0.6.0',
  // Balance version. Bump when unit stats, prices, AI gold schedules,
  // difficulty modifiers, or scoring rules change in a way that makes
  // old high scores incomparable. High-score boards are partitioned by
  // this value so a rebalance does not bury or inflate historical runs.
  balanceVersion: 15,
  // Beta flag. true: the BETA stamp shows on the main menu and Settings ›
  // Gameplay › "Experimental features" defaults on for a fresh install
  // (SettingsStore.js DEFAULTS.enableTestFeatures). false: no stamp, and
  // experimental features default off like a normal release.
  // deploy.bat flips this to false right before `wrangler deploy` and
  // back to true right after, so the deployed build ships without it.
  beta: true
};
