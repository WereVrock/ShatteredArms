# Shattered Arms

Browser battle game with campaign and multiplayer. Plain ES modules, no build
step, no package.json. three.js comes from an import map in `index.html`.
Deployed to Cloudflare Workers.

## Run

- Static only: `python -m http.server 8014` (`start_server.bat`).
- With the Worker (highscores, matchmaking): `npx wrangler dev`.
  `simulated_server.bat` uses `wrangler pages dev` instead.
- Deploy: `npx wrangler deploy` (`deploy.bat`). Only when asked.

## Test

No unit test framework. Use `headless.html` in a browser: it runs the scenarios
in `src/headless/scenarios/` (one per file, registered in `index.js`, built with
`unit()` from `helpers.js`). Numbering is automatic; don't prefix names.
`terrain-test.html` is for terrain generation.

## Layout (`src/`)

| Folder | What's there |
|---|---|
| `main.js` | Game entry point and wiring (large) |
| `sim/` | Fixed-tick simulation; `BattleSimulation.js` owns system order |
| `ai/` | Battle AI: `BattleAI` > `TeamAI` > plans, behaviors, coordinators |
| `render/` | three.js views; `mesh/` holds model builders |
| `config/` | Tuning data: units, combat, AI, terrain, races |
| `campaign/` | Campaign flow, roster, rewards, champions, auto-player |
| `ui/`, `input/` | DOM UI and controls |
| `net/` | Multiplayer and highscore client; server is `_worker.js` |
| `headless/` | Scenario runner |

## Where to start

- Unit stats: `config/UnitTypes.js`. Combat numbers: `config/CombatConfig.js`.
- AI numbers: `config/AIConfig.js`.
- Chargob beasts and handlers: `sim/Chargob*.js` (entry `ChargobHerd.js`),
  `config/ChargobHerdConfig.js` (prototype px units, converted by `metersPerPx`).
  The herd runs the prototype (`../chargob test/ct/files/js`) in prototype time:
  scale ALL rates by `timeScale`, never single ones (else beasts stray).
  While `unit._herd` exists, `Unit` does not march its anchor; the herd reads orders.
  Tune in `chargob-sim.html` (runs the real sim). Read `docs/chargob-notes.md`
  first: charge must stay; handlers never walk into the enemy.

## Conventions

- Sim runs at `CombatConfig.tickRateHz`, separate from render frames.
- Keep `sim/` free of rendering and DOM, so headless runs keep working.
- Order of systems in `BattleSimulation.tick()` matters; read its comments
  before moving or adding one.
- Neighbour queries go through `SpatialGrid`, not all-pairs loops.
- Rout is by whole unit (`MoraleConfig.groupRout`); only `SELFISH_ROUT` units
  (goblin kinds, chargobs) break soldier by soldier.
- Chargobs go round each other and corpses via `sim/ChargobAvoid.js`.
- The `auto` mosaic biome is for Custom Battle only; others get `singleBiomeIdFor`.
- Ruin looks: `render/RuinModelBuilder.js` (size/collision stay in `RuinConfig`).
  Mud/sand sinking is render only (`TerrainTypes[].sink`, `render/GroundSink.js`).
- Terrain colours are sRGB: use `setRGB(..., THREE.SRGBColorSpace)` (bare floats are linear and wash out).
  Per-biome rock, water (sky/clarity), ground overrides and `embers` live in `config/BiomeVisuals.js`.
- Facing is `atan2(dx, dz)`: 0 is +Z, PI/2 is +X.
- Lava (volcanic maps, `sim/TerrainLavaPass.js`) is water cell types flagged in `terrain.lavaMask`; the cone is
  the blocked `VOLCANO` type. The road breaks off at `terrain.roadGaps` (oasis, volcano).
- All water (shallow too) and rock ridges are impassable; crossings, ridges and
  harbors come from `sim/Terrain*Pass.js`. AI gets across via `ai/CrossingAdvance.js`
  (turns an advance into an attack order, so line slots never strand units).
- An attack order on a unit with living hounds only sends the pack.
- A move order's `orderTarget` is the march anchor's goal (back row), not the unit centre; the order ends via
  `Unit.clearOrderIfArrived` / `UnitMarch.settledAtDestination`.
- Unit-type tweaks to race stats go in `raceModifiers` / `excludesProperties`;
  always read race numbers through `raceOf(typeDef)`, never `Races[...]`.
- Mounted views carry yaw on `view.group` (order YXZ) so deaths roll about the beast's spine: flank falls are
  `SIDE_FALL` in `render/ChargobDeathMotion.js`, gallop is `render/MountGait.js`; fleeing horses and planted
  weapons are visual only (`render/DeathEffects.js`).
- Static preview caches ES modules: refetch edited files with `cache: 'reload'`
  before trusting a reload.
- Phone support must not change PC: gate JS with `input/TouchDevice.js`, scope CSS to
  `html.touch-ui` (`mobile.css`); test with `?touch=1`. `MainMenu.js` uses inline `!important`.
- Hound / Chargob team colour (collar, armour, paint, emblems) is a separate seeded mesh:
  `render/mesh/{Hound,Chargob}WarKit.js` on `BeastWarPaint.js`. Keep red/blue out of coat palettes.
  Outfits stay sparse (collar + 2-3 pieces, user's call). Hound shape lives in `mesh/HoundShape.js`.
- Units do not merge or split any more (old code parked in `src/disabled/mergeSplit/`). Campaign units are
  upgraded to x2/x3 instead (`campaign/UnitSize.js`; the unique goblins and commander never resize).
- Skeletons: no XP/level (`earnsUnitXp`), no fatigue, no officers. Other units get EXTRA officer soldiers
  by upgrade level (`config/OfficerConfig.js`, `sim/Officers.js`, `soldier.officer`); rosters never count
  them (`campaign/OfficerOutcome.js`). All officers dead = shatter and the unit is lost (a living champion counts).
- Warlord skills: data in `campaign/ChampionSkills.js`, applied in `sim/CombatResolutionSystem.js`; ranged hits
  ignore champion mods except `damageTakenFlat`. His retinue has no lieutenant and no per-battle growth; its size
  follows skills (`CampaignRoster.syncChampionRetinue`). Removed skill ids refund their point on load.
- Version lives in `config/Version.js`. Bump `balanceVersion` when stats,
  prices, difficulty or scoring change enough to make old scores incomparable.

## Design notes

`prtcls/protocols/*.prtcl` hold design specs, split by `!id` sections. Search
for the section you need; `combat-ai.prtcl` is large. `architecture.prtcl`
describes the early prototype, so check the code where they differ.

## Keeping this file useful

When you learn something non-obvious that would save searching next time (a
trap, a rule, where a feature starts), add one line here. Fix lines that turn
out wrong. No file listings, import lists or change history. Keep it under
about 100 lines.
