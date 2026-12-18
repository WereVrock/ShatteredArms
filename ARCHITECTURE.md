# Architecture summary

## src/campaign/FastBattleBonus.js
- Computes the campaign's remaining fast battle gold from simulation ticks; used by CampaignFlow and the battle HUD.

## src/ui/CampaignBattleSummary.js
- Builds the campaign bonus indicator and the post-battle casualty report; called by main.js.

Short, bullet-only notes per file/module, built up as files get read in depth —
so future sessions can skip re-reading them. See CLAUDE.md "Token economy".
Not a design doc (that's `prtcls/protocols/*.prtcl`); just "what's in this file".

Format per entry: `### path/File.js` then a few bullets (role, key exports, callers).
Delete/replace an entry if the file changes enough to make it wrong.

## src/render/mesh/HerderHair.js
- `addHerderHair` builds the hair that reaches into the Horse Herder's low brim and wraps over the ears.
  The human mesh builders select it using the exclusive `herderHat` headwear key from `FreeFolkUnitTypes`.

## src/render/mesh/HerderHat.js
- `buildHerderHat(headY, seed)` supplies varied felt colours and silhouettes to `HelmetFactory`.
  The inner brim keeps the same fit over the hair across all variants.

## src/render/BloodEffects.js
- Gore, render-only. `BloodSplatterView(x,z,dirX,dirZ,scene,intense,greenBlood)`: one THREE.Points burst
  on a hit (spawned by `BattleRenderer`, only with gore on). `BloodPoolField`: all pools in one geometry,
  each a 4x4 grid draped on `ActiveTerrain.heightAt` (500 slots, oldest overwritten); `spawn(x,z,greenBlood)`,
  `setVisible(on)`. `greenBlood` just swaps the droplet/pool base colour (green for goblin/hobgoblin race ids,
  via `raceOfSoldier` at the call sites in `BattleRenderer`/`DeathEffects`); everything else is race-agnostic.
  Used by `DeathEffects`.

## src/render/gore/
- Dismemberment. `GoreCuts.js` (owned by `DeathEffects`) keeps one record per cut; `update(dt, shown)`
  applies or undoes it and re-applies after an LOD rebuild. `CutRoll.js` picks (foot: head / leg / hand;
  horse riders: head / hand / horseHead / horseLeg), `FootCuts.js` / `HorseCuts.js` change the model,
  `HeadCut.js` documents the `goreHead` / `goreSplit` / `goreNeck` markers the mesh builders set (every race has them
  except tier 4 trolls and the tier 4 orc leg: orcs, brute, Warlord, trolls split skin/head in their own builders;
  trolls' head parts sit in a leaning `goreFrame` group),
  `TorsoCut.js` cuts a man on foot through the waist with no per-race markers (meshes above the line leave whole,
  straddling ones are sliced by `PlaneSlice.js` `sliceAtY`; legs never touched; weapon + shield go with the top half),
  `SeveredPiece.js` is the part on the ground, `GoreParts.js` the wound caps and tint-following clones.
- Rates: `config/GoreConfig.js` (`cutRate`, `cutRateByWeapon` keyed by `soldier.lastHitWeapon`).

## src/render/CorpseGroundFit.js
- `bipedFallYaw(soldier)` (stable per id), `applyBipedFall(group, soldier, progress, tumble)` and
  `mountSlope(soldier, side, progress)`: which way a corpse falls and its tilt to the ground.
  Used by `SoldierView`, `GoreCuts`, `DeathEffects`.

## src/render/DeathEffects.js
- Battle-only death extras, render side: planted weapons (`PlantedWeapon`), a living horse sometimes
  fleeing (`FleeingHorse`), a blood pool and a possible cut (both always recorded; shown by gore level).
  `DeathEffects.check(view)` is called once per soldier view per frame by `BattleRenderer`; it fires
  once on the dead-state transition (`view.deathHandled`) and reverses on revive.

## src/render/mesh/OfficerInsignia.js
- Officer kit as one merged mesh per rank + body fit (`FITS`). Non-goblin fits: helm, plate, crest,
  cloak / sash. Goblin/goblinElite fits (`FITS.goblin`/`FITS.elite`, `skullPole: true`): plain
  soldier + skull pole only, plus a captain-only plate — no helm/crest/gorget/cloak/sash (see
  `buildKit`'s `f.skullPole` branch).
  Orc fits (`bare: true, orc: true`, `helmHead`): iron `OrcHelm.orcOfficerHelmParts` instead of the human
  knight helm, and `addOrcSash` for the lieutenant (captain keeps the cape). The gold cape clasps are placed
  on the cape's own hoist corners (`shoulderX + 0.035`, y +0.03, z -R cos 1.45) so they never float loose.
  Elite fit also wears the deer-skull helmet (`addSkullHelmet`); at tier 0 the whole skull is run
  through `squeezedAdd(HEAD_T0_SCALE)` because the tier-0 head is the narrow faceted block, not the
  tier-1 sphere. The two goblin fits carry a `torso` radius profile used only by the harness vest.
  `createOfficerInsignia(rank, bodyVariant, hasShield, tier, clothSlot)`, `officerDefOf`, `DWARF_OFFICER_CHEST`;
  called by `SoldierModelComposer` (which passes `SoldierMeshFactory.getTier()`). The captain's cloak is
  NOT in the merged kit: it is a separate waving `ClothSheet` mesh (`capeMesh`, key `cape.<fit>.<slot>`),
  inside a wrapper group (name `officerCapeYaw`) pivoted at shoulder height so SoldierView's wind-yaw
  rotation swings the cape about the shoulders, not the body's feet-level origin. `GoblinWarlordArmor`'s
  `createWarlordCape` is wrapped the same way (name `warlordCapeYaw`, pivoted at the cape's top/pin edge). Cache key includes
  the held-in-hand flag (see OfficerSkullPole) and the tier-0 flag.

## src/render/mesh/OfficerSkullPole.js
- Goblin/elite officers' rank marker: a trophy skull pole, two carrying modes picked by
  `createOfficerInsignia` from `hasShield`. `back` (shield units: off-hand busy) strapped behind
  the body, as before. `hand` (no shield) gripped in the free hand, mirrored off the sword hand's
  known anchor (`SWORD_ARM_ANCHORS.goblin` in `SoldierModelComposer`), leaning outward.
  `addSkullPole(add, captain, heldInHand)`; `backPoleAxis(captain)` is the single source of truth
  for the back pole's foot / lean / radius, so `OfficerPoleHarness` can build onto it.

## src/render/mesh/OfficerPoleHarness.js
- The harness vest a goblin officer wears when the pole is on his back (back mode only): leather
  back panel, chest belt, a brace over each shoulder, and the wooden batten + struts + cord
  lashings + socket cup that actually carry the pole. Built in BODY space; torso points are written
  in chest space and pushed through `toBody`, so the vest follows the hunch while the batten does
  not. `addPoleHarness(add, f, captain)`, called from `OfficerInsignia.buildKit`.

## src/render/mesh/OfficerSash.js
- Brute sash uses the sculpted, depth-squashed body surface directly, without the officer kit's torso tilt;
  its edges are projected back onto that surface and its narrower band keeps clear of the weapon side.
- Lieutenant's wrapped, knotted sash. `addSash` (human/elf/dwarf/hobgoblin kit), `addOrcSash` (orc variant:
  broad hide band with bone tooth studs and a bone clasp, opposite diagonal to the team baldric).
  `addOrcSash` lays the band flat ON the body: the centre line follows the diagonal over the trunk and each
  cross-section is offset along the surface NORMAL, with the band width laid along the surface — a vertical
  ribbon (the human sash's construction) cuts into the orc/brute shoulder dome. Radius = chest profile +
  `f.sashMuscle` swell (OrcMuscle); `f.sashTop` sets the high side. `profileRadius` (also `DwarfBeard`,
  OrcBodyBuilder).

## src/render/mesh/DwarfBeard.js
- Dwarf beard draped over soldier or officer chest. `dwarfBeardGeometry`, called by `RaceBodies`.

## src/render/mesh/RaceBodies.js
- Race body dispatch: `RACE_LOOKS` (scale / torso / head / legR / hips / reach + skin and hair palettes) and
  `createRaceBody(race, color, helmetType, seed, tier, officer)` (called by `SoldierMeshFactory.createRaceBody`).
- Elf/dwarf reshape the human body of each LOD tier (`createReshapedHuman`); orcs, the orc brute and trolls
  delegate to `OrcBodyBuilder.js` / `TrollBody.js`. `isRaceBodyVariant` gates the rider scale and the
  `SoldierModelComposer` weapon reach, so a new race body needs a `RACE_LOOKS` entry + a builder branch only.

## src/render/mesh/OrcBodyBuilder.js
- Hair lives in `OrcHair.js` (9 styles + colour palette, authored in head space; builder places it on the rank orc or brute head). `rollHair` is the LAST roll in `rollOrc`.
- The brute team baldric uses `sculptedBaldric`, sampled across its width and around the actual muscle surface;
  the simpler lathe-profile band clips into its shoulders.
- Rank orc and brute baldrics get a cached plate-aware variant lifted over the chest armour when it is worn.
- Rank orcs reuse the brute head geometry, face and hair, translated to the rank orc's head position;
  `OrcHelm.ORC_HELM_HEADS.orc` fits the shared head. Distant tiers retain its skull and jaw silhouette.
- Half-naked, armless orc bodies: `createOrcBody(color, seed, tier, officer, build)`. `build` is `'orc'`
  (rank and file: one random orc cap / pauldron / breastplate piece, mohawk/topknot hair) or `'brute'`
  (Orc Brute: no helmet, bald or mohawk, huge trap + deltoid masses, back hump, head pushed forward out of
  the chest, undershot jaw and oversized tusks; armless like the rank orcs, weapon floats at the hand anchor,
  which sits a little forward for the brute so the axe clears the chest).
- The trunk itself is sculpted (`TrunkSculpt.createTrunkGeometry`): pecs, abs, deltoids, traps and the brute's
  back hump are radial muscle swells in `orcMuscle`/`bruteMuscle`, so they are one skin with the body instead of
  ellipsoids whose join shows a hard rim. Team baldric (`baldricGeometry`) and breastplate (`fittedPlate`, with a
  neckline) are laid on the trunk profile + muscle swell, so gear neither floats off nor sinks into the muscles.
- Owns `ORC_LOOKS` (merged into `RACE_LOOKS` by RaceBodies) and the orc/brute team-colour kit (loincloth,
  baldric, arm bands, belt). Soldier helmets are `OrcHelm.createOrcHelm` (three crude iron silhouettes); orc
  officers get `OrcHelm.orcOfficerHelmParts` through OfficerInsignia. Tier 3 is a lathed trunk + block skull/jaw,
  tier 4 boxes (the brute's keeps the shoulder width and forward head); tier 0 is the same body as tier 1.
- Brute head/trap coordinates are body-local constants (`BRUTE`, `BRUTE_TRUNK`); its officer fit is
  `FITS.orcBrute` in `OfficerInsignia.js`, and gore treats it as a merged-head body (`gore/CutRoll.js`).
- The orc models are wider than the human formation slot: orc types use `collisionRadius` 0.55 (brute 0.6) and
  the brute a 1.35 `formationSpacing` (see CustomRaceUnitTypes.js).

## src/render/mesh/TrunkSculpt.js
- `createTrunkGeometry(profile, depth, capY, muscle)`: body of revolution whose radius at each (height, angle)
  is the Catmull-Rom-interpolated trunk profile plus a muscle offset from `muscle(y, theta)`. Faces/normals are
  built by hand (wrapped seam, analytic tangents), so the torso is one smooth skin with no faceting rings and
  no add-on muscle rims. `smoothRadius(profile, y)`. Used by `OrcBodyBuilder.js` (orc + brute trunks).

## src/render/mesh/OrcMuscle.js
- `orcMuscle(y, theta)` / `bruteMuscle(y, theta)`: the radial muscle relief (pecs, abs, brute deltoids, traps,
  back hump) fed to `TrunkSculpt.createTrunkGeometry` by OrcBodyBuilder. Live in their own module because the
  orc lieutenant's sash (`OfficerSash.addOrcSash`) is fitted to the SAME surface through the FITS.sashMuscle
  hook, so the leather lies on the sculpted shoulder/chest instead of cutting into it.

## src/render/mesh/OrcHelm.js
- Orc headgear: crude riveted iron caps that sit above the brow so the face and tusks stay bare.
  `ORC_HELM_HEADS` (head cage per orc build), `createOrcHelm(style, simple)` (three soldier silhouettes:
  plain cap, nasal guard, spiked cap; one merged vertex-coloured mesh) and `orcOfficerHelmParts(kind, captain)`
  (captain: gold trim, big horns, crest fin; lieutenant: silver trim, low ridge), consumed by OfficerInsignia.

## src/render/mesh/RaceBodyParts.js
- Shared low-level geometry helpers for the race body builders: `ellipsoid`, `cone`, `part`, `limb`,
  `earEntry`, `featureMesh`, `legGeometry`, `HEAD_Y`. Used by `RaceBodies.js` and `OrcBodyBuilder.js`.

## src/render/mesh/LookRoll.js
- `rollFrom(seed)`: one deterministic `roll(n)` per seed, so a soldier looks the same at every LOD and reload.
  Used by `RaceBodies.js` and `OrcBodyBuilder.js`.

## models-test.html
- Model viewer (bodies, helmets, weapons, shields, officers). URL: `?rows=orc,orcBrute&tiers=1,0&n=4&seed=7&helm=..&weapon=..&model=battleAxe&officer=captain`.
  `?cam=head|body|at&i=..&dist=..&yaw=..&y=..&ty=..&onlyTier=..` frames one subject for screenshots;
  `window.view` exposes the same helpers for the console.

## src/render/ContextRecovery.js
- Lost WebGL context handling: notice, Reload button, auto-reload when safe (5 s in a visible tab, at most once
  per 2 min). `watchContextLoss` (every renderer owner), `setAutoReloadCheck` (`main.js`).

## src/render/ChargobAttackMotion.js
- Keyframed chargob attack (head down, lunge + horn toss with side twist, stomp). `ChargobAttackMotion`
  (`start`/`apply`/`reset`), `CHARGOB_ATTACK_DURATION`; used by `SoldierView._applyChargobAttack`.

## src/render/mesh/ChargobBeastBuilder.js
- Chargob model: one lofted body+head mesh (head cannot move on its own), 4 leg pivots at y 0.46
  (`userData.horseLegs`), tail pivot; 32 seeded looks, tiers 1-4. Called by `SoldierMeshFactory`.
- Also the orc rider's mount: seat height and rider leg pose are set in `buildChargob` userData.
- Far tiers are cheap via `DETAIL.simple/ultra` flags (`lowLeg`, `kitCoarse` thins the war kit through `surf.coarse`
  in `BeastWarPaint`). Hound far tiers likewise: `DETAIL[3/4]` in `HoundBuilder`.

## src/render/mesh/HorseLowModels.js
- Horse tiers 3-4 and skeleton horse tiers 2-4. Called by `SoldierMeshFactory`.

## `src/render/RootPlantMotion.js`
- Dwarf shield root animation (lift, slam, settle; reversed to pull out), render only.
- `stepRootPlant`, `rootPlantPose`, `applyRootShieldPose`; used by `SoldierView.sync` and `models-test.html`.

## `src/render/AnimationCatalog.js`
- All playable soldier animations (how to trigger each) + `detectAnimations(unit, tier)`, which measures which ones a unit really has.
- Used by `ui/ModelViewer.js`.

## src/render/mesh/CrossbowBuilder.js
- `createCrossbow()`: one-man crossbow (dwarf Thunderer). Same userData contract as `BowBuilder`, so `layoutBowString` / the bow draw animate it.
- Picked in `SoldierModelComposer` for `rangedWeaponType: crossbow` without `crew` (crew = megabow).

## render/WeaponViewFactory.js
- Picks the hand weapon mesh: `weaponModel` (unit-specific look) first, then `weaponType` + body variant.
- Called by SoldierModelComposer, DeathEffects (planted weapon), UnitIconComposer. Meshes: grip at origin, length +Z, blade flat in YZ.

## src/render/GetUpMotion.js
- `SoldierView` uses `isDown` and `getUpProgress` to time recovery. `bipedGetUpPose` drives continuous hip and knee angles via `applyGetUpLegs`; mounts use `mountFallProgress`.
- `render/GetUpGroundFit.js` seats the posed model against terrain under its visible meshes, including gear. SoldierView calls it after posing the legs and gear.

## src/render/mesh/ShieldBuilder.js
- Per-body-variant shield geometry: `createShield` (banner, human-like), `createGoblinShield(crestSeed?)`,
  `createHobgoblinShield`, `createWarlordShield(teamColor)`, `createDwarfShield`. All face +Z (SoldierView
  rotates only `rotation.y`), so a shape whose axis isn't already Z must bake the rotation into the
  GEOMETRY, not the mesh (see the goblin disc's `rotateX`).
  `createGoblinShield` with a `crestSeed` string (e.g. `"goblinSpearman:captain"`) paints a hobgoblin-style
  emblem on the officer's shield face (`CREST_DESIGNS`/`CREST_COLOURS` reused from `HobgoblinCrest.js`,
  design/colour picked by a hash of the seed — same role always shows the same emblem).
  Called by `ShieldViewFactory`.

## src/render/ShieldViewFactory.js
- `createForBodyVariant(bodyVariant, teamColorHex?, officerCrestSeed?)`: picks the shield builder by
  body variant. `officerCrestSeed` only matters for goblin/goblinElite (forwarded to
  `createGoblinShield`); every other shield ignores it. Called by `SoldierModelComposer`,
  `UnitIconComposer` (no team colour / crest seed — icons are team-agnostic).

## src/render/mesh/MeshMerge.js
- Static mesh-merge helpers used throughout `render/mesh/*`: `partMatrix`/`poseMatrix` (build a part's
  transform), `paint` (flat per-vertex colour, drops UV), `mergeGeometries` (position/normal/colour-if-all-
  have-it), `mergeColoredGeometries` (same but every part gets a colour, white if it had none). Geometries
  are cloned before their matrix is applied, so cached/shared inputs are never mutated.

## src/ui/CustomBattleSetup.js
- Custom Battle screen. Desktop: two team strips (header via shared `_buildTeamHeader`: role,
  Mirror, Fill Army, AI tier) + a shared palette with +Blue/+Red per card. Touch (`isTouchDevice()`):
  `_buildMobileLayout` instead — three tabs (`_mobilePane`: 'red'|'blue'|'settings'). Red/Blue are
  ONLY `_buildMobileSplit`: that team's roster ("Added") and the palette ("Available", tap-card-to-
  add, no +Blue/+Red, no visible label) each get a fixed half of the remaining height, as compact as
  CSS can make it — no header/race/biome on these two, by design (every pixel goes to cards).
  Settings (`_buildMobileSettingsPane`) holds everything else exactly once: both teams' headers,
  race/biome/ruin, and Start/Reset/Back (CSS in `mobile.css`'s "mobile 3-tab layout" section).
- `_fillArmy(teamId)`: resizes a team's EXISTING entries (never adds/removes one) via greedy
  per-step hill-climb (`RosterScaling.sizeStateOf`) until its total `previewPower` sum is as close
  as possible to the other team's — used by the Fill Army button.
- Scroll position across re-renders: `ScrollMemory.js` (`SCROLL_TARGETS`, incl. the mobile panes).

## src/scenarios/RosterScaling.js
- Shared by CustomBattleSetup and MPLobby: `baseSizeFor` (recruit-size step), `sizeStateOf` (base/
  count/canDecrease/canIncrease for a roster entry), `stepSoldierCount` (mutates by one base-size
  step, capped at `MAX_UPGRADES`).

## src/ui/ModelViewer.js
- Standalone unit/animation viewer. Orbit via Pointer Events: one pointer drags (az/el), a second
  pointer down starts a pinch (`pointers` Map keyed by pointerId; distance ratio scales `_cam.dist`,
  same sense as OS pinch-zoom); lifting to one finger resumes orbit from its current position (no
  jump). `setPointerCapture` is wrapped in try/catch — tracking must not abort if capture fails.

## src/render/mesh/HobgoblinCrest.js
- One family-crest emblem per hobgoblin soldier, painted onto a curved surface (chest/back cylinder,
  pauldron/helmet sphere, belt) by projecting a flat design's triangles onto it (`surfaceMapper`,
  `subdivide`). Exports reused elsewhere: `CREST_DESIGNS` (16 shapes), `CREST_COLOURS` (6 hues),
  `PLACES`/`CREST_PLACE_COUNT`. `createHobgoblinCrest(look, ctx)` returns `{ mesh, parent }`.
  `ShieldBuilder.js` reuses `CREST_DESIGNS`/`CREST_COLOURS` for the goblin officer shield emblem
  (flat applique there, not surface-projected — a shield face is already flat).

## src/sim/CombatResolutionSystem.js
- Melee tick resolution. `update(allSoldiers, unitsById)` iterates attackers, decays per-soldier
  cooldowns (stagger, brace-counter, charge-impact-slow), then dispatches to `_resolveAttack` for
  an 'engaged' soldier's `targetId` or a 'marching'/'impetuous' soldier's `contactTargetId` (passing
  attack, set by `ContactAttackSystem`). `_resolveAttack` chains Cleave to adjacent enemies on a miss
  or kill; `_resolveSingleAttack` handles the damage pipeline: to-hit, flank
  geometry (unit-facing for spear walls via `ChargeImpact.computeAngleOffUnitFacing`, soldier-facing
  otherwise), spear brace (`SpearBrace.assess` + `ChargeImpact.applyBraceCounter`), block, base damage
  + every multiplier, charge bonus/throw (`ChargeImpact.applyThrow`), the momentum check on any charge
  hit (`ChargeImpact.applyImpactSlow`, fed `impactSlowMassRatio` — the real mass ratio UNLESS the
  defender is routing/shattered or not facing the charger, in which case its mass counts as 1/5 for
  this check only; see `explanation/combat/charge.txt`), non-charge mass shove
  (`ChargeImpact.applyNudge`). The charge/brace physical effects (impact slow, swerve, throw, brace
  counter, fling, nudge, unit-facing angle) live in `ChargeImpact.js`, which this file calls into —
  `applyBraceCounter` alone takes `this` as `resolver` (needs `.events`/`._maybeRaiseThrallFromKiller`,
  same pattern as `BloodFury.js`). Champion extras split out: Blood Fury is `BloodFury.js`
  (`_maybeFireBloodFury`/`applyBloodFuryArea`/`applyBloodFuryBlast` are thin wrappers — the last two
  stay public since `CheatKeyActions.js` calls them directly); retaliation, Wide Arc, Interpose,
  heal-on-kill and thrall-raising stay in this file (`_applyRetaliation`, `_findWideArcTarget`,
  `_findInterposeBodyguard`, `_applyHealOnKill`, `_maybeRaiseThrall`/`_maybeRaiseThrallFromKiller`).
  Area strikes (chargob gore, Blood Fury) and single-target throws share `ChargeImpact.applyFling`/
  `.applyThrow` math but are separate call paths. `drainEvents()` is how `BattleSimulation` pulls this
  tick's event list (hit/miss/block/death/knockdown/brace/...) for the renderer and AI debug log.

## src/sim/CavalryRideThrough.js
- `update(soldier, unit)` (called by `TargetingSystem`): true = ordered cavalry must not engage; also
  keeps the straight-line timer `MovementSystem` reads. `massAgainst(other, rider)` is used by
  `CollisionSystem`.

## src/sim/ChargeImpact.js
- Charge collision physics, split out of `CombatResolutionSystem` (see its entry above) to keep that
  file smaller: `applyImpactSlow(attacker, massRatio)` (momentum-retain speed cap),
  `startSwerve(attacker)` (brace-survivor sideways bolt), `applyThrow(attacker, defender)` (charge
  knockback velocity/airborne/knockdown), `applyBraceCounter(resolver, spearman, charger,
  braceStrength, pierceSpearwall)` (unblockable counter damage to the charger — the one function here
  needing `resolver` for `.events`/`._maybeRaiseThrallFromKiller`), `applyFling`/`applyNudge` (shared
  with the giant club's area strike), `computeAngleOffUnitFacing` (spear-wall flank geometry against
  unit facing). All pure data-in/data-out except `applyBraceCounter`. `CombatResolutionSystem`
  decides WHEN each fires; this file only knows HOW. Full calculation written out in
  `explanation/combat/charge.txt`.

## src/sim/BloodFury.js
- Champion "blast nearby enemies below an HP threshold" skill, split out of
  `CombatResolutionSystem` (still needs it as `resolver` — reads `.events`/`._tick`, calls
  `._applyHealOnKill`/`._maybeRaiseThrall`). `maybeFire(resolver, defender, attacker, defenderMods,
  unitsById)` is the trigger + cooldown gate, called from `CombatResolutionSystem.update`.
  `applyArea(resolver, champion, unitsById, blastMass, radius, origin, alwaysHit)` finds every living
  enemy soldier/companion within radius (plus `alwaysHit` regardless of range) and blasts each via
  `applyBlast` (damage, stagger, knockdown + throw above `minMassRatioForKnockback`, kill credit +
  thrall roll). `applyArea`/`applyBlast` are also called directly by the debug cheat
  (`CheatKeyActions.js`) through `CombatResolutionSystem`'s wrapper methods of the same name.

## Crew weapons (goblin megabowman)

- `sim/CrewRegroup.js` (called by `Unit`) decides who leads a crew march: `anchorSoldiers` (order anchor), `start` (re-pair when "leave carrier" goes off), `steer` (stragglers head for their carrier), `carriersWalking`. Officers are outside the pairs and follow the shooters.
- `sim/CrewPairing.js` pairs carrier/shooter and publishes the "leave carrier" state, `sim/CrewFormation.js` lays out pair cells, `sim/CrewFireControl.js` kneels and fires. Button icon: `ui/CrewIcon.js` (`crewIcon(leaving)`, used by `ui/CommandBarView.js`).
- `sim/MovementSystem.js` `settleBonus()` caps the idle settle-tolerance ramp for leashed hounds and crew members.

## Keyboard controls and game speed
- `src/input/KeyBindings.js`: rebindable actions + defaults (`KEY_SECTIONS`), `matches(e, id)`, `groupFor(e)`,
  `bind` (swaps on conflict). Only overrides are saved (`SettingsStore.keyBindings`). Used by `main.js`,
  `CameraController`, `ArmyBarHotkeys`, `HelpPanel`, `TouchUi`.
- `src/ui/settings/KeyBindingsPage.js`: Settings → Controls page body.
- `src/ui/GameSpeedControl.js`: pause button + unfolding speed button under the top bar (`GAME_SPEEDS`, ½–8×); `main.js` calls `sync` each
  frame, hidden in networked battles; no pause button in same-device turn-based.
- `src/ui/armybar/ArmyBarHotkeys.js`: unit groups (Ctrl+group key saves, key selects) and the make-squad key.

## Deployment zone overlay
- `src/deployment/DeploymentZoneView.js`: translucent zone fill + outline per team; `show/hide/hideAll`, re-drapes when the active terrain changes. Used by `main.js`.
- `src/deployment/DeploymentZoneDrape.js`: `buildDrapedZonePositions` clips the terrain's own triangles to the zone, so the fill never clips into slopes (keep the diagonal in step with `TerrainSurfaceView._buildChunk`).

## src/render/RiderThrow.js
- A dead horse / hobgoblin-beast rider lands apart from the mount (90%, stable per soldier id).
- `riderIsThrown(view)`, `riderLanding(soldier, side)`, `applyThrownRider(view, side)`; called by SoldierView `_applyMountDeath` and gore/GoreCuts.

## src/campaign/UnitFamilies.js
- Family classification (`familyOf`, shielded/unshielded pairing) plus the campaign/Custom Battle unit
  pool. `ARMY_RACES` lists the selectable armies; `filterForArmy` narrows the flat pool per army race.
  Most races (`goblin`/`elf`/`dwarf`/`orc`/`troll`) filter by an explicit id list already; `mercenaries`
  used to filter by excluding everything else (elites, hobgoblins, other races) and so silently picked up
  any new goblin-family type (hound handlers, chargobs, megabowmen included) — now it's a hand-maintained
  whitelist, `MERCENARY_TYPE_IDS`, so a new unit type never enters that army without an explicit edit here.
  `campaignPoolTypeIds`/`customBattlePaletteTypeIds`/`randomOffer`/`randomGoblinOffer` all route through
  `filterForArmy`. All four also take an optional `excludeTypeIds` list, applied on top of the army filter —
  used by `CampaignFlow`/`CampaignRewards` to drop `GOBLIN_ARMY_HIRE_UNLOCK_EXCLUDE_IDS` (slaves + elites) from
  goblin-army hires once the free slave army unlocks (see `CampaignGauntlet.js`). Note `goblinSlave` already
  carries `campaignPlayerAvailable: false` on its `UnitTypes` entry, so it was never offered to the player
  through these rollers in any army to begin with — the exclude list's slave entry is just defensive.

## src/campaign/CampaignGauntlet.js
- The goblin campaign's "Gauntlet": player picks 3 roster units with a known elite counterpart
  (`GAUNTLET_ELITE_OF`) and comparable fill rate (`fillRateOf` = `aliveCount / baseSizeOf(entry)`, all three
  within `CampaignConfig.gauntletFillRateTolerance` of each other, checked by `fillRatesClose`). `runGauntlet`
  rolls one power-weighted random winner (`UnitPreview.previewPower` × `GauntletConfig.biomeMultiplierFor` on
  `state.lastBiomeId`), promotes it to its elite type (xp = own + half of each loser's, soldier count jittered
  ±`gauntletSoldierJitter`, upgrade tier x1/x2/x3 preserved), and splices the two losers out of the roster.
  Wired into `CampaignFlow._showGauntletPicker`/`_resolveGauntlet`. `state.lastBiomeId` is written from
  `main.js`'s terrain setup (`activeCampaignBattle.state.lastBiomeId = terrainBiome`), not from campaign code.

## src/config/GauntletConfig.js
- `BiomeGauntletMatchup`: a hand-invented per-biome multiplier table (cavalry/ranged/infantry categories, via
  `UnitClasses.isCavalry`/`weaponType === 'bow'`) used only by `CampaignGauntlet.runGauntlet`. Not a simulated
  terrain effect — campaign battles have no other biome-vs-combat interaction today.

## src/render/mesh/ClothSheet.js
- Smooth waving cloth: `clothGeometry(key, makeSpec)` builds a parametric grid sheet (`rest`, `flapDir`,
  `wave`, `color`, optional `uv`; grid lines `us`/`vs` via `steps()` so colour borders stay crisp) whose
  normals are smoothed on the shared grid. One geometry per key is SHARED by every soldier with that
  key, and all sheets are rewritten together by the module's own rAF loop (`stepCloth(t)` is exported for
  hidden pages/tools) — SoldierView and SoldierInstancer do nothing per frame for cloth.
  `clothIsStatic()` = `GraphicsMode.staticCloth || disableAnimations`: sheets freeze once at a fixed pose.
  Users: BannerBuilder (banner), OfficerInsignia (captain cape), GoblinWarlordArmor (`createWarlordCape`,
  textured via `uv`), LancePennon.

## src/render/mesh/BannerBuilder.js
- Bannerman's pole + one smooth cloth sheet (`createBannerKit(teamHex, unitTypeId, slot)` -> `{ pole,
  bannerRoot }`). Shape per unit type (`shapeKeyFor`: rect / pennant / wave / swallow), gold sleeve and
  borders painted on grid lines. Placed in the free hand by `SoldierModelComposer`. `bannerRoot` IS the
  wind-yaw pivot (already sits at the hoist) — SoldierView rotates it directly, no extra wrapper needed.

## src/render/mesh/LancePennon.js
- `lancePennonSlot(seed)`: null for ~4 lances in 5 (seeded hash), else a phase slot; unseeded = always
  shown. `createLancePennon(teamColor, slot)` returns a wrapper group (name `lancePennonYaw`) pivoted at
  the shaft hoist, holding the waving pennant mesh — SoldierView rotates the wrapper for wind-yaw. Slot
  chosen in `WeaponViewFactory` from `SoldierMeshFactory.getSeed()`, passed to `createLance` /
  `createMediumLance`.

## src/render/Wind.js
- `Wind.directionAt(t)` / `Wind.current()`: the prevailing wind's world-space compass angle (same
  convention as `Soldier.facing`), a pure function of wall-clock time — two sine gusts of unrelated
  period layered on a slowly drifting base angle, deliberately not pure-random. `current()` returns
  null while `clothIsStatic()` (frozen cloth gets no wind-yaw either). Consumed only by
  `SoldierView._applyWindYaw`.
## src/campaign/UnitSize.js
- Campaign roster upgrade and reinforcement rules; `maxUpgradesFor` also supplies custom-battle size limits.

## src/sim/TerrainLavaPass.js
- Builds volcanic lava streams, lakes and cone, shapes their shores and removes cone obstacles; called by `TerrainGenerator`.
- `CalderaRelief.js` raises broad hills before water carving and cuts isolated dry basins afterwards, avoiding lava shores.

## src/sim/TerrainHeightGenerator.js
- Generates and smooths seeded heights, then carves water basins; used by `TerrainGenerator`.

## src/config/FreeFolkUnitTypes.js
- Builds experimental Free Folk unit definitions from human templates; `UnitTypes.js` registers them and `UnitFamilies.js` gates the roster.

## src/sim/HorseHerd.js
- Creates and places riderless horse companions, follows each living owner, transfers orphans and sends horses through when their charging owner is stopped in contact.

## src/sim/TerrainRoadRoute.js
- Detours individual stretches of road around water where a dry route exists; `TerrainGenerator` bridges remaining crossings.

## src/sim/TerrainRoadRelief.js
- Selects a Caldera road corridor by length, slope, turns, water and volcano gaps before the existing water-detour pass.

## src/deployment/DeploymentPhase.js
- Applies initial and player deployment moves through `Unit.issueInstantMoveOrder`, which snaps companions alongside their owners.

## src/sim/TerrainRidgePass.js
- Places impassable rock chains along sufficiently steep terrain after roads; `TerrainConfig.ridge` controls the slope threshold.
- Ridge rocks are collision only (`rock.cliff`, hidden by `TerrainObstacleView` except the end boulders); `sim/TerrainCliffSculpt.js` lifts the uphill ground into a sharp step and paints the face ROCKY (`TerrainConfig.ridge.cliff`).

## src/sim/MovementSystem.js
- Integrates soldier movement and terrain steering each tick; leashed companions cap the unit's idle settle tolerance so they can catch up.

## src/sim/MoraleSystem.js
- Updates soldier morale, group routs, rallies and shattering each tick; Stubborn suppresses shatter and doubles regeneration while eight unit soldiers remain.

## src/sim/FormationFactory.js
- Builds grid and explicit-count units, adds officers and banners, then attaches companion packs; used by battle/scenario builders.

## src/campaign/UnitPreview.js
- Builds synthetic units and companions for roster pricing and power previews in campaign, custom battles and multiplayer.

## src/sim/UnitPower.js
- Computes fighting power from unit soldiers, companions and state for AI, roster previews and prices.

## Rout, withdrawal and terrain paths
- `sim/MovementSystem.js` moves soldiers and uses `WaterDetour` for individual routes; fleeing soldiers look ahead toward the map edge.
- `sim/WaterDetour.js` budgets terrain path searches and caches personal waypoints.
- `sim/Gait.js` computes walk/run multipliers; `RunSystem.js` marks animation gait each tick.
- `sim/ChargobSystem.js` runs beast behavior and frees handlers when the final beast is gone; `BattleWithdrawal.js` marks ordered escapees for extraction.
- `render/mesh/SkeletonBodyT0.js` builds close-up skeletons and exposes the neutral trophy skull for `OfficerSkullPole.js`.

- `config/UnitClasses.js` classifies unit types; `usesCavalryTactics` opts mounted chargers into AI cavalry behavior without changing combat classification.
- `ai/RunDirector.js` chooses running for AI movement, charge and focus orders; `TeamAI` applies these decisions.
- `ai/UnitBehaviorRegistry.js` selects line, skirmisher or flanker behavior for each unit.

## src/sim/LeapSystem.js
- Triggers blade-dancer leaps behind nearby enemies; BattleSimulation supplies the combat resolver. Target protection is held throughout flight, then counts down for 15 ticks (one second) from landing. Landing uses own effective mass: lighter enemies take charge-ratio damage, 1.5x mass throws them; SpatialGrid limits the blast query. Standard damage handling preserves kill rules/events.

## src/ui/UnitIcon.js
- `unitIconSvg` builds unit card SVGs from equipment and animal layers; every composition ends with `UnitIconRaces.raceBadge` at bottom-right. Used by custom battle and army cards.

- `ai/HoundDirector.js`: TeamAI dispatches and recalls packs; selects exposed ranged units first, then engaged spearmen approached from the flank or rear.
- `ai/ChargobDirector.js`: TeamAI selects forward targets and clear friendly lanes for goaded beasts, retaining half the initial herd and sending at most two at a time. Spearmen are the main victims (`goadSpearBonus`), goaded only within `goadSpearRange` (`goadSpearFireRange` while an enemy shooter has the herd in range, `SpecialUnitTactics.underBowFire`). When a beast is released, friendly swordsmen near the herd get an attack order + run on the same victim (`sendFollowers`, held by TeamAI via `_aiFollowUntil`).
- `ai/ChargobLineOrder.js`: line order with a chargob unit: spearmen one side, chargob in the middle, swordsmen the other. Used by `BattleLineFormation._classify` and `deployment/templates/StandardDeployment.js`; a chargob unit is never reserve.
- `sim/ChargobIntruders.js`: `unit.chargobIntruders` = enemies within `chargob.intruderRange` of a handler (set by `ChargobHerd.update`); `TargetingSystem._beastHuntsIntruder` makes each beast within `intruderBeastReach` target the nearest one, `ChargobBeasts.step` pulls it toward him (`beastIntruderId`). Beast `flankStrike` (UnitTypes) = x2 damage + area sweep on a flank/rear bite (`CombatResolutionSystem._resolveAreaStrike`).
- `ai/SpecialUnitTactics.js`: shared special-unit classification and target multipliers used by battle behaviors and directors.
# Companion attack targets

- `sim/FocusPart.js` resolves attack orders to handlers, a chargob herd, or one companion; `Unit`, `TargetingSystem`, `HoundSystem`, and `ChargobHerd` use its living members and center.
- `input/SelectionController.js` projects soldiers and companions onto the screen and supplies the clicked companion part to `OrderDragController`.

### Routing flag appearance
- `render/RoutingFlag.js`: `createRoutingFlag` / `syncRoutingFlag` own the physical flag and lazy shared-texture symbolic sprite. Called before `SoldierView.sync` early returns; dead soldiers hide both styles.
- The symbolic sprite belongs to the scene because `SoldierInstancer` removes source soldier groups; visibility follows the flag wrapper (including menu suppression), and `SoldierView.dispose` removes it.
- `ui/settings/SettingsStore.js` persists `routingFlagStyle` (physical by default, independent of graphics presets); `SettingsPanel.js` exposes it on the UI page and synchronizes the select when reopened.
- `render/SoldierView.js` composes and rebuilds soldier LOD models, synchronizes poses and appearance, and cleans up scene nodes; used by battle rendering and model previews.
- `render/KneelPose.js` exports the leg pose stage indices and bakes kneel and leap tuck poses for SoldierModelComposer and SoldierInstancer. SoldierView selects the stages.
- `index.html` loads three.js and imports the game entry point, reporting startup failures directly on its inline overlay. `ui/LoadingScreen.js` takes over for battle setup and reports uncaught errors until the first frame.
- `render/MenuBattleBoot.js` wraps construction of the menu's 3D view and shows recovery instructions if WebGL is unavailable.
- `render/mesh/FlagBuilder.js` exports `createWhiteFlag`: cached merged pole/banner mesh, used by RoutingFlag and exposed by SoldierMeshFactory.

## src/ui/UnitIconRaces.js
- `raceBadge` supplies compact SVG portraits for every RaceConfig race and skeletons. UnitIcon appends it after all weapon/beast/special compositions; original goblin/skull art is reused.

## src/sim/RangedCombatSystem.js
- Groups ready shooters into unit volleys and spawns projectiles; called by BattleSimulation after LeapSystem. Rechecks leap protection at release because targeting happened before takeoff.

## src/config/RaceConfig.js
- Race records plus `raceOf` / `raceOfSoldier` resolve body-level stats and properties with per-type/champion modifiers; shared by sim, scoring and UI.

## tools/leap-audit.js
- Browser `runLeapAudit()` checks mass-based landing damage/throws, friend/radius exclusion, kill credit, melee/target/ranged protection, a full battle, and race badge coverage across UnitTypes.

## Terrain safety and harbor rendering
- `sim/TerrainBarrier.js`: `drySegment` sweeps a radius-expanded footprint against blocked cells; `dryFootprint` checks a position; `nearestDry` searches cell rings with an optional acceptance predicate. Shared by collision, placement and bounds enforcement; outside-grid space stays available to routing extraction.
- `sim/TerrainCollisionSystem.js`: pushes living soldiers off obstacles, then resolves blocked movement to the last safe position or an axis slide. BattleSimulation runs it after collision and again after combat shoves.
- `sim/TerrainPlacement.js`: `settleUnit` shifts whole formations then nudges stragglers; `settleCompanions` handles animals and refreshes safe coordinates. Called during terrain setup and after Unit deployment snaps.
- `sim/BoundsSystem.js`: final non-routing map clamp, called by BattleSimulation with terrain. A clamp crossing water recovers to a dry position inside the playable bounds; routers/shattered soldiers remain exempt.
- `sim/ChargobPack.js`: pack construction and deployment snap; snapping also places the handler ring, so terrain validation must follow it.
- `sim/TerrainMap.js`: terrain grid, height/obstacle queries and pathfinding facade, shared by generation, placement and simulation.
- `sim/HeightField.js`: vertex height storage and interpolated ground queries; used by terrain generation and consumers of terrain height.
- `render/WaterField.js`: shared vertex water coverage/depth data for terrain water surfaces.
- `sim/BattleTerrainBuilder.js`: derives the active terrain region from battle bounds and army extents; used by battle terrain setup.
- `session/BattleTerrainSetup.js`: builds battle terrain, settles units, attaches it to simulation and progressively creates terrain views.
- `sim/TerrainGenerator.js`: coordinates terrain pass order (height, terrain features, water carving, lava/roads/ridges, crossings/harbors); callers supply seed, biome, bounds and active region.
- `sim/TerrainCrossingPass.js`: creates crossings/causeways to keep generated terrain connected; called by TerrainGenerator.
- `sim/TerrainHarborPass.js`: paints/raises sea jetties and emits water-only `terrain.boats` descriptors; called by TerrainGenerator.
- `render/mesh/HarborBoat.js`: `buildHarborBoat` builds a merged hull, benches, mast, rigging and furled sail; `addHarborBoats` instances descriptors into TerrainObstacleView and registers disposal/culling.
- `render/TerrainObstacleView.js`: builds and owns instanced terrain props, now including harbor boats; called by terrain rendering setup.
- `render/camp/CampGeometry.js`: `MergedMesh` primitive/strut geometry helper reused by the harbor boat; box Y is its bottom, not its center.
- `tools/terrain-audit.html` / `.js`: browser safety regression and boat preview, linked from dev.html. `?boundary=1` runs only sweeps, wet-spawn recovery and coastal bounds regression; default adds all-type deployment, live movement, hound detour and 42 generated maps.
- `sim/SpearWallSystem.js`: samples ground, slope and obstacles per spearman, eases personal integrity and blends it with the unit average; battle simulation updates it for terrain.

- `src/render/TerrainSurfaceView.js`: Builds the chunked heightfield and terrain shader for `TerrainView`; `setContoursVisible` switches the shader's elevation lines without rebuilding the mesh.

## src/render/RainWeather.js
- One rain shower per battle, odds per biome from `config/RainConfig.js` (render only). `sync(terrain)` rolls on a new terrain; `update` returns wetness 0..1 via `.wetness`. BattleRenderer._syncWeather feeds it to `SceneSetup.setWetness` (grey/dark sky+fog, dim sun) and `WeatherParticles.setDim`. Console test: `__rain` not exposed; force with RainConfig chance 1.
- `src/session/ActiveCustomBattle.js`: persists the active custom roster in session storage and the last setup in local storage; `main.js` restores the active battle at boot and migrates removed unit IDs via this module.

## render/TreeLod.js
- Per-tree LOD for battlefield trees on the soldiers' tiers/settings (`LodConfig`, `GraphicsMode`: modelDetail, minModelDetail, lodEnabled, lodDistanceScale), detail zones stretched x2.
- `TerrainObstacleView._lodTree(mesh, geoT0, geoT3, list)` attaches a finished bucket mesh; `TreeLod.update(camPos, cullTarget)` (called from `updateVisibility` each frame) deals trees into tier 0 / tiers 1-2 / tiers 3-4 sibling meshes. Models: `FloraModels` `buildCrownGeometryT0`, `buildTrunkGeometryT0`, `buildCrownFarGeometry`, `buildDeadTreeGeometry(v, true)`, pine tier `sides`.

- `src/deployment/DeploymentSeparation.js`: deployment overlap guard. `separateGroup(group, allUnits, zoneOf)` slides a moved group along the centre-to-centre line until no soldier footprints (collisionRadius + gap) touch, re-fitting into the zone; false = no free spot, caller restores with `snapshotUnits`/`restoreUnits`. Used by `DeploymentPhase` (player moves, auto layout via `separateAll`) and `net/MPDeploymentPhase.tryPlayerMoveBatch`.

## src/render/RuinVillageHuts.js
- Variants 3-7 of `village_hut` (burnt shell, stone cottage, fallen roof, lean-to, razed). `RuinModelBuilder.villageHut` keeps 0-2 and dispatches here; `ruinVariantCount(modelId)` gives 8 for huts, 3 otherwise. Used by `TerrainObstacleView._buildRuins` (variant by position hash).

## src/render/RuinExtraLooks.js (+ Ruin{Temple,Fortress,Tomb,Aqueduct}Extras.js, RuinVillageProps.js, RuinPalette.js)
- Registry of extra looks per ruin model: variants 0-2 come from `RuinModelBuilder`, variant 3+ from `EXTRA_LOOKS[modelId][v-3]`. `ruinVariantCount(modelId)` (3 + extras) is what `TerrainObstacleView._buildRuins` hashes over. Add a look by appending a builder to that model's array.

## src/config/SkeletonMigration.js
- `migrateLegacyUndead(node)` walks saved data and turns every `{typeId, isUndead:true}` into the matching `skeleton*` id (drops the flag, returns the count); `legacySkeletonTypeId(typeId)` = skeleton id of a human-line type or null. Called by `CampaignState.hydrateChampion` (also drops `battleSnapshot` when it converted), `SagaState.load`, `ActiveCustomBattle.migrateRoster`. Also used by `MPLobby` (skeleton toggle) and `MainMenuBattleView` (random skeletons).

## src/config/RaceConfig.js (skeleton faction)
- Race `skeleton` (`undead: true`, neutral numbers, `Property.UNDEAD`). `isUndeadType(typeDef)` is the single source of truth for undead-ness; `Soldier`/`Unit` derive `isUndead` from it. Skeleton types live in `UnitTypes.js` (`skeletonOf`); `campaign/UnitFamilies.js` keeps them out of every pool except the Skeletons army and swaps them in per offer card (`skeletonCounterpart`).

## src/campaign/UnitPreview.js
- `computeUnitPrice({typeDef, aliveCount, championCostMultipliers})`, `previewPower(typeDef, aliveCount)`, `buildPreviewUnit({id, typeDef, aliveCount, maxCount, teamId})`: undead derived from the type (skeleton pays `UNDEAD_RECRUITMENT_COST_MULT`, or the champion's `undead` multiplier). Callers: CampaignFlow, AutoCampaignShopper, CampaignBattleBuilder, CampaignScore, CustomBattleSetup, MPLobby, PowerTracker, SagaFlow.

## src/sim/Animators.js
- Animated race (experimental, campaign Mercenaries only, behind `enableTestFeatures`). An animated unit is skeleton melee plus `Animator` soldiers on the back row (first indices), one per 3 skeletons. `plan(typeDef, size)`, `animatorDefOf(typeDef)`, `attach(unit, count)` (called by `FormationFactory`), `update(units, dt)` (called by `BattleSimulation.tick` after the champion check).
- Channel: a living Animator with an empty slot channels 15 s (slowed by its own `channelFatigue`, up to 25 s). Walking (displacement, not `movedThisTick`, which fires on settling jitter), being hurt or in melee resets progress. A finished channel swaps the dead skeleton's array entry for a fresh `Soldier` where it fell (the corpse leaves `unit.soldiers`).
- Dead Animator: its skeletons crumble at once. Animators rout together via `MoraleSystem` group rout (own group key `unitId:animators`); routing auto-abandons. `abandon(unit)` (player button, `Unit.abandonAnimated`, or a rout): `_freeSkeletons` splits the skeletons into a new unit `<id>~free` (`uncontrolled`, keeps the last move/attack order, pushed into `sim.units`), which crumbles after `AnimatorConfig.abandonVanishSeconds`; the Animators stay in the original unit, fully controllable and released to run (`Gait`).
- Soldier flags: `isAnimated`, `isAnimator`, `animatorId`, `animatorSlotIds`, `vanished`. Animators skip targeting, contact and combat unless `animatorFighting` (hurt 8 s, `unit.animatorsFight` toggle button in `CommandBarView`, or no skeleton left); weapon is a club (sword class + club matchup), brace (`SpearBrace`) and the undead forced-morale branch (`MoraleSystem`).
- Headless check: scenario `animatedChannel` (revival, linked death, abandon 5.00 s). `animatedFight` (hold back, toggle, provoked, group rout).

## src/config/AnimatorConfig.js
- Animated tuning: `skeletonsPerAnimator` 3, channel 15 s / 25 s max, fatigue rise and recovery per second, abandon vanish 5 s. Race record `animated` lives in `RaceConfig.js` (undead for damage tables, not for morale).

## src/render/mesh/SkullStaffBuilder.js
- Animator's staff (`weaponModel: 'skullStaff'`, routed in `WeaponViewFactory`): dark shaft with a bone skull, built along +Z like `ClubBuilder` so the weapon anchor holds it.

## src/render/mesh/GoblinFace.js
- Per-goblin face details on common/elite/slave goblins: eye spacing/size/slant/colour (tier 0 only), blind eye, brow
  marks (bare tier-0 heads only), cheek paint, warts, mouth, tusks, scar. `rollGoblinFace(seed)` has its OWN seed salt
  (append-only) and rides on `rollGoblinLook(...).face`. `buildGoblinFaceGeometry(face, blocky, brow)` makes one
  vertex-coloured mesh, cached by `faceKeyOf`. `GoblinLook.addGoblinHead` adds it, stretched like the skull.
  The chin sinks into the hunched torso, so the visible variety is the upper face (eyes, brows, paint, warts, scar).

## src/render/mesh/GoblinNose.js
- Goblin nose (lofted rings: dorsal ridge, flat underside, nostril wings at the face, drooping closed tip) and the
  dark nostril mesh. `buildNoseGeometry(p, R, blocky, faceDepthK)`, `buildNostrilGeometry(...)`, `noseFrame(p, R)`;
  `p` is GoblinLook's `variantParams`. The nose base is buried ~half its length in the head: the profile is measured
  from where it leaves the face (`noseStart`), so wings/nostrils placed by `u` stay visible. Called from GoblinLook.

## src/render/mesh/GoblinEar.js
- `buildEarGeometry(len, width, cupSign)`: anatomical pinna (rolled rim, dished two-layer sheet, antihelix + crus, tragus, lobe), root at y 0, tip sweeps outward, same at every tier. Sheet winding is flipped per `cupSign`; swap it if a sheet ever shows dark/back-faced. Called from `GoblinLook.buildHeadGeometry`; the ear is placed AT its root, not its centre.
- Eyes (tier 0 only) live in `GoblinFace.js` `eyeParts`: socket, half-sunk ball, slit pupil, upper/lower lids; the nose is always centred (`noseX` is rolled but ignored).

## src/render/mesh/GoblinClothDetail.js
- Costume detail for the goblin chest outfits (vest lacing/edge binding/hem tatters/patches, poncho collar/neck cord/patches,
  strap buckle/pouch/studs, armored rivets/rim/shoulder spikes). `buildGoblinClothDetail(kind, profile, side)` returns merged
  geometry per material role (cloth/patch/trim/metal); `GoblinLook.goblinChestRag` caches it and adds one mesh per role.
  `GoblinRags.buildWaistRagsGeometry` also adds a belt knot with two dangling ends (all goblin-family bodies).

- `render/SkeletonCollapse.js`: a skeleton dying on foot (normal and Animated alike) splits into its own model pieces (skull, ribcage+sash, pelvis, 4 leg bones, plus shield and weapon; geometry from `goreSplit`, leg pivots), which fall, bounce and lie. Prop of `DeathEffects.check`, which sets `view.shattered` (SoldierView then hides the body). Models without `goreSplit` return null and fall back to `BoneBurst` + the squash in `SkeletonCrumble.js`.

- `src/render/StuckArrows.js`: arrows that stay where they end. Ground = one InstancedMesh with per-instance alpha (settings `groundArrows` none/permanent/momentary/temporary); soldier + shield arrows = plain meshes placed each frame from the SoldierView pose (setting `soldierArrows`). Fed by the `arrow` payload on ProjectileSystem `hit`/`block`/`arrowLanded` events; wired in `BattleRenderer._applyRangedEvent` / `syncWithSimulation`.

## Tactical (map) view
- `render/TacticalFraming.js`: pure. Blend 0..1 from camera distance (300..380), battlefield rect (terrain region inside mapBounds), fit height for a top-down camera at a yaw.
- `SceneSetup._updateCameraTransform` flies the real camera to that pose (`tacticalBlend`), so picking still works.
- `render/TacticalView.js`: 2D canvas over the 3D one at blend >= 0.6. Ground raster by terrain type + hillshade, marching-squares contours (every 4 units, every 5th bold), one shield emblem + soldier count per unit. Called from `BattleRenderer.render()`.
- Contour lines in `TerrainSurfaceView` fade out on flat ground (`vGroundUp`), so a meadow at a contour height is not darkened.

## Menu navigation
- `ui/CardPickerView.js` renders campaign choices and invokes their supplied back callbacks; `campaign/CampaignFlow.js` supplies campaign transitions, including the commander and profile gates.
- `ui/ProfilePickerView.js` selects or creates local profiles and lets the caller cancel a gate through `onCancel`; `main.js` routes Escape to the open picker.
- `ui/MainMenu.js` renders the top-level cards into the shared menu root; `main.js` connects their callbacks to the game modes.
- `ui/ScenarioMenu.js` renders scenarios and owns its options modal; `closeOptions()` dismisses that modal before navigating back.
- `ui/MultiplayerMenu.js` is the older standalone scenario picker; the main menu uses `net/MPLobby.js` instead.

## Battlefield ground effects
- `render/BattleRenderer.js` calls `GroundFxView.update` and `GroundTracksView.update` from `syncWithSimulation` with the active terrain, visible soldiers and camera target. `SettingsPanel.js` exposes `groundTracks` under Graphics, and `SettingsStore.js` enables it in Medium, High and Max.
- `render/GroundFxView.js` draws transient kicked-up clods and soft-ground heaps. `GroundSink.groundSinkAt` blends sinking depth between neighbouring cell centres for both heaps and soldier poses.
- `render/GroundTracksView.js` samples grounded movement, lays alternating prints across the height field and fades them in a bounded mesh. `GroundTrackAtlas.createGroundTrackAtlas` supplies boot, hoof, paw and cloven masks. New terrain and disabling the setting clear the trail.

## src/render/mesh/GoblinRags.js, GoblinTeamMarks.js, GoblinHide.js
- `GoblinRags`: belt + strips + knot (`createWaistRags`) and front/back flaps (`createLoincloth`), one merged mesh each, cut by `kit` (0-3, `KITS`). Takes a dirty cloth material (`GoblinCloth.clothMaterial`). `loinclothPanelPoint` is the flap surface, shared with the marks. `createRagMaterial(team)` is the team material, used for marks and sash only.
- `GoblinTeamMarks`: team stripe on the front flap + swallow-tail pennant at the right hip, registered with the loincloth's sway params. Called by the goblin, elite and medium builders.
- `GoblinHide`: one-shoulder hide (partial lathe on the torso profile), added in `GoblinLook.goblinChestRag` for bare/strapped goblins when `look.kit.hide`.

## Tactical map tent (render/Tactical*.js)
- `TacticalView.js` picks a theme once at battle start (`TacticalThemes.majorityThemeId`: race most of the player's team is made of; `setPlayerTeamId` from `BattleRenderer`) and draws `TacticalBackdrop` under the map.
- `TacticalBackdrop.js`: one big offscreen picture of the WORLD plane (floor, table, props, wall trim, parchment + nails baked in), drawn through the map's own projection so it zooms/pans/turns with the map; size set by `tacticalCoverRadius`; only the flickering light is per frame.
- `TacticalThemes.js` (data per race; mercenary follows biome), `TacticalSurfaces.js` (table tops, wall bands), `TacticalProps.js` / `TacticalProps2.js` (props per race, light source at slot `bl`), `TacticalDraw.js` (skull/bone/leaf helpers, slots).

## Commander system (experimental, `enableTestFeatures`)
- `config/CommanderConfig.js`: numbers (+3 up, -1 start / cap -15, 2-5 s order delay, captain -1 s); `commandersEnabled()`.
- `sim/Commander.js`: `Commander.extraCount/defAt/attach(unit, extras, typeDef)` (extra bannerman soldier, `extraSeat`) and `CommanderSystem` (per-team banner state, pickup by nearest guard, writes `soldier.commanderEffect` and `unit.commanderLink`). Runs after `Bannerman.update`, before morale.
- `sim/OrderDelay.js`: `gateOrder` queues move/formation/attack orders while the banner is down; `Unit.update` ticks the pending order.
- `render/mesh/CommanderBanner.js`: skull pole + cloth rags (goblins/orcs) or plain banner; `render/CommanderBannerWave.js`: wave on order + captain insignia on commanders.

- `render/BridgeView.js`: builds bridge slab + piers from `terrain.bridgeSpans` (see CLAUDE.md bridge line); owned by `TerrainView.bridges`.

- `src/config/OfficerConfig.js`: defines officer stats, fixed names by unit type, and ranks by upgrade level; `officersFor` supplies definitions to `sim/Officers.js`. Shieldless variants share names, and single-lieutenant types retain one officer.
