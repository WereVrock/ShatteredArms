// Setup screen for a custom battle. Two teams, stacked top and bottom, each
// laid out as a wrapping strip of unit tiles. A shared palette sits between
// the two strips and adds to whichever team you press (+Blue / +Red). A
// skeleton-mode toggle applies to all subsequent additions.
//
// Layout: the panel is a flex column bounded to the viewport. Title, skeleton
// row and action buttons keep their size; the palette and the two team
// strips share the remaining height and scroll INSIDE themselves, so a
// roster that wraps onto many rows never pushes the Start button off-screen.
//
// Unit size: every roster tile carries a [-] count [+] stepper that scales
// the unit by whole multiples of its base size (see RosterScaling). Power
// is recomputed from the new count on the next render.
//
// Player/AI role: each team's header carries a role button. Clicking it
// makes that team the player and the other team AI. Clicking the button on
// the team that is ALREADY the player flips it to AI, which — with the
// other team already AI — leaves BOTH teams AI (spectator mode). So:
//   - exactly one player team: standard
//   - both AI:                 spectator
// There is no state where both are player (the sim has a single
// playerTeamId by construction).
//
// Mirror button: each team's header also carries a "Mirror" button that
// replaces this team's roster with a fresh copy of the OTHER team's
// roster. Ids are regenerated so the two rosters never share unit ids —
// the scenario builder keys units by entry.id, and duplicate ids would
// make two distinct units indistinguishable. The button is disabled when
// the other team is empty (nothing to mirror).
//
// Pure UI: builds two rosters + a role selection, and calls onStart with
// all three. Nothing here touches the sim, the scenario builder, or
// persistence directly — main.js owns that wiring.

import { UnitTypes } from '../config/UnitTypes.js';
import { UnitFamilies, visibleArmyRaces, armyRaceId } from '../campaign/UnitFamilies.js';
import { unitIconSvg } from './UnitIcon.js';
import { insertPowerStatsAbove } from './PowerBadge.js';
import { buildPreviewUnit, previewPower } from '../campaign/UnitPreview.js';
import { AITierConfig } from '../config/AITierConfig.js';
import { AITierPreference } from '../config/AITierPreference.js';
import { AITierPicker } from './AITierPicker.js';
import { Biomes } from '../config/BiomeConfig.js';
import { RuinTypes } from '../config/RuinConfig.js';
import { baseSizeFor, stepSoldierCount, sizeStateOf } from '../scenarios/RosterScaling.js';
import { buildRosterUnitTile } from './RosterUnitTile.js';
import { captureScroll, restoreScroll } from './ScrollMemory.js';
import { isTouchDevice } from '../input/TouchDevice.js';

// Scrollable regions whose position survives a re-render.
const SCROLL_TARGETS = {
  panel: '.custom-battle-panel',
  red: '.custom-team-red .custom-team-units',
  blue: '.custom-team-blue .custom-team-units',
  palette: '.custom-palette',
  // Mobile layout only (see _buildMobileLayout) — harmless no-ops
  // (querySelector finds nothing) on the desktop layout.
  mobileAdded: '.custom-mobile-added-units',
  mobileAvailable: '.custom-mobile-available-cards',
  mobileSettings: '.custom-mobile-settings'
};

const ARMY_RACE_KEY = 'shattered-arms-custom-army-race';

function loadArmyRace() {
  try { return armyRaceId(localStorage.getItem(ARMY_RACE_KEY)); } catch (e) { return 'free'; }
}

function saveArmyRace(id) {
  try { localStorage.setItem(ARMY_RACE_KEY, id); } catch (e) { /* private mode */ }
}

export class CustomBattleSetup {
  constructor(rootElement, { onStart, onBack, onReset, unitInfoPanel, humanVsHuman }) {
    this.root = rootElement;
    // Same-device multiplayer: both teams are human, so there is no player
    // role to pick and no AI tier. playerTeamId is pinned to 'blue'.
    this.humanVsHuman = !!humanVsHuman;
    this.onStart = onStart;
    this.onBack = onBack;
    // Optional. Called when the player clicks Reset to Blank. main.js
    // wires this to ActiveCustomBattle.clearLastSetup() so a reset is
    // sticky across reopens.
    this.onReset = onReset || null;
    // Optional. When supplied, right-clicking any unit card (palette or
    // roster) opens this panel with a preview unit built from that card's
    // data — see UnitPreview.buildPreviewUnit. Null-safe: without the
    // panel, cards simply ignore right-click.
    this.unitInfoPanel = unitInfoPanel || null;

    this.blueRoster = [];
    this.redRoster = [];
    // Which units the palette offers (see ARMY_RACES). Rosters keep what
    // they hold, so two armies of different races can be built in turn.
    this.armyRace = loadArmyRace();
    // 'blue' | 'red' | null. null = both teams AI (spectator).
    this.playerTeamId = 'blue';

    // Mobile layout only (see _buildMobileLayout): which of the three
    // tabs is open — 'red' | 'blue' (the Added/Available split for that
    // team) | 'settings' (role/mirror/fill/AI tier for both teams, race/
    // biome/ruin, Start/Reset/Back). Irrelevant on the desktop layout,
    // which shows everything at once.
    this._mobilePane = 'blue';

    // Per-team AI difficulty. Only meaningful for teams currently set to
    // AI; kept for the player team too so flipping AI -> Player -> AI
    // preserves the last choice. Seeded from the global AITierPreference
    // on construction / every reset; a persisted lastSetup can override
    // both entries when the screen is reopened via the menu.
    const defaultTier = AITierPreference.get();
    this.aiTierByTeamId = { blue: defaultTier, red: defaultTier };

    // Every AITierPicker currently mounted by this screen. _render()
    // rebuilds them from scratch, so each one must be disposed first —
    // in global mode each construction registers a subscription.
    // An array because both team headers can carry one picker (the
    // player team carries none).
    this._tierPickers = [];

    // Terrain biome for this battle. 'auto' = hybrid mosaic; any other
    // id forces that single biome everywhere. Passed to onStart as the
    // 5th argument.
    this.biome = 'random';

    // Ruin archetype. Only matters when biome === 'ruins'. 'random' picks
    // one from the seed at generation time. Passed to onStart as the 6th
    // argument.
    this.ruinType = 'random';
  }

  // `initialState` is optional. When supplied and well-formed, its two
  // rosters and player-team selection seed the screen instead of a blank
  // state — this is how the "edit last setup" flow works: main.js passes
  // ActiveCustomBattle.getLastSetup() and the player lands on their
  // previous configuration. Entries are shallow-copied so edits here never
  // mutate the caller's objects (which may still be referenced by the
  // persisted payload).
  //
  //
  // playerTeamId is read defensively: older saves predate this field and
  // fall back to 'blue'; a save written as both-AI carries null explicitly
  // and is preserved.
  show(initialState = null) {
    // Per-team default, recomputed on every show() so a change to the
    // global preference between sessions is honoured for a fresh setup.
    const defaultTier = AITierPreference.get();

    if (initialState
        && Array.isArray(initialState.blueRoster)
        && Array.isArray(initialState.redRoster)) {
      this.blueRoster = initialState.blueRoster.map(e => ({ ...e }));
      this.redRoster = initialState.redRoster.map(e => ({ ...e }));
      this.playerTeamId = initialState.playerTeamId === null
        ? null
        : (initialState.playerTeamId === 'red' ? 'red' : 'blue');

      // Persisted tier map. Read defensively — older lastSetup payloads
      // predate this field, and an unrecognised tier id (stale save from
      // a future build) is ignored rather than stored. Missing values
      // fall back to the current global preference.
      const persisted = initialState.aiTierByTeamId;
      const blueTier = (persisted && typeof persisted.blue === 'string'
        && AITierConfig[persisted.blue]) ? persisted.blue : defaultTier;
      const redTier  = (persisted && typeof persisted.red  === 'string'
        && AITierConfig[persisted.red])  ? persisted.red  : defaultTier;
      this.aiTierByTeamId = { blue: blueTier, red: redTier };

      // Terrain biome. Older saves predate this field and fall back to
      // 'auto'. An unrecognised id falls back too, rather than passing a
      // stale value through to the generator.
      this.biome = (typeof initialState.biome === 'string'
        && (initialState.biome === 'random' || Biomes[initialState.biome]))
        ? initialState.biome
        : 'random';

      // Ruin archetype. 'random' or any id from RuinTypes. Unknown ids
      // (from a future build) fall back to 'random'.
      const knownRuinIds = RuinTypes.map(t => t.id);
      this.ruinType = (typeof initialState.ruinType === 'string'
        && (initialState.ruinType === 'random' || knownRuinIds.includes(initialState.ruinType)))
        ? initialState.ruinType
        : 'random';
    } else {
      this.blueRoster = [];
      this.redRoster = [];
      this.playerTeamId = 'blue';
      this.aiTierByTeamId = { blue: defaultTier, red: defaultTier };
      this.biome = 'random';
      this.ruinType = 'random';
    }
    // Default the mobile tab to the player's own team (falling back to
    // blue in spectator mode) — that is the roster you most likely came
    // here to edit.
    if (this.humanVsHuman) this.playerTeamId = 'blue';
    this._mobilePane = this.playerTeamId || 'blue';
    this._render();
  }

  hide() {
    this.root.classList.add('hidden');
  }

  // --- rendering -----------------------------------------------------------

  _render() {
    // Dispose every previously-built picker before rebuilding the DOM.
    // _render() runs on every add/remove/resize/role-toggle; each
    // global-mode picker registers an AITierPreference subscription at
    // construction, so an undisposed list is a real leak. The list is
    // rebuilt below as team strips render their own per-team pickers.
    for (const p of this._tierPickers) p.dispose();
    this._tierPickers = [];

    // The panel, both team strips and the palette scroll independently;
    // remember all of them so a click does not jump any list back to the
    // top.
    const savedScroll = captureScroll(this.root, SCROLL_TARGETS);

    this.root.innerHTML = '';
    this.root.classList.remove('hidden');

    const panel = document.createElement('div');
    panel.className = 'menu-panel custom-battle-panel';

    const title = document.createElement('h1');
    title.className = 'menu-title';
    title.textContent = 'Custom Battle';
    panel.appendChild(title);

    const sub = document.createElement('p');
    sub.className = 'menu-subtitle';
    sub.textContent = 'Choose units for both sides, pick which one you command, then start the battle.';
    panel.appendChild(sub);

    // Per-team AI difficulty lives inside each AI team's header strip
    // (see _buildTeamStrip / _buildTeamHeader). No global picker is
    // rendered here — a top-level control next to the per-team ones
    // would be confusing about which value wins.

    if (isTouchDevice()) {
      // Phone/tablet layout: Red / Blue / Settings tabs (see
      // _buildMobileLayout). The Red and Blue tabs are ONLY the
      // Added/Available card split for that team — role/mirror/fill/AI
      // tier, race/biome/ruin, and Start/Reset/Back all live in the
      // Settings tab instead, so they don't eat space on the two
      // screens whose whole point is showing as many cards as possible.
      // _buildMobileSettingsPane renders the spectator hint and the
      // action row itself, so neither is appended again below.
      panel.appendChild(this._buildMobileLayout());
    } else {
      // Red on top, blue on bottom — mirrors the battlefield, where red
      // starts at positive Z (away from the camera) and blue at negative
      // Z (nearest the camera's default orientation). The setup screen
      // reads the same way the fight will when it opens.
      panel.appendChild(this._buildTeamStrip('red', this.redRoster, 'Red'));
      panel.appendChild(this._buildBiomeRow());
      panel.appendChild(this._buildRuinRow());
      panel.appendChild(this._buildPalette());
      panel.appendChild(this._buildTeamStrip('blue', this.blueRoster, 'Blue'));

      if (this.playerTeamId === null) {
        panel.appendChild(this._buildSpectatorHint());
      }

      panel.appendChild(this._buildActionsRow());
    }

    this.root.appendChild(panel);

    restoreScroll(this.root, SCROLL_TARGETS, savedScroll);
  }

  // Header row shared by the desktop team strip and the mobile per-team
  // panel: role button, aggregate label, Mirror, Fill Army, and (AI teams
  // only) the AI-tier picker. Pulled out of _buildTeamStrip so the mobile
  // layout (_buildMobileLayout) can show the same controls for whichever
  // team is currently active, without a second copy of this wiring.
  _buildTeamHeader(teamId, roster, label) {
    const isPlayer = this.playerTeamId === teamId;
    const header = document.createElement('div');
    header.className = 'custom-team-header';

    if (!this.humanVsHuman) {
      const roleBtn = document.createElement('button');
      roleBtn.type = 'button';
      roleBtn.className = `custom-role-btn ${isPlayer ? 'player' : 'ai'}`;
      roleBtn.textContent = isPlayer ? '⚔ Player' : 'AI';
      roleBtn.title = isPlayer
        ? 'This team is the player. Click to switch it to AI.'
        : 'Click to make this team the player.';
      roleBtn.addEventListener('click', () => this._toggleRole(teamId));
      header.appendChild(roleBtn);
    }

    // Team aggregates. Total soldier count = sum of every entry's
    // aliveCount; total power = sum of every entry's full-strength
    // preview power. Both are computed on the same scale the per-tile
    // badges use, so the header and the tiles agree.
    //
    // Both are recomputed on every render (this function runs from
    // _render), so removing or resizing a tile updates the header
    // immediately.
    let totalSoldiers = 0;
    let totalPower = 0;
    for (const e of roster) {
      totalSoldiers += e.aliveCount || 0;
      const typeDef = UnitTypes[e.typeId];
      if (typeDef) {
        totalPower += previewPower(typeDef, e.aliveCount);
      }
    }

    const labelEl = document.createElement('div');
    labelEl.className = 'custom-team-label';
    labelEl.textContent =
      `${label} — ${roster.length} unit(s) `
      + `· ${totalSoldiers} soldiers `
      + `· power ${Math.round(totalPower)}`;
    header.appendChild(labelEl);

    // Mirror button: replace THIS team's roster with a copy of the other
    // team's. See _mirrorOpponent for id regeneration and why it matters.
    // Disabled when the other team is empty — mirroring nothing would
    // silently wipe this team's units, which is not what the label says.
    header.appendChild(this._buildMirrorButton(teamId));

    // Fill Army: resize THIS team's existing units up or down until its
    // total power matches the other team's. See _fillArmy for why this
    // is a greedy per-step search rather than a single ratio scale.
    header.appendChild(this._buildFillButton(teamId));

    // Per-team Random Army / Reset Army: only touch THIS team.
    header.appendChild(this._buildSimpleTeamButton(teamId, 'randomArmy', '🎲 Random Army',
      "Replace this team's units with random ones from the open army list (matches the other team's power if it has units).",
      () => this._randomArmy(teamId)));
    header.appendChild(this._buildSimpleTeamButton(teamId, 'resetArmy', '✖ Reset Army',
      "Remove all of this team's units. The other team is untouched.",
      () => this._resetTeam(teamId),
      (teamId === 'blue' ? this.blueRoster : this.redRoster).length > 0));

    // Per-team AI difficulty picker. Rendered only for AI-controlled
    // teams — the player team has no difficulty to speak of. Compact
    // variant so it sits inline in the header.
    //
    // Controlled-mode picker: it neither reads nor writes the shared
    // AITierPreference, so each team's selection is independent. The
    // onChange callback writes straight back into aiTierByTeamId — no
    // _render() call, so roster / scroll state is preserved on toggle.
    if (!isPlayer && !this.humanVsHuman) {
      const picker = new AITierPicker({
        value: this.aiTierByTeamId[teamId] || AITierPreference.get(),
        compact: true,
        onChange: (tierId) => { this.aiTierByTeamId[teamId] = tierId; }
      });
      this._tierPickers.push(picker);
      header.appendChild(picker.el);
    }

    return header;
  }

  // One team: header (role button + label + mirror button + AI tier) above
  // a wrapping strip of unit tiles. The tile area scrolls vertically inside
  // the strip when the roster needs more rows than the strip is given.
  _buildTeamStrip(teamId, roster, label) {
    const strip = document.createElement('div');
    strip.className = `custom-team-strip custom-team-${teamId}`;
    const isPlayer = this.playerTeamId === teamId;
    if (isPlayer) strip.classList.add('player');

    strip.appendChild(this._buildTeamHeader(teamId, roster, label));

    const units = document.createElement('div');
    units.className = 'custom-team-units';

    if (roster.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'custom-team-empty';
      empty.textContent = 'No units yet.';
      units.appendChild(empty);
    } else {
      for (const entry of roster) {
        const tile = this._buildUnitTile(entry, roster, teamId);
        if (tile) units.appendChild(tile);
      }
    }

    strip.appendChild(units);
    return strip;
  }

  // Builds the per-team Mirror button. Kept as its own method so the
  // header code above stays a readable list of controls — the button
  // carries several pieces of state (disabled, hover, click target) that
  // would otherwise drown the header.
  _buildMirrorButton(teamId) {
    const otherTeamId = teamId === 'blue' ? 'red' : 'blue';
    const otherRoster = otherTeamId === 'blue' ? this.blueRoster : this.redRoster;
    const canMirror = otherRoster.length > 0;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `custom-mirror-btn custom-mirror-${teamId}`;
    btn.textContent = '⇄ Mirror';
    btn.title = canMirror
      ? `Replace this team's units with a copy of the ${otherTeamId} team's units.`
      : `The ${otherTeamId} team has no units to mirror.`;
    btn.disabled = !canMirror;
    btn.style.cssText = [
      'padding:3px 10px',
      'font-family:inherit',
      'font-size:11px',
      'letter-spacing:0.6px',
      'border-radius:4px',
      'border:1px solid #3a4a5e',
      'background:#1e2430',
      'color:#aab',
      'cursor:' + (canMirror ? 'pointer' : 'not-allowed'),
      'opacity:' + (canMirror ? '1' : '0.4')
    ].join(';');
    if (canMirror) {
      btn.addEventListener('mouseenter', () => { btn.style.background = '#28303e'; });
      btn.addEventListener('mouseleave', () => { btn.style.background = '#1e2430'; });
      btn.addEventListener('click', () => this._mirrorOpponent(otherTeamId, teamId));
    }
    return btn;
  }

  // Builds the per-team Fill Army button. Disabled when this team has no
  // units — there is nothing here to resize, and growing from nothing
  // would mean picking units for the player (what Mirror is for).
  _buildFillButton(teamId) {
    const roster = teamId === 'blue' ? this.blueRoster : this.redRoster;
    const canFill = (teamId === 'blue' ? this.redRoster : this.blueRoster).length > 0;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `custom-mirror-btn custom-fill-btn custom-fill-${teamId}`;
    btn.textContent = '⚖ Fill Army';
    btn.title = canFill
      ? "Resize this team's units to match the other team's power."
      : 'Add at least one unit to this team first.';
    btn.disabled = !canFill;
    btn.style.cssText = [
      'padding:3px 10px',
      'font-family:inherit',
      'font-size:11px',
      'letter-spacing:0.6px',
      'border-radius:4px',
      'border:1px solid #3a4a5e',
      'background:#1e2430',
      'color:#aab',
      'cursor:' + (canFill ? 'pointer' : 'not-allowed'),
      'opacity:' + (canFill ? '1' : '0.4')
    ].join(';');
    if (canFill) {
      btn.addEventListener('mouseenter', () => { btn.style.background = '#28303e'; });
      btn.addEventListener('mouseleave', () => { btn.style.background = '#1e2430'; });
      btn.addEventListener('click', () => this._fillArmy(teamId));
    }
    return btn;
  }

  _buildSimpleTeamButton(teamId, key, text, title, onClick, enabled = true) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `custom-mirror-btn custom-${key}-btn custom-${key}-${teamId}`;
    btn.textContent = text;
    btn.title = title;
    btn.disabled = !enabled;
    btn.style.cssText = [
      'padding:3px 10px', 'font-family:inherit', 'font-size:11px',
      'letter-spacing:0.6px', 'border-radius:4px', 'border:1px solid #3a4a5e',
      'background:#1e2430', 'color:#aab',
      'cursor:' + (enabled ? 'pointer' : 'not-allowed'),
      'opacity:' + (enabled ? '1' : '0.4')
    ].join(';');
    if (enabled) {
      btn.addEventListener('mouseenter', () => { btn.style.background = '#28303e'; });
      btn.addEventListener('mouseleave', () => { btn.style.background = '#1e2430'; });
      btn.addEventListener('click', onClick);
    }
    return btn;
  }

  // Roster tile. DOM construction lives in RosterUnitTile; this method only
  // supplies the data (power at the entry's CURRENT count) and the three
  // callbacks. On Custom Battle every entry is full-strength by
  // construction, but reading aliveCount keeps the number correct after a
  // resize.
  _buildUnitTile(entry, roster, teamId) {
    const typeDef = UnitTypes[entry.typeId];
    if (!typeDef) return null;

    return buildRosterUnitTile({
      entry,
      power: previewPower(typeDef, entry.aliveCount),
      onStep: (delta) => this._stepUnitSize(entry, delta),
      onRemove: () => this._removeEntry(roster, entry),
      // Right-click opens the info panel with a preview built from this
      // entry. Without a panel, right-click falls through to the browser.
      onInspect: this.unitInfoPanel
        ? (anchor) => this._openPreview(
            entry.typeId,
            entry.aliveCount,
            entry.maxCount,
            teamId,
            anchor
          )
        : null
    });
  }

  _buildPalette() {
    const wrap = document.createElement('div');
    wrap.className = 'custom-palette-section';

    const paletteTitle = document.createElement('div');
    paletteTitle.className = 'custom-palette-title';
    paletteTitle.textContent = 'Add units';
    wrap.appendChild(paletteTitle);
    wrap.appendChild(this._buildArmyRaceRow());

    const palette = document.createElement('div');
    palette.className = 'custom-palette';
    for (const typeId of this._paletteTypeIds()) {
      palette.appendChild(this._buildPaletteCard(typeId));
    }
    wrap.appendChild(palette);

    return wrap;
  }

  _buildPaletteCard(typeId) {
    const typeDef = UnitTypes[typeId];
    // Resolve the skeleton flag ONCE so the icon, the power badge, and
    // the right-click preview all agree — the palette card is a static
    // preview of what "+Blue"/"+Red" would add RIGHT NOW, and the current
    // skeleton toggle is part of that.
    const size = baseSizeFor(typeDef);

    const card = document.createElement('div');
    card.className = 'custom-palette-card';

    const icon = document.createElement('div');
    icon.className = 'custom-palette-icon';
    icon.innerHTML = unitIconSvg(typeDef);
    card.appendChild(icon);

    const name = document.createElement('div');
    name.className = 'custom-palette-name';
    name.textContent = typeDef.displayName;
    card.appendChild(name);

    // Power + soldier count, placed in normal flow above the icon so they
    // do not cover the portrait. `size` is the count the +Blue / +Red
    // buttons would add (the type's base size), so the preview matches
    // what lands in the roster. This is the palette's ONE place the base
    // count is shown; roster tiles show their count in the stepper.
    const stats = insertPowerStatsAbove(icon, {
      power: previewPower(typeDef, size),
      soldiers: size
    });
    if (stats) stats.style.margin = '0';

    // Right-click opens the info panel with a preview of this type. Team
    // defaults to the player's team so the panel's colour stripe matches
    // the army this palette card would normally feed; a spectator-mode
    // setup (both teams AI) falls back to 'blue' — the panel shows a team
    // label either way, and the preview is about the unit, not the side.
    if (this.unitInfoPanel) {
      card.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this._openPreview(
          typeId,
          size,
          size,
          this.playerTeamId || 'blue',
          card
        );
      });
    }

    const btnRow = document.createElement('div');
    btnRow.className = 'custom-palette-buttons';

    const addBlue = document.createElement('button');
    addBlue.type = 'button';
    addBlue.className = 'custom-add-btn custom-add-blue';
    addBlue.textContent = '+ Blue';
    addBlue.addEventListener('click', () => this._addUnit('blue', typeId));
    btnRow.appendChild(addBlue);

    const addRed = document.createElement('button');
    addRed.type = 'button';
    addRed.className = 'custom-add-btn custom-add-red';
    addRed.textContent = '+ Red';
    addRed.addEventListener('click', () => this._addUnit('red', typeId));
    btnRow.appendChild(addRed);

    card.appendChild(btnRow);
    return card;
  }

  // --- mobile layout ---------------------------------------------------
  //
  // The desktop layout shows both teams at once and offers two buttons
  // per palette card (+Blue / +Red) because a mouse can hit either
  // precisely. On a phone that is a lot of screen spent on controls you
  // use once per session (role/mirror/fill, biome, ruin, race, Start/
  // Reset/Back) and a cramped double-button row per card. Instead there
  // are THREE tabs (_mobilePane: 'red' | 'blue' | 'settings'):
  //   - Red / Blue: ONLY the Added/Available split for that team — every
  //     pixel goes to cards. No header, no race/biome row, nothing but
  //     the roster and the palette, each scrolling in its own half.
  //   - Settings: everything else, once — both teams' headers (role,
  //     mirror, fill, AI tier), race/biome/ruin, and the Start/Reset/
  //     Back actions. One screen for controls you set up once, not one
  //     you need mid-build while looking for a unit.
  //   - A palette card is itself the tap target: tapping anywhere on it
  //     adds that unit to the active team, so there is no +Blue/+Red
  //     choice to make (see _buildMobilePaletteCard).
  _buildMobileLayout() {
    const root = document.createElement('div');
    root.className = 'custom-mobile-root';

    root.appendChild(this._buildMobileTabs());

    root.appendChild(this._mobilePane === 'settings'
      ? this._buildMobileSettingsPane()
      : this._buildMobileSplit(this._mobilePane));

    return root;
  }

  // Red / Blue / Settings tabs. Red and Blue show the team's own
  // aggregate so you can tell the rosters apart without switching to
  // look; Settings carries no aggregate of its own.
  _buildMobileTabs() {
    const row = document.createElement('div');
    row.className = 'custom-mobile-tabs';

    for (const teamId of ['red', 'blue']) {
      const roster = teamId === 'blue' ? this.blueRoster : this.redRoster;
      let power = 0;
      for (const e of roster) {
        const typeDef = UnitTypes[e.typeId];
        if (typeDef) power += previewPower(typeDef, e.aliveCount);
      }

      const tab = document.createElement('button');
      tab.type = 'button';
      const active = this._mobilePane === teamId;
      tab.className = `custom-mobile-tab custom-mobile-tab-${teamId}${active ? ' active' : ''}`;
      tab.textContent = `${teamId === 'blue' ? 'Blue' : 'Red'} ${roster.length}u·${Math.round(power)}p`;
      tab.addEventListener('click', () => {
        if (this._mobilePane === teamId) return;
        this._mobilePane = teamId;
        this._render();
      });
      row.appendChild(tab);
    }

    const settingsTab = document.createElement('button');
    settingsTab.type = 'button';
    const settingsActive = this._mobilePane === 'settings';
    settingsTab.className = `custom-mobile-tab custom-mobile-tab-settings${settingsActive ? ' active' : ''}`;
    settingsTab.textContent = '⚙ Setup';
    settingsTab.title = 'Role, Mirror, Fill Army, AI tier, race, biome, ruin, Start/Reset/Back.';
    settingsTab.addEventListener('click', () => {
      if (this._mobilePane === 'settings') return;
      this._mobilePane = 'settings';
      this._render();
    });
    row.appendChild(settingsTab);

    return row;
  }

  // Everything that ISN'T a per-card add target: both teams' headers,
  // race/biome/ruin, and the Start/Reset/Back action row. Scrolls as one
  // list — there is no card grid here to protect screen space for.
  _buildMobileSettingsPane() {
    const wrap = document.createElement('div');
    wrap.className = 'custom-mobile-settings';

    for (const [teamId, roster, label] of [
      ['red', this.redRoster, 'Red'],
      ['blue', this.blueRoster, 'Blue']
    ]) {
      const strip = document.createElement('div');
      strip.className = `custom-team-strip custom-team-${teamId}`;
      if (this.playerTeamId === teamId) strip.classList.add('player');
      strip.appendChild(this._buildTeamHeader(teamId, roster, label));
      wrap.appendChild(strip);
    }

    wrap.appendChild(this._buildArmyRaceRow());
    wrap.appendChild(this._buildBiomeRow());
    wrap.appendChild(this._buildRuinRow());

    if (this.playerTeamId === null) {
      wrap.appendChild(this._buildSpectatorHint());
    }

    wrap.appendChild(this._buildActionsRow());

    return wrap;
  }

  // The Added/Available split for ONE team, with nothing else on
  // screen — compact by design, see _buildMobileLayout's comment.
  _buildMobileSplit(teamId) {
    const roster = teamId === 'blue' ? this.blueRoster : this.redRoster;

    const split = document.createElement('div');
    split.className = 'custom-mobile-split';

    const addedPane = document.createElement('div');
    addedPane.className = 'custom-mobile-pane custom-mobile-added-pane';
    const addedTitle = document.createElement('div');
    addedTitle.className = 'custom-mobile-pane-title';
    addedTitle.textContent = 'Added';
    addedPane.appendChild(addedTitle);

    const addedUnits = document.createElement('div');
    addedUnits.className = 'custom-team-units custom-mobile-added-units';
    if (roster.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'custom-team-empty';
      empty.textContent = 'No units yet — tap one below to add it.';
      addedUnits.appendChild(empty);
    } else {
      for (const entry of roster) {
        const tile = this._buildUnitTile(entry, roster, teamId);
        if (tile) addedUnits.appendChild(tile);
      }
    }
    addedPane.appendChild(addedUnits);
    split.appendChild(addedPane);

    const availPane = document.createElement('div');
    availPane.className = 'custom-mobile-pane custom-mobile-available-pane';
    const availTitle = document.createElement('div');
    availTitle.className = 'custom-mobile-pane-title';
    availTitle.textContent = 'Available';
    availPane.appendChild(availTitle);

    const availCards = document.createElement('div');
    availCards.className = 'custom-palette custom-mobile-available-cards';
    for (const typeId of this._paletteTypeIds()) {
      availCards.appendChild(this._buildMobilePaletteCard(typeId, teamId));
    }
    availPane.appendChild(availCards);
    split.appendChild(availPane);

    return split;
  }

  // Mobile palette card: the whole card is the tap target (no +Blue/+Red
  // buttons, and — to keep the grid as dense as possible — no visible
  // "add to X" label either; which team a tap feeds is just whichever
  // tab is open, same as the Added list right above it). Otherwise
  // identical to _buildPaletteCard (icon, name, power/soldier preview,
  // right-click info); `title` carries the "tap to add" explanation as a
  // tooltip instead of a line of its own.
  _buildMobilePaletteCard(typeId, teamId) {
    const typeDef = UnitTypes[typeId];
    const size = baseSizeFor(typeDef);

    const card = document.createElement('div');
    card.className = 'custom-palette-card custom-mobile-palette-card';
    card.title = `Tap to add to ${teamId === 'blue' ? 'Blue' : 'Red'}.`;

    const icon = document.createElement('div');
    icon.className = 'custom-palette-icon';
    icon.innerHTML = unitIconSvg(typeDef);
    card.appendChild(icon);

    const name = document.createElement('div');
    name.className = 'custom-palette-name';
    name.textContent = typeDef.displayName;
    card.appendChild(name);

    const stats = insertPowerStatsAbove(icon, {
      power: previewPower(typeDef, size),
      soldiers: size
    });
    if (stats) stats.style.margin = '0';

    if (this.unitInfoPanel) {
      card.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this._openPreview(typeId, size, size, teamId, card);
      });
    }

    card.addEventListener('click', () => this._addUnit(teamId, typeId));

    return card;
  }

  _buildArmyRaceRow() {
    const row = document.createElement('label');
    row.className = 'custom-biome-row';

    const lbl = document.createElement('span');
    lbl.textContent = 'Race selection:';
    lbl.style.marginRight = '8px';
    row.appendChild(lbl);

    const sel = document.createElement('select');
    sel.style.cssText = [
      'font-family:inherit',
      'font-size:12px',
      'padding:3px 8px',
      'border-radius:4px',
      'border:1px solid #3a4a5e',
      'background:#1e2430',
      'color:#cde'
    ].join(';');
    for (const race of visibleArmyRaces()) {
      const opt = document.createElement('option');
      opt.value = race.id;
      opt.textContent = race.name;
      opt.title = race.description;
      sel.appendChild(opt);
    }
    sel.value = this.armyRace;
    sel.addEventListener('change', () => {
      this.armyRace = armyRaceId(sel.value);
      saveArmyRace(this.armyRace);
      this._render();
    });
    row.appendChild(sel);
    return row;
  }

  // Terrain biome picker. 'auto' leaves the generator to build a hybrid
  // mosaic; any other id forces that biome on the whole map. Purely UI:
  // the selected value is forwarded to onStart as the 5th argument, and
  // main.js is the one that pushes it through ActiveCustomBattle and
  // setupBattleTerrain.
  _buildBiomeRow() {
    const row = document.createElement('label');
    row.className = 'custom-biome-row';

    const lbl = document.createElement('span');
    lbl.textContent = 'Terrain biome:';
    lbl.style.marginRight = '8px';
    row.appendChild(lbl);

    const sel = document.createElement('select');
    sel.style.cssText = [
      'font-family:inherit',
      'font-size:12px',
      'padding:3px 8px',
      'border-radius:4px',
      'border:1px solid #3a4a5e',
      'background:#1e2430',
      'color:#cde'
    ].join(';');

    const auto = document.createElement('option');
    auto.value = 'random';
    auto.textContent = 'Random';
    sel.appendChild(auto);

    // Alphabetical for predictability — the option order should not
    // change between sessions or builds.
    const ids = Object.keys(Biomes).sort();
    for (const id of ids) {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = Biomes[id].displayName || id;
      sel.appendChild(opt);
    }

    sel.value = this.biome;
    sel.addEventListener('change', () => {
      this.biome = sel.value;
      // Re-render so the ruin-type row reflects the new biome
      // (City Ruins disables the picker). Scroll memory restores the
      // panel state, so nothing jumps.
      this._render();
    });
    row.appendChild(sel);
    return row;
  }

  // Ruin archetype picker. Rendered next to the biome picker. Only matters
  // when the chosen biome is 'ruins' (or another biome that contains ruins
  // patches in auto mode), but it is always visible so the player can set
  // it up before switching biome. 'Random' picks one from the seed at
  // generation time. Purely UI: forwarded to onStart as the 6th argument.
  _buildRuinRow() {
    const row = document.createElement('label');
    row.className = 'custom-biome-row';

    const lbl = document.createElement('span');
    lbl.textContent = 'Ruin type:';
    lbl.style.marginRight = '8px';
    row.appendChild(lbl);

    const sel = document.createElement('select');
    sel.style.cssText = [
      'font-family:inherit',
      'font-size:12px',
      'padding:3px 8px',
      'border-radius:4px',
      'border:1px solid #3a4a5e',
      'background:#1e2430',
      'color:#cde'
    ].join(';');

    // City Ruins biome forces a mix of every ruin type (that is what a
    // ruined city IS — temples, fortresses, tombs all in one place), so
    // the picker is disabled and shows a fixed 'mixed' entry. Every
    // other biome (and 'auto') honours the player's pick.
    const isCityRuins = this.biome === 'ruins';

    if (isCityRuins) {
      const mixed = document.createElement('option');
      mixed.value = 'mixed';
      mixed.textContent = 'Mixed (all types)';
      sel.appendChild(mixed);
      sel.value = 'mixed';
      sel.disabled = true;
      sel.style.opacity = '0.7';
      sel.style.cursor = 'not-allowed';
    } else {
      const auto = document.createElement('option');
      auto.value = 'random';
      auto.textContent = 'Random';
      sel.appendChild(auto);

      for (const t of RuinTypes) {
        const opt = document.createElement('option');
        opt.value = t.id;
        opt.textContent = t.displayName;
        sel.appendChild(opt);
      }

      sel.value = this.ruinType;
      sel.addEventListener('change', () => { this.ruinType = sel.value; });
    }
    row.appendChild(sel);

    const hint = document.createElement('span');
    hint.textContent = isCityRuins
      ? '  (City Ruins mixes all types)'
      : '  (used by City Ruins and every other biome)';
    hint.style.cssText = 'font-size:11px;color:#667;font-style:italic;';
    row.appendChild(hint);
    return row;
  }

  _buildSpectatorHint() {
    const hint = document.createElement('div');
    hint.className = 'custom-spectator-hint';
    hint.textContent = 'Spectator mode — both teams will be controlled by AI.';
    return hint;
  }

  _buildActionsRow() {
    const actions = document.createElement('div');
    actions.className = 'custom-actions';

    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'menu-card menu-confirm custom-start';
    startBtn.textContent = 'Start Battle';
    startBtn.disabled = this.blueRoster.length === 0 || this.redRoster.length === 0;
    startBtn.addEventListener('click', () => {
      if (startBtn.disabled) return;
      // Third arg: 'blue' | 'red' | null. null means both teams AI.
      // Fourth arg: per-team AI difficulty, passed as a shallow copy so
      // downstream code cannot mutate this screen's state.
      // City Ruins forces 'mixed' regardless of the (disabled) picker
      // value, so a stale `this.ruinType` from a previous biome cannot
      // sneak in.
      const finalRuinType = (this.biome === 'ruins') ? 'mixed' : this.ruinType;
      this.onStart(
        this.blueRoster.slice(),
        this.redRoster.slice(),
        this.playerTeamId,
        { ...this.aiTierByTeamId },
        this.biome,
        finalRuinType
      );
    });
    actions.appendChild(startBtn);

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'menu-card custom-reset';
    resetBtn.textContent = 'Reset to Blank';
    resetBtn.title = 'Clear both rosters. Also forgets the saved setup.';
    resetBtn.disabled = this.blueRoster.length === 0 && this.redRoster.length === 0;
    resetBtn.addEventListener('click', () => {
      if (resetBtn.disabled) return;
      this._handleReset();
    });
    actions.appendChild(resetBtn);

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'menu-card menu-back custom-back';
    backBtn.textContent = '← Back';
    backBtn.addEventListener('click', () => this.onBack());
    actions.appendChild(backBtn);

    return actions;
  }

  // --- card info panel -----------------------------------------------------

  // Shared right-click handler for palette cards and roster tiles. Builds
  // a full-strength preview of the unit the card describes and opens the
  // shared UnitInfoPanel on it. No-op if the panel was not supplied or the
  // type id does not resolve.
  _openPreview(typeId, aliveCount, maxCount, teamId, anchorEl) {
    if (!this.unitInfoPanel) return;
    const typeDef = UnitTypes[typeId];
    if (!typeDef) return;

    const preview = buildPreviewUnit({
      id: `preview-${typeId}`,
      typeDef,
      aliveCount,
      maxCount,
      teamId
    });
    this.unitInfoPanel.open(preview, anchorEl);
  }

  // --- state ---------------------------------------------------------------

  // Skeletons are an army race of their own (their own unit types), so the
  // palette of the Skeletons army is just their types.
  get skeletonMode() {
    return this.armyRace === 'skeleton';
  }

  _paletteTypeIds() {
    const ids = UnitFamilies.customBattlePaletteTypeIds(this.armyRace).slice();
    if (this.armyRace === 'free') {
      ids.push(...UnitFamilies.customBattlePaletteTypeIds('skeleton'));
    }
    return ids;
  }

  _addUnit(side, typeId) {
    const typeDef = UnitTypes[typeId];
    const size = baseSizeFor(typeDef);
    const entry = {
      id: `custom-${side}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      typeId,
      aliveCount: size,
      maxCount: size
    };
    if (side === 'blue') this.blueRoster.push(entry);
    else this.redRoster.push(entry);
    this._render();
  }

  // Custom Battle has no power budget; size is capped at x3 like the
  // campaign. +/- moves by one base size.
  _stepUnitSize(entry, delta) {
    if (stepSoldierCount(entry, delta)) this._render();
  }

  _removeEntry(roster, entry) {
    const i = roster.indexOf(entry);
    if (i >= 0) roster.splice(i, 1);
    this._render();
  }

  // Replaces the target team's roster with a fresh copy of the source
  // team's. Ids are regenerated per entry so the two rosters never share
  // a unit id — CustomBattleBuilder keys units by entry.id, and a shared
  // id would make two distinct units indistinguishable downstream (they
  // would resolve to the same Unit in any id-keyed map).
  //
  // The `custom-${toTeamId}-...` prefix keeps the regenerated ids
  // disjoint from the source's `custom-${fromTeamId}-...` ids even if
  // the loop runs inside a single millisecond, and the random suffix
  // guarantees uniqueness within the new roster. Sizes are copied with
  // the entry, so a mirrored x3 unit stays x3.
  //
  // No-op when the source is empty: the header's mirror button is
  // disabled in that case, but a direct call from somewhere else should
  // not silently wipe the target.
  _mirrorOpponent(fromTeamId, toTeamId) {
    const source = fromTeamId === 'blue' ? this.blueRoster : this.redRoster;
    if (source.length === 0) return;

    const mirrored = source.map(e => ({
      ...e,
      id: `custom-${toTeamId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    }));

    if (toTeamId === 'blue') this.blueRoster = mirrored;
    else this.redRoster = mirrored;

    this._render();
  }

  // Total preview power of a roster, at each entry's current count. Same
  // scale as the per-tile badges and the team header total.
  _rosterPower(roster) {
    let total = 0;
    for (const e of roster) {
      const typeDef = UnitTypes[e.typeId];
      if (typeDef) total += previewPower(typeDef, e.aliveCount);
    }
    return total;
  }

  // Resizes THIS team's EXISTING units (never adds or removes one — that
  // is what the palette and the remove button are for) so the team's
  // total power lands as close as possible to the other team's. No-op
  // when this roster is empty (the button is disabled in that case).
  //
  // Power does not scale perfectly linearly with soldier count (officer
  // counts step in blocks of their own), so a single ratio-scale could
  // overshoot a type's power-per-step and land worse than doing nothing.
  // Instead this is a greedy hill-climb: at each step, try moving every
  // entry one base-size increment up or down (whichever single change is
  // still legal — see RosterScaling.sizeStateOf), and apply whichever
  // single change brings the team total closest to the target. Repeat
  // until no change helps, or every entry has hit its floor/cap.
  _fillArmy(teamId) {
    const roster = teamId === 'blue' ? this.blueRoster : this.redRoster;
    const otherRoster = teamId === 'blue' ? this.redRoster : this.blueRoster;
    const target = this._rosterPower(otherRoster);
    let current = this._rosterPower(roster);
    const pool = this._paletteTypeIds();
    for (let guard = 0; guard < 100 && current < target; guard++) {
      const candidates = pool.map(typeId => {
        const def = UnitTypes[typeId];
        const size = baseSizeFor(def);
        return { typeId, size, power: previewPower(def, size) };
      }).filter(c => Math.abs(target - current - c.power) < Math.abs(target - current));
      if (!candidates.length) break;
      const c = candidates[Math.floor(Math.random() * candidates.length)];
      roster.push({ id: `custom-${teamId}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        typeId: c.typeId, aliveCount: c.size, maxCount: c.size });
      current += c.power;
    }

    // Generous but bounded: each entry can move at most MAX_UPGRADES
    // steps in one direction, so a handful of entries converges in well
    // under this many iterations. The cap only guards against an
    // unforeseen oscillation never making progress.
    for (let guard = 0; guard < 500; guard++) {
      let bestEntry = null;
      let bestNewCount = 0;
      let bestTotal = current;
      let bestDiff = Math.abs(target - current);

      for (const entry of roster) {
        const typeDef = UnitTypes[entry.typeId];
        if (!typeDef) continue;
        const { base, count, canDecrease, canIncrease } = sizeStateOf(entry);
        const curPower = previewPower(typeDef, count);

        const candidates = [];
        if (canDecrease) candidates.push(count - base);
        if (canIncrease) candidates.push(count + base);

        for (const newCount of candidates) {
          const newTotal = current - curPower + previewPower(typeDef, newCount);
          const diff = Math.abs(target - newTotal);
          if (diff < bestDiff - 1e-6) {
            bestDiff = diff;
            bestEntry = entry;
            bestNewCount = newCount;
            bestTotal = newTotal;
          }
        }
      }

      if (!bestEntry) break;
      bestEntry.aliveCount = bestNewCount;
      bestEntry.maxCount = bestNewCount;
      current = bestTotal;
    }

    this._render();
  }

  // Clears ONE team's roster (the other team and all settings stay).
  _resetTeam(teamId) {
    if (teamId === 'blue') this.blueRoster = [];
    else this.redRoster = [];
    this._render();
  }

  // Replaces ONE team's roster with random units from the open palette
  // (current race/skeleton filter). Target power is the other team's; when
  // that team is empty, a random 5-9 unit army is built instead.
  _randomArmy(teamId) {
    const otherRoster = teamId === 'blue' ? this.redRoster : this.blueRoster;
    const pool = this._paletteTypeIds();
    if (!pool.length) return;
    const roster = [];
    const mk = (typeId) => {
      const size = baseSizeFor(UnitTypes[typeId]);
      return { id: `custom-${teamId}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        typeId, aliveCount: size, maxCount: size };
    };
    if (otherRoster.length === 0) {
      const n = 5 + Math.floor(Math.random() * 5);
      for (let i = 0; i < n; i++) roster.push(mk(pool[Math.floor(Math.random() * pool.length)]));
      if (teamId === 'blue') this.blueRoster = roster; else this.redRoster = roster;
      this._render();
      return;
    }
    if (teamId === 'blue') this.blueRoster = roster; else this.redRoster = roster;
    this._fillArmy(teamId);
  }

  // Role model, in one place:
  //   - clicking a non-player team's button promotes it to player (the
  //     previous player, if any, silently becomes AI);
  //   - clicking the current player team's button demotes it to AI, which
  //     leaves BOTH teams AI because the other team was already AI.
  // There is no "both player" state to guard against — the model never
  // produces it.
  _toggleRole(teamId) {
    this.playerTeamId = (this.playerTeamId === teamId) ? null : teamId;
    this._render();
  }

  // Reset wipes the in-memory rosters but deliberately preserves the
  // player/AI role selection. Role is independent of roster contents:
  // a spectator (both-AI) setup that gets its rosters cleared must NOT
  // silently become player-vs-AI on the next open.
  //
  // The callback is handed the POST-reset state so the caller can
  // PERSIST it (overwriting the previous last-setup payload) instead of
  // merely clearing the slot. Clearing outright was the source of a
  // reopen-after-reset bug: reopening with no persisted setup landed on
  // show(null), whose else-branch hardcodes playerTeamId = 'blue' and
  // silently promoted a spectator setup back to player-vs-AI.
  // Writing back the empty-rosters-with-current-role payload keeps the
  // "reset is sticky" contract AND survives a close-and-reopen.
  //
  // The ACTIVE slot (the currently-running battle) is deliberately not
  // touched — by the time this screen is open there is no active battle,
  // and blowing it away from a UI button would be the wrong place to do it.
  //
  // aiTierByTeamId IS re-seeded from the current global preference:
  // tiers are a property of a fresh roster, not of the role pick.
  _handleReset() {
    this.blueRoster = [];
    this.redRoster = [];
    this.biome = 'random';
    this.ruinType = 'random';
    const defaultTier = AITierPreference.get();
    this.aiTierByTeamId = { blue: defaultTier, red: defaultTier };
    if (this.onReset) {
      this.onReset(
        this.blueRoster.slice(),
        this.redRoster.slice(),
        this.playerTeamId,
        { ...this.aiTierByTeamId },
        this.biome,
        this.ruinType
      );
    }
    this._render();
  }
}