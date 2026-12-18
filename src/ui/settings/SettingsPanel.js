// ===== SettingsPanel.js =====
// The settings dialog. Pages swapped in place inside one modal shell:
//   root      — the category list (Graphics / Gameplay / UI / Audio)
//   graphics  — Scene / Quality / Soldiers sections (see _showGraphics)
//   gameplay  — the double-click direct-march toggle
//   ui        — HUD visibility toggles (FPS, army bar overlays, banners)
//   audio     — master volume, and on/off + volume for music, battle
//               sounds and UI sounds
//
// Pure DOM overlay — knows only about SettingsStore, not about the game,
// the renderer, or the scene. One instance per page, opened from both the
// main menu and the in-game pause menu.
//
// Every toggle reads and writes SettingsStore directly. Applying the change
// to the running scene is not this class's job — SceneSetup is subscribed
// to SettingsStore by main.js and reacts on its own. Adding a new toggle
// therefore needs no change here beyond one _buildToggleRow call.
//
// Styled with inline styles so the panel works regardless of any external
// stylesheet. Palette matches the pause menu (dark slate with a light
// accent) so the two panels read as one family.
import { SettingsStore } from './SettingsStore.js';
import { UiFontScale } from './UiFontScale.js';
import { KeyBindingsPage } from './KeyBindingsPage.js';
import { SaveFolderPage } from './SaveFolderPage.js';

export class SettingsPanel {
  // onRunGraphicsBenchmark: optional callback for the "Re-run device test"
  // row on the Graphics page. Kept as an injected callback rather than an
  // import of GraphicsBenchmarkScreen itself — that screen builds a real
  // three.js scene (FormationFactory, SoldierView), which this class is
  // deliberately kept ignorant of (see file header).
  constructor({ onRunGraphicsBenchmark } = {}) {
    this._panel = null;
    this._onRunGraphicsBenchmark = onRunGraphicsBenchmark || null;

    // Toggle-row references. Non-null only while the graphics page is
    // mounted; nulled when returning to the root page so _syncFromStore
    // does not touch detached DOM nodes.
    //
    // _shadowRow bundles the two shadow selects (quality + range) that
    // sit side-by-side in the Quality section. The row owns the two
    // <select> elements as `_qualitySelect` and `_rangeSelect`.
    this._shadowRow = null;
    this._renderScaleSelect = null;
    this._groundToggle = null;
    this._grassToggle = null;
    this._fieldEdgeToggle = null;
    this._fogToggle = null;
    this._doubleClickToggle = null;
    this._experimentalToggle = null;
    this._presetSelect = null;
    this._groundTracksToggle = null;
    this._fpsToggle = null;
    this._lodToggle = null;
    this._modelDetailSelect = null;
    this._minModelDetailSelect = null;
    this._minModelDetailRow = null;
    this._disableAnimationsToggle = null;
    this._powerScaleToggle = null;
    this._powerSwordsToggle = null;
    this._bannerSizeSelect = null;
    this._routingFlagSelect = null;
    this._legacyBannersToggle = null;
    this._waterEffectsToggle = null;
    this._clothSelect = null;
    this._runMotionToggle = null;
    this._soldierHighlightToggle = null;
    this._cullDistantObstaclesToggle = null;
    this._musicEnabledToggle = null;
    this._musicVolumeRow = null;
    this._masterVolumeRow = null;
    this._uiSfxEnabledToggle = null;
    this._uiSfxVolumeRow = null;
    this._goreLevelSelect = null;
    this._groundArrowsSelect = null;
    this._soldierArrowsToggle = null;

    // Page listeners. Fired with the page name on every page transition:
    //   'root'      — top-level category list
    //   'graphics'  — graphics toggles
    //   'gameplay'  — gameplay toggles
    //   'ui'        — HUD/widget toggles
    //   null        — dialog closed
    // Used by openers (PauseMenuPanel) that want to step aside for
    // specific pages — e.g. hide the pause menu's dark backdrop while
    // the Graphics page is up so the running scene is visible behind it,
    // but restore it the moment the player navigates back to the root.
    this._pageListeners = new Set();

    this.el = this._buildShell();
    document.body.appendChild(this.el);

    this._unsub = SettingsStore.subscribe(() => this._syncFromStore());
    this._showMain();
  }

  // Always lands on the root page — so reopening the dialog never drops the
  // player back into a submenu they left open in a previous session.
  //
  // _showMain() fires the page listener with 'root', so a subscriber that
  // stepped aside for the graphics page sees the transition back the
  // moment the dialog reopens.
  // Context argument is accepted for API compatibility with callers that
  // still pass 'main' / 'pause'; it no longer affects the panel (the
  // Test Features page that used it was removed).
  open(_context) {
    this.el.style.display = 'flex';
    this._showMain();
  }

  // Fires the page listener with null so a subscriber that stepped aside
  // for the graphics page restores its backdrop. Guarded against a
  // redundant close (already hidden) so the listener cannot fire twice
  // for one logical transition.
  close() {
    if (this.el.style.display === 'none') return;
    if (this._keysPage) this._keysPage.cancel();
    this.el.style.display = 'none';
    this._notifyPage(null);
  }

  get isOpen() {
    return this.el.style.display === 'flex';
  }

  dispose() {
    if (this._unsub) this._unsub();
    if (this.el.parentNode) this.el.parentNode.removeChild(this.el);
  }

  // Subscribe to page transitions. Returns an unsubscribe function.
  // The listener receives the page name — 'root' | 'graphics' | 'gameplay'
  // | 'ui' — or null when the dialog closes. Multiple callers may subscribe;
  // every listener fires with the same value. Errors thrown by one
  // listener do not prevent the others from running — mirrors
  // SettingsStore's subscriber contract.
  onPageChange(fn) {
    this._pageListeners.add(fn);
    return () => this._pageListeners.delete(fn);
  }

  _notifyPage(page) {
    for (const fn of this._pageListeners) {
      try { fn(page); } catch (e) { /* listener errors must not break others */ }
    }
  }

  // --- shell ----------------------------------------------------------------

  _buildShell() {
    const root = document.createElement('div');
    root.className = 'mt-root';
    Object.assign(root.style, {
      position: 'fixed',
      inset: '0',
      // No dark backdrop. The panel floats over whatever is behind it —
      // the main menu or the pause menu — and both of those already dim
      // the scene on their own. Painting a second dark layer here stacked
      // two overlays on top of each other when Settings was opened from
      // the pause menu. The root element still covers the viewport, so
      // click-outside-to-close (which tests e.target === root) keeps
      // working; only the visible dimming is gone.
      background: 'transparent',
      display: 'none',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: '100',
      fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
      color: '#e8e8e8'
    });

    // Backdrop click closes. mousedown (not click) so a drag that starts
    // inside the panel and releases on the backdrop does not close it.
    root.addEventListener('mousedown', (e) => {
      if (e.target === root) this.close();
    });

    this._panel = document.createElement('div');
    Object.assign(this._panel.style, {
      background: '#1e222a',
      border: '1px solid #384050',
      borderRadius: '8px',
      padding: '20px 24px',
      minWidth: '340px',
      // Cap the width. The panel is a shrink-to-fit flex item, so a
      // block of long, unwrappable-to-intrinsic text — like the Test
      // Features page's notes and explainer — would otherwise size the
      // whole panel to that paragraph's max-content width, hundreds of
      // pixels wider than every other settings page. 420px sits just
      // above the widest intrinsic content any page has today, so
      // nothing clips; it only stops runaway growth. Text wraps inside.
      maxWidth: '460px',
      width: 'calc(100vw - 32px)',
      // The themed serif is wider than the system font; never let a row
      // push the text sideways with a horizontal scrollbar.
      overflowX: 'hidden',
      boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
      // Zoom multiplies lengths, so the viewport limit is divided by the
      // font scale to keep a scaled dialog on screen.
      maxHeight: 'calc((100vh - 32px) / var(--ui-font-scale, 1))',
      overflowY: 'auto',
      boxSizing: 'border-box'
    });
    // The dialog is appended to body, outside #mainMenu, so it scales
    // itself from the same variable UiFontScale writes.
    this._panel.style.zoom = 'var(--ui-font-scale, 1)';
    root.appendChild(this._panel);

    return root;
  }

  // --- pages ----------------------------------------------------------------

  _showMain() {
    this._clearToggleRefs();
    this._panel.innerHTML = '';
    this._panel.appendChild(this._buildTitleRow('Settings'));
    this._panel.appendChild(this._buildNavRow('Graphics', () => this._showGraphics()));
    this._panel.appendChild(this._buildNavRow('Gameplay', () => this._showGameplay()));
    this._panel.appendChild(this._buildNavRow('UI', () => this._showUI()));
    this._panel.appendChild(this._buildNavRow('Audio', () => this._showAudio()));
    this._panel.appendChild(this._buildNavRow('Controls', () => this._showControls()));
    if (SaveFolderPage.available()) {
      this._panel.appendChild(this._buildNavRow('Saves', () => this._showSaves()));
    }
    this._notifyPage('root');
  }

  _showSaves() {
    this._clearToggleRefs();
    this._panel.innerHTML = '';
    this._panel.appendChild(this._buildTitleRow('Saves'));
    this._panel.appendChild(new SaveFolderPage((text) => this._buildSectionHeader(text)).el);
    this._panel.appendChild(this._buildBackRow(() => this._showMain()));
    this._notifyPage('saves');
  }

  _showControls() {
    this._clearToggleRefs();
    this._panel.innerHTML = '';
    this._panel.appendChild(this._buildTitleRow('Controls'));
    this._keysPage = new KeyBindingsPage((text) => this._buildSectionHeader(text));
    this._panel.appendChild(this._keysPage.el);
    this._panel.appendChild(this._buildBackRow(() => this._showMain()));
    this._notifyPage('controls');
  }

  // The Graphics page is organised into three visual sections — Scene,
  // Quality, Soldiers — separated by _buildSectionHeader labels. The
  // section header is a light text label, not a clickable nav row, so
  // the Graphics page keeps working as a single scrollable page while
  // still reading as grouped. See _buildSectionHeader.
_showGraphics() {
    this._clearToggleRefs();
    this._panel.innerHTML = '';
    this._panel.appendChild(this._buildTitleRow('Graphics'));

    // Preset dropdown at the top. Selecting one applies a whole set of
    // quality settings at once (see SettingsStore.applyPreset); the
    // individual controls below stay live and can be tweaked afterwards,
    // at which point the preset select flips to 'Custom' on the next sync.
    this._presetSelect = this._buildPresetRow();
    this._panel.appendChild(this._presetSelect);

    if (this._onRunGraphicsBenchmark) {
      const benchmarkRow = this._buildNavRow(
        'Re-run device test', () => this._onRunGraphicsBenchmark());
      benchmarkRow.title =
        'Measure this device\'s rendering speed again and set the preset ' +
        'above to match. Runs the same quick check shown on first launch.';
      this._panel.appendChild(benchmarkRow);
    }

    // Everything below the preset / device test stays hidden until the
    // player presses Customize; the controls are moved into one wrapper.
    const customizeRow = this._buildNavRow('Customize', () => {
      const show = customBox.style.display === 'none';
      customBox.style.display = show ? '' : 'none';
      const label = customizeRow.querySelector('span') || customizeRow;
      label.textContent = show ? 'Customize (hide)' : 'Customize';
    });
    customizeRow.title = 'Show or hide the individual graphics controls.';
    this._panel.appendChild(customizeRow);
    const customStart = this._panel.children.length;
    const customBox = document.createElement('div');
    customBox.style.display = 'none';

    // --- Scene -------------------------------------------------------
    this._panel.appendChild(this._buildSectionHeader('Scene'));
    this._groundToggle = this._buildToggleRow('Ground texture', 'groundTexture');
    this._panel.appendChild(this._groundToggle);
    this._groundTracksToggle = this._buildToggleRow('Ground tracks', 'groundTracks');
    this._groundTracksToggle.title = 'Footprints, hoofprints and pawprints on soft ground';
    this._panel.appendChild(this._groundTracksToggle);
    this._grassToggle = this._buildToggleRow('Grass', 'grass');
    this._panel.appendChild(this._grassToggle);
    this._fieldEdgeToggle = this._buildToggleRow('Field boundary', 'fieldEdge');
    this._panel.appendChild(this._fieldEdgeToggle);
    this._fogToggle = this._buildToggleRow('Fog', 'fog');
    this._panel.appendChild(this._fogToggle);

    this._waterEffectsToggle = this._buildToggleRow('Water effects', 'waterEffects');
    this._waterEffectsToggle.title =
      'Animated ripples, caustics, sun glints and shore foam on lakes. ' +
      'Turn off for a flat static tint on weak hardware — takes effect immediately.';
    this._panel.appendChild(this._waterEffectsToggle);

    this._clothSelect = this._buildSelectRow(
      'Cloth physics',
      'clothPhysics',
      [
        { value: 'none',  label: 'None (still)' },
        { value: 'flags', label: 'Flags only' },
        { value: 'on',    label: 'On' }
      ]
    );
    this._clothSelect.title =
      'None: banners, officer capes, lance pennons and goblin rags stay still. ' +
      'Flags only: banners, capes and pennons wave; goblin rags stay still. ' +
      'On: goblin waist rags and loincloths sway too. Takes effect immediately.';
    this._panel.appendChild(this._clothSelect);

    this._runMotionToggle = this._buildToggleRow('Running motion', 'runMotion');
    this._runMotionToggle.title =
      'Running soldiers bounce, twist their torso and lean with speed; a charge ' +
      'is harder than a run. Cheap, but turn off on weak hardware for the old ' +
      'plain run — takes effect immediately.';
    this._panel.appendChild(this._runMotionToggle);

    this._soldierHighlightToggle = this._buildToggleRow('Soldier highlight', 'soldierHighlight');
    this._soldierHighlightToggle.title =
      'Outlines the soldiers under the mouse: green for friendly units, red for enemies. ' +
      'With a unit selected, an enemy is outlined only where your attack would land ' +
      '(hounds, herd, handlers). Needs instanced rendering — takes effect immediately.';
    this._panel.appendChild(this._soldierHighlightToggle);

    // Arrows that stick where they land: ground, soldiers and shields.
    this._groundArrowsSelect = this._buildSelectRow(
      'Arrows in the ground',
      'groundArrows',
      [
        { value: 'none', label: 'None' },
        { value: 'permanent', label: 'Permanent' },
        { value: 'momentary', label: 'Momentary (1 s)' },
        { value: 'temporary', label: 'Temporary (10 s)' }
      ]
    );
    this._groundArrowsSelect.title =
      'Arrows that miss stay stuck in the ground. Permanent: they never go. ' +
      'Momentary: fade out within a second. Temporary: fade out within ten seconds.';
    this._soldierArrowsToggle = this._buildToggleRow(
      'Arrows in soldiers and shields',
      'soldierArrows'
    );
    this._soldierArrowsToggle.title =
      'Arrows that hit stay stuck in the body or the shield. They follow the soldier, ' +
      'and fall with him.';
    const arrowBox = document.createElement('div');
    Object.assign(arrowBox.style, {
      border: '1px solid #4a5160',
      borderRadius: '6px',
      margin: '10px 0',
      padding: '0 6px'
    });
    this._groundArrowsSelect.style.borderBottom = '1px solid #2a2f3a';
    this._soldierArrowsToggle.style.borderBottom = 'none';
    arrowBox.appendChild(this._groundArrowsSelect);
    arrowBox.appendChild(this._soldierArrowsToggle);
    this._panel.appendChild(arrowBox);

    // --- Quality -----------------------------------------------------
    // The big levers — shadow pass, resolution multiplier, anti-aliasing.
    // Shadows and their range cutoff share one row (see _buildShadowRow)
    // because they describe one concern; keeping them apart meant a
    // player could see "Shadows: Medium" and "Soldier shadow range: 60
    // units" on separate lines and not realise the second only matters
    // when the first is on.
    this._panel.appendChild(this._buildSectionHeader('Quality'));
    this._shadowRow = this._buildShadowRow();
    this._panel.appendChild(this._shadowRow);

    this._renderScaleSelect = this._buildSelectRow(
      'Resolution',
      'renderScale',
      [
        { value: '0.5',  label: '50% (fastest)' },
        { value: '0.65', label: '65%' },
        { value: '0.8',  label: '80%' },
        { value: '1',    label: '100% (native)' },
        { value: '1.25', label: '125% (sharper)' }
      ]
    );
    // "Auto" is not part of the fixed list above: it hands the scale over to
    // SceneSetup's adaptive controller (see AUTO_SCALE_LEVELS there).
    const autoOpt = document.createElement('option');
    autoOpt.value = 'auto';
    autoOpt.textContent = 'Auto (adaptive)';
    this._renderScaleSelect._select.insertBefore(
      autoOpt, this._renderScaleSelect._select.firstChild);
    this._renderScaleSelect.title =
      'Auto keeps native sharpness and only lowers the resolution while ' +
      'the frame rate is struggling, then raises it again.';
    this._panel.appendChild(this._renderScaleSelect);

    this._weatherSelect = this._buildSelectRow(
      'Weather particles',
      'weatherQuality',
      [
        { value: 'full', label: 'Full' },
        { value: 'low',  label: 'Light' },
        { value: 'off',  label: 'Off' }
      ]
    );
    this._weatherSelect.title =
      'Snow, sand, ash, mist and marsh-bug particles. Light uses fewer, ' +
      'smaller particles; Off removes them. Takes effect immediately.';
    this._panel.appendChild(this._weatherSelect);

    this._anisoSelect = this._buildSelectRow(
      'Texture filtering',
      'textureAnisotropy',
      [
        { value: 'max', label: 'Best' },
        { value: '4',   label: '4x' },
        { value: '2',   label: '2x' },
        { value: '1',   label: 'Off' }
      ]
    );
    this._anisoSelect.title =
      'Sharpness of the ground texture at shallow viewing angles. Lower ' +
      'values are cheaper on the GPU.';
    this._panel.appendChild(this._anisoSelect);

    this._antialiasToggle = this._buildToggleRow(
      'Anti-aliasing (restart to apply)',
      'antialias'
    );
    this._antialiasToggle.title =
      'Smooths jagged edges and pixel shimmer on moving units. Takes ' +
      'effect after pressing Restart or starting a new battle. Costs GPU time.';
    this._panel.appendChild(this._antialiasToggle);

    // Opt-in perf shortcut. Off by default — full quality. Turning it on
    // skips drawing obstacles beyond ~400 units from the camera target,
    // trading a sparser distant silhouette for a shorter draw list.
    // Auto-enabled by the ultraLow / low presets; never by medium / max.
    this._cullDistantObstaclesToggle = this._buildToggleRow(
      'Hide distant obstacles (perf)',
      'cullDistantObstacles'
    );
    this._cullDistantObstaclesToggle.title =
      'Skips drawing trees, rocks, ruins and scenery beyond ~400 world ' +
      'units from the camera focus. Faster in large battles; the far ' +
      'battlefield may look sparser. Off by default.';
    this._panel.appendChild(this._cullDistantObstaclesToggle);

    // --- Soldiers ----------------------------------------------------
    // Only the LOD block stays on the everyday page. Instanced rendering
    // and the three "reduced*" performance shortcuts are fine-grained
    // perf knobs and bug-escape hatches, not everyday quality settings —
    // they live behind the Advanced button below so the default Graphics
    // page stays readable.
    this._panel.appendChild(this._buildSectionHeader('Soldiers'));
    this._panel.appendChild(this._buildLodBlock());

    // --- Advanced (nav) ----------------------------------------------
    // Opens the Advanced sub-page (see _showAdvanced). Reached only by
    // this nav button; the sub-page has its own "← Simple" button back.
    this._panel.appendChild(this._buildNavRow('Advanced', () => this._showAdvanced()));

    while (this._panel.children.length > customStart) {
      customBox.appendChild(this._panel.children[customStart]);
    }
    this._panel.appendChild(customBox);

    this._panel.appendChild(this._buildBackRow(() => this._showMain()));

    this._syncFromStore();
    this._notifyPage('graphics');
  }

// Advanced sub-page of Graphics. Holds the four fine-grained controls
  // that the everyday Graphics page deliberately does not surface:
  //   - instanced soldier rendering (a bug-escape hatch, not a quality
  //     tier — see the note on SettingsStore.DEFAULTS.instancedRendering)
  //   - the three "reduced*" performance shortcuts, each of which trades
  //     a sliver of fidelity for measurable speed.
  //
  // Reached only via the "Advanced" nav row on the Graphics page. Returns
  // via this page's own "← Simple" button (see _buildBackRow's optional
  // label argument), which re-enters _showGraphics — so the player lands
  // back exactly where they were.
  //
  // Every control here is a live SettingsStore write; the running scene
  // reacts through the same subscription wiring the main Graphics page
  // uses. No behavior change from the old placement other than the extra
  // navigation step.
  _showAdvanced() {
    this._clearToggleRefs();
    this._panel.innerHTML = '';
    this._panel.appendChild(this._buildTitleRow('Advanced'));

    // Instanced soldier rendering. Same visuals, far fewer draw calls.
    // Only worth turning off if something looks wrong.
    this._instancedToggle = this._buildToggleRow(
      'Instanced soldier rendering',
      'instancedRendering'
    );
    this._instancedToggle.title =
      'Draws all soldier parts in a few batched draw calls. Same look, ' +
      'much faster in large battles. Turn off only if you see rendering problems.';
    this._panel.appendChild(this._instancedToggle);

    // --- Performance shortcuts ---------------------------------------
    // Each one trades a sliver of fidelity for speed. On by default;
    // turn off for exact visuals at some cost in large battles.
    this._panel.appendChild(this._buildSectionHeader('Performance shortcuts'));

    this._shadowRefreshToggle = this._buildToggleRow(
      'Shadows refresh once per sim tick',
      'reducedShadowRefresh'
    );
    this._shadowRefreshToggle.title =
      'Off: the shadow map refreshes every frame, so shadows follow ' +
      'animations exactly. On: once per simulation tick (faster).';
    this._panel.appendChild(this._shadowRefreshToggle);

    this._spearChecksToggle = this._buildToggleRow(
      'Reduced spear contact checks',
      'reducedSpearChecks'
    );
    this._spearChecksToggle.title =
      'Off: idle spearmen check for a friendly in front of the shaft every ' +
      'tick. On: every 3rd tick, so a spear may rise slightly late.';
    this._panel.appendChild(this._spearChecksToggle);

    this._hudRefreshToggle = this._buildToggleRow(
      'Army bar at 10 Hz',
      'reducedHudRefresh'
    );
    this._hudRefreshToggle.title =
      'Off: the army bar updates every frame. On: 10 times a second ' +
      '(faster, highlights may lag up to 0.1 s).';
    this._panel.appendChild(this._hudRefreshToggle);

    this._animRateSelect = this._buildSelectRow(
      'Soldier animation rate',
      'animationRate',
      [
        { value: 'full', label: 'Every frame' },
        { value: 'auto', label: 'Auto' },
        { value: 'half', label: 'Every 2nd frame' }
      ]
    );
    this._animRateSelect.title =
      'How often soldier poses and weapon animations are updated. Auto ' +
      'drops to every 2nd frame only while the frame rate is low.';
    this._panel.appendChild(this._animRateSelect);

    this._lodWarmupSelect = this._buildSelectRow(
      'Model pre-loading',
      'lodWarmup',
      [
        { value: 'full', label: 'All upfront (longer load)' },
        { value: 'background', label: 'In background (instant start)' },
        { value: 'auto', label: 'Auto' }
      ]
    );
    this._lodWarmupSelect.title =
      'Avoids a stutter the first time many soldiers reach close range at ' +
      'once. All upfront: longer loading screen, no mid-battle stutter. ' +
      'In background: starts instantly, fills in while you play. Auto: ' +
      'tries upfront, falls back to background after 5s.';
    this._panel.appendChild(this._lodWarmupSelect);

    this._panel.appendChild(this._buildBackRow(
      () => this._showGraphics(),
      '\u2190 Simple'
    ));

    this._syncFromStore();
    // Notify as 'graphics' rather than a new 'advanced' name so that
    // PauseMenuPanel's page-change handler — which steps the pause-menu
    // backdrop aside for 'graphics' so the running scene is visible
    // while the player is tuning graphics — treats the Advanced sub-page
    // exactly like the Graphics page. Both pages are "graphics tuning"
    // from the player's point of view and want identical backdrop
    // behaviour. If the two pages ever need to be distinguished, this
    // becomes 'advanced' and PauseMenuPanel gains a matching case.
    this._notifyPage('graphics');
  }

_showGameplay() {
    this._clearToggleRefs();
    this._panel.innerHTML = '';
    this._panel.appendChild(this._buildTitleRow('Gameplay'));

    this._doubleClickToggle = this._buildToggleRow(
      'Double-click: direct march',
      'doubleClickDirectMarch'
    );
    this._panel.appendChild(this._doubleClickToggle);

    // Master switch for in-development content: Saga, the elf/dwarf/orc/
    // troll army races, and the experimental AI tier. Off by default —
    // see SettingsStore.enableTestFeatures. A restart (or a trip back to
    // the main menu) is enough to pick the change up everywhere; nothing
    // here needs a page reload.
    this._experimentalToggle = this._buildToggleRow(
      'Experimental features',
      'enableTestFeatures'
    );
    this._experimentalToggle._checkbox.addEventListener('change', () => {
      const cb = this._experimentalToggle._checkbox;
      if (!cb.checked) return;
      const ok = window.confirm(
        'WARNING: With Experimental features on, you cannot enter the high scores.\n' +
        'Campaign runs played with it on are never submitted.\n\nTurn it on?'
      );
      if (!ok) { cb.checked = false; SettingsStore.set('enableTestFeatures', false); }
    });
    this._experimentalToggle.title =
      'Shows Saga, the elf / dwarf / orc / troll armies, and the ' +
      'experimental AI tier. These are unfinished and may be unbalanced ' +
      'or buggy.';
    this._panel.appendChild(this._experimentalToggle);

    this._goreLevelSelect = this._buildSelectRow(
      'Gore',
      'goreLevel',
      [
        { value: 'none', label: 'None' },
        { value: 'low', label: 'Low' },
        { value: 'normal', label: 'Normal' }
      ]
    );
    this._goreLevelSelect.title =
      'None: no blood. Low: blood splatter and pools. Normal: more splatter, ' +
      'and some of the dead lose a head, leg or hand. Can be changed at any time.';
    this._permanentCorpsesToggle = this._buildToggleRow(
      'Permanent corpses',
      'permanentCorpses'
    );
    this._permanentCorpsesToggle.title =
      'Off: every corpse fades out within a second. On: corpses stay, and a ' +
      'dead Orc Chargob Rider stays as a solid stone obstacle of the same size.';

    // Gore and corpses share one framed box.
    const goreBox = document.createElement('div');
    Object.assign(goreBox.style, {
      border: '1px solid #4a5160',
      borderRadius: '6px',
      margin: '10px 0',
      padding: '0 6px'
    });
    this._goreLevelSelect.style.borderBottom = '1px solid #2a2f3a';
    this._permanentCorpsesToggle.style.borderBottom = 'none';
    goreBox.appendChild(this._goreLevelSelect);
    goreBox.appendChild(this._permanentCorpsesToggle);
    this._panel.appendChild(goreBox);

    // "Formation drag: start from current shape" (the virtual-cursor
    // drag setting) was removed because the feature was buggy in
    // practice — the drag preview could drift from the actual footprint
    // and the hidden OS cursor caused usability problems. The setting
    // is force-disabled at SettingsStore load (see the migration in
    // SettingsStore._load), and the toggle no longer surfaces here.
    // When the bug is fixed, restore both this row and the migration,
    // and flip DEFAULTS.virtualCursorDragEnabled back to true.

    this._panel.appendChild(this._buildBackRow(() => this._showMain()));

    this._syncFromStore();
    this._notifyPage('gameplay');
  }

  // UI page: on-screen widget visibility. Currently the FPS counter, the
  // army-bar overlays, the world-space unit overlays, and the power
  // balance widget. Kept as its own category rather than folded into
  // Graphics because "which HUD widgets are on screen" is a distinct
  // concern from "how the scene is rendered" — a player on low-end
  // hardware may want Graphics settings cranked down but every HUD
  // element on, and vice versa. This is the natural home for any future
  // overlay/readout toggles (range circles, order lines, etc.).
  _showUI() {
    this._clearToggleRefs();
    this._panel.innerHTML = '';
    this._panel.appendChild(this._buildTitleRow('UI'));

    // FPS counter. Purely a display toggle — FpsCounter subscribes to
    // SettingsStore on its own, so this row only has to flip the value.
    // Lives on the UI page rather than Graphics: it is an on-screen
    // readout, not a rendering-quality knob.
    // Font size. UiFontScale subscribes to the store itself, so this row
    // only writes the value.
    this._fontScaleSelect = this._buildSelectRow(
      'Font size',
      'uiFontScale',
      UiFontScale.OPTIONS
    );
    this._fontScaleSelect._select.value =
      String(SettingsStore.get().uiFontScale || '1');
    this._panel.appendChild(this._fontScaleSelect);

    this._fpsToggle = this._buildToggleRow('FPS counter', 'showFps');
    this._panel.appendChild(this._fpsToggle);

    // Army-bar overlays. Two independent toggles for the two bars
    // drawn over each unit card's icon. Placed above the power-widget
    // toggles because they affect the bottom-of-screen army bar that
    // every player looks at constantly, while the power widget is a
    // top-right corner ornament most players leave on default. Both
    // default on, matching the store's DEFAULTS.
    this._moraleBarToggle = this._buildToggleRow(
      'Army bar: morale',
      'showMoraleBar'
    );
    this._panel.appendChild(this._moraleBarToggle);

    // Label says "stamina" while the setting key says "fatigue" — see
    // the naming note on Soldier.fatigueDrainMultiplier. Player-facing
    // strings use "stamina"; internal keys keep the sim's name so a
    // grep for the setting key still lands on every call site.
    this._fatigueBarToggle = this._buildToggleRow(
      'Army bar: stamina',
      'showFatigueBar'
    );
    this._panel.appendChild(this._fatigueBarToggle);

    // World-space unit overlays. Both read each render frame by the
    // overlay renderer — see the note on the store keys. Listed here
    // rather than on the Graphics page for the same reason as the
    // army-bar toggles above: they are HUD density, not scene quality.
    this._unitFlagsToggle = this._buildToggleRow(
      'Unit flags (all units)',
      'showUnitFlags'
    );
    this._panel.appendChild(this._unitFlagsToggle);

    this._unitBarsToggle = this._buildToggleRow(
      'Unit bars (player units)',
      'showUnitBars'
    );
    this._panel.appendChild(this._unitBarsToggle);

    // Banner world-space size. Three discrete tiers rather than a
    // continuous slider — the distance scaling already holds banners at
    // constant SCREEN size across zoom, so this selects what that
    // constant is. Banners are a HUD readability element, so this sits
    // with the other banner toggles rather than on the Graphics page.
    this._bannerSizeSelect = this._buildSelectRow(
      'Banner size',
      'bannerSize',
      [
        { value: 'tiny',   label: 'Tiny' },
        { value: 'small',  label: 'Small' },
        { value: 'medium', label: 'Medium' },
        { value: 'large',  label: 'Large' },
        { value: 'huge',   label: 'Huge' }
      ]
    );
    this._panel.appendChild(this._bannerSizeSelect);

    this._routingFlagSelect = this._buildSelectRow(
      'Routing white flags', 'routingFlagStyle', [
        { value: 'physical', label: 'Physical' },
        { value: 'symbolic', label: 'Symbolic (icon)' }
      ]
    );
    this._routingFlagSelect.title =
      'A carried white flag or a floating screen-facing icon. Both disappear on death.';
    this._panel.appendChild(this._routingFlagSelect);

    // Legacy banner style toggle — swaps between the current
    // silhouette-on-race-shape look and the pre-refactor heater-shield
    // with the detailed composite icon. Placed directly below banner
    // size because it is the visual companion setting (same widget,
    // same "how the banner looks" concern). Default off (new banners).
    this._legacyBannersToggle = this._buildToggleRow(
      'Legacy banner style',
      'legacyBanners'
    );
    this._legacyBannersToggle.title =
      'Uses the original heater-shield banner with the detailed multi-' +
      'element unit icon. Off by default — current banners use race-' +
      'shaped outlines and white silhouettes.';
    this._panel.appendChild(this._legacyBannersToggle);

    // Two independent gauges. Either, both or neither can be pinned on
    // screen. With only one pinned, clicking the widget in battle reveals
    // the other plus a numbers readout; with neither, the widget stays
    // hidden.
    this._powerScaleToggle = this._buildToggleRow(
      'Power balance scale',
      'showPowerScale'
    );
    this._panel.appendChild(this._powerScaleToggle);

    this._powerSwordsToggle = this._buildToggleRow(
      'Power swords',
      'showPowerSwords'
    );
    this._panel.appendChild(this._powerSwordsToggle);

    const note = document.createElement('div');
    note.textContent =
      'Click the widget during battle to reveal the other gauge and the numbers.';
    Object.assign(note.style, {
      fontSize: '12px',
      lineHeight: '1.35',
      opacity: '0.6',
      maxWidth: '300px',
      padding: '8px 0 0'
    });
    this._panel.appendChild(note);

    this._panel.appendChild(this._buildBackRow(() => this._showMain()));

    this._syncFromStore();
    this._notifyPage('ui');
  }

  // Audio page: a master fader plus three independent on/off + volume
  // pairs (music, battle sounds, UI sounds). MusicManager / SfxManager /
  // UiSfxManager each subscribe to SettingsStore on their own — flipping a
  // checkbox or dragging a slider here just writes the value, and the
  // manager reacts (MusicManager fades the current track over ~1 s). The
  // controls are deliberately independent of any other settings category,
  // so a player tuning volume never needs to touch graphics settings.
  _showAudio() {
    this._clearToggleRefs();
    this._panel.innerHTML = '';
    this._panel.appendChild(this._buildTitleRow('Audio'));

    // Master fader: multiplies the three category volumes below. Always
    // enabled (there's no "master off" toggle — set it to 0 for that).
    this._masterVolumeRow = this._buildSliderRow(
      'Master volume', 'masterVolume', { min: 0, max: 1, step: 0.05 }
    );
    this._masterVolumeRow.title =
      'Overall level. Multiplies the Music, Battle sounds and UI sounds ' +
      'volumes below.';
    this._panel.appendChild(this._masterVolumeRow);

    this._musicEnabledToggle = this._buildToggleRow('Music', 'musicEnabled');
    this._musicEnabledToggle.title =
      'Background music in the main menu, campaign screens and battles.';
    this._panel.appendChild(this._musicEnabledToggle);

    this._musicVolumeRow = this._buildSliderRow(
      'Volume', 'musicVolume', { min: 0, max: 1, step: 0.05 }
    );
    this._panel.appendChild(this._musicVolumeRow);

    this._sfxEnabledToggle = this._buildToggleRow('Battle sounds', 'sfxEnabled');
    this._panel.appendChild(this._sfxEnabledToggle);
    this._sfxVolumeRow = this._buildSliderRow(
      'Sound volume', 'sfxVolume', { min: 0, max: 1, step: 0.05 }
    );
    this._panel.appendChild(this._sfxVolumeRow);

    this._uiSfxEnabledToggle = this._buildToggleRow('UI sounds', 'uiSfxEnabled');
    this._uiSfxEnabledToggle.title =
      'Button clicks and checkbox/select toggles in menus and settings.';
    this._panel.appendChild(this._uiSfxEnabledToggle);
    this._uiSfxVolumeRow = this._buildSliderRow(
      'UI sound volume', 'uiSfxVolume', { min: 0, max: 1, step: 0.05 }
    );
    this._panel.appendChild(this._uiSfxVolumeRow);

    // Re-sync whenever an enabled toggle changes so its volume slider
    // disables / re-enables at once. The store subscription would catch
    // this too, but doing it directly keeps the visual state in lockstep
    // with the click — no perceptible lag between unchecking and the
    // slider dimming.
    this._musicEnabledToggle._checkbox.addEventListener('change', () => {
      this._syncFromStore();
    });
    this._uiSfxEnabledToggle._checkbox.addEventListener('change', () => {
      this._syncFromStore();
    });

    this._panel.appendChild(this._buildBackRow(() => this._showMain()));

    this._syncFromStore();
    this._notifyPage('audio');
  }



  _clearToggleRefs() {
    if (this._keysPage) this._keysPage.cancel();
    this._keysPage = null;
    this._shadowRow = null;
    this._renderScaleSelect = null;
    this._groundToggle = null;
    this._grassToggle = null;
    this._fieldEdgeToggle = null;
    this._fogToggle = null;
    this._doubleClickToggle = null;
    this._experimentalToggle = null;
    this._presetSelect = null;
    this._fpsToggle = null;
    this._lodToggle = null;
    this._modelDetailSelect = null;
    this._minModelDetailSelect = null;
    this._minModelDetailRow = null;
    this._disableAnimationsToggle = null;
    this._powerScaleToggle = null;
    this._powerSwordsToggle = null;
    this._bannerSizeSelect = null;
    this._routingFlagSelect = null;
    this._legacyBannersToggle = null;
    this._waterEffectsToggle = null;
    this._clothSelect = null;
    this._groundTracksToggle = null;
    this._runMotionToggle = null;
    this._soldierHighlightToggle = null;
    this._cullDistantObstaclesToggle = null;
    this._goreLevelSelect = null;
    this._groundArrowsSelect = null;
    this._soldierArrowsToggle = null;
    this._permanentCorpsesToggle = null;
    this._moraleBarToggle = null;
    this._fatigueBarToggle = null;
    this._unitFlagsToggle = null;
    this._unitBarsToggle = null;
    this._instancedToggle = null;
    this._lodScaleSelect = null;
    this._antialiasToggle = null;
    this._shadowRefreshToggle = null;
    this._spearChecksToggle = null;
    this._hudRefreshToggle = null;
    this._weatherSelect = null;
    this._anisoSelect = null;
    this._animRateSelect = null;
    this._musicEnabledToggle = null;
    this._musicVolumeRow = null;
    this._masterVolumeRow = null;
    this._sfxEnabledToggle = null;
    this._sfxVolumeRow = null;
    this._uiSfxEnabledToggle = null;
    this._uiSfxVolumeRow = null;
  }

  // --- builders -------------------------------------------------------------

  _buildTitleRow(titleText) {
    const row = document.createElement('div');
    Object.assign(row.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: '12px'
    });

    const title = document.createElement('h2');
    title.textContent = titleText;
    Object.assign(title.style, {
      margin: '0',
      fontSize: '18px',
      fontWeight: '600'
    });
    row.appendChild(title);

    const closeBtn = document.createElement('button');
    closeBtn.textContent = '\u00d7'; // multiplication sign, reads as an X
    closeBtn.className = 'mt-close';
    Object.assign(closeBtn.style, {
      background: 'transparent',
      border: 'none',
      color: '#e8e8e8',
      fontSize: '24px',
      lineHeight: '1',
      cursor: 'pointer',
      padding: '0 4px'
    });
    closeBtn.addEventListener('click', () => this.close());
    row.appendChild(closeBtn);

    return row;
  }

  // A dim uppercase label that groups the rows below it into a visual
  // section — "SCENE", "QUALITY", "SOLDIERS" on the Graphics page. Not
  // clickable; purely visual grouping. The border that separates one
  // section from the previous one is the previous row's borderBottom,
  // so this label only needs its own spacing.
  _buildSectionHeader(labelText) {
    const row = document.createElement('div');
    row.textContent = labelText;
    Object.assign(row.style, {
      fontSize: '11px',
      fontWeight: '600',
      letterSpacing: '0.8px',
      textTransform: 'uppercase',
      opacity: '0.5',
      padding: '14px 0 2px'
    });
    return row;
  }

  // A clickable row that navigates deeper into the settings tree. Reads as
  // a sibling of the toggle rows (same height and border) with a chevron
  // on the right signalling "opens something".
  _buildNavRow(labelText, onClick) {
    const row = document.createElement('button');
    row.type = 'button';
    Object.assign(row.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      width: '100%',
      padding: '10px 6px',
      border: 'none',
      borderBottom: '1px solid #2a2f3a',
      background: 'transparent',
      color: '#e8e8e8',
      fontSize: '14px',
      fontFamily: 'inherit',
      cursor: 'pointer',
      textAlign: 'left'
    });
    row.addEventListener('mouseenter', () => { row.style.color = '#ffffff'; });
    row.addEventListener('mouseleave', () => { row.style.color = '#e8e8e8'; });
    row.addEventListener('click', onClick);

    const text = document.createElement('span');
    text.textContent = labelText;
    row.appendChild(text);

    const chevron = document.createElement('span');
    chevron.textContent = '\u203a'; // single right-pointing angle quote
    chevron.style.fontSize = '18px';
    chevron.style.opacity = '0.6';
    row.appendChild(chevron);

    return row;
  }

  // A label + checkbox row. The whole row is the label, so clicking anywhere
  // on it toggles the checkbox. The checkbox is stored on the row so
  // _syncFromStore can find it without re-querying the DOM.
  _buildToggleRow(labelText, settingsKey) {
    const row = document.createElement('label');
    Object.assign(row.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '10px 6px',
      borderBottom: '1px solid #2a2f3a',
      cursor: 'pointer',
      userSelect: 'none'
    });

    const text = document.createElement('span');
    text.textContent = labelText;
    text.style.fontSize = '14px';
    row.appendChild(text);

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.style.cursor = 'pointer';
    checkbox.addEventListener('change', () => {
      SettingsStore.set(settingsKey, checkbox.checked);
    });
    row.appendChild(checkbox);

    row._checkbox = checkbox;
    return row;
  }

  // A label + <select> row, for settings whose value is one of a small set
  // of named options rather than a boolean. Mirrors _buildToggleRow's
  // layout and styling so the two read as the same family; the only
  // structural difference is the control on the right.
  //
  // The select element is stored on the row as `_select`, matching the
  // `_checkbox` convention above, so _syncFromStore can write to it without
  // a DOM query. Options is an array of { value, label }; values are
  // written verbatim to SettingsStore, so they must match whatever the
  // consumer (SceneSetup for shadowQuality) expects.
  _buildSelectRow(labelText, settingsKey, options) {
    const row = document.createElement('label');
    Object.assign(row.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '10px 6px',
      borderBottom: '1px solid #2a2f3a',
      cursor: 'pointer',
      userSelect: 'none'
    });

    const text = document.createElement('span');
    text.textContent = labelText;
    text.style.fontSize = '14px';
    row.appendChild(text);

    const select = this._makeSelect(options);
    select.addEventListener('change', () => {
      SettingsStore.set(settingsKey, select.value);
    });
    row.appendChild(select);

    row._select = select;
    return row;
  }

  // A label + range-slider row, for continuous settings like music
  // volume. Same layout family as _buildToggleRow / _buildSelectRow;
  // the control on the right is a <input type="range"> plus a live
  // percentage readout. The slider is stored on the row as `_slider`
  // and the readout span as `_readout`, matching the `_checkbox` /
  // `_select` conventions above so _syncFromStore can write to both
  // without a DOM query.
  //
  // The slider writes through on every `input` event, so a drag
  // updates SettingsStore live — each step fires subscribers, and
  // MusicManager's live-volume path picks it up on the currently
  // playing track.
  _buildSliderRow(labelText, settingsKey, { min = 0, max = 1, step = 0.05 } = {}) {
    const row = document.createElement('label');
    Object.assign(row.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '10px 6px',
      borderBottom: '1px solid #2a2f3a',
      cursor: 'pointer',
      userSelect: 'none'
    });

    const text = document.createElement('span');
    text.textContent = labelText;
    text.style.fontSize = '14px';
    row.appendChild(text);

    const controls = document.createElement('div');
    Object.assign(controls.style, {
      display: 'flex',
      gap: '8px',
      alignItems: 'center'
    });

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = String(min);
    slider.max = String(max);
    slider.step = String(step);
    slider.style.cursor = 'pointer';
    slider.style.width = '110px';

    const readout = document.createElement('span');
    Object.assign(readout.style, {
      fontSize: '12px',
      opacity: '0.8',
      minWidth: '36px',
      textAlign: 'right',
      fontVariantNumeric: 'tabular-nums'
    });

    slider.addEventListener('input', () => {
      const v = parseFloat(slider.value);
      readout.textContent = Math.round(v * 100) + '%';
      SettingsStore.set(settingsKey, v);
    });

    controls.appendChild(slider);
    controls.appendChild(readout);
    row.appendChild(controls);

    row._slider = slider;
    row._readout = readout;
    return row;
  }

  // Small helper: builds a <select> pre-populated with `options` (an
  // array of { value, label }) and styled to match the panel palette.
  // Shared by every select row so their visual language stays identical.
  _makeSelect(options) {
    const select = document.createElement('select');
    Object.assign(select.style, {
      background: '#2a2f3a',
      color: '#e8e8e8',
      border: '1px solid #384050',
      borderRadius: '4px',
      padding: '3px 6px',
      fontSize: '13px',
      fontFamily: 'inherit',
      cursor: 'pointer'
    });
    for (const opt of options) {
      const el = document.createElement('option');
      el.value = opt.value;
      el.textContent = opt.label;
      select.appendChild(el);
    }
    return select;
  }

  // Preset dropdown. Selecting a non-Custom option calls
  // SettingsStore.applyPreset, which writes every key the preset names
  // through set() — subscribers fire per key exactly as if the player
  // flipped each control by hand. The 'Custom' option is not a real
  // preset; it appears (see _syncFromStore) whenever the current
  // settings do not match any preset, and re-selecting it is a no-op.
  _buildPresetRow() {
    const row = document.createElement('label');
    Object.assign(row.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '10px 6px',
      borderBottom: '1px solid #2a2f3a',
      cursor: 'pointer',
      userSelect: 'none'
    });

    const text = document.createElement('span');
    text.textContent = 'Preset';
    text.style.fontSize = '14px';
    row.appendChild(text);

    const select = this._makeSelect([
      { value: 'custom',   label: 'Custom' },
      { value: 'ultraLow', label: 'Ultra low' },
      { value: 'low',      label: 'Low' },
      { value: 'medium',   label: 'Medium' },
      { value: 'high',     label: 'High' },
      { value: 'max',      label: 'Max' }
    ]);
    select.addEventListener('change', () => {
      if (select.value === 'custom') return;
      SettingsStore.applyPreset(select.value);
    });
    row.appendChild(select);

    row._select = select;
    return row;
  }

  // Shadow row. One label, two selects side-by-side — quality on the
  // left, soldier range on the right — because they describe one
  // concern: how the shadow pass behaves. A single enum cannot
  // represent the quality tiers (High / Medium / Low / None); the
  // second select is the optional distance cutoff beyond which soldiers
  // stop casting. Keeping them on one row means the player sees both
  // knobs together instead of hunting the range cutoff on a separate
  // line. The row stores both selects as `_qualitySelect` and
  // `_rangeSelect` so _syncFromStore can write to each without a DOM
  // query.
  _buildShadowRow() {
    const row = document.createElement('div');
    Object.assign(row.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '10px 6px',
      borderBottom: '1px solid #2a2f3a',
      gap: '8px',
      flexWrap: 'wrap'
    });

    const text = document.createElement('span');
    text.textContent = 'Shadows';
    text.style.fontSize = '14px';
    row.appendChild(text);

    const controls = document.createElement('div');
    Object.assign(controls.style, {
      display: 'flex',
      gap: '6px',
      alignItems: 'center',
      // The row's own flexWrap lets this whole block drop onto its own
      // line under the "Shadows" label when space is tight; without this,
      // the browser instead shrinks the two <select>s below their text's
      // natural width and the option label gets silently clipped (e.g.
      // "Everything visible" reading as "Everything visit").
      flexShrink: '0'
    });

    // Quality select. 'None' turns the shadow pass off; any other value
    // turns it on at that resolution. SceneSetup maps the three
    // resolution tiers to 2048² / 1024² / 512² (see SHADOW_MAP_SIZES).
    const qualitySelect = this._makeSelect([
      { value: 'high',   label: 'High' },
      { value: 'medium', label: 'Medium' },
      { value: 'low',    label: 'Low' },
      { value: 'none',   label: 'None' }
    ]);
    // Override the generic ".mt-root select { max-width: 55% }" rule —
    // with TWO selects sharing one row that cap bites well before either
    // reaches its content width, and (unlike max-width) flex-shrink alone
    // can't widen a box back out past it.
    qualitySelect.style.maxWidth = 'none';
    qualitySelect.style.flexShrink = '0';
    qualitySelect.addEventListener('change', () => {
      SettingsStore.set('shadowQuality', qualitySelect.value);
    });
    controls.appendChild(qualitySelect);

    // Soldier range select. 'all' keeps every visible soldier casting;
    // any numeric value is the distance, in world units from the camera
    // look-at point, beyond which soldiers stop casting. Only matters
    // while shadows are actually on, so the tooltip spells that out.
    const rangeSelect = this._makeSelect([
      { value: 'all', label: 'Everything visible' },
      { value: '60',  label: '60 units' },
      { value: '40',  label: '40 units' },
      { value: '25',  label: '25 units' }
    ]);
    rangeSelect.style.maxWidth = 'none';
    rangeSelect.style.flexShrink = '0';
    rangeSelect.title =
      'Soldiers farther than this from the camera focus stop casting ' +
      'shadows. Faster in huge battles.';
    rangeSelect.addEventListener('change', () => {
      SettingsStore.set('soldierShadowRange', rangeSelect.value);
    });
    controls.appendChild(rangeSelect);

    row.appendChild(controls);
    row._qualitySelect = qualitySelect;
    row._rangeSelect = rangeSelect;
    return row;
  }

  // Level-of-detail block: a master toggle + detail-distance select on
  // one row, plus two dependent tier dropdowns below. Stored on `this`
  // in four parts because _syncFromStore needs to write to each
  // independently; the block itself is just the visual container.
  //
  // Why the distance select shares the master row: it is the one knob
  // that "LOD on / off" makes meaningful, and putting it on its own
  // line further down made it look independent. On the master row it
  // reads as part of the same control. The tier dropdowns stay on their
  // own indented rows because their values are separate concerns (max
  // detail vs min detail) and want their own titles.
  //
  // Why one block rather than four sibling rows: the min-tier
  // dropdown's ENABLED state depends on the master toggle, the
  // distance select's ENABLED state depends on the master toggle, and
  // both dropdowns need a range guard that can rewrite the other when
  // the player picks an out-of-range value.
  //
  // The min-tier dropdown deliberately OMITS tier 1 — a minimum of
  // "Detailed" would pin every soldier to the most-detailed tier at every
  // distance, which is exactly the same as turning LOD off. There is no
  // meaningful reason to expose that as a minimum, so the option is not
  // offered and the store is never written a min below 2.
  _buildLodBlock() {
    const block = document.createElement('div');
    Object.assign(block.style, {
      borderBottom: '1px solid #2a2f3a',
      paddingBottom: '4px'
    });

    // --- master row: label + checkbox + detail-distance select ---
    const lodRow = document.createElement('label');
    Object.assign(lodRow.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '10px 6px',
      cursor: 'pointer',
      userSelect: 'none',
      flexWrap: 'wrap',
      gap: '8px'
    });

    const lodText = document.createElement('span');
    lodText.textContent = 'Level of Detail (LOD)';
    lodText.style.fontSize = '14px';
    lodRow.appendChild(lodText);

    const lodHint =
      'Distance-based detail: units close to the camera render at the ' +
      'highest quality, units far away switch to lower-quality models ' +
      'for performance. When off, every unit uses the Model Detail tier ' +
      'below regardless of distance.';

    const controls = document.createElement('div');
    Object.assign(controls.style, {
      display: 'flex',
      gap: '6px',
      alignItems: 'center'
    });

    const lodCheckbox = document.createElement('input');
    lodCheckbox.type = 'checkbox';
    lodCheckbox.style.cursor = 'pointer';
    lodCheckbox.title = lodHint;
    controls.appendChild(lodCheckbox);

    // Detail distance multiplier. Stored as a string; smaller values
    // shrink the high-detail zones around the camera. 'Normal' is the
    // authored look. Only meaningful while LOD is on, so this select is
    // disabled when the master toggle is off — see _applyLodDisabledState.
    const distanceSelect = this._makeSelect([
      { value: '1',   label: 'Normal' },
      { value: '0.7', label: 'Reduced' },
      { value: '0.5', label: 'Minimal' }
    ]);
    // Same ".mt-root select { max-width: 55% }" clipping as the Shadows
    // row's selects (see that row's comment) — this one sits in a row with
    // a checkbox ahead of it, which eats into the same budget.
    distanceSelect.style.maxWidth = 'none';
    distanceSelect.style.flexShrink = '0';
    distanceSelect.title =
      'How far from the camera soldiers keep their high-detail models. ' +
      'Only matters while Level of Detail is on.';
    distanceSelect.addEventListener('change', () => {
      SettingsStore.set('lodDistanceScale', distanceSelect.value);
    });
    controls.appendChild(distanceSelect);

    lodText.title = lodHint;
    lodRow.title = lodHint;
    lodRow.appendChild(controls);
    block.appendChild(lodRow);

    // --- Model Detail dropdown (indented) ---
    const modelRow = this._buildIndentedSelectRow(
      'Model Detail',
      [
        { value: '0', label: '0 — Close-up' },
        { value: '1', label: '1 — Detailed' },
        { value: '2', label: '2 — Reduced Details' },
        { value: '3', label: '3 — Simplified' },
        { value: '4', label: '4 — Abstracted' }
      ]
    );
    modelRow.title =
      'The most detailed tier a unit will ever use. When LOD is on, this ' +
      'is the tier for units closest to the camera. When LOD is off, ' +
      'every unit uses this tier at every distance.';
    const modelSelect = modelRow._select;
    // Experimental tier: only offered (and only honoured, see
    // GraphicsMode._detail) while Experimental features are on. Picking it
    // shows the experimental models for every soldier at every distance.
    // The 1000 — Experimental option is hidden on purpose (not selectable).
    block.appendChild(modelRow);

    // --- Minimum Model Version dropdown (indented, tier 1 absent) ---
    // Tier 1 intentionally absent — see the method header.
    const minRow = this._buildIndentedSelectRow(
      'Minimum Model Version',
      [
        { value: '2', label: '2 — Reduced Details' },
        { value: '3', label: '3 — Simplified' },
        { value: '4', label: '4 — Abstracted' }
      ]
    );
    minRow.title =
      'The most simplified tier a unit will ever drop to. Only used when ' +
      'LOD is on — units far from the camera fall to this tier. Higher ' +
      'number = more simplification.';
    const minSelect = minRow._select;
    block.appendChild(minRow);

    // --- cross-wired handlers ---

    lodCheckbox.addEventListener('change', () => {
      SettingsStore.set('lodEnabled', lodCheckbox.checked);
      this._applyLodDisabledState(
        lodCheckbox.checked,
        minSelect,
        minRow,
        distanceSelect
      );
    });

    // Model Detail change: if the chosen tier is more simplified than the
    // current minimum, raise the minimum to match. The range is then
    // [v .. v] which is valid — LOD effectively shows a single tier.
    modelSelect.addEventListener('change', () => {
      const v = parseInt(modelSelect.value, 10);
      SettingsStore.set('modelDetail', v);
      const s = SettingsStore.get();
      // Experimental (1000) ignores the range: leave the minimum alone.
      if (v <= 4 && v > s.minModelDetail) SettingsStore.set('minModelDetail', v);
    });

    // Minimum Model Version change: mirror of the above. If the chosen
    // tier is more detailed than the current maximum, lower the maximum
    // to match. The floor is 2 — the dropdown never yields 1.
    minSelect.addEventListener('change', () => {
      const v = parseInt(minSelect.value, 10);
      SettingsStore.set('minModelDetail', v);
      const s = SettingsStore.get();
      if (v < s.modelDetail) SettingsStore.set('modelDetail', v);
    });

    this._lodToggle = lodCheckbox;
    this._modelDetailSelect = modelSelect;
    this._minModelDetailSelect = minSelect;
    this._minModelDetailRow = minRow;
    this._lodScaleSelect = distanceSelect;

    return block;
  }

  // A select row identical to _buildSelectRow but indented and with a
  // slightly smaller, dimmer label — used for the two LOD sub-rows so
  // they read as children of the master toggle above them.
  //
  // No change handler is wired here (unlike _buildSelectRow) because the
  // LOD rows need custom per-row logic and numeric value conversion. The
  // caller wires both.
  _buildIndentedSelectRow(labelText, options) {
    const row = document.createElement('label');
    Object.assign(row.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '8px 6px 8px 18px',
      cursor: 'pointer',
      userSelect: 'none'
    });

    const text = document.createElement('span');
    text.textContent = labelText;
    text.style.fontSize = '13px';
    text.style.opacity = '0.85';
    row.appendChild(text);

    const select = this._makeSelect(options);
    row.appendChild(select);

    row._select = select;
    return row;
  }

  // Enables or disables the minimum-tier and detail-distance controls
  // based on the LOD master toggle, and dims them when disabled so the
  // visual state matches the functional state. The master checkbox
  // itself stays enabled — the player must always be able to turn LOD
  // back on.
  _applyLodDisabledState(enabled, minSelect, minRow, distanceSelect) {
    minSelect.disabled = !enabled;
    minRow.style.opacity = enabled ? '1' : '0.45';
    if (distanceSelect) {
      distanceSelect.disabled = !enabled;
      distanceSelect.style.opacity = enabled ? '1' : '0.45';
    }
  }

// Back button used at the bottom of every sub-page. Defaults to the
  // standard "← Back" label; pass a label to override it (the Advanced
  // sub-page uses "← Simple" to make it read as the counterpart of the
  // "Advanced" nav button it came from). Placement and styling are
  // identical between pages so the button always reads as the same
  // affordance.
  _buildBackRow(onClick, label) {
    const row = document.createElement('button');
    row.type = 'button';
    Object.assign(row.style, {
      display: 'block',
      width: '100%',
      marginTop: '12px',
      padding: '8px 0',
      border: '1px solid #384050',
      borderRadius: '6px',
      background: '#2a2f3a',
      color: '#e8e8e8',
      fontSize: '14px',
      fontFamily: 'inherit',
      cursor: 'pointer',
      textAlign: 'center'
    });
    row.addEventListener('mouseenter', () => { row.style.background = '#343a48'; });
    row.addEventListener('mouseleave', () => { row.style.background = '#2a2f3a'; });
    row.textContent = label || '\u2190 Back';
    row.addEventListener('click', onClick);
    return row;
  }

  // --- state sync -----------------------------------------------------------

  _syncFromStore() {
    const s = SettingsStore.get();
    // Toggle refs are null whenever their page is not mounted, so these
    // guards double as "is the page visible" checks.
    if (this._presetSelect) {
      this._presetSelect._select.value = SettingsStore.getMatchingPreset() || 'custom';
    }
    if (this._shadowRow) {
      this._shadowRow._qualitySelect.value = s.shadowQuality;
      this._shadowRow._rangeSelect.value = String(s.soldierShadowRange || 'all');
    }
    if (this._renderScaleSelect)   this._renderScaleSelect._select.value       = s.renderScale;
    if (this._groundToggle)        this._groundToggle._checkbox.checked        = !!s.groundTexture;
    if (this._groundTracksToggle) this._groundTracksToggle._checkbox.checked = s.groundTracks === true;
    if (this._grassToggle)         this._grassToggle._checkbox.checked         = !!s.grass;
    if (this._fieldEdgeToggle)     this._fieldEdgeToggle._checkbox.checked     = !!s.fieldEdge;
    if (this._fogToggle)           this._fogToggle._checkbox.checked           = !!s.fog;
    if (this._waterEffectsToggle)  this._waterEffectsToggle._checkbox.checked  = s.waterEffects !== false;
    if (this._clothSelect) this._clothSelect._select.value = s.clothPhysics || 'on';
    if (this._runMotionToggle) this._runMotionToggle._checkbox.checked = s.runMotion !== false;
    if (this._soldierHighlightToggle) this._soldierHighlightToggle._checkbox.checked = s.soldierHighlight !== false;
    if (this._cullDistantObstaclesToggle) this._cullDistantObstaclesToggle._checkbox.checked = s.cullDistantObstacles === true;
    if (this._fpsToggle)           this._fpsToggle._checkbox.checked           = !!s.showFps;
    if (this._lodToggle) {
      this._lodToggle.checked = !!s.lodEnabled;
    }
    if (this._modelDetailSelect) {
      // Store keeps tiers as numbers; the select's option values are
      // strings. parseInt in the change handlers converts back.
      this._modelDetailSelect.value = String(s.modelDetail);
    }
    if (this._minModelDetailSelect) {
      // Defensive floor: a legacy save or a preset written before the
      // min-tier dropdown dropped its tier-1 option could carry a value
      // below 2, which no option matches. Clamp on read so the select
      // renders a valid option; the store itself is left alone here —
      // writes go through the change handler.
      const minVal = Math.max(2, s.minModelDetail);
      this._minModelDetailSelect.value = String(minVal);
      this._applyLodDisabledState(
        !!s.lodEnabled,
        this._minModelDetailSelect,
        this._minModelDetailRow,
        this._lodScaleSelect
      );
    }
    if (this._lodScaleSelect) {
      this._lodScaleSelect.value = String(s.lodDistanceScale || '1');
    }
    if (this._disableAnimationsToggle) this._disableAnimationsToggle._checkbox.checked = !!s.disableAnimations;
    if (this._doubleClickToggle)   this._doubleClickToggle._checkbox.checked   = !!s.doubleClickDirectMarch;
    if (this._experimentalToggle)  this._experimentalToggle._checkbox.checked  = !!s.enableTestFeatures;
    if (this._goreLevelSelect)     this._goreLevelSelect._select.value         = s.goreLevel || 'low';
    if (this._groundArrowsSelect)  this._groundArrowsSelect._select.value      = s.groundArrows || 'temporary';
    if (this._soldierArrowsToggle) this._soldierArrowsToggle._checkbox.checked = s.soldierArrows !== false;
    if (this._permanentCorpsesToggle) this._permanentCorpsesToggle._checkbox.checked = !!s.permanentCorpses;
    if (this._powerScaleToggle)    this._powerScaleToggle._checkbox.checked    = !!s.showPowerScale;
    if (this._powerSwordsToggle)   this._powerSwordsToggle._checkbox.checked   = !!s.showPowerSwords;
    if (this._bannerSizeSelect)    this._bannerSizeSelect._select.value        = s.bannerSize || 'small';
    if (this._routingFlagSelect) this._routingFlagSelect._select.value = s.routingFlagStyle || 'physical';
    if (this._legacyBannersToggle) this._legacyBannersToggle._checkbox.checked = s.legacyBanners === true;
    // Explicit !== false so a save written before this key existed (where
    // the merged value is already the DEFAULTS true) reads as on, and a
    // save that flipped it off reads as off. Mirrors the
    // virtualCursorDragToggle guard above.
    if (this._moraleBarToggle)  this._moraleBarToggle._checkbox.checked  = s.showMoraleBar !== false;
    if (this._fatigueBarToggle) this._fatigueBarToggle._checkbox.checked = s.showFatigueBar !== false;
    if (this._instancedToggle) this._instancedToggle._checkbox.checked = s.instancedRendering !== false;
    if (this._weatherSelect) this._weatherSelect._select.value = s.weatherQuality || 'full';
    if (this._anisoSelect) this._anisoSelect._select.value = String(s.textureAnisotropy || 'max');
    if (this._animRateSelect) this._animRateSelect._select.value = s.animationRate || 'auto';
    if (this._lodWarmupSelect) this._lodWarmupSelect._select.value = s.lodWarmup || 'auto';
    if (this._antialiasToggle) this._antialiasToggle._checkbox.checked = !!s.antialias;
    if (this._shadowRefreshToggle) this._shadowRefreshToggle._checkbox.checked = s.reducedShadowRefresh !== false;
    if (this._spearChecksToggle) this._spearChecksToggle._checkbox.checked = s.reducedSpearChecks !== false;
    if (this._hudRefreshToggle) this._hudRefreshToggle._checkbox.checked = s.reducedHudRefresh !== false;
    if (this._sfxEnabledToggle) this._sfxEnabledToggle._checkbox.checked = s.sfxEnabled !== false;
    if (this._sfxVolumeRow) {
      const vol = typeof s.sfxVolume === 'number' ? s.sfxVolume : 0.6;
      this._sfxVolumeRow._slider.value = String(vol);
      this._sfxVolumeRow._readout.textContent = Math.round(vol * 100) + '%';
    }
    if (this._uiSfxEnabledToggle) this._uiSfxEnabledToggle._checkbox.checked = s.uiSfxEnabled !== false;
    if (this._uiSfxVolumeRow) {
      const vol = typeof s.uiSfxVolume === 'number' ? s.uiSfxVolume : 0.6;
      this._uiSfxVolumeRow._slider.value = String(vol);
      this._uiSfxVolumeRow._readout.textContent = Math.round(vol * 100) + '%';
      const enabled = s.uiSfxEnabled !== false;
      this._uiSfxVolumeRow._slider.disabled = !enabled;
      this._uiSfxVolumeRow.style.opacity = enabled ? '1' : '0.45';
    }
    if (this._masterVolumeRow) {
      const vol = typeof s.masterVolume === 'number' ? s.masterVolume : 1;
      this._masterVolumeRow._slider.value = String(vol);
      this._masterVolumeRow._readout.textContent = Math.round(vol * 100) + '%';
    }
    if (this._musicEnabledToggle) {
      this._musicEnabledToggle._checkbox.checked = s.musicEnabled !== false;
    }
    if (this._musicVolumeRow) {
      const vol = typeof s.musicVolume === 'number' ? s.musicVolume : 0.55;
      this._musicVolumeRow._slider.value = String(vol);
      this._musicVolumeRow._readout.textContent = Math.round(vol * 100) + '%';
      const enabled = s.musicEnabled !== false;
      this._musicVolumeRow._slider.disabled = !enabled;
      this._musicVolumeRow.style.opacity = enabled ? '1' : '0.45';
    }
  }
}
