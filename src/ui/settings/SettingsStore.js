// ===== SettingsStore.js =====
// Persistent user settings, backed by localStorage. One shared key holds
// the whole settings object, so adding a new field is a one-line change to
// DEFAULTS and existing saves pick up the new default automatically.
//
// Subscribers are notified whenever a value changes via set(). They are NOT
// notified on initial load — callers who need the current value should call
// SettingsStore.get() explicitly at startup. This keeps the load path
// side-effect-free (loading a page shouldn't fire every subscriber).
//
// All storage access is wrapped in try/catch: localStorage can throw in
// private-browsing mode, on quota-exceeded writes, or when disabled by
// policy. In any of those cases the store degrades to in-memory-only —
// settings still apply for the session, they just don't persist.
import { VERSION } from '../../config/Version.js';

const STORAGE_KEY = 'battle.settings.v1';

// Named graphics-quality presets. Each maps a subset of setting keys to
// target values; SettingsStore.applyPreset() writes every entry through
// set(), so subscribers react to a preset exactly as they would to a
// player flipping the same controls by hand. Keys a preset does not list
// are left alone — a preset never silently resets an unrelated setting.
//
// Design intent per tier:
//   ultraLow — every scene cost cut AND the most aggressive LOD: closest
//              soldiers render at Simplified, distant ones at Abstracted,
//              shadow range tightened to 40 units, LOD distance shrunk
//              to 0.5, animations frozen, MSAA off. The "will it run on
//              a decade-old laptop" floor.
//   low      — the same scene cuts, but with Detailed models at closest
//              range and Abstracted at distance, shadow range at 60
//              units, LOD distance at 0.7, MSAA off. Lets a player who
//              can afford triangles but not fill rate keep the fidelity
//              they care about where they are looking, and pay nothing
//              at distance.
//   medium   — everything on at native resolution, medium shadows, full
//              shadow range, full LOD distance, MSAA on. Matches
//              DEFAULTS, so a fresh install starts on Medium. This is
//              the vanilla experience: everything visible, with the
//              cheap perf guards already in place (no supersampling, no
//              high-res shadow map).
//   high     — medium plus the high-res shadow map and Close-up models
//              near the camera (LOD still on).
//   max      — every quality knob at its ceiling, supersampled render
//              scale, full shadow range, full LOD distance, MSAA on,
//              and LOD disabled so every soldier is Close-up at every
//              distance. For high-end hardware.
//
// instancedRendering is deliberately absent from every preset — including
// max — because it is a bug-escape hatch, not a quality tier. Turning it
// off fixes rendering glitches on some drivers, and a preset switch must
// never silently re-enable the broken path; the player would have to find
// the toggle all over again. enableTestFeatures and rushMode are also
// absent for the same "escape hatch / non-quality" reason.
const PRESETS = Object.freeze({
  ultraLow: {
    groundTracks: false,
    groundArrows: 'none',
    soldierArrows: false,
    shadowQuality: 'none',
    renderScale: 'auto',
    groundTexture: false,
    grass: false,
    fieldEdge: false,
    fog: false,
    waterEffects: false,
    lodEnabled: true,
    modelDetail: 3,          // Simplified at closest range
    minModelDetail: 4,       // Abstracted at distance
    disableAnimations: true,
    clothPhysics: 'flags',
    runMotion: false,
    antialias: false,
    soldierShadowRange: '40',
    weatherQuality: 'off',
    textureAnisotropy: '1',
    lodDistanceScale: '0.5',
    cullDistantObstacles: true
  },
  low: {
    groundTracks: false,
    groundArrows: 'momentary',
    soldierArrows: false,
    shadowQuality: 'none',
    renderScale: 'auto',
    groundTexture: false,
    grass: false,
    fieldEdge: false,
    fog: false,
    waterEffects: false,
    lodEnabled: true,
    modelDetail: 1,          // Detailed at closest range
    minModelDetail: 4,       // Abstracted at distance
    disableAnimations: false,
    clothPhysics: 'flags',
    runMotion: false,
    antialias: false,
    soldierShadowRange: '60',
    weatherQuality: 'low',
    textureAnisotropy: '2',
    lodDistanceScale: '0.7',
    cullDistantObstacles: true
  },
  medium: {
    groundTracks: true,
    groundArrows: 'temporary',
    soldierArrows: true,
    shadowQuality: 'medium',
    weatherQuality: 'full',
    textureAnisotropy: 'max',
    renderScale: 'auto',
    groundTexture: true,
    grass: true,
    fieldEdge: true,
    fog: true,
    waterEffects: true,
    lodEnabled: true,
    modelDetail: 1,          // Detailed at closest range
    minModelDetail: 4,       // Abstracted at distance
    disableAnimations: false,
    clothPhysics: 'on',
    runMotion: true,
    antialias: true,
    soldierShadowRange: 'all',
    lodDistanceScale: '1',
    // Explicit false — a player arriving here from low/ultraLow must see
    // the checkbox untick. Without this entry the preset leaves whatever
    // the previous tier set, which broke getMatchingPreset() (returned
    // null → "Custom") and left the perf shortcut silently enabled.
    cullDistantObstacles: false
  },
  high: {
    groundTracks: true,
    groundArrows: 'permanent',
    soldierArrows: true,
    shadowQuality: 'high',
    weatherQuality: 'full',
    textureAnisotropy: 'max',
    renderScale: 'auto',
    groundTexture: true,
    grass: true,
    fieldEdge: true,
    fog: true,
    waterEffects: true,
    lodEnabled: true,
    modelDetail: 0,          // Close-up at closest range
    minModelDetail: 4,       // Abstracted at distance
    disableAnimations: false,
    clothPhysics: 'on',
    runMotion: true,
    antialias: true,
    soldierShadowRange: 'all',
    lodDistanceScale: '1',
    cullDistantObstacles: false
  },
  max: {
    groundTracks: true,
    groundArrows: 'permanent',
    soldierArrows: true,
    shadowQuality: 'high',
    weatherQuality: 'full',
    textureAnisotropy: 'max',
    renderScale: '1.25',
    groundTexture: true,
    grass: true,
    fieldEdge: true,
    fog: true,
    waterEffects: true,
    lodEnabled: false,       // LOD off — every soldier stays at modelDetail
    modelDetail: 0,          // Close-up
    minModelDetail: 4,       // unused when LOD is off; still a valid value
    disableAnimations: false,
    clothPhysics: 'on',
    runMotion: true,
    antialias: true,
    soldierShadowRange: 'all',
    lodDistanceScale: '1',
    // Explicit false — see medium preset. Max must never carry a perf
    // shortcut the player did not opt into.
    cullDistantObstacles: false
  }
});

const DEFAULTS = Object.freeze({
  // Shadow map resolution tier: 'high' | 'medium' | 'low' | 'none'.
  // 'none' disables the shadow pass entirely — the same concept the old
  // boolean 'shadows' toggle carried, now folded into this single
  // dropdown so shadows have exactly one control, not two. SceneSetup
  // maps the three resolution tiers to 2048² / 1024² / 512² (see
  // SHADOW_MAP_SIZES). 'medium' is the default: 1024² over the 90-unit
  // shadow frustum is ~11 texels per world unit, visually near-identical
  // to 2048² on soldier silhouettes at battle zoom while costing a
  // quarter of the shadow-map fill.
  shadowQuality: 'medium',
  // Render scale multiplier, applied on top of the device pixel ratio
  // (itself capped at 1.5 to bound the cost on 4K displays). '1' renders
  // at native; '0.5' halves each axis — quarter the pixels, roughly 4×
  // faster fill — and lets the browser upscale; '1.25' supersamples for
  // sharper edges on high-end hardware. Stored as a string to match the
  // <select> element's value type directly. Parsed with parseFloat at the
  // consumer (SceneSetup.applySettings).
  renderScale: 'auto',
  // How often near soldiers run their full per-frame sync (pose, tint,
  // weapon animation): 'full' = every frame, 'half' = every second frame,
  // 'auto' = half only while the frame rate is low. Read by BattleRenderer.
  animationRate: 'auto',
  // How soldier LOD models get their close-up (tier 0/1) geometry and
  // shaders ready. A battle normally builds a soldier's model the first
  // time it actually needs a tier, so a mass clash (hundreds of soldiers
  // crossing into melee range at once) can trigger dozens of brand-new
  // models and GPU shader compiles in the same frame — a visible stutter
  // that has nothing to do with raw GPU power (confirmed via FrameDiagnostics:
  // draw calls/geometries/programs jump exactly when fps craters).
  // 'background' = battle starts immediately, models still build lazily,
  // but the game also pre-builds and pre-compiles every unit look's close
  // models in spare idle time while the battle plays. 'full' = pre-build
  // and pre-compile everything during the loading screen before the
  // battle starts (longer load, no mid-battle stutter at all). 'auto' =
  // try 'full', but give up after 5s and finish the rest with
  // 'background' so a huge army never delays the start indefinitely.
  // Read by BattleRenderer.warmupLod, called once from main.js after the
  // battle's units and terrain are set up.
  lodWarmup: 'auto',
  groundTexture: true,
  groundTracks: true,
  grass: true,
  fieldEdge: true,
  fog: true,
  // Water surface effects on lakes: animated ripples, caustics, sun
  // glints and shore foam. When false, water renders as a flat static
  // tint and the animated shader is never compiled. Read by
  // TerrainWaterView, which subscribes to the store and swaps material
  // live (no restart needed). Default on; the ultraLow and low presets
  // turn it off since the fragment shader is a real fill-rate cost on
  // weak GPUs.
  waterEffects: true,
  // Ambient weather particles (snow, sand, ash, mist, marsh bugs):
  // 'full' = authored look, 'low' = fewer and smaller particles,
  // 'off' = none. Read live by BattleRenderer.
  weatherQuality: 'full',
  // Anisotropic filtering of the ground texture (which the terrain surface
  // also samples): 'max' = best, '4' | '2' | '1' = cheaper. Only visible at
  // grazing angles. Read by SceneSetup.
  textureAnisotropy: 'max',
  // When true, a right-click double-click commits its move order with
  // directMarch — soldiers walk straight to their new formation slots
  // instead of the block assembling en route. Read by
  // OrderDragController at each right-mousedown.
  doubleClickDirectMarch: true,
  // Movement mode toggle, flipped from the command bar. When true, EVERY
  // player-issued move / formation order commits with directMarch —
  // soldiers walk straight to their final slots and skip the en-route
  // formation assembly entirely. When false (orderly mode, the default),
  // that behaviour is only disabled for the order that came from a
  // right-click double-click (and only if doubleClickDirectMarch is
  // also on). Read by OrderDragController._resolveDirectMarch().
  //
  // Orthogonal to the graphics presets — no preset lists this key, so
  // applying a preset never flips it.
  rushMode: false,
  // Keep layout (command bar button, shown with 2+ units selected). true:
  // a group move keeps the units' relative positions (rigid body). false:
  // the units are lined up side by side. Read by OrderDragController.
  keepGroupLayout: true,
  // Right-click formation drag behaviour.
  //   true  — a drag opens the preview already shaped as the
  //           selection's existing formation. Implemented in
  //           OrderDragController by measuring the drag from a
  //           virtual cursor offset so the preview starts at
  //           the selection's current total width instead of
  //           collapsing to a minimum. The OS mouse cursor is
  //           hidden for the duration of the drag (the ghost
  //           formation is the visual indicator) and restored
  //           on release.
  //   false (default) — pre-existing behaviour: the preview starts at
  //           the minimum width and widens as the cursor is
  //           dragged outward. Cursor is not hidden.
  // Read by OrderDragController on each right-mousedown. Orthogonal to
  // the graphics presets — no preset lists this key.
  //
  // DISABLED by default and force-migrated to false on load (see the
  // migration in _load below). The virtual-cursor path turned out to
  // be buggy in practice — the drag preview could drift from the
  // actual footprint, and the hidden OS cursor caused usability
  // problems. The toggle has also been removed from SettingsPanel, so
  // the player has no way to re-enable it from the UI. When the bug is
  // fixed, restore the toggle, remove the migration, and set the
  // default back to true.
  virtualCursorDragEnabled: false,
  // Corner FPS readout. Default off — the user-facing toggle lives in
  // Settings → UI. Debug mode (G+click unit inspection) forces the
  // counter on regardless of this value; see FpsCounter.setDebugOverride.
  showFps: false,
  // Top-right power widget, two independent gauges. Toggled from
  // Settings → UI.
  //   showPowerScale  — the antique beam balance with the two hanging pans.
  //   showPowerSwords — the two swords that shatter as power is lost.
  // With both off the widget stays hidden regardless of show()/hide()
  // calls from the battle flow. With only one on, clicking the widget
  // reveals the other gauge too — see PowerBalanceView._applyLayout.
  showPowerScale: true,
  showPowerSwords: false,
  // Army-bar card overlays. Two independent toggles because a player
  // might want to see morale on every unit but not fatigue, or vice
  // versa. Read once per update() call by ArmyBarView — no per-frame
  // cost per element, and toggling either takes effect on the next
  // render frame without any subscription plumbing.
  //
  //   showMoraleBar  — thin green/amber/red bar under each card's icon,
  //                    averaged across the unit's living soldiers and
  //                    measured against each soldier's own morale
  //                    ceiling (goblins cap at 70, humans at 100), so a
  //                    full-strength goblin unit reads as 100% rather
  //                    than being penalised for its race.
  //   showFatigueBar — thin tan bar below the morale bar, averaged
  //                    across living soldiers against the universal 100
  //                    ceiling on Soldier.fatigue.
  //
  //                    UI NOTE: the setting key and the underlying
  //                    field are named "fatigue" (sim vocabulary), but
  //                    every player-facing label calls the stat
  //                    "stamina" — the value reads as stamina
  //                    remaining (100 = fresh), so the negative word
  //                    is wrong for the UI. Same rule as
  //                    UnitInfoPanel's stat label. Keep the key as-is;
  //                    do not rename the field.
  //
  // Both default on: the bars are a HUD density choice, not a scene
  // quality one, and a new player is better served by being able to
  // read unit state at a glance than by having to find the toggle.
  showMoraleBar: true,
  showFatigueBar: true,
  // World-space unit overlays. Two independent toggles controlling the
  // floating markers drawn above units during battle:
  //
  //   showUnitFlags — a small team-coloured flag glyph floating above
  //                   EVERY living unit, enemy and player alike. The
  //                   point is legibility: the player can read unit
  //                   positions and sides at a glance without having to
  //                   hover, click, or zoom.
  //   showUnitBars  — morale and stamina bars floating above PLAYER-TEAM
  //                   units only. Mirrors the army-bar card overlays
  //                   (showMoraleBar / showFatigueBar) but anchored to
  //                   the unit's world position rather than its card.
  //                   Enemy bars are deliberately not shown — reading
  //                   the enemy's internal morale is information the
  //                   player should have to infer from behaviour, not
  //                   read off a bar.
  //
  // Both default on: the overlay is a HUD density choice, not a scene
  // quality one, matching showMoraleBar / showFatigueBar above. Read
  // each render frame by the world-overlay renderer.
  showUnitFlags: true,
  showUnitBars: true,
  // World-space banner size. 'small' | 'medium' | 'large'. The
  // distance scale formula (see ShieldBillboard.worldScaleForDistance)
  // already keeps banners at a constant SCREEN size across zoom — this
  // setting picks what that constant size is. Read every render frame
  // by UnitOverlayView and applied via ShieldBillboard.setSizeMultiplier.
  // UI-only (HUD density), so no graphics preset lists it.
  // World-space banner size, five tiers. Renamed and expanded from the
  // original three-tier scheme (small/medium/large at 0.7/1.0/1.4) to
  // tiny/small/medium/large/huge at 0.7/1.0/1.4/1.9/2.5. Old names
  // map one tier forward, so an existing save's visual size is
  // preserved — see the bannerSizeVersion migration in _load.
  //
  // The DEFAULT is 'small' (= 1.0 multiplier = old 'medium' = the
  // canonical visual size players have been seeing). Choosing 'medium'
  // as the default now would mean a fresh install gets 40% larger
  // banners than before, which is a visual regression rather than a
  // feature.
  bannerSize: 'small',
  // Legacy banner style. false (default) = current look: race-shaped
  // outlines (BannerShape.js), white silhouettes (UnitBannerIcon.js),
  // darkened team colour, race-coloured border. true = the pre-refactor
  // look: fixed heater-shield outline, the detailed multi-element
  // composite icon from UnitIcon.js, raw team colour, plain black
  // stroke. Read by ShieldIconBuilder.getShieldEntry to pick which
  // pipeline builds the piece textures, and by UnitOverlayView to
  // rebuild existing billboards when the setting flips.
  //
  // Orthogonal to the graphics presets — no preset writes this key.
  legacyBanners: false,
  // Physical carried flag or a camera-facing HUD symbol; independent of presets.
  routingFlagStyle: 'physical',
  // Level of Detail. When true, every soldier picks its model tier each
  // frame based on its XZ distance from the camera, between modelDetail
  // (the most detailed tier shown) and minModelDetail (the most simplified
  // tier shown). When false, every soldier uses modelDetail as a fixed
  // tier regardless of distance. See render/LodConfig.js for the tier
  // enum and the distance thresholds, and SoldierView._maybeUpdateLod for
  // the per-frame decision.
  lodEnabled: true,
  // The most detailed tier the player allows. Lower number = more detail.
  // 0 = Close-up, 1 = Detailed, 2 = Reduced Details, 3 = Simplified,
  // 4 = Abstracted.
  // When lodEnabled is false this is the fixed tier for the whole battle.
  modelDetail: 1,
  // The most simplified tier the player allows. Higher number = less
  // detail. Only consulted when lodEnabled is true; when LOD is off this
  // value is ignored. Must be >= modelDetail (SettingsPanel enforces).
  minModelDetail: 4,
  // When true, all procedural per-frame animations (walk cycles, attack
  // swings, bow draw, shield block bump) freeze at their rest pose. The
  // death topple and airborne tumble are state transitions, not
  // animations, and still play. Off by default.
  disableAnimations: false,
  // One cloth control for banners, officer capes, lance pennons (ClothSheet.js)
  // and goblin waist rags / loincloths (GoblinClothSway.js):
  //   'none'  — everything stays still (GraphicsMode.staticCloth)
  //   'flags' — banners, capes and pennons wave; goblin rags stay still
  //   'on'    — everything moves (GraphicsMode.goblinClothPhysics)
  // Presets: ultraLow/low 'flags', medium and up 'on'.
  clothPhysics: 'on',
  // Running men bounce, twist their torso and lean by speed; a charge is
  // harder than a run (render/RunMotion.js). Part of the presets: on from Medium upwards.
  runMotion: true,
  // Outline the soldiers under the mouse: green for friendly units, red for
  // enemies (render/HoverHighlight.js). On by default.
  soldierHighlight: true,
  // Same-device multiplayer only. When true, the coin toss that decides
  // who deploys first and who takes the first turn each cycle resolves
  // instantly — no animation. Toggled from the checkbox next to the in-
  // game Menu button. Default false: the toss is part of the local-MP
  // feel and its result is worth reading.
  instantCoinToss: false,
  // Draws all soldier parts through a few instanced draw calls instead of
  // one draw call per part. Same geometry, materials, lighting and
  // shadows — only the submission path changes. Turn off to fall back to
  // the classic per-mesh path.
  //
  // Deliberately not listed by any preset, INCLUDING max: this is a
  // bug-escape hatch, not a quality tier. Turning it off is a fix for
  // rendering glitches on some drivers, and a preset switch must never
  // silently re-enable the broken path behind the player's back. Presets
  // leave it exactly where the player (or DEFAULTS) put it.
  instancedRendering: true,
  // Optional shadow cut-off for soldiers: 'all' keeps every visible
  // soldier casting a shadow (no visual loss); a number is the distance,
  // in world units from the camera's look-at point, beyond which soldiers
  // stop casting shadows. Part of the graphics presets — the low tiers
  // tighten the range — but written through set() so a manual tweak made
  // afterwards survives until the next explicit preset switch.
  soldierShadowRange: 'all',
  // Optional LOD distance multiplier, stored as a string like the other
  // select settings. '1' keeps the authored thresholds (no visual loss);
  // smaller values shrink the high-detail zones around the camera. Part
  // of the graphics presets — the low tiers shrink it — but written
  // through set() so a manual tweak made afterwards survives until the
  // next explicit preset switch.
  lodDistanceScale: '1',
  // OPT-IN performance toggle. When true, obstacle buckets (trees,
  // rocks, ruins, scenery) whose spatial centre is more than ~400 world
  // units from the camera target stop rendering. Buckets are already
  // frustum-culled (see TerrainObstacleView.OBSTACLE_CHUNK_SIZE), so
  // this is a second, coarser cut that trims the far ring — usually
  // fog-covered — from the per-frame draw call list.
  //
  // Default OFF: full quality, no culling. A player on a struggling GPU
  // turns it on for more FPS; the far battlefield will look sparser.
  // ultraLow and low presets enable it as part of their perf budget;
  // medium and max leave it off.
  cullDistantObstacles: false,
  // Hardware multisampling (MSAA). Smooths edges on small high-contrast
  // parts such as helmets. Only read when the WebGL context is created, so
  // a change applies after the next battle start / Restart. Costs GPU
  // fill rate. Default on — Medium (the vanilla experience) includes it,
  // and the two low preset tiers turn it off as part of their perf
  // budget.
  antialias: true,
  // Master switch for experimental content: Saga (MainMenu), the elf /
  // dwarf / orc / troll army races (UnitFamilies.ARMY_RACES — read by
  // whatever army-race picker calls UnitFamilies.visibleArmyRaces) and the
  // experimental AI tier (AITierConfig.experimental — see
  // AITierConfig.visibleTierIds). The champion system is a separate,
  // compile-time CHAMPIONS_ENABLED flag in ChampionConfig.js, not this.
  //
  // Default follows VERSION.beta: on for a beta build (so beta testers see
  // everything without digging through Settings), off for a real release
  // (a fresh install then only sees the finished game). A player's own
  // toggle is saved and always wins over this default on later loads.
  //
  // Toggled from Settings › Gameplay ("Experimental features"). Orthogonal
  // to the graphics presets — no preset lists this key.
  enableTestFeatures: VERSION.beta,
  // Set once GraphicsBenchmarkScreen has run (picked a preset) or the
  // player skipped it. Read at boot by main.js to decide whether to show
  // that screen before the main menu; a manual "Re-run" button in Graphics
  // settings calls it directly without touching this flag (it is already
  // true by then). Orthogonal to the graphics presets — no preset lists
  // this key, so applying one never resets it.
  hasRunGraphicsBenchmark: false,
  // UI font size multiplier, stored as a string like the other select
  // settings. Applied by UiFontScale.js. Not part of any graphics preset.
  uiFontScale: '1',
  // Campaign camp backdrop. true = animated 3D camp (about 30 fps);
  // false = a still snapshot of the camp. Toggled by the tick shown on
  // every campaign screen that has the camp backdrop.
  campView3d: true,
  // Main-menu battle backdrop. true = animated cinematic battle scene
  // (heavy unit charges and throws a lighter one, ~30 fps); false = static
  // menu. Toggled by the "Battle background" checkbox pinned to the
  // bottom-right of the main menu. Orthogonal to every graphics preset —
  // no preset writes this key.
  menuBattleView: true,
  // Background music. Master switch and volume multiplier (0..1).
  // MusicManager subscribes to this store so a change applies live.
  // The settings UI has no audio section yet; these can still be set
  // from the console:
  //   SettingsStore.set('musicEnabled', false)
  //   SettingsStore.set('musicVolume', 0.3)
  musicEnabled: true,
  musicVolume: 0.55,
  // Procedural battle sound effects (audio/SfxManager.js).
  sfxEnabled: true,
  sfxVolume: 0.6,
  // Sound files (SfxCatalog ids) or 'synth:<group>' fallbacks switched off on sfx-test.html.
  sfxDisabled: [],
  // UI interaction sounds — button clicks, checkbox/select toggles
  // (audio/UiSfxManager.js, audio/UiSfxCatalog.js). Independent on/off and
  // volume from battle sfx, since a player may want menu clicks silent
  // while keeping battle sound on, or vice versa.
  uiSfxEnabled: true,
  uiSfxVolume: 0.6,
  // Overall multiplier applied on top of musicVolume / sfxVolume /
  // uiSfxVolume (MusicManager, SfxManager, UiSfxManager each read it).
  // One master fader rather than three to turn down at once.
  masterVolume: 1,
  // Gore: blood splatter on a landed hit, blood pool decals under corpses,
  // and (at 'normal') dismembered corpses (render/BloodEffects.js,
  // render/gore/, read via GraphicsMode.goreLevel). 'none' | 'low' |
  // 'normal'. A content toggle, not a quality one, so no preset lists
  // this key.
  goreLevel: 'low',
  // Permanent corpses: off = every corpse fades out within a second; on =
  // corpses stay, and a dead Orc Chargob Rider stays as a solid stone-coloured
  // obstacle (render/CorpseFate.js, sim/CorpseRules.js).
  permanentCorpses: true,
  // Arrows that stick where they land (render/StuckArrows.js, read via
  // GraphicsMode). Ground: 'none' | 'permanent' | 'momentary' (gone in
  // ~1 s) | 'temporary' (fades out within ~10 s). Soldiers: arrows stay in
  // bodies and shields. Render only; the sim just reports where arrows end.
  groundArrows: 'temporary',
  soldierArrows: true,
  // Player's key rebinds only, { actionId: KeyboardEvent.code }. Defaults
  // live in input/KeyBindings.js.
  keyBindings: {}
});

export class SettingsStore {
  static _current = null;
  static _listeners = new Set();

  // Returns the live settings object. The object is shared, not copied —
  // callers should treat it as read-only and mutate via set() so subscribers
  // fire. On first call, loads from localStorage and merges over DEFAULTS.
  static get() {
    if (!this._current) {
      this._current = this._load();
    }
    return this._current;
  }

  // Sets a single key. No-op if the value is unchanged, so subscribers don't
  // fire on redundant sets (a checkbox syncing from state, for example).
  static set(key, value) {
    const s = this.get();
    if (s[key] === value) return;
    s[key] = value;
    this._persist(s);
    for (const fn of this._listeners) {
      try { fn(s, key, value); } catch (e) { /* subscriber errors must not break others */ }
    }
  }

  // Registers a change listener. Returns an unsubscribe function.
  static subscribe(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  // Applies a named preset (see PRESETS). Writes each of the preset's
  // keys through set(), so an already-matching key is a no-op and every
  // changed key fires subscribers exactly once. Unknown names are
  // ignored — a caller passing a stale preset id gets no side effects.
  static applyPreset(name) {
    const preset = PRESETS[name];
    if (!preset) return;
    for (const key of Object.keys(preset)) {
      this.set(key, preset[key]);
    }
  }

  // Returns the name of the preset whose key/value set matches the current
  // settings, or null if nothing matches (i.e. the player has customised
  // at least one preset-controlled key). Used by SettingsPanel to show
  // "Custom" in the preset dropdown when no preset fully describes the
  // current configuration.
  //
  // Only keys present in the preset are compared — a preset that does not
  // list a given setting is not considered to disagree with it, because
  // every preset is documented (see PRESETS) to leave unlisted keys
  // untouched.
  static getMatchingPreset() {
    const s = this.get();
    for (const name of Object.keys(PRESETS)) {
      const preset = PRESETS[name];
      let matches = true;
      for (const key of Object.keys(preset)) {
        if (s[key] !== preset[key]) { matches = false; break; }
      }
      if (matches) return name;
    }
    return null;
  }

  // Clears persisted settings and resets in-memory state to DEFAULTS,
  // notifying subscribers. Useful for a "reset to defaults" button later.
  static reset() {
    this._current = { ...DEFAULTS };
    this._persist(this._current);
    for (const fn of this._listeners) {
      try { fn(this._current, null, null); } catch (e) { /* see set() */ }
    }
  }

  static _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULTS };
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return { ...DEFAULTS };

      // Spread order: DEFAULTS first, saved values over. Any key added to
      // DEFAULTS after a save was written is filled in with its default,
      // and any key removed from DEFAULTS but still present in an old save
      // is carried along unused.
      const merged = { ...DEFAULTS, ...parsed };
      // Cloth: clothPhysics replaces staticCloth + goblinClothPhysics. Map an
      // old save once; a save that already has clothPhysics keeps it.
      if (!('clothPhysics' in parsed)) {
        merged.clothPhysics = parsed.staticCloth === true ? 'none'
          : parsed.goblinClothPhysics === false ? 'flags' : 'on';
      }
      delete merged.staticCloth;
      delete merged.goblinClothPhysics;
      // Both lower presets disable ground texture and grass. Use their old
      // preset values to keep tracks off on existing low-quality saves.
      if (parsed.groundTracks === undefined &&
          (parsed.weatherQuality === 'off' || parsed.weatherQuality === 'low') &&
          parsed.groundTexture === false && parsed.grass === false) {
        merged.groundTracks = false;
      }

      // Migration: pre-dropdown saves stored shadows as a boolean and had
      // no 'none' tier. Fold a 'shadows: false' save into
      // 'shadowQuality: none' so the player's intent survives the UI
      // change. Only fires when the save PREDATES shadowQuality — a save
      // that has both keys is newer, and its shadowQuality is
      // authoritative.
      if (parsed.shadowQuality === undefined && parsed.shadows === false) {
        merged.shadowQuality = 'none';
      }
      // Drop the legacy key so it does not linger in persisted form.
      delete merged.shadows;

      // Migration: the single 'showPowerBalance' toggle was split into
      // independent scale / sword toggles. A save that had the widget
      // hidden keeps both hidden; any other old save falls through to the
      // new defaults (scale on, swords only on click).
      if (parsed.showPowerScale === undefined && parsed.showPowerBalance === false) {
        merged.showPowerScale = false;
        merged.showPowerSwords = false;
      }
      delete merged.showPowerBalance;

      // Migration: the binary 'simpleModels' toggle was replaced by the
      // LOD trio. A save that had simpleModels:true becomes LOD-off with
      // a fixed Simplified tier — the closest match to the old
      // fixed-simplified behaviour. A save that had simpleModels:false
      // falls through to the new defaults (LOD on, Detailed at close
      // range). Only fires when the save PREDATES modelDetail; a save
      // with both keys is newer and its LOD values are authoritative.
      if (parsed.modelDetail === undefined && parsed.simpleModels !== undefined) {
        if (parsed.simpleModels === true) {
          merged.lodEnabled = false;
          merged.modelDetail = 3;
          merged.minModelDetail = 3;
        }
      }
      delete merged.simpleModels;

      // Migration: virtual-cursor formation drag is now force-disabled
      // — see the note on DEFAULTS.virtualCursorDragEnabled. Applied
      // unconditionally rather than "only when the save predates the
      // change" because the feature is buggy enough that leaving ANY
      // save with it on would keep the bug live. The setting's UI
      // toggle has been removed, so a save that stays on would be
      // permanently stuck with the buggy behaviour and no way to turn
      // it off. Idempotent: a save that already has it false is
      // unaffected. When the feature is fixed, remove this block and
      // restore the toggle row in SettingsPanel._showGameplay.
      merged.virtualCursorDragEnabled = false;

      return merged;
    } catch (e) {
      return { ...DEFAULTS };
    }
  }

  static _persist(settings) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch (e) {
      // See file header — silent no-op, in-memory values still apply.
    }
  }
}
