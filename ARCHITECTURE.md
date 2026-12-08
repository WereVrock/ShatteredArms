# Architecture summary

Short, bullet-only notes per file/module, built up as files get read in depth —
so future sessions can skip re-reading them. See CLAUDE.md "Token economy".
Not a design doc (that's `prtcls/protocols/*.prtcl`); just "what's in this file".

Format per entry: `### path/File.js` then a few bullets (role, key exports, callers).
Delete/replace an entry if the file changes enough to make it wrong.

## src/render/BloodEffects.js
- Gore, render-only. `BloodSplatterView(x,z,dirX,dirZ,scene)`: one THREE.Points burst (droplets,
  gravity, fade), `update(dt)`/`dispose()` — same contract as `ShieldBreakView`. `BloodPoolInstancer`:
  one capped InstancedMesh (500 slots, ring-buffer overwrite) of flat ground decals, `spawn(x,groundY,z)`.
  Spawned by `BattleRenderer` (splatter, on 'hit' events, rate-limited + capped) and `DeathEffects`
  (pool, once per death). Both gated by `GraphicsMode.showGore` at the call site, not in this file.

## src/render/DeathEffects.js
- Battle-only death extras, render side: planted weapons (`PlantedWeapon`, chance by weapon type,
  capped `MAX_PLANTED`), a living horse sometimes fleeing (`FleeingHorse`), and a blood-pool decal
  (`BloodEffects.BloodPoolInstancer`, gated by `GraphicsMode.showGore`, spawned even if
  `disableAnimations` since it's a static decal not an animation). `DeathEffects.check(view)` is
  called once per soldier view per frame by `BattleRenderer`; it fires once on the dead-state
  transition (`view.deathHandled`) and reverses on revive.

## src/render/mesh/OfficerInsignia.js
- Officer kit as one merged mesh per rank + body fit (`FITS`). Non-goblin fits: helm, plate, crest,
  cloak / sash. Goblin/goblinElite fits (`FITS.goblin`/`FITS.elite`, `skullPole: true`): plain
  soldier + skull pole only, plus a captain-only plate — no helm/crest/gorget/cloak/sash (see
  `buildKit`'s `f.skullPole` branch).
  `createOfficerInsignia(rank, bodyVariant, hasShield)`, `officerDefOf`, `DWARF_OFFICER_CHEST`;
  called by `SoldierModelComposer`. Cache key includes the held-in-hand flag (see OfficerSkullPole).

## src/render/mesh/OfficerSkullPole.js
- Goblin/elite officers' rank marker: a trophy skull pole, two carrying modes picked by
  `createOfficerInsignia` from `hasShield`. `back` (shield units: off-hand busy) strapped behind
  the body, as before. `hand` (no shield) gripped in the free hand, mirrored off the sword hand's
  known anchor (`SWORD_ARM_ANCHORS.goblin` in `SoldierModelComposer`), leaning outward.
  `addSkullPole(add, captain, heldInHand)`.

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
  geometry (unit-facing for spear walls via `_computeAngleOffUnitFacing`, soldier-facing otherwise),
  spear brace (`SpearBrace.assess` + `_applyBraceCounter`), block, base damage + every multiplier,
  charge bonus/throw (`_applyThrow`), the momentum check on any charge hit (`_applyChargeImpactSlow`),
  non-charge mass shove (`_applyNudge`). Champion extras split out: Blood Fury is `BloodFury.js`
  (`_maybeFireBloodFury`/`applyBloodFuryArea`/`applyBloodFuryBlast` are thin wrappers — the last two
  stay public since `CheatKeyActions.js` calls them directly); retaliation, Wide Arc, Interpose,
  heal-on-kill and thrall-raising stay in this file (`_applyRetaliation`, `_findWideArcTarget`,
  `_findInterposeBodyguard`, `_applyHealOnKill`, `_maybeRaiseThrall`/`_maybeRaiseThrallFromKiller`).
  Area strikes (chargob gore, Blood Fury) and single-target throws share `_applyFling`/`_applyThrow`
  math but are separate call paths. `drainEvents()` is how `BattleSimulation` pulls this tick's event
  list (hit/miss/block/death/knockdown/brace/...) for the renderer and AI debug log.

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
