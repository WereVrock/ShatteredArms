# Shattered Arms

- Knockdown recovery uses the live hip and knee pivots during the rise. `render/GetUpGroundFit.js` fits the posed soldier and gear to the terrain after all pose updates.

Browser battle game with campaign and multiplayer. Plain ES modules, no build
step, no package.json. three.js comes from an import map in `index.html`.
Deployed to Cloudflare Workers.

## Run

- Static only: `python serve_nocache.py 8014` (`start_server.bat`). It sends `Cache-Control: no-store`; plain
  `http.server` lets the browser keep ES modules, so even Ctrl+Shift+R can serve old code.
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
`http://localhost:8014/`. If `tabs_context` says the pane is hidden, show it first (`mcp__ccd_view__show_pane`, pane
"preview") before any WebGL screenshot or animation check; don't fall back to a flat 2D redraw of the generator
output unless the pane still won't show. Don't use `preview_start` ("static" in `.claude/launch.json`): it picks another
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
  Herding handlers ignore their own move speed (`handSpeed` px/s); `herdMaxSpeed` caps it (goblin run x1.2, as the beast's).
  Strays run `strayRunDist` then walk; shock makes beasts bolt (`ChargobStray.bolt`). Attack orders aim at a part
  (handlers / herd / one stray or charger): read the target only through `sim/FocusPart.js`.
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
  the idle settle-tolerance ramp is capped for leashed hounds and weapon crews (uncapped it freezes at tens of units
  and strands stragglers). Headless runs get terrain via `sim.setTerrain`.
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
  either. Orc chest, belly and the brute's shoulders/hump are muscle swells sculpted INTO the trunk surface
  (`mesh/TrunkSculpt.js`, `mesh/OrcMuscle.js` `orcMuscle`/`bruteMuscle`), not boxes or ellipsoids added on top:
  an added mass leaves a hard rim where it meets the body and reads as a plate/ball. Gear crossing the chest
  (team baldric, breastplate, lieutenant sash) must be fitted to the trunk profile + the muscle swell, or it
  floats off / sinks in.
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
- Officer / banner seats of line units are in `sim/OfficerSeats.js` (captain back-row centre, 1st lieutenant front-row right end or beside/behind the bannerman in a 1-2 wide column, 2nd lieutenant middle row left end; 1st banner front centre, 2nd beside the captain; x1/x2 = 1 banner, x3 = 2; a banner with nobody within `BannerConfig.pickupRadius` or a routed unit is lost and the other takes its place). Officers carry a sword whatever the
  unit has (`render/mesh/OfficerInsignia.js`: own helm, plate and pauldrons; gold fan crest + cloak = captain,
  silver ridge + sash = lieutenant). Goblin officers (common + elite) look exactly like a normal
  soldier except: a skull pole (`mesh/OfficerSkullPole.js`: 1 skull = lieutenant, T with 3 =
  captain) — strapped to the back if the unit has a shield (off-hand busy), held in the free hand
  otherwise — and, captain only, a metal body plate (no steel helmet/crest/gorget/cloak/sash
  either rank). A back-carried pole brings a harness vest with it (`mesh/OfficerPoleHarness.js`:
  panel, belt, shoulder braces, batten, lashings, socket), all built off `backPoleAxis()` — move
  the back pole only there, or vest and pole drift apart. Elite goblin commanders additionally wear a skull over the head as a helmet
  (`mesh/GoblinSkullHelm.js`, a CHILD of the head group so it follows head size/tilt; cut per head variant, lifted clear of that variant's nose, squeezed at tier 0/1); common goblins do not. A shielded goblin officer's shield also gets a painted emblem
  (`ShieldBuilder.js createGoblinShield`, reusing `HobgoblinCrest.js` designs/colours), picked
  deterministically from `unitType:rank`. Hobgoblin individual looks: `render/mesh/HobgoblinLook.js`; each wears one
  family crest (`HobgoblinCrest.js`: design, colour, place). Cuirass is full wrap (no open back).
- Anything hanging in front of a body must follow its armour surface: dwarf beard is draped over the chest (`mesh/DwarfBeard.js`), lieutenant sash wraps the officer chest profile (`mesh/OfficerSash.js`). Officers show in `models-test.html?officer=lieutenant|captain`.
- Campaign army race comes from the commander picked (`ARMY_RACE_OF_COMMANDER` in `CampaignFlow.js`); no army picker.
- `experimental` AI tier (`AITierConfig.experimental`, spread of best_possible) holds opt-in AI ideas from `docs/ai-improvement-suggestions.md`; best_possible stays untouched. A/B it with the `aiArenaExperimental` scenario (`scenario.aiTierByTeamId`).
  Quick 5-game step + break timeline: `tools/battle-viewer.html`, then `runSeries()` from `tools/battle-analyse.js` (reload page first, start in a separate call). Cav guard rules: `FlankerBehavior._flankGuardOrder`.
  Random matched armies (mirror / equal / +10% power, seeded): `tools/random-armies.js` `runRandom(tier, ref)` in the viewer; always run a best-vs-best control on the same seeds.
  Shared heat map for experimental rules: `ai/InfluenceMap.js` on `worldCtx.influence` (wire behaviors to it one at a time).

- Removing or renaming a unit type id: add it to `RENAMED_TYPE_IDS` in `session/ActiveCustomBattle.js`, or saved
  custom rosters break.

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
- Elves, dwarves, orcs (`elf*/dwarf*/orc*` types via `customRaceOf` in `UnitTypes.js`) are Custom Battle / multiplayer only (campaign flags false). Bodies: `render/mesh/RaceBodies.js` (`bodyVariant` = race id): elf/dwarf are the human body reshaped, orcs have their own half-naked one with one random armour piece (`mesh/OrcBodyBuilder.js` `'orc'`); the Orc Brute has its own build (`bodyVariant: 'orcBrute'`, same file `'brute'`: hunched, huge shoulders, head thrust forward, undershot jaw with big tusks, no helmet; armless like the rank orcs, the axe anchor sits a little ahead of the body so the weapon clears the huge chest); weapon `reach` and officer fits follow (`FITS.orcBrute`). Orc caps and the officer sash are orc meshes (`mesh/OrcHelm.js`, `OfficerSash.addOrcSash`), not the human helm/sash. Orc models are wider than a human: collisionRadius 0.55 (brute 0.6), brute formationSpacing 1.35. Elf swords leap (`sim/LeapSystem.js`), elf arrows home (`rangedPerfectAim`). Scenario 43 compares them to humans. Orc Last Stand: any new damage kill site must ask `sim/LastStand.holdsOn` first. New abilities need a score term too (`UnitPower._abilityPowerMultiplier`).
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
- Gore is render-only: splatter + terrain-draped blood pools in `render/BloodEffects.js`, dismemberment in `render/gore/` (rates: `config/GoreConfig.js`; the sim only records `soldier.lastHitWeapon`). Pools and cuts are ALWAYS recorded; `goreLevel` only shows or hides them, live. A builder makes a head cuttable with `goreHead` / `goreSplit` + `goreNeck` (see `gore/HeadCut.js`). Corpse fall direction and slope fit: `render/CorpseGroundFit.js`; riders thrown off their mount: `render/RiderThrow.js`. `SettingsStore.get()` returns the whole object (no key argument).
- A soldier chasing a personal target (`MovementSystem`'s `isReleased && hasFocusTarget` branch) walks straight at the target's exact position with a ~0 arrival tolerance, so `_moveToward`'s step-clamp slows it to a crawl right at contact — an attack order alone never used to produce a charge, only clicking a move order past the enemy did (that destination stays far beyond, so the step never clamps). Fixed for `isCavalry` by overshooting the target by `CombatConfig.charge.attackOrderRunThrough` along the approach bearing.
- Spear brace (`SpearBrace`/`ChargeImpact.applyBraceCounter`, charge physics split out of `CombatResolutionSystem` into `sim/ChargeImpact.js`) counters a charge's damage onto the charger FIRST; a charger that dies to the counter has its own charge cancelled outright. What happens if it survives depends on `UnitTypes.pierceSpearwall` (chargob beast, chargob rider — not classed CAVALRY, so no AI charge tactics, but still interacts with brace at `CombatConfig.brace.pierceCounterDamageMult`, double the normal counter damage): a Pierce Spearwall survivor always lands the charge in full on the spearman. Any OTHER charger (ordinary cavalry) that survives does NOT land it — a coin flip between stopping dead (`chargeSpeedCapMult = 0`) or swerving off to the side for a moment (`ChargeImpact.startSwerve`, `Soldier.chargeSwerveTicks/Dir`, read by `MovementSystem`) — so a lone rider still loses a head-on charge into a braced spearman; only a Pierce Spearwall unit or a column riding through the post-counter cooldown window reliably breaks one. The spearman's brace cools down either way (`CombatConfig.brace.counterCooldownTicks`, `Soldier.braceCounterCooldownTicks`), so a column of riders only pays the counter once per spearman. Landing any charge hit also checks the charger's own stride (`ChargeImpact.applyImpactSlow`): speed fraction `(massRatio-1)/(massRatio+1)`, capped via `Soldier.chargeSpeedCapTicks/Mult` read by `MovementSystem` — but for THIS check only, a routing/shattered defender or one not facing the charger (`angleOff >= flank.sideArcDeg`) counts as `defender.effectiveMass / CombatConfig.charge.impactSlowUnpreparedMassDivisor` (5), so plowing through a fleeing or already-flanked target barely slows the charger; knockback/throw/bonus damage still use the real mass ratio. Full writeup: `explanation/combat/charge.txt`.
- Crew-unit officers have no `crewRole` (never paired, never fire); `CrewFormation` stands them behind the shooters. Who leads the march is `sim/CrewRegroup.js`: toggle off = carriers lead and never wait, straggling shooters head for their carrier, not the destination.
- Ordered cavalry never goes `'engaged'` on contact, it rides through (`sim/CavalryRideThrough.js`); only a brace stop or bogging down makes it fight in place. Don't apply the impact slow to a braced hit (it undoes the stop).
- New keyboard shortcuts go through `input/KeyBindings.js` (rebindable in Settings → Controls), never a raw `e.code`.
- Far LOD mounts must keep the detailed model's silhouette, colours and `riderMountHeight` (a plain box is obvious
  from afar and moved the rider): horses `mesh/HorseLowModels.js`.
- A reserve (benched) unit heals `CampaignConfig.reserveRegenRate` (15%) of its max soldiers after every battle it
  sits out (`CampaignArmy.regenerateReserve`, called from `CampaignFlow.handleBattleEnded`). Benching is always
  allowed, cap reached or not — `CampaignArmy.setFielded` only blocks moving a unit IN past the cap.
- `goblinSlave` already has `campaignPlayerAvailable: false` (`UnitTypes.js`) — it's never offered to the player
  through the normal hire/reward rollers in ANY army, that's pre-existing. The goblin campaign's free slave army
  (from `CampaignConfig.freeSlaveArmyUnlockBattleIndex` onward, see `CampaignFlow._beginBattle`/`handleBattleEnded`)
  bypasses this by calling `CampaignRoster.addUnit` directly, tagged `entry.freeSlave = true`, fielded beyond the
  unit cap and stripped back out of the roster the instant the battle ends either way.
- Gauntlet (goblin campaign, `CampaignGauntlet.js`): 3 units in, game picks 1 winner by power × last-battle-biome
  matchup (`config/GauntletConfig.js`, invented categorical table — cavalry/ranged/infantry — not simulated).
  Fill rate for eligibility is `aliveCount / baseSizeOf(entry)` (the x1 size), must be within 15% across all three.
- Banners, captain capes, the Warlord cape and lance pennons are shared smooth cloth sheets (`render/mesh/ClothSheet.js`)
  animated by that module's own rAF loop, not by SoldierView; the Cloth physics setting (`clothPhysics`: None, Flags only, On; Graphics) freezes
  them. Only ~1 lance in 5 has a pennon (`mesh/LancePennon.js`). rAF never fires in a hidden Browser pane: call
  `stepCloth(t)` and render by hand to check cloth there.
- On top of the cloth's own flap, banners/capes/pennons get an extra yaw from `SoldierView._applyWindYaw`: swung
  toward `Wind.js`'s slowly-drifting prevailing direction while standing/marching, snapped to straight-backward
  while `soldier.gaitRunning` (sprinting/charging overrides the wind). Each cloth sits in its own wrapper group
  (`officerCapeYaw`, `warlordCapeYaw`, `lancePennonYaw`; the banner's own `bannerRoot` already IS the pivot) found
  once per model build via `getObjectByName`, not per frame. Gated off whenever `clothIsStatic()`. The swing is
  clamped to +-`WIND_MAX_SWING_RAD` off the cloth's own fly axis: past that it would sweep across the body and
  clip through the carrier's own head (seen in-game at ~180 deg off axis) — real cloth pinned that close to the
  body would snag on it first. Capes turn with `_setWorldYaw`; banners and pennons turn ONLY around their own
  pole / lance shaft (`_swivelOnShaft`), any other axis lifts the hoist off the pole. Their twist is baked into
  `rest()` and must be 0 at the hoist.
- Corpses: setting `permanentCorpses` (Gameplay, boxed with Gore). Default on. Off = corpses fade out 1 s after falling (`view._fadeLevel` -> translucent look variants in `SoldierInstancer._fadeLook`) and block nobody; on = beast and Orc Chargob Rider corpses block (`sim/CorpseRules.js`, set from main.js; `ChargobBody.isBody`) and a dead rider shows as a stone lump (`render/CorpseFate.js`).
- Elf women: `RaceBodies.createReshapedHuman` rolls `female` LAST (append-only seed); slimmer chest, wider hips, a braid (`elfBraid`) at tiers 0-2 only. Orc/dwarf/human unchanged.
- `feral` AI tier (`ai/FeralAI.js`, no line/tactics): BattleAI builds a `FeralAI` instead of `TeamAI` when `getTierConfig(tier).feral`. Custom Battle / scenario only: the global AITierPreference never yields it (BattleAI falls back to best_possible, `AITierPicker` shows it only in controlled per-team mode). Numbers `feral*` in `AITierConfig.feral`; check with scenario `feralArena`.
- Chargob doctrine (user, 2026-12-14): herd (`FocusPart` 'herd') and handlers (part null) are separate targets for player and AI; hounds, archers (focus fire) and cavalry go for the HANDLERS (`HoundDirector`, `FocusFireCoordinator`, `SpecialUnitTactics.cavalryTarget`), infantry hits beasts by nearest. Going round the beasts must not pay: `sim/ChargobIntruders.js` + beast `flankStrike`. The herd stands mid-line (spear one side, swords other, `ai/ChargobLineOrder.js`) and goads spearmen only in the last seconds, swordsmen run in behind the released beast (`ChargobDirector`). The goad lane must stay clear of friends: a beast runs straight and bumps whoever stands in it.
- Battlefield trees use the soldier LOD tiers per tree (`render/TreeLod.js`): tier 0 close-up models, tiers 1-2 standard, 3-4 simplified. Nothing gates them on presets; Max (lodEnabled off) shows tier 0 everywhere.
- Skeletons are their own faction (race `skeleton` in `RaceConfig`, 9 types `skeleton*` made by `skeletonOf()` in `UnitTypes.js`; displayName already reads "Skeleton ..."). There is NO `isUndead` input anywhere: `isUndeadType(typeDef)` is the one test; `Soldier.isUndead` / `Unit.isUndead` are derived read-outs (a thrall built from a skeleton source is undead too). Campaign/MP offers are `{typeId}`; the skeleton roll swaps a human-line card via `UnitFamilies.skeletonCounterpart`; skeleton ids are in no pool except the Skeletons army. Old saves (`{typeId, isUndead:true}`) are converted on load by `config/SkeletonMigration.js` (campaign, saga, saved custom rosters). Free Folk and goblins have no skeleton versions.
- Animated race (experimental): `sim/Animators.js` + `config/AnimatorConfig.js`. Animators are back-row soldiers holding a skull staff (a reskinned club: sword weaponType + club matchup, no spear/lance); they hold back unless `animatorFighting` (hurt, unit toggle `animatorsFight`, or no skeleton left; an attack order alone does not) and rout as their own group in `MoraleSystem` (that auto-abandons: skeletons split into an uncontrolled `~free` unit and crumble, `render/SkeletonCrumble.js`, also the death of every foot skeleton); they are gated by `enableTestFeatures` through `UnitFamilies.randomOffer` only (mercenaries swap skeletons for animated; no other path offers them). Animators walk-break on displacement, not `movedThisTick` (formation settling sets it).
- Goblin faces: `render/mesh/GoblinFace.js` (own seed stream, append-only); face details are one vertex-coloured mesh per head, cached by face key. Goblin Warlord has its own eyes and is untouched.
- Highland mountains: `BiomeConfig.highland.mountains` -> `sim/TerrainMountains.js` adds massifs (peak ~34 m x preset scale) inside `TerrainHeightGenerator.generate`, clear of both army foci. Other biomes opt in with the same `mountains` key.
- Twin-shield dwarf (`dwarfTwinShield`, Custom/MP only): two shields per man, no weapon mesh (officers keep a sword). Front + side shield, or both front in melee with no shooter on his right (`sim/TwinGuard.js` -> `soldier.twinFront`, read by `ShieldBlockCalculator`: both facing = hit chance halved). Rooted: x4.5 mass, damage x0.35, never attacks (`CombatConfig.root.twin`, `RootSystem.rootDamageTakenMult`). Shield bash = `WeaponMatchup.shieldBash` (club numbers), `spearWallAttackSpeedMult` 0.1 into a wall. Pose/bash motion: `render/TwinShieldMotion.js`, placed by `SoldierView._placeTwinShields` (`model.shield2`). Scenario `twinShieldDwarf`.
- Cliffs and reach: highland mountain faces steeper than 0.75 become `TerrainType.CLIFF` (blocked) in `sim/TerrainCliffs.js`, which also carves ramps onto ~half the plateaus (the second army's piece is always joined). `sim/TerrainReach.js` labels walkable pieces; `terrain.isReachable` is checked by `TerrainPlacement.isFree` and `DeploymentPhase._canStandAt`, so cut-off plateaus and lake islands (any biome) cannot be deployed on.
- Stuck arrows are render only (`render/StuckArrows.js`): never hang them on a SoldierView group (the instancer detaches and replays those trees); follow the view's position + quaternion instead.
- Soldier highlight (setting `soldierHighlight`, default on): hover outline made by `OrderDragController._evaluateAttackCursor` -> `BattleRenderer.setHoverHighlight` -> `render/HoverHighlight.js` marks `view._highlight`; `SoldierInstancer._emitOutline` draws an inverted hull (`SoldierOutline.js`). Instancing only. Selection and attack rings are depth-tested so they sit under the soldiers.
- Deployment is laid out on flat ground BEFORE the terrain exists (terrain depends on army positions); `main.js` then calls `refitLinesToTerrain` -> `deployment/DeploymentTerrainFit.js`: a unit whose slot is on water/rock keeps a shore margin, slides at most ~22 sideways (lake = flank anchor), else falls back behind it; never to the zone border or in front of the line.
- Goblin waist fringe + loincloth sway (`render/mesh/GoblinClothSway.js`): shared cached geometries get their vertices rewritten each frame by its own rAF loop (hem swings outward only, belt fixed). Built in 3 phase slots from the soldier seed (`createWaistRags/createLoincloth` take `seed`) only while setting `goblinClothPhysics` is on (preset: off in ultraLow/low, on from medium). Static cloth / disableAnimations freeze it to the rest pose. New goblin builders must pass `seed` or all share slot 0.
- LOD 1000 (`LodTier.EXPERIMENTAL`, `render/LodConfig.js`): Model Detail option shown only with Experimental features on (`GraphicsMode._detail` reads it as 1 otherwise); every soldier uses it at every distance. Experimental builders go in the `t1000` slot of `pick()` in `SoldierMeshFactory` (defaults to the tier-0 builder). Tier 0 and LOD 1000 are now the same close-up look (user accepted LOD 1000 on 2026-12-16), so new close-up looks go in the tier-0 slot; `t1000` is only for things that should differ from tier 0. `SoldierMeshFactory.getTier()` returns the 0-4 ladder tier (1000 reads as 0); `isCloseLook()` is true for tier 0 and 1000; use `baseTierOf()` (1000 -> 1) elsewhere, e.g. trees.
- Foot run look (`render/RunMotion.js`, setting `runMotion`, off in ultraLow/low): bounce with flight phase, torso twist, speed lean, longer stride; "charge" = running with a personal `targetId` (the sim's speed-threshold charge is true for ALL running infantry, so it can't tell them apart). Render only; mounted men and tier >= 3 keep the plain lean. `UnitTypes.canRun === false` (grown troll) stops a type running (`Gait.typeCanRun`), except routing, which always runs. If the torso twist looks like it turns with the hips, flip `TWIST_SIGN`.
- LOD 1000 humans: armoured men (not the 'cloth' tier) wear a team-colour surcoat, belt, white castle (red team: crossed swords) PAINTED on the cloth (`SurcoatEmblem.js` wraps it onto the coat surface, never a floating plate) and an optional long cloth-physics cloak (`SurcoatCloak.js`, a ClothSheet); lieutenants get the emblem large on the back instead of the cloak (`addBackEmblem`, called by the composer; sword held `SURCOAT_SWORD_PUSH` further out so it clears the coat) (`mesh/SurcoatLook.js`, `createBlobBody(..., surcoat=true)` via `SoldierMeshFactory._pickBlob` tier-0 slot; tier 0 and LOD 1000 both use it). It shares the torso material so team colour + HP tint follow; no skirt (hem at the hips). Tiers 1-4 unchanged. Unarmoured men (hood = archers) get a quilted gambeson instead (`mesh/ArcherGambeson.js`, same emblem machinery via `surcoatKey`); the archer's quiver hangs `QUIVER_COAT_PUSH` further back and he wears no cloak (it would hide the quiver). The lieutenant's sash is built over the coat (`surcoatFit` -> `createOfficerInsignia(..., coat)`), so it lies on top of the back emblem, never inside it.
- Goblin rags are dirty cloth in a per-goblin colour (`mesh/GoblinRags.js`, 4 seeded `KITS` from `rollGoblinKit`, own seed stream; optional shoulder hide `mesh/GoblinHide.js`). Team colour is NOT on the rags: it is the stripe + belt pennant in `mesh/GoblinTeamMarks.js` (same surface and sway params as the front flap, so keep them in step) and the chest sash; slaves show it on the collar. Sway strength is `SWAY_AMP_*` (the old 2 cm was invisible).
- Gore cuts cover every race (head / leg / hand): a body marks head nodes `goreHead` (or a merged mesh `goreSplit` -> {stays, head}) plus `userData.goreNeck`; trolls keep theirs in a `goreFrame` torso group (`neck.frame`). Tier 4 far bodies of trolls (and orc legs) stay whole.
- Torso cut (`gore/TorsoCut.js`) is generic: it slices whatever meshes the body has at the waist (just above the leg rigs), so a new body needs no markers. Meshes whose position usage is not static (cloth sheets) are left alone.
- Goblin tier-1 sphere head is slimmed (`GOBLIN_T1_SLIM` in `GoblinLook.js`, x0.75) so it does not balloon vs the slender tier-0 block; tier 2+ (MediumModels) stays the stock sphere. Elite helm x-scale: tier 0 0.76, tier 1 0.9.
- Tactical map backdrop is a per-race tent (`render/TacticalThemes.js`, chosen once from the player's team majority race). New race = a theme entry + a props painter in `TacticalProps*.js`.
- Ruins and camp props have a close-up (tier 0) model: `TerrainObstacleView._props` is a second `TreeLod` (`closeLook`, so Experimental 1000 shows tier 0). Ruins: `buildRuinGeometry(id, variant, true)` draws extras from a second rng (`dr`), so the layout matches the standard model. Props: `CLOSE_BUILDERS` in `BiomeSceneryBuilder.js` (only `goblin_hideTent` so far, `hideTentClose`). Modes below Close-up (default is tier 1) never show it. Ruins also have a simplified build for tiers 3-4 (`buildRuinGeometry(id, variant, 'low')`: same rng draws, wall courses merged, fewer flutes/rubble). Tent skulls use `skullClose` at tier 0.
- Animators (`sim/Animators.js`): each owns exactly 3 skeleton slots (`null` = never existed, conjured beside it); one skeleton per 15 s unbroken channel. Channel pose `render/ChannelMotion.js`; a conjured skeleton (`soldier.conjured`) rises out of the ground as flying bones join (`render/ConjureMotion.js`, driven by `SoldierView._stepConjure`; the opaque terrain hides the part below ground). Robe team lines are flat ribbons inside one facet of the 14-sided robe lathe (`mesh/AnimatorRobe.js`): a curved stripe on a faceted robe cuts through it.
- Profiles + campaign/saga saves are shared across browsers/incognito/tabs on the local server: `src/storage/SharedSaveSync.js` (classic script first in `index.html`) mirrors those localStorage keys to `store.json` in the user data folder (`%APPDATA%\ShatteredArms`, never the project) via `/api/store` in `serve_nocache.py`. No endpoint (Worker/deploy, plain http.server): `src/storage/SaveFolderBackend.js` asks once for a folder (File System Access API, Chrome/Edge/Opera only; handle kept in IndexedDB; creates `<picked>/ShatteredArms/store.json`; Settings > Saves = `ui/settings/SaveFolderPage.js`); other browsers stay per-browser. `index.html` awaits `window.__saveSyncReady` before importing `main.js`, because modules read localStorage while evaluating. The `/api/store` probe runs only on localhost/LAN hosts. New save keys must match its `PREFIXES`. Restart the python server after pulling this.
- Commanders (experimental, `sim/Commander.js`): Unit does not store its type def, so pass it to `Commander.attach`. The commander bannerman is an `extraSeat` soldier (excluded from roster counts); commander types (`commander*`, Custom/MP only) and the necromancer (no banner mechanics) are off in the campaign, only the Warlord is a commander there. No living commander = no effect.
- Bridges are a slab on piers (`render/BridgeView.js`), render only: the sim still walks on raised deck cells. `sim/BridgeTiers.js` records `terrain.bridgeWet` (deck cells that were water), `bridgeBed` (vertex heights before the raise) and `bridgeSpans` (centrelines); `TerrainSurfaceView` lowers the bank under them to the river bed, `WaterField` counts them as water. The deck is only ~0.65 above the water, so piers show little; raising it means changing `raiseBridgeCells` targets.
- Officer/banner seats are enforced after EVERY re-layout (`sim/SeatReflow.js` `reseatLeaders`, called from `Unit._layoutGrid` and `_applyExistingShape`): slots are re-dealt by world position on each order/turn/casualty and know nothing of ranks. Slot x grows toward the unit's LEFT (first column = right end).
- Free Folk lieutenant: ONE per unit (`singleLieutenant`), looks like any man plus a red hat feather (`UnitTypes.plainOfficer`, `render/mesh/HatFeather.js`; composer skips all insignia/sword swap). View them in `models-test.html?rows=freeFolk` (link "Free Folk" in the bar). Officer names are culture pools in `config/OfficerConfig.js` (human pools are invented words, never real-world cultures); a type must be in `HAS_OFFICERS` to field officers.
