# Architecture summary

Short, bullet-only notes per file/module, built up as files get read in depth —
so future sessions can skip re-reading them. See CLAUDE.md "Token economy".
Not a design doc (that's `prtcls/protocols/*.prtcl`); just "what's in this file".

Format per entry: `### path/File.js` then a few bullets (role, key exports, callers).
Delete/replace an entry if the file changes enough to make it wrong.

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
  `HeadCut.js` documents the `goreHead` / `goreSplit` / `goreNeck` markers the mesh builders set,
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
- Lieutenant's wrapped, knotted sash. `addSash` (used by the officer kit), `profileRadius` (also `DwarfBeard`).

## src/render/mesh/DwarfBeard.js
- Dwarf beard draped over soldier or officer chest. `dwarfBeardGeometry`, called by `RaceBodies`.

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
- Getting-up poses after a throw (`isDown`, `getUpProgress`, `bipedGetUpPose`, `mountFallProgress`); used by `SoldierView`.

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
  attack, set by `ContactAttackSystem`). `_resolveAttack` is the whole damage pipeline: to-hit, flank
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
