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

`dev.html` links every dev/test HTML page in the project (game, admin,
headless, terrain/scenery/models/chargob/sfx test, arena tools). Add any new
*permanent* HTML page there too.

No unit test framework. Use `headless.html` in a browser: it runs the scenarios
in `src/headless/scenarios/` (one per file, registered in `index.js`, built with
`unit()` from `helpers.js`). Numbering is automatic; don't prefix names.
`terrain-test.html` is for terrain generation.
Node is not installed and not needed (no build, no package.json). Don't mention it
or try to run `node`; check code in the browser instead.
Browser tools: the user's own server runs on port 8014. Navigate the Browser tool straight to
`http://localhost:8014/`. Don't use `preview_start` ("static" in `.claude/launch.json`): it picks another
port (8015/8017) and its python server never becomes ready, so navigation there is refused.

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
- Battlefield trees/rocks/bushes/cacti/palms/logs/columns/props: shapes in `render/mesh/FloraModels.js`, placement in
  `render/TerrainObstacleView.js` (`_groundFit` seats each foot on slopes; looks are picked by position hash, render only).
  Check them on a slope in `scenery-test.html` (`audit()` counts floating feet).
  Mud/sand sinking is render only (`TerrainTypes[].sink`, `render/GroundSink.js`).
- Terrain colours are sRGB: use `setRGB(..., THREE.SRGBColorSpace)` (bare floats are linear and wash out).
  Per-biome rock, water (sky/clarity), ground overrides and `embers` live in `config/BiomeVisuals.js`.
- Facing is `atan2(dx, dz)`: 0 is +Z, PI/2 is +X.
- Human looks are seeded in `render/mesh/HumanLook.js` (append rolls only). The scarf / gorget reaches radius
  ~0.154 under the chin, so beards must drape further out or they vanish into it.
- A soldier or hound whose walk target lies across blocked ground takes its own path (`sim/WaterDetour.js`);
  the idle settle-tolerance ramp is capped for leashed hounds. Headless runs get terrain via `sim.setTerrain`.
- The map road bends round water first (`sim/TerrainRoadRoute.js`); it bridges only where no dry way exists.
- Lava (volcanic maps, `sim/TerrainLavaPass.js`) is water cell types flagged in `terrain.lavaMask`; the cone is
  the blocked `VOLCANO` type. The road breaks off at `terrain.roadGaps` (oasis, volcano). Lava is opaque, so
  `liftShore` keeps the dry shore above it (the water carve would otherwise leave soldiers standing in it).
- All water (shallow too) and rock ridges are impassable; crossings, ridges and
  harbors come from `sim/Terrain*Pass.js`. AI gets across via `ai/CrossingAdvance.js`
  (turns an advance into an attack order, so line slots never strand units).
- An attack order on a unit with living hounds only sends the pack.
- A move order's `orderTarget` is the march anchor's goal (back row), not the unit centre; the order ends via
  `Unit.clearOrderIfArrived` / `UnitMarch.settledAtDestination`.
- Unit-type tweaks to race stats go in `raceModifiers` / `excludesProperties`;
  always read race numbers through `raceOf(typeDef)`, never `Races[...]`.
- Chargob gore attack: `render/ChargobAttackMotion.js` (pitches about the hind hips, legs counter-rotate so hooves stay
  down; applied after the walk cycle). No attack animation plays when `GraphicsMode.disableAnimations`.
- Orc Chargob Rider (id `orcBeastRider`) is ONE soldier on `mountType: 'chargob'` (not the herd): stats are beast + orc, no
  officers (an officer death would shatter so few). `scytheWeapon` (not `mountType`) picks the sword scythe.
- Mounted views carry yaw on `view.group` (order YXZ) so deaths roll about the beast's spine: flank falls are
  `SIDE_FALL` in `render/ChargobDeathMotion.js`, gallop is `render/MountGait.js`; fleeing horses and planted
  weapons are visual only (`render/DeathEffects.js`).
- Every live WebGL canvas calls `render/ContextRecovery.watchContextLoss` (screen off / GPU reset); anything
  snapshotted from a canvas must be retaken on restore. Test with the `WEBGL_lose_context` extension. A context that
  never comes back auto-reloads only on the main menu with no battle built (`setAutoReloadCheck` in `main.js`).
  Boot survives a refused context through `render/MenuBattleBoot.js`.
- Static preview caches ES modules: refetch edited files with `cache: 'reload'`
  before trusting a reload.
- Phone support must not change PC: gate JS with `input/TouchDevice.js`, scope CSS to
  `html.touch-ui` (`mobile.css`); test with `?touch=1`. `MainMenu.js` uses inline `!important`.
- Hound / Chargob team colour (collar, armour, paint, emblems) is a separate seeded mesh:
  `render/mesh/{Hound,Chargob}WarKit.js` on `BeastWarPaint.js`. Keep red/blue out of coat palettes.
  Outfits stay sparse (collar + 2-3 pieces, user's call). Hound shape lives in `mesh/HoundShape.js`.
- Units do not merge or split any more (old code parked in `src/disabled/mergeSplit/`). Campaign units are
  upgraded to x2/x3 instead (`campaign/UnitSize.js`; the unique goblins and commander never resize).
- Skeletons: no XP/level (`earnsUnitXp`), no fatigue, no officers. Their bones are seeded (`mesh/SkeletonLook.js`: shade, skull, jaw, snapped rib, tilt; slaves reuse `GoblinLook` heads + lash scars). Other units get EXTRA officer soldiers
  by upgrade level (`config/OfficerConfig.js`, `sim/Officers.js`, `soldier.officer`); rosters never count
  them (`campaign/OfficerOutcome.js`). All officers dead = shatter and the unit is lost (a living champion counts).
- Warlord skills: data in `campaign/ChampionSkills.js`, applied in `sim/CombatResolutionSystem.js`; ranged hits
  ignore champion mods except `damageTakenFlat`. His retinue has no lieutenant and no per-battle growth; its size
  follows skills (`CampaignRoster.syncChampionRetinue`). Removed skill ids refund their point on load.
- Version lives in `config/Version.js`. Bump `balanceVersion` when stats,
  prices, difficulty or scoring change enough to make old scores incomparable.
- Narrow places: `UnitMarch.waitingForCutOff` holds a march for cut-off men; herds file through (`sim/ChargobFile.js`).
- Troll individuals (`mesh/TrollBody.js` `rollIndividual`) roll new traits LAST (currently `v.female` then
  `v.lean`/`v.sway`), not with the other rolls: the file's own rule is append-only so existing seeds keep their
  look. Female is narrower ribcage/shoulders, wider pelvis, lighter skull, PLUS explicit sagging breasts (grown
  only); younglings stay sexless by design. `v.lean`/`v.sway` give each individual its own forward lean/sideways
  tilt via a hip-pivoted `torso` subgroup — the team-colour mesh stays unpivoted at identity (see
  `SoldierInstancer`'s flicker audit, which assumes a body's first mesh is at local origin), and legs are outside
  the pivoted group so they keep walking/planting normally under a leaning torso.
- Orc and chargob tier 0 (close-up) render the exact same smooth body as tier 1 — no flat-faceting. A faceted
  close-up looked worse than the LOD one step further away, so `Facet.js`'s `facetModel` is no longer called by
  either. Orc chest is two flat box "pec plates" (RaceBodies.js `orcSkinGeometry`) with a gap between them, not a
  round dome: a smooth bulge catches two separate highlights under this scene's two-light rig and reads as a
  bust regardless of how shallow it is; flat box faces don't.
- Per-soldier +-5% size jitter lives in `render/SoldierModelComposer.js` `sizeJitter()`, applied to the whole
  `group` (mount + rider together) from `SoldierMeshFactory.getSeed()`; undefined seed (icons/thumbnails) skips it.
- Dwarf shield is the one race-specific shield shape (`mesh/ShieldBuilder.js` `createDwarfShield`): square plank
  + a square ground-stake underneath. The root plant animation is `render/RootPlantMotion.js` (preview: `models-test.html`
  `view.plantShield(i, t)`).
- AI for hounds, herds, crew crossbows, short spears: `ai/SpecialUnitTactics.js`, `ai/ChargobDirector.js`.
- `UnitPower` counts weapon matchups; undead swords halve spearwalls (`sim/UncannyApproach.js`).
- Sword swing poses: `render/SwordSwing.js`. Morale neighbours use `SpatialGrid.buildTallies` team sums.
- Army race selection (Free/Goblins/Mercenaries): `ARMY_RACES` in `campaign/UnitFamilies.js`; hobgoblin types too.
  Hobgoblin `displayName` includes the race (goblins' does not).
- Officers stand mid back row (first soldier indices; `FormationGrid` row 0 is the back) and carry a sword whatever the
  unit has (`render/mesh/OfficerInsignia.js`: own helm, plate and pauldrons; gold fan crest + cloak = captain,
  silver ridge + sash = lieutenant). Goblin officers (common + elite) look exactly like a normal
  soldier except: a skull pole (`mesh/OfficerSkullPole.js`: 1 skull = lieutenant, T with 3 =
  captain) — strapped to the back if the unit has a shield (off-hand busy), held in the free hand
  otherwise — and, captain only, a metal body plate (no helmet/crest/gorget/cloak/sash either
  rank). A shielded goblin officer's shield also gets a painted emblem
  (`ShieldBuilder.js createGoblinShield`, reusing `HobgoblinCrest.js` designs/colours), picked
  deterministically from `unitType:rank`. Hobgoblin individual looks: `render/mesh/HobgoblinLook.js`; each wears one
  family crest (`HobgoblinCrest.js`: design, colour, place). Cuirass is full wrap (no open back).
- Anything hanging in front of a body must follow its armour surface: dwarf beard is draped over the chest (`mesh/DwarfBeard.js`), lieutenant sash wraps the officer chest profile (`mesh/OfficerSash.js`). Officers show in `models-test.html?officer=lieutenant|captain`.
- Campaign army race comes from the commander picked (`ARMY_RACE_OF_COMMANDER` in `CampaignFlow.js`); no army picker.
- `experimental` AI tier (`AITierConfig.experimental`, spread of best_possible) holds opt-in AI ideas from `docs/ai-improvement-suggestions.md`; best_possible stays untouched. A/B it with the `aiArenaExperimental` scenario (`scenario.aiTierByTeamId`).
  Quick 5-game step + break timeline: `tools/battle-viewer.html`, then `runSeries()` from `tools/battle-analyse.js` (reload page first, start in a separate call). Cav guard rules: `FlankerBehavior._flankGuardOrder`.
  Random matched armies (mirror / equal / +10% power, seeded): `tools/random-armies.js` `runRandom(tier, ref)` in the viewer; always run a best-vs-best control on the same seeds.
  Shared heat map for experimental rules: `ai/InfluenceMap.js` on `worldCtx.influence` (wire behaviors to it one at a time).

## Design notes

`prtcls/protocols/*.prtcl` hold design specs, split by `!id` sections. Search
for the section you need; `combat-ai.prtcl` is large. `architecture.prtcl`
describes the early prototype, so check the code where they differ.

## Token economy

- When you read a source file in real depth (not a quick grep hit), add/update its entry in
  `ARCHITECTURE.md` (root) — a few bullet lines: role, key exports, who calls it. Skip files
  already covered unless they changed. This is so future sessions can skip re-reading it.
- Each turn where you read a large file, look for one cohesive piece worth splitting into its
  own file — not a hard rule, use judgment, only when it's low-risk and genuinely separable.
- When you write new code or grow a file yourself, keep files small; if your own edit pushes a
  file past a reasonable size, split it as part of the same change rather than leaving it for later.

## Keeping this file useful

When you learn something non-obvious that would save searching next time (a
trap, a rule, where a feature starts), add one line here. Fix lines that turn
out wrong. No file listings, import lists or change history. Keep it under
about 100 lines.
- `createGridUnit` origin is the BACK row for any facing (fixed 2026-12-06; red facing north used to be reversed). Arena tooling: `headless/arenaConsole.js` (+ `PlayerBots.js`, `ArenaMetrics.js`); results in `docs/ai-arena-results.md`.
- Model detail tier 0 (Close-up, above tier 1) is falsy in JS: never test a tier for truthiness. Its squarish faceted heads are `render/mesh/BlockyHead.js` (human, goblin, hobgoblin; keep corners inside the helmet's FACETED radius, not its nominal one, or they poke through), skeleton `SkeletonBodyT0.js` (plain square bone legs, no knee/foot, keep the `LegBuilder` thigh/shin contract); human brows only bare-headed or hooded, beards narrowed to the slimmer face, sword `SwordBuilderT0.js`, horse head + bridle `HorseHeadT0.js`, skeleton horse `createSkeletonHorseBase(true)`; wired by the `t0` arg of `pick()` in `SoldierMeshFactory`. Smooth-lofted beasts (hound, chargob, tuskbeast), orcs and the Warlord get tier 0 by flat-faceting (`mesh/Facet.js` `facetModel`); trolls by `sculpt(..., { facet: true })`. Look at all tiers in `models-test.html` (`?tiers=1,0&rows=blob,skeleton,goblin,hobgoblin,blob:horse,skeleton:horse`; `n`, `spacing`, `riderlessBeast:hound|chargob|beast` rows, `view.head/at/go`).
- Elves, dwarves, orcs (`elf*/dwarf*/orc*` types via `customRaceOf` in `UnitTypes.js`) are Custom Battle / multiplayer only (campaign flags false). Bodies: `render/mesh/RaceBodies.js` (`bodyVariant` = race id): elf/dwarf are the human body reshaped, orcs have their own half-naked one with one random armour piece; weapon `reach` and officer fits follow. Elf swords leap (`sim/LeapSystem.js`), elf arrows home (`rangedPerfectAim`). Scenario 43 compares them to humans. Orc Last Stand: any new damage kill site must ask `sim/LastStand.holdsOn` first. New abilities need a score term too (`UnitPower._abilityPowerMultiplier`).
- Trolls (`troll`, `trollJuvenile`, `trollYoungling`; own army, Custom/MP only): `areaStrike` types hit via `CombatResolutionSystem._resolveAreaStrike`; Regeneration numbers are `race.regeneration`; body is `mesh/TrollBody.js`, sculpted with `mesh/SdfSculpt.js` (hunched, bent legs baked in; younglings are an unfinished creature, never cute or human-baby proportioned, user's call), height per age is `RACE_LOOKS` in `RaceBodies`; armless (shoulders only, weapons float at `SWORD_ARM_ANCHORS`), three looks grown / juvenile (in-between) / young via `TROLL_AGE`, individuals differ in body (hump, spines/plates, hair, nose, ears, tusks), not clothes; `giantClub` swings as a sword in `SoldierModelComposer`/`SoldierView`.
- Saga (experimental story campaign, "The Unburied"): `src/saga/`, own save key, reuses old campaign builders without editing them. Story bible `docs/saga-story.md`; chapter data `saga/chapters/ch1/` (fixed.js = chokepoints, pools.js = random nodes). Scripts are data (beats, choices, effects: see `SagaScript.js`). Flow `SagaFlow.js`, UI `SagaView.js`, battles `SagaBattle.js`. Map is free FTL-style travel: geography in `chapters/ch1/region.js`, 3D view `SagaMap3D.js` (draws on demand, no frame loop); the Tide front is `pos.x - gap * tideStep`. Console: `sagaFlow`. Enemy counts are scaled by `SagaConfig.enemyScale`.
- Saga army: warband max 9, the rest is the Second Army (`fielded:false`, second fronts + one daily raid). Each Warlord battle adds throwaway slaves (`battle.slaves`, never in the roster).
- Saga traps: a beat with `branch` never shows its own lines; `cond.not` takes a flag name string. The stake is the walking tribe (`folk`/`food`). Test scripts + economy with `tools/saga-fuzz.js` `fuzz()`. The Second Column uses `runAutoBattle` options `noStalemate`/`shouldStop` (the stalemate estimate wipes routed goblins). vs skeletons swords 1.5x, bows 0.6x, spears 0.7x.
- A new soldier animation gets one entry in `render/AnimationCatalog.js` (how the sim triggers it, no per-unit rules);
  the model viewer finds which units have it by measuring.
- Battle sounds: files + license per file in `audio/SfxCatalog.js` (CC0 or CC-BY only; CC-BY needs credit, list in `sounds/CREDITS.txt`). Per-file on/off on `sfx-test.html` (setting `sfxDisabled`, `synth:<group>` = fallback).
- Dwarf shield root (`UnitTypes.canRoot`, shielded dwarf melee types only): `Unit.rootIntent` is the player/AI toggle, `sim/RootSystem.js` derives `soldier.rootActive` fresh every tick from `formationRank === 0` + an intact shield — no separate "root ended" flag, so a shield breaking or the front-rank man dying (and `FormationReflow` promoting the next soldier) both resolve for free. Effects read `rootActive` directly: `effectiveMass` (`CombatConfig.root`), `MovementSystem`/`FacingSystem` (frozen in place), `CombatResolutionSystem`/`ProjectileSystem` (damage, attack speed). While `rootIntent` is on, `Unit` refuses move / formation / attack orders and `leaveBattle` (turning it on cancels the current one). AI toggles it via `ai/RootDirector.js`; `ai/SpecialUnitTactics.isRootedUnit` makes a rooted enemy a preferred (and, for cavalry, always-fair) target since it cannot turn to meet a flank.
- `SoldierView.sync` returns early when a soldier's look is unchanged: any animation on a standing man must be part of that dirty check (stepped, like `render/IdleBreath.js`), or it never plays.
- A look-only weapon on a shared combat type is `UnitTypes.weaponModel` (Orc Brute `battleAxe`, `mesh/BattleAxeBuilder.js`): `weaponType` stays 'sword' (stats, swing); officers still get a sword.
- Thrown men are down for `knockedDownDurationTicks + getUpTicks` (`CombatConfig.charge`); the timer, not `state`, says so (routers too). Rise animation: `render/GetUpMotion.js`.
- Gore (blood splatter on hit, blood pools under corpses) is render-only: `render/BloodEffects.js`, wired from `BattleRenderer` ('hit' events) and `DeathEffects` (death). Toggle: `showGore` (Settings → Gameplay), read via `GraphicsMode.showGore`.
- A soldier chasing a personal target (`MovementSystem`'s `isReleased && hasFocusTarget` branch) walks straight at the target's exact position with a ~0 arrival tolerance, so `_moveToward`'s step-clamp slows it to a crawl right at contact — an attack order alone never used to produce a charge, only clicking a move order past the enemy did (that destination stays far beyond, so the step never clamps). Fixed for `isCavalry` by overshooting the target by `CombatConfig.charge.attackOrderRunThrough` along the approach bearing.
- Spear brace (`SpearBrace`/`_applyBraceCounter` in `CombatResolutionSystem`) counters a charge's damage onto the charger FIRST; a charger that dies to the counter has its own charge cancelled outright. What happens if it survives depends on `UnitTypes.pierceSpearwall` (chargob beast, chargob rider — not classed CAVALRY, so no AI charge tactics, but still interacts with brace at `CombatConfig.brace.pierceCounterDamageMult`, double the normal counter damage): a Pierce Spearwall survivor always lands the charge in full on the spearman. Any OTHER charger (ordinary cavalry) that survives does NOT land it — a coin flip between stopping dead (`chargeSpeedCapMult = 0`) or swerving off to the side for a moment (`_startChargeSwerve`, `Soldier.chargeSwerveTicks/Dir`, read by `MovementSystem`) — so a lone rider still loses a head-on charge into a braced spearman; only a Pierce Spearwall unit or a column riding through the post-counter cooldown window reliably breaks one. The spearman's brace cools down either way (`CombatConfig.brace.counterCooldownTicks`, `Soldier.braceCounterCooldownTicks`), so a column of riders only pays the counter once per spearman. Landing any charge hit also checks the charger's own stride (`_applyChargeImpactSlow`): speed fraction `(massRatio-1)/(massRatio+1)`, capped via `Soldier.chargeSpeedCapTicks/Mult` read by `MovementSystem`.
