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
import { UnitFamilies, ARMY_RACES, armyRaceId } from '../campaign/UnitFamilies.js';
import { raceSupportsUndead } from '../config/RaceConfig.js';
import { unitIconSvg } from './UnitIcon.js';
import { insertPowerStatsAbove } from './PowerBadge.js';
import { buildPreviewUnit, previewPower } from '../campaign/UnitPreview.js';
import { AITierConfig } from '../config/AITierConfig.js';
import { AITierPreference } from '../config/AITierPreference.js';
import { AITierPicker } from './AITierPicker.js';
import { Biomes } from '../config/BiomeConfig.js';
import { RuinTypes } from '../config/RuinConfig.js';
import { baseSizeFor, stepSoldierCount } from '../scenarios/RosterScaling.js';
import { buildRosterUnitTile } from './RosterUnitTile.js';
import { captureScroll, restoreScroll } from './ScrollMemory.js';

// Scrollable regions whose position survives a re-render.
const SCROLL_TARGETS = {
  panel: '.custom-battle-panel',
  red: '.custom-team-red .custom-team-units',
  blue: '.custom-team-blue .custom-team-units',
  palette: '.custom-palette'
};

const ARMY_RACE_KEY = 'shattered-arms-custom-army-race';

function loadArmyRace() {
  try { return armyRaceId(localStorage.getItem(ARMY_RACE_KEY)); } catch (e) { return 'free'; }
}

function saveArmyRace(id) {
  try { localStorage.setItem(ARMY_RACE_KEY, id); } catch (e) { /* private mode */ }
}

export class CustomBattleSetup {
  constructor(rootElement, { onStart, onBack, onReset, unitInfoPanel }) {
    this.root = rootElement;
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
    this.skeletonMode = false;
    // Which units the palette offers (see ARMY_RACES). Rosters keep what
    // they hold, so two armies of different races can be built in turn.
    this.armyRace = loadArmyRace();
    // 'blue' | 'red' | null. null = both teams AI (spectator).
    this.playerTeamId = 'blue';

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
    this.biome = 'auto';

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
  // The skeleton toggle always resets to false regardless of the initial
  // state — it's a mode switch for FUTURE additions, not a property of the
  // existing roster. Any unit already added carries its own isUndead flag
  // independently.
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
        && (initialState.biome === 'auto' || Biomes[initialState.biome]))
        ? initialState.biome
        : 'auto';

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
      this.biome = 'auto';
      this.ruinType = 'random';
    }
    this.skeletonMode = false;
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
    // (see _buildTeamStrip). No global picker is rendered here — a
    // top-level control next to the per-team ones would be confusing
    // about which value wins.

    // Red on top, blue on bottom — mirrors the battlefield, where red
    // starts at positive Z (away from the camera) and blue at negative Z
    // (nearest the camera's default orientation). The setup screen reads
    // the same way the fight will when it opens.
    panel.appendChild(this._buildTeamStrip('red', this.redRoster, 'Red'));
    panel.appendChild(this._buildBiomeRow());
    panel.appendChild(this._buildRuinRow());
    panel.appendChild(this._buildPalette());
    panel.appendChild(this._buildSkeletonRow());
    panel.appendChild(this._buildTeamStrip('blue', this.blueRoster, 'Blue'));

    if (this.playerTeamId === null) {
      panel.appendChild(this._buildSpectatorHint());
    }

    panel.appendChild(this._buildActionsRow());

    this.root.appendChild(panel);

    restoreScroll(this.root, SCROLL_TARGETS, savedScroll);
  }

  // One team: header (role button + label + mirror button + AI tier) above
  // a wrapping strip of unit tiles. The tile area scrolls vertically inside
  // the strip when the roster needs more rows than the strip is given.
  _buildTeamStrip(teamId, roster, label) {
    const strip = document.createElement('div');
    strip.className = `custom-team-strip custom-team-${teamId}`;
    const isPlayer = this.playerTeamId === teamId;
    if (isPlayer) strip.classList.add('player');

    const header = document.createElement('div');
    header.className = 'custom-team-header';

    const roleBtn = document.createElement('button');
    roleBtn.type = 'button';
    roleBtn.className = `custom-role-btn ${isPlayer ? 'player' : 'ai'}`;
    roleBtn.textContent = isPlayer ? '⚔ Player' : 'AI';
    roleBtn.title = isPlayer
      ? 'This team is the player. Click to switch it to AI.'
      : 'Click to make this team the player.';
    roleBtn.addEventListener('click', () => this._toggleRole(teamId));
    header.appendChild(roleBtn);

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
        totalPower += previewPower(typeDef, e.isUndead, e.aliveCount);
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

    // Per-team AI difficulty picker. Rendered only for AI-controlled
    // teams — the player team has no difficulty to speak of. Compact
    // variant so it sits inline in the header.
    //
    // Controlled-mode picker: it neither reads nor writes the shared
    // AITierPreference, so each team's selection is independent. The
    // onChange callback writes straight back into aiTierByTeamId — no
    // _render() call, so roster / scroll state is preserved on toggle.
    if (!isPlayer) {
      const picker = new AITierPicker({
        value: this.aiTierByTeamId[teamId] || AITierPreference.get(),
        compact: true,
        onChange: (tierId) => { this.aiTierByTeamId[teamId] = tierId; }
      });
      this._tierPickers.push(picker);
      header.appendChild(picker.el);
    }

    strip.appendChild(header);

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
      power: previewPower(typeDef, entry.isUndead, entry.aliveCount),
      onStep: (delta) => this._stepUnitSize(entry, delta),
      onRemove: () => this._removeEntry(roster, entry),
      // Right-click opens the info panel with a preview built from this
      // entry. Without a panel, right-click falls through to the browser.
      onInspect: this.unitInfoPanel
        ? (anchor) => this._openPreview(
            entry.typeId,
            entry.isUndead,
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
    for (const typeId of UnitFamilies.customBattlePaletteTypeIds(this.armyRace)) {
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
    const isUndead = this._undeadFor(typeDef);
    const size = baseSizeFor(typeDef);

    const card = document.createElement('div');
    card.className = 'custom-palette-card';

    const icon = document.createElement('div');
    icon.className = 'custom-palette-icon';
    icon.innerHTML = unitIconSvg(typeDef, isUndead);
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
      power: previewPower(typeDef, isUndead, size),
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
          isUndead,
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
    for (const race of ARMY_RACES) {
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
    auto.value = 'auto';
    auto.textContent = 'Auto (hybrid mosaic)';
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

  _buildSkeletonRow() {
    const row = document.createElement('label');
    row.className = 'custom-skeleton-row';

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = this.skeletonMode;
    cb.addEventListener('change', () => {
      this.skeletonMode = cb.checked;
      this._render();
    });
    row.appendChild(cb);

    const label = document.createElement('span');
    label.textContent = 'Skeleton units (undead — no rout, skeleton weapon mods)';
    row.appendChild(label);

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
  _openPreview(typeId, isUndead, aliveCount, maxCount, teamId, anchorEl) {
    if (!this.unitInfoPanel) return;
    const typeDef = UnitTypes[typeId];
    if (!typeDef) return;

    const preview = buildPreviewUnit({
      id: `preview-${typeId}`,
      typeDef,
      isUndead,
      aliveCount,
      maxCount,
      teamId
    });
    this.unitInfoPanel.open(preview, anchorEl);
  }

  // --- state ---------------------------------------------------------------

  // Applies the skeleton toggle to a specific unit type, honouring the
  // race's supportsUndead flag. A goblin added while skeleton mode is on
  // deploys as a living goblin — the palette card preview and the roster
  // entry both route through here, so the icon the player sees before
  // clicking and the unit that ends up in the roster can never disagree.
  //
  // Skeleton mode itself is left untouched: it stays on so the next
  // human-type click still produces an undead unit. Only the affected
  // entry ignores it.
  _undeadFor(typeDef) {
    return this.skeletonMode && raceSupportsUndead(typeDef);
  }

  _addUnit(side, typeId) {
    const typeDef = UnitTypes[typeId];
    const size = baseSizeFor(typeDef);
    const entry = {
      id: `custom-${side}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      typeId,
      isUndead: this._undeadFor(typeDef),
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
    this.skeletonMode = false;
    this.biome = 'auto';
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