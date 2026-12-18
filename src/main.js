// ===== main.js =====
import { BattleSimulation } from './sim/BattleSimulation.js';
import { SceneSetup } from './render/SceneSetup.js';
import { setAutoReloadCheck } from './render/ContextRecovery.js';
import { BattleRenderer } from './render/BattleRenderer.js';
import { GraphicsMode } from './render/GraphicsMode.js';
import { OrderPreviewView } from './render/OrderPreviewView.js';
import { SelectionBoxView } from './render/SelectionBoxView.js';
import { HudView } from './ui/HudView.js';
import { MainMenu } from './ui/MainMenu.js';
import { ModelViewer } from './ui/ModelViewer.js';
import { ModelViewerSession } from './ui/ModelViewerSession.js';
import { ScenarioMenu } from './ui/ScenarioMenu.js';
import { ArmyBarView } from './ui/armybar/ArmyBarView.js';
import { CommandBarView } from './ui/CommandBarView.js';
import { CameraController } from './input/CameraController.js';
import { SelectionController } from './input/SelectionController.js';
import { OrderDragController } from './input/OrderDragController.js';
import { PlayableScenarios } from './scenarios/PlayableScenarios.js';
import { CombatConfig } from './config/CombatConfig.js';
import { isRanged } from './config/UnitClasses.js';
import { BattleAI } from './ai/BattleAI.js';
import { AIDebugLog } from './ai/AIDebugLog.js';
import { CampaignState } from './campaign/CampaignState.js';
import { CampaignFlow } from './campaign/CampaignFlow.js';
import { buildCampaignScenario } from './campaign/CampaignBattleBuilder.js';
import { CampaignSession } from './campaign/CampaignSession.js';
import { SagaFlow } from './saga/SagaFlow.js';
import { SagaState } from './saga/SagaState.js';
import { buildSagaScenario } from './saga/SagaBattle.js';
import { SnapshotCodec } from './net/SnapshotCodec.js';
import { CampaignExitDialog } from './ui/CampaignExitDialog.js';
import { ProfileStore } from './profile/ProfileStore.js';
import { ProfileBadge } from './ui/ProfileBadge.js';
import { ProfilePickerView } from './ui/ProfilePickerView.js';
import { HighScoresView } from './ui/HighScoresView.js';
import { ActiveScenario } from './session/ActiveScenario.js';
import { ActiveCustomBattle } from './session/ActiveCustomBattle.js';
import { ActiveLocalMultiplayer } from './session/ActiveLocalMultiplayer.js';
import { BattleFlowController } from './session/BattleFlowController.js';
import { CustomBattleSetup } from './ui/CustomBattleSetup.js';
import { buildCustomScenario } from './scenarios/CustomBattleBuilder.js';
import { DeploymentPhase } from './deployment/DeploymentPhase.js';
import { fitPlacementsToTerrain } from './deployment/DeploymentTerrainFit.js';
import { separateAll } from './deployment/DeploymentSeparation.js';
import { DeploymentPlanner } from './deployment/DeploymentPlanner.js';
import { StandardDeployment } from './deployment/templates/StandardDeployment.js';
import { DeploymentZoneView } from './deployment/DeploymentZoneView.js';
import { DeploymentPanel } from './ui/DeploymentPanel.js';
import { DeploymentConfig } from './config/DeploymentConfig.js';
import { SettingsStore } from './ui/settings/SettingsStore.js';
import { CorpseRules } from './sim/CorpseRules.js';
import { SettingsPanel } from './ui/settings/SettingsPanel.js';
import { GraphicsBenchmarkScreen } from './ui/GraphicsBenchmarkScreen.js';
import { UiFontScale } from './ui/settings/UiFontScale.js';
import { ensureMedievalThemeStyles } from './ui/MedievalTheme.js';
import { PauseMenuPanel } from './ui/PauseMenuPanel.js';
import { BattleResultView } from './ui/BattleResultView.js';
import { UnitInfoPanel } from './ui/UnitInfoPanel.js';
import { CheatPanelController } from './cheats/CheatPanelController.js';
import { isCheatUser } from './cheats/CheatAccess.js';
import { CheatKeyAction } from './cheats/CheatKeyAction.js';
import { HelpPanel } from './ui/HelpPanel.js';
import { FpsCounter } from './ui/FpsCounter.js';
import { PowerBalanceView } from './ui/PowerBalanceView.js';
import { fastBattleBonus } from './campaign/FastBattleBonus.js';
import { createBonusIndicator, showCampaignBattleSummary } from './ui/CampaignBattleSummary.js';
import { MPLobby } from './net/MPLobby.js';
import { LocalMultiplayerSetup } from './ui/LocalMultiplayerSetup.js';
import { LocalMultiplayerController } from './session/LocalMultiplayerController.js';
import { MPDeploymentPhase } from './net/MPDeploymentPhase.js';
import { MPPauseController } from './net/MPPauseController.js';
import { HostController } from './net/HostController.js';
import { GuestController } from './net/GuestController.js';
import { VersionBadge } from './ui/VersionBadge.js';
import { FullscreenButton } from './ui/FullscreenButton.js';
import { TouchUi, TouchToolbar } from './ui/TouchUi.js';
import { TouchControls } from './input/TouchControls.js';
import { isTouchDevice } from './input/TouchDevice.js';
import { TickProfiler } from './sim/TickProfiler.js';
import { FrameDiagnostics } from './render/FrameDiagnostics.js';
import { createMenuBattleView } from './render/MenuBattleBoot.js';
import { MenuBattleToggle } from './ui/MenuBattleToggle.js';
import { TerrainSession } from './session/TerrainSession.js';
import { setupBattleTerrain } from './session/BattleTerrainSetup.js';
import { singleBiomeIdFor } from './sim/BiomeField.js';
import { TerrainHoverTip } from './ui/TerrainHoverTip.js';
import { LoadingScreen } from './ui/LoadingScreen.js';
import { MusicManager } from './audio/MusicManager.js';
import { SfxManager } from './audio/SfxManager.js';
import { KeyBindings, isTypingTarget } from './input/KeyBindings.js';
import { GameSpeedControl, GAME_SPEEDS } from './ui/GameSpeedControl.js';
import { UiSfxManager } from './audio/UiSfxManager.js';

// Boot flow: build the menu stack, then either resume whatever was running
// before the last reload, or show the top-level menu.
//
// Persistence contract (all sessionStorage, all survive a same-tab reload):
//   - CampaignState          tracks an in-progress campaign (any phase).
//   - ActiveScenario         tracks a standalone scenario being played.
//   - ActiveCustomBattle     tracks a custom-battle roster pair being played.
//   - ActiveLocalMultiplayer tracks a same-device MP battle being played.
// Only one is ever meaningful at a time — each launcher clears the slots
// it does not own. The main menu is not reachable mid-battle except via
// Menu, which clears every slot.
//
// Menu button:  opens the in-game pause menu. Its Exit-to-Main-Menu action
//               clears both keys and reloads — the previous direct behavior.
// Restart button: reloads without clearing. Boot resumes the same battle.
//
// Settings live in SettingsStore (localStorage), and are applied to the
// scene by a subscribe() wired in startScenario(). The SettingsPanel is a
// single shared instance, opened from both the main menu and the pause menu.
//
// Multiplayer (host-authoritative):
//   The host runs the sim normally and broadcasts a snapshot every tick.
//   The guest builds the same scenario locally, sets simulation.tickEnabled
//   = false, and applies snapshots into its mirror. Guest player orders are
//   forwarded to the host via GuestController.sendOrder(); the host applies
//   them to the guest's units and the next snapshot reflects the change.
//   Deployment is a hidden, timed, simultaneous placement phase (see
//   MPDeploymentPhase). No BattleAI is constructed — both teams are human.

function findIntentInfo(battleAI, unit) {
  if (!battleAI || !unit) return null;
  const candidates = battleAI.teams
    || battleAI._teams
    || battleAI.teamAIs
    || battleAI._teamAIs
    || null;
  if (!candidates) return null;

  const list = Array.isArray(candidates)
    ? candidates
    : (typeof candidates.values === 'function' ? Array.from(candidates.values()) : []);
  for (const team of list) {
    if (!team || team.teamId !== unit.teamId) continue;
    if (!team.intents) continue;
    return {
      intent: team.intents.get(unit.id),
      currentTick: team.tickCounter,
      teamId: team.teamId,
      posture: team.assessment ? team.assessment.posture : null,
      strengthRatio: team.assessment ? team.assessment.strengthRatio : null,
      moraleAdvantage: team.assessment ? team.assessment.moraleAdvantage : null,
      planTactic: team._currentPlan ? team._currentPlan.tactic : null,
      planPhase: team._currentPlan ? team._currentPlan.phase : null,
      objectiveUnitId: team._currentObjectiveUnit ? team._currentObjectiveUnit.id : null
    };
  }
  return null;
}

// Bottom-left version badge. Mounted once on document.body so it
// survives menu re-renders. Visible while either the top-level menu or
// the in-game pause menu is open. The pause menu is registered as a
// second watched element further down, once it has been constructed.
const versionBadge = new VersionBadge().mount(document.body);

// Bottom-right fullscreen toggle. Mounted once on document.body so it
// survives menu re-renders, exactly like the version badge above. The
// instance is not bound to a name because nothing downstream needs a
// reference to it — it self-manages its DOM and its fullscreenchange
// listener, and lives for the tab's lifetime.
new FullscreenButton();

const canvas = document.getElementById('renderCanvas');
const hudElement = document.getElementById('hud');
const hudToggle = document.getElementById('hudToggle');
const menuButton = document.getElementById('menuButton');
const contourToggle = document.getElementById('contourToggle');
let contourTerrainView = null;
let contoursVisible = false;
contourToggle.addEventListener('click', () => {
  contoursVisible = !contoursVisible;
  contourToggle.setAttribute('aria-pressed', String(contoursVisible));
  contourToggle.classList.toggle('active', contoursVisible);
  if (contourTerrainView) contourTerrainView.surface.setContoursVisible(contoursVisible);
});
const restartButton = document.getElementById('restartButton');
const helpButton = document.getElementById('helpButton');
const pauseIndicator = document.getElementById('pauseIndicator');
const menuElement = document.getElementById('mainMenu');
const armyBarElement = document.getElementById('armyBar');
const commandBarElement = document.getElementById('commandBar');

let isPaused = false;

// Game speed (one of GAME_SPEEDS). Set by the top-bar buttons or the speed
// keys. Ignored in networked play, where both sims must stay in step. Reset
// by every battle start.
let gameSpeed = 1;
const speedControl = new GameSpeedControl(document.getElementById('topBar'), {
  onSpeed: (s) => {
    setGameSpeed(s);
    if (isPaused) togglePause();
  },
  onTogglePause: () => togglePause()
});
function setGameSpeed(s) {
  gameSpeed = s;
}
const MAX_TICK_MS_PER_FRAME = 50;
function stepGameSpeed(direction) {
  const i = GAME_SPEEDS.indexOf(gameSpeed) + direction;
  if (i >= 0 && i < GAME_SPEEDS.length) setGameSpeed(GAME_SPEEDS[i]);
}

// True while this module is still evaluating, i.e. while any battle started
// is a resume after a reload. Cleared in a microtask, which runs right after
// the synchronous boot code and before any user click.
let bootInProgress = true;
Promise.resolve().then(() => { bootInProgress = false; });
let _pausedBeforePauseMenu = false;

// True only for the first startScenario call after a Restart-button
// reload, then consumed. This is how startScenario distinguishes a fresh
// battle launch from a same-battle resume: the Restart button writes a
// sessionStorage flag before reloading, and this is read and cleared once
// on boot. Any subsequent battle in the same session sees false, so a
// second battle launched from the menu after a restart is treated as
// fresh again.
//
// sessionStorage, not a URL param or a global, so the flag is scoped to
// this tab and cannot leak between tabs.
let bootIsRestart = (() => {
  try {
    const flag = sessionStorage.getItem('sa.restartIntent');
    if (flag) {
      sessionStorage.removeItem('sa.restartIntent');
      return true;
    }
  } catch (e) { /* sessionStorage may throw in private mode; degrade to fresh */ }
  return false;
})();

// Active MP pause controller for the current battle, or null in SP. Set
// by startScenario; read by the Space key handler and the render loop.
let currentMPPause = null;

// True while a turn-based same-device battle is running. Space pauses the
// sim in every other mode, but in turn-based local MP the sim is frozen
// and unfrozen by the turn state machine — a manual pause would fight it,
// and the "PAUSED" indicator would lie about why the sim is stopped.
let localTurnBasedActive = false;

// Cleanup hook for the current battle's local-MP controller, or null.
// battleFlow.onResolved reads this to dispose the controller and clear
// the flag; startScenario assigns it for local turn-based battles only.
let currentLocalController = null;

// True from startScenario until the battle resolves or the page exits
// to the main menu. The ESC handler reads this so pressing Escape on the
// main menu does not pop an empty pause overlay with no sim to pause.
let battleActive = false;

// Loop-section timings for the render diag. Populated every frame by
// _recordLoopTimings while the diag is on, drained once per log line.
// Null otherwise — loop() pays one null check per section, nothing else.
let _diagLoopTimings = null;

// The campaign battle currently running, or null outside one. Set by
// launchCampaignBattle when it starts a battle, cleared by its
// onBattleEnded callback (and by returnToMainMenu on exit-save).
// returnToMainMenu reads this to decide whether to save the campaign
// slot (with a mid-battle snapshot for easy) instead of clearing it.
// Shape: { state, simulation } — simulation is filled in once the sim
// is constructed inside startScenario.
let activeCampaignBattle = null;
// The experimental Saga's battle (src/saga), or null. Same idea as above.
let activeSagaBattle = null;

function _recordLoopTimings(preMs, tickMs, postMs) {
  const arr = _diagLoopTimings;
  if (!arr) return;
  const MAX = 120;
  arr.pre.push(preMs);
  arr.tick.push(tickMs);
  arr.post.push(postMs);
  if (arr.pre.length > MAX) arr.pre.shift();
  if (arr.tick.length > MAX) arr.tick.shift();
  if (arr.post.length > MAX) arr.post.shift();
}

// --- Shared exit path -----------------------------------------------------

// Shared "wipe the battle and reload" primitive. Does NOT touch
// CampaignState — campaign save vs. abandon is an explicit choice
// routed through saveCampaignAndExit / abandonCampaignAndExit below.
// Scenario / custom / MP paths call this directly, and a saved campaign
// slot therefore survives those modes untouched (which is the desired
// behavior — playing a scenario should not cost you your campaign).
function returnToMainMenu() {
  document.querySelectorAll('.campaign-fast-bonus').forEach(el => el.remove());
  ActiveScenario.clear();
  ActiveCustomBattle.clear();
  ActiveLocalMultiplayer.clear();
  activeCampaignBattle = null;
  battleActive = false;
  window.location.reload();
}

// Exit paths offered to the player when leaving a campaign battle.
// Both end in a reload; the only difference is what happens to the
// campaign slot.

// Save & Exit: persist the campaign (with a mid-battle snapshot on
// easy — see CampaignFlow.saveOnExit). Flag the reload as a deliberate
// menu return so boot does not auto-launch the battle again.
function saveCampaignAndExit() {
  if (activeCampaignBattle) {
    campaignFlow.saveOnExit(
      activeCampaignBattle.state,
      activeCampaignBattle.simulation
    );
    activeCampaignBattle = null;
  }
  CampaignSession.setPaused();
  returnToMainMenu();
}

// Abandon Run: submit the current score (same as a normal campaign end)
// and wipe the campaign slot entirely.
function abandonCampaignAndExit() {
  if (activeCampaignBattle) {
    campaignFlow.abandonCampaign(activeCampaignBattle.state);
    activeCampaignBattle = null;
  }
  CampaignState.clear();
  CampaignSession.clearPaused();
  returnToMainMenu();
}

// Entry point for the pause menu's "Exit to Main Menu" button.
//   - Outside a campaign battle: straight to the menu (original
//     behavior for scenarios / custom battles / MP).
//   - Inside a campaign battle: two-option dialog. Abandon Run submits
//     the score and wipes the slot; Save & Exit preserves the campaign
//     so the next Campaign click offers Continue.
function promptCampaignExit() {
  if (activeSagaBattle) {
    campaignExitDialog.show({
      title: 'Leave the saga battle?',
      subtitle: 'The saga is saved. This battle starts over when you continue.',
      onSaveExit: () => {
        const st = activeSagaBattle.state;
        st.pausedInBattle = true;
        SagaState.save(st);
        activeSagaBattle = null;
        returnToMainMenu();
      },
      onAbandon: () => {
        SagaState.clear();
        activeSagaBattle = null;
        returnToMainMenu();
      }
    });
    return;
  }
  if (!activeCampaignBattle) {
    returnToMainMenu();
    return;
  }
  campaignExitDialog.show({
    title: 'Leave campaign?',
    subtitle: 'Save your progress to continue later, or end this run for good.',
    onSaveExit: () => saveCampaignAndExit(),
    onAbandon: () => abandonCampaignAndExit()
  });
}

// --- Menu wiring ----------------------------------------------------------

// A game, not a website: no browser context menu. Text inputs and the
// debug windows keep it so their text can still be copied by hand.
document.addEventListener('contextmenu', (e) => {
  const t = e.target;
  if (t && t.closest && t.closest('input, textarea, #hud, .cheat-root')) return;
  e.preventDefault();
});

UiFontScale.init();
TouchUi.init();

// Background music. Registers the first-gesture unlocker and starts
// loading music/manifest.json in the background. No track plays until
// the player's first click anywhere on the page (browser autoplay
// policy) — after that, category switches are instant.
MusicManager.init();
SfxManager.init();
UiSfxManager.init();

// Fantasy-themed cursor set + the themed tooltip stylesheet. Cursors
// apply page-wide, so this must run at boot regardless of whether a
// battle has started (menus use the same cursor theme).
ensureMedievalThemeStyles();

const graphicsBenchmarkScreen = new GraphicsBenchmarkScreen();
const settingsPanel = new SettingsPanel({
  onRunGraphicsBenchmark: () => graphicsBenchmarkScreen.show({ onDone: () => {} })
});

const battleResultView = new BattleResultView();

const unitInfoPanel = new UnitInfoPanel();

// Debug cheat panel, opened from the debug HUD for the "wv" profile only.
const cheatController = new CheatPanelController();

const helpPanel = new HelpPanel();

const fpsCounter = new FpsCounter();

const profilePicker = new ProfilePickerView();
const profileBadge = new ProfileBadge({
  onClick: () => openProfilePicker({ required: false })
}).mount(document.body);

function refreshProfileBadge() {
  profileBadge.setProfile(ProfileStore.getActive());
}
refreshProfileBadge();

function openProfilePicker({ required = false, onReady = null } = {}) {
  const refresh = () => {
    profilePicker.show({
      profiles: ProfileStore.list(),
      activeId: ProfileStore.getActiveId(),
      required,
      onSelect: (id) => {
        ProfileStore.select(id);
        profilePicker.close();
        refreshProfileBadge();
        if (onReady) onReady();
      },
      onCreate: (name) => {
        const p = ProfileStore.create(name, { activate: true });
        if (!p) return null;
        profilePicker.close();
        refreshProfileBadge();
        if (onReady) onReady();
        return p;
      },
      onDelete: (id) => {
        CampaignState.clearForProfile(id);
        ProfileStore.remove(id);
        refreshProfileBadge();
        refresh();
      },
      onLogout: () => {
        ProfileStore.clearActive();
        refreshProfileBadge();
        refresh();
      },
      onCancel: () => {
        profilePicker.close();
      }
    });
  };
  refresh();
}

const highScoresView = new HighScoresView(menuElement);

// Cinematic battle background on the main menu. Gated by the
// SettingsStore.menuBattleView key (default on). The view attaches to
// #mainMenu (like the campaign camp) and shows itself only while a
// .main-menu-panel is a child of that element — so submenus get a clean
// background without extra plumbing.
const mainMenuBattle = createMenuBattleView();
mainMenuBattle.attachTo(menuElement);

const menuBattleToggle = new MenuBattleToggle({
  // Delegate to MainMenuBattleView.onUserToggle: it records that the
  // user has made an explicit choice (permanently disabling the FPS
  // auto-disable for the rest of the session), then routes through
  // refresh() to show() (animated) or showStill() (still image
  // fallback). Any user toggle — on or off — counts as an explicit
  // choice.
  onChange: (enabled) => mainMenuBattle.onUserToggle(enabled)
});
// Show the toggle only while the main menu is on screen. The
// MutationObserver in MainMenuBattleView already decides that for the
// background; mirror it for the toggle so the two stay in sync.
(function watchToggleVisibility() {
  const sync = () => {
    if (menuElement.querySelector('.main-menu-panel')) menuBattleToggle.show();
    else menuBattleToggle.hide();
  };
  new MutationObserver(sync).observe(menuElement, {
    attributes: true,
    attributeFilter: ['class'],
    childList: true,
    subtree: false
  });
  sync();
})();

// Apply the persisted setting on boot.
if (SettingsStore.get().menuBattleView === false) mainMenuBattle.hide();

// The sim reads "Permanent corpses" from CorpseRules (it never touches settings).
CorpseRules.permanent = !!SettingsStore.get().permanentCorpses;
SettingsStore.subscribe(() => {
  CorpseRules.permanent = !!SettingsStore.get().permanentCorpses;
});

const modelViewer = new ModelViewer();

const menu = new MainMenu(menuElement, {
  onScenarios: () => scenarioMenu.show(),
  onCampaign: () => campaignFlow.startNewCampaign(),
  onSaga: () => sagaFlow.enter(),
  onCustomBattle: () => customBattleSetup.show(ActiveCustomBattle.getLastSetup()),
  onSettings: () => settingsPanel.open('main'),
  onHighScores: () => {
    highScoresView.show({ onBack: () => menu.show() });
  },
  onModelView: () => modelViewer.open(),
  onMultiplayer: () => {
    _pausedBeforePauseMenu = isPaused;
    isPaused = true;
    pauseIndicator.classList.toggle('hidden', !isPaused);
    mpLobby.open();
  }
});

const scenarioMenu = new ScenarioMenu(menuElement, {
  scenarios: PlayableScenarios,
  onSelect: (scenario) => {
    ActiveCustomBattle.clear();
    // Record the customization when this was a ScenarioMenu resolved
    // copy. Two consequences:
    //   - boot uses "overrides present" to route a Ctrl+R back to this
    //     menu instead of auto-resuming the battle (see boot block),
    //   - the Restart button still resumes the exact customized battle
    //     (its flag bypasses the Ctrl+R reroute).
    // A plain scenario launch (tick off) stores only the id, so
    // auto-resume behavior for it is unchanged.
    if (scenario.customized) {
      ActiveScenario.setCustomized(scenario.id, {
        playerTeamId: scenario.playerTeamId,
        aiTeamIds: scenario.aiTeamIds,
        aiTierByTeamId: scenario.aiTierByTeamId
      });
    } else {
      ActiveScenario.set(scenario.id);
    }
    menuElement.classList.add('hidden');
    startScenario(scenario);
  },
  onBack: () => menu.show()
});

// Shared Save & Exit / Abandon Run dialog. Used by both the battle-exit
// path (pause menu -> promptCampaignExit) and every campaign picker
// exit (CampaignFlow._promptPickerExit). One instance because the two
// uses are never on screen simultaneously.
const campaignExitDialog = new CampaignExitDialog();

const campaignFlow = new CampaignFlow({
  menuElement,
  mainMenu: menu,
  onStartBattle: (state) => launchCampaignBattle(state),
  unitInfoPanel,
  onProfileChange: () => refreshProfileBadge(),
  // Clearing the "player paused at menu" flag when a battle actually
  // starts means a reload mid-battle correctly auto-resumes, while a
  // reload after Save & Exit still shows the menu. See saveCampaignAndExit.
  onEnterBattle: () => {
    CampaignSession.clearPaused();
  },
  exitDialog: campaignExitDialog
});

// The experimental Saga (src/saga). Its battles run through startScenario
// like the campaign's; a second battle in one page load reloads first.
const sagaFlow = new SagaFlow({
  mainMenu: menu,
  menuElement,
  onStartBattle: (state) => {
    if (battleBuilt) window.location.reload();
    else launchSagaBattle(state);
  }
});

window.sagaFlow = sagaFlow; // console / test access

// A finished campaign battle stays built behind the reward / game-over
// screens. Going from there to the main menu must reload, or the next battle
// is built on top of it (two command bars, two simulations).
let battleBuilt = false;
// Only the main menu itself: a reload on a sub screen (army picking) loses it.
setAutoReloadCheck(() => !battleBuilt && !menu.root.classList.contains('hidden') &&
  !!menu.root.querySelector(':scope > .main-menu-panel'));
const showMainMenu = menu.show.bind(menu);
menu.show = () => {
  if (battleBuilt) { returnToMainMenu(); return; }
  // First time ever landing on the main menu (no saved battle to resume,
  // nothing else took over boot): run the quick device test once, then
  // show the real menu. See GraphicsBenchmarkScreen and
  // SettingsStore.hasRunGraphicsBenchmark.
  if (SettingsStore.get().hasRunGraphicsBenchmark !== true) {
    graphicsBenchmarkScreen.show({ onDone: () => showMainMenu() });
    return;
  }
  showMainMenu();
};

const customBattleSetup = new CustomBattleSetup(menuElement, {
  onStart: (blueRoster, redRoster, playerTeamId, aiTierByTeamId, biome, ruinType) => {
    ActiveScenario.clear();
    ActiveLocalMultiplayer.clear();
    // aiTierByTeamId is accepted by the persistence layer as a 4th arg;
    // an older ActiveCustomBattle that ignores it degrades gracefully —
    // the tier map still reaches buildCustomScenario below, so the
    // current battle is unaffected and only cross-reload persistence is
    // lost until the store is extended.
    //
    // biome is the terrain override picked in the setup screen: 'auto'
    // (hybrid mosaic) or a specific biome id. Persisted so a Restart
    // resumes the same terrain; forwarded to buildCustomScenario so the
    // current battle gets it as scenario.terrainBiome.
    //
    // ruinType is the ruin archetype override ('random' or a type id).
    // Only matters when the biome is 'ruins', but is persisted regardless
    // so switching biome back and forth keeps the last choice.
    ActiveCustomBattle.set(blueRoster, redRoster, playerTeamId, aiTierByTeamId, biome, ruinType);
    ActiveCustomBattle.setLastSetup(blueRoster, redRoster, playerTeamId, aiTierByTeamId, biome, ruinType);
    const scenario = buildCustomScenario(
      blueRoster, redRoster, playerTeamId, aiTierByTeamId, biome, ruinType
    );
    menuElement.classList.add('hidden');
    startScenario(scenario);
  },
  // Reset persists an empty-roster payload (with the current player /
  // AI role) rather than clearing the slot outright. Clearing made
  // reopening Custom Battle hit show(null), whose else-branch hardcodes
  // playerTeamId = 'blue' — silently turning a spectator (both-AI)
  // setup into player-vs-AI on the next visit. Writing the empty-but-
  // role-preserving payload keeps both halves of the button's contract:
  // rosters go away, role survives.
  onReset: (blueRoster, redRoster, playerTeamId, aiTierByTeamId, biome, ruinType) => {
    ActiveCustomBattle.setLastSetup(
      blueRoster, redRoster, playerTeamId, aiTierByTeamId, biome, ruinType
    );
  },
  onBack: () => menu.show(),
  unitInfoPanel
});

// MP lobby. Owns the entire pre-battle negotiation: room code, host/join,
// mode + settings + rosters, Ready handshake. When it fires onMatchStart,
// the session and scenario are fully negotiated and main.js just builds
// the battle scene.
const mpLobby = new MPLobby({
  onClose: () => {
    isPaused = _pausedBeforePauseMenu;
    pauseIndicator.classList.toggle('hidden', !isPaused);
    // Redraw the main menu: after a visit to Same Device, #mainMenu still
    // holds that setup panel underneath the lobby.
    menu.show();
  },
  onMatchStart: (info) => startMultiplayerBattle(info),
  onSameDevice: () => localMultiplayerSetup.show()
});
mpLobby.setCustomBuilder(buildCustomScenario);

// Same-device (local) multiplayer. The setup panel uses the same #mainMenu
// root as the other menus. The custom-forces sub-flow is a SEPARATE
// CustomBattleSetup instance whose onStart routes back into
// localMultiplayerSetup instead of launching a battle.
//
// Declaration order: both are `let` / `const` in the same scope and
// cross-reference each other inside callbacks. Callbacks fire after the
// module has finished evaluating, so both bindings are initialized by
// the time any of them runs.
let localMultiplayerSetup = null;

const customBattleSetupForLocalMP = new CustomBattleSetup(menuElement, {
  onStart: (blueRoster, redRoster, playerTeamId, aiTierByTeamId, biome, ruinType) => {
    localMultiplayerSetup.setCustomRosters(
      blueRoster, redRoster, playerTeamId, biome, ruinType
    );
  },
  // Same reasoning as the SP Custom Battle setup's onReset above:
  // persist the post-reset payload so the role survives a reopen.
  onReset: (blueRoster, redRoster, playerTeamId, aiTierByTeamId, biome, ruinType) => {
    ActiveCustomBattle.setLastSetup(
      blueRoster, redRoster, playerTeamId, aiTierByTeamId, biome, ruinType
    );
  },
  onBack: () => localMultiplayerSetup.show(),
  unitInfoPanel,
  humanVsHuman: true
});

localMultiplayerSetup = new LocalMultiplayerSetup(menuElement, {
  onStart: (config) => startLocalMultiplayerBattle(config),
  onBack: () => mpLobby.open(),
  onOpenCustomBattle: () => customBattleSetupForLocalMP.show(ActiveCustomBattle.getLastSetup())
});

const pauseMenu = new PauseMenuPanel({
  // In a campaign battle, this opens a two-option dialog (Save & Exit
  // vs. Abandon Run). Outside a campaign battle it is the original
  // straight-to-menu behavior.
  onExitToMainMenu: () => promptCampaignExit(),
  onClose: () => {
    isPaused = _pausedBeforePauseMenu;
    pauseIndicator.classList.toggle('hidden', !isPaused);
  },
  settingsPanel
});

// Register the pause menu as a second element the version badge follows.
// Effect: the version label also appears during a battle while the
// in-game menu is open, and hides again when the menu is dismissed.
versionBadge.watch(pauseMenu.el);

menuButton.addEventListener('click', () => {
  _pausedBeforePauseMenu = isPaused;
  isPaused = true;
  pauseIndicator.classList.toggle('hidden', !isPaused);
  pauseMenu.open();
});

// Instant coin-toss toggle. Mounted into the top bar next to the Menu
// button but kept HIDDEN by default: it is only relevant to a turn-based
// same-device battle, and showing it in single-player or networked MP
// would just be clutter that does not do anything. startScenario reveals
// it for turn-based local MP and hides it again when the battle resolves.
//
// Writes through SettingsStore so the value survives a reload and so a
// future Settings-panel entry for it, if one is ever added, stays in
// sync automatically.
let instantCoinToggleEl = null;

(function mountInstantCoinToggle() {
  const topBar = document.getElementById('topBar');
  const menuBtn = document.getElementById('menuButton');
  if (!topBar || !menuBtn || !menuBtn.parentNode) return;

  const label = document.createElement('label');
  label.title = 'Skip the coin-toss animation — the result resolves instantly.';
  label.style.cssText = [
    'display:none', 'align-items:center', 'gap:5px',
    'padding:4px 8px', 'margin-left:6px',
    'background:rgba(20,30,45,0.6)',
    'border:1px solid #3a4a5e', 'border-radius:4px',
    'color:#cdd6e2', 'font-family:monospace', 'font-size:11px',
    'letter-spacing:0.6px', 'cursor:pointer', 'user-select:none',
    'pointer-events:auto'
  ].join(';');

  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = !!SettingsStore.get().instantCoinToss;
  cb.style.cssText = 'cursor:pointer;margin:0;';
  cb.addEventListener('change', () => {
    SettingsStore.set('instantCoinToss', cb.checked);
  });
  label.appendChild(cb);

  const txt = document.createElement('span');
  txt.textContent = 'Fast coin';
  label.appendChild(txt);

  // Keep in sync if the value is ever flipped outside this checkbox.
  SettingsStore.subscribe(() => {
    cb.checked = !!SettingsStore.get().instantCoinToss;
  });

  menuBtn.parentNode.insertBefore(label, menuBtn.nextSibling);
  instantCoinToggleEl = label;
})();

// Turn-coin indicator. A small P1 / P2 coin face below the Restart
// button showing whose turn it is right now. Set visible and re-tinted
// every frame by the render loop from the local controller's state —
// which means it always agrees with the army bar (they read the same
// activeTeamId), and it naturally hides during interval and coin-toss
// phases where there is no active team.
//
// Position is derived from the Restart button's rect on every visible
// frame, so a top-bar layout change (a wrapped button, a browser
// sidebar) does not leave the coin stranded.
let turnCoinIndicatorEl = null;

(function mountTurnCoinIndicator() {
  const el = document.createElement('div');
  el.title = 'Whose turn it is';
  el.style.cssText = [
    'position:fixed',
    'left:0', 'top:0',
    'z-index:20',
    'width:40px', 'height:40px', 'border-radius:50%',
    'display:none', 'align-items:center', 'justify-content:center',
    'border:2px solid #d0b878',
    'box-shadow:0 4px 12px rgba(0,0,0,0.55), inset 0 0 10px rgba(0,0,0,0.4)',
    'color:#f0e8d0', 'font-weight:700',
    'font-family:system-ui,-apple-system,Segoe UI,sans-serif',
    'font-size:13px', 'letter-spacing:2px',
    'text-shadow:0 1px 2px rgba(0,0,0,0.7)',
    'pointer-events:none', 'user-select:none'
  ].join(';');
  document.body.appendChild(el);
  turnCoinIndicatorEl = el;
})();

restartButton.addEventListener('click', () => {
  // Mark this reload as an intentional Restart so startScenario knows not
  // to reset per-battle toggles the player already set. Consumed (and
  // cleared) on the next boot; see bootIsRestart above.
  try { sessionStorage.setItem('sa.restartIntent', '1'); } catch (e) { /* ignore */ }
  window.location.reload();
});

// "?" help button in the top bar. Opens the standalone HelpPanel — the
// control hints used to be appended to the debug HUD text block, which
// meant they were only reachable while a debug target was active. The
// panel owns its own DOM and is closed by its own button, a backdrop
// click, or Escape (see the capture-phase Escape handler below).
if (helpButton) helpButton.addEventListener('click', () => helpPanel.open());

hudToggle.style.display = 'none';

hudToggle.addEventListener('click', () => {
  hudElement.classList.toggle('hidden');
});

function togglePause() {
  // Turn-based local MP owns the pause state via its turn machine; a
  // manual toggle would fight it and the PAUSED indicator would misreport
  // why the sim stopped.
  if (localTurnBasedActive) return;
  if (currentMPPause) {
    currentMPPause.requestToggle();
    // Indicator visibility is reconciled by the render loop each frame
    // against currentMPPause.isPaused() — no direct toggle here.
  } else {
    isPaused = !isPaused;
    pauseIndicator.classList.toggle('hidden', !isPaused);
  }
}

window.addEventListener('keydown', (e) => {
  if (isTypingTarget(e.target)) return;
  if (KeyBindings.matches(e, 'pause')) {
    e.preventDefault();
    togglePause();
    return;
  }

  // Game speed. Not in networked play.
  if (!battleActive || e.ctrlKey || e.altKey || e.metaKey) return;
  if (currentMPPause) return;
  if (KeyBindings.matches(e, 'speedUp')) stepGameSpeed(1);
  else if (KeyBindings.matches(e, 'speedDown')) stepGameSpeed(-1);
  else if (KeyBindings.matches(e, 'speedNormal')) setGameSpeed(1);
});

// Escape opens the in-game menu; a second Escape closes it. Registered in
// the capture phase on document so this runs BEFORE any bubble-phase
// Escape handler a panel installs for itself (UnitInfoPanel does, so
// closing it does not also pop the pause menu).
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Escape') return;
  if (e.repeat) return;

  // Unit info panel owns Escape while it is open; skip so its own close
  // handler (registered on document during open()) does its job.
  // Cheat panel owns Escape while open.
  if (cheatController.isOpen()) { cheatController.close(); return; }

  if (unitInfoPanel.isOpen()) return;

  if (profilePicker.cancel() || campaignFlow.profilePicker.cancel()) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }

  if (campaignExitDialog.isOpen()) {
    campaignExitDialog.root.querySelector('.campaign-exit-cancel')?.click();
    e.preventDefault();
    return;
  }
  // These panels have their own Escape handlers; leave the picker underneath alone.
  if (campaignFlow.championPanel.isOpen() || campaignFlow.armyManager.view.isOpen()) return;

  // Settings panel has no Escape handler of its own — close it here.
  if (settingsPanel.isOpen) { settingsPanel.close(); return; }

  // Help panel has no Escape handler of its own — close it here. Runs
  // BEFORE the battleActive gate below so Escape also closes the help
  // panel on the main menu, where battleActive is false.
  if (helpPanel.isOpen) { helpPanel.close(); return; }

  if (!battleActive) {
    if (modelViewer._root) { modelViewer.close(); return; }
    if (!mpLobby._root.classList.contains('hidden')) { mpLobby.close(); return; }
    if (scenarioMenu.closeOptions()) return;
    if (!menuElement.classList.contains('hidden')) {
      const back = menuElement.querySelector(
        '.scenario-menu-panel .menu-back, .custom-battle-panel .custom-back, .navigation-back'
      );
      if (back && back.getClientRects().length && !back.disabled) {
        e.preventDefault();
        back.click();
      }
    }
    return;
  }

  // Pause menu already open: Escape closes it. Its onClose restores the
  // pause state that was captured when it opened.
  if (pauseMenu.isOpen) { pauseMenu.close(); return; }

  _pausedBeforePauseMenu = isPaused;
  isPaused = true;
  pauseIndicator.classList.toggle('hidden', !isPaused);
  pauseMenu.open();
}, true);

// --- Scenario launcher ----------------------------------------------------

function launchCampaignBattle(state) {
  ActiveScenario.clear();
  // Hand the mid-battle snapshot (easy difficulty only) through the
  // scenario object so startScenario can apply it after the sim exists.
  // Moving it off state immediately means a failed apply falls back to
  // start-of-battle rather than looping on a broken snapshot.
  const scenario = buildCampaignScenario(state);
  if (state.battleSnapshot) {
    scenario.resumeSnapshot = state.battleSnapshot;
    state.battleSnapshot = null;
    CampaignState.save(state);
  }
  menuElement.classList.add('hidden');
  activeCampaignBattle = { state, simulation: null };
  // A battle is definitely starting — clear the paused-at-menu flag.
  CampaignSession.clearPaused();
  startScenario(scenario, (sim) => {
    activeCampaignBattle = null;
    const bonus = fastBattleBonus(sim._tick);
    campaignFlow.handleBattleEnded(state, sim);
    showCampaignBattleSummary(sim, bonus, state.lastBattleOutcome === 'won');
  });
}

function launchSagaBattle(state) {
  ActiveScenario.clear();
  const b = state.battle;
  const front = b.frontIds.map(id => state.roster.find(e => e.id === id)).filter(Boolean);
  if (b.slaves) front.push(b.slaves);
  const scenario = buildSagaScenario(state, {
    id: 'battle', title: b.title, front, enemy: b.enemy, biome: b.biome, ruinType: b.ruinType
  });
  const panel = menuElement.querySelector('.main-menu-panel');
  if (panel) panel.remove();
  menuElement.classList.add('hidden');
  activeSagaBattle = { state };
  startScenario(scenario, (sim) => {
    activeSagaBattle = null;
    sagaFlow.handleBattleEnded(state, sim);
  });
}

// onBattleEnded is optional. When supplied (campaign battles), it is
// called once the battle resolves, in place of the standalone result
// screen. When omitted (scenarios and custom battles), the
// BattleResultView shows instead.
//
// mpOptions, when present, switches startScenario into multiplayer mode:
//   { role: 'host' | 'guest', session: NetSession,
//     playerTeamId: 'blue' | 'red',
//     otherTeamId: 'blue' | 'red',
//     deploymentSeconds: number }
//
// Behaviour differences from single-player:
//   - BattleAI is NOT constructed (both teams are human-driven).
//   - The guest sets simulation.tickEnabled = false so its systems never
//     run; snapshots overwrite every mutable field each tick.
//   - The host broadcasts a snapshot after each successful tick.
//   - Player orders issued on the guest are forwarded to the host via
//     GuestController.sendOrder() instead of being applied locally.
//   - A MPDeploymentPhase replaces the SP DeploymentPhase when
//     deploymentSeconds > 0. Both teams start auto-deployed in a standard
//     line; the player can then rearrange their own team inside their own
//     zone, hidden from the opponent, until both sides Ready or the timer
//     expires.
function startScenario(scenario, onBattleEnded, mpOptions) {
  // Keep the overlay up until the render loop draws its first frame.
  LoadingScreen.show();
  return buildScenario(scenario, onBattleEnded, mpOptions).catch(LoadingScreen.fail);
}

async function buildScenario(scenario, onBattleEnded, mpOptions) {
  battleBuilt = true;
  MusicManager.play('battle');
  // Captured BEFORE the await below. The boot microtask that clears
  // bootInProgress has run by the time this function resumes; without
  // this snapshot, `reuse: bootInProgress` at the terrain seed call would
  // always see `false` and a Restart reload would roll a fresh seed
  // instead of reusing the previous page's.
  const wasBootInProgress = bootInProgress;

  // A previous battle may have left the timing buffer populated if the
  // diag was toggled off mid-session. Clear it here so a fresh battle
  // (diag off) cannot keep pushing into a stale object.
  _diagLoopTimings = null;
  const mp = mpOptions || null;
  const isGuest = !!(mp && mp.role === 'guest');
  const isHost  = !!(mp && mp.role === 'host');
  const isLocal = !!(mp && mp.role === 'local');

  // Reset the SP pause flag. The Multiplayer button on the main menu
  // sets isPaused = true while the lobby is open, and none of the paths
  // from there into a battle reset it — so a same-device battle started
  // already paused and never ticked. Doing the reset here, at the single
  // entry point every battle launcher funnels through, means no future
  // launcher can forget it. Also clears the previous battle's turn-
  // based flag defensively.
  isPaused = false;
  setGameSpeed(1);
  localTurnBasedActive = false;
  if (currentLocalController) { currentLocalController.dispose(); currentLocalController = null; }
  // battleActive is set AFTER the paint-frame await below, so Escape
  // pressed while the loading overlay is up cannot open an empty pause
  // menu behind it. The synchronous resets above stay synchronous: the
  // first loop() frame reads isPaused and must see the reset value.

  // The Fast-coin toggle is a turn-based local-MP control. Show it for
  // that mode only; every other battle leaves it hidden.
  const turnBasedLocal = isLocal && !!mp && mp.localMode === 'turnBased';
  if (instantCoinToggleEl) {
    instantCoinToggleEl.style.display = turnBasedLocal ? 'inline-flex' : 'none';
  }

  // Fast coin resets to off at the start of every FRESH turn-based battle
  // — a new game should not inherit the "skip the animation" preference
  // from a previous run. A Restart-button reload is the exception: the
  // player is resuming the same battle, and resetting their toggle would
  // be hostile.
  //
  // The bootIsRestart flag is read ONCE (and consumed), so a second
  // battle launched from the menu within the same session is treated as
  // fresh again. This also means the ordering inside startScenario
  // matters: consume the flag on EVERY call, not only when we happen to
  // act on it, or a single restart would suppress the reset for the rest
  // of the session.
  const isRestartLaunch = bootIsRestart;
  bootIsRestart = false;
  if (turnBasedLocal && !isRestartLaunch) {
    SettingsStore.set('instantCoinToss', false);
  }

  // Clear any leftover MP pause controller from a previous battle.
  if (currentMPPause) { currentMPPause.dispose(); currentMPPause = null; }

  battleResultView.hide();
  unitInfoPanel.close();

  // Give the browser two paint frames to actually display the loading
  // overlay. Without this, the synchronous SceneSetup + terrain build
  // below runs in the SAME frame the overlay was appended, so the user
  // never sees it — the browser is blocked before it can paint. Two rAFs
  // is the standard idiom: the first yields, the second gives the paint
  // a chance to be committed to the screen.
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  battleActive = true;

  // In MP (networked or same-device) the scenario object must be treated
  // as local-only: we are about to change its playerTeamId and aiTeamIds,
  // and the scenario instances in PlayableScenarios are shared module-
  // level objects. Clone before edit.
  if (mp) {
    scenario = Object.assign({}, scenario, {
      // Same-device: both teams are human and the blue bar/controls key off
      // scenario.playerTeamId, so pin it to blue (a custom setup's "player
      // = red" used to paint both command bars red).
      playerTeamId: isLocal ? 'blue' : (mp.playerTeamId || scenario.playerTeamId),
      aiTeamIds: []
    });
  }

  const units = scenario.build();

  const sceneSetup = new SceneSetup(canvas, {
    cameraTarget: scenario.cameraTarget || { x: 0, z: 0 },
    cameraYaw: scenario.cameraYaw ?? Math.PI,
    cameraDistance: scenario.cameraDistance ?? 34,
    cameraPitch: scenario.cameraPitch ?? 0.95,
    settings: SettingsStore.get()
  });

  SettingsStore.subscribe(() => {
    sceneSetup.applySettings(SettingsStore.get());
  });

  const battleRenderer = new BattleRenderer(sceneSetup);
  // Campaign tent comes from the army picked at the start, not the recruits.
  if (activeCampaignBattle || activeSagaBattle) {
    const ar = (activeCampaignBattle || activeSagaBattle).state.armyRace;
    battleRenderer.setTacticalTheme(ar === 'goblin' ? 'goblin' : ar === 'skeleton' ? 'skeleton' : 'mercenary');
  }

  // === FRAME DIAGNOSTIC ================================================
  // Off by default. The block below wraps the renderer's per-frame sync
  // and render calls, keeps a rolling window of timings, and prints a
  // summary every 60 frames. It also installs `window.__diag` for the
  // draw-call census. Left in place but gated by this flag: flip it to
  // true while profiling and every console line, wrapper, and window
  // global appears; leave it false and ordinary play is completely
  // silent. Nothing outside the block reads either the wrappers or the
  // window global, so gating the IIFE on the flag is sufficient.
  // Open the game with ?diag appended to the URL to turn the profiler on.
  // Without the parameter this stays false and play is completely silent.
  const RENDER_DIAG_ENABLED = new URLSearchParams(window.location.search).has('diag');
  if (RENDER_DIAG_ENABLED) {
    const frameDiag = FrameDiagnostics.attach({
      sceneSetup,
      battleRenderer,
      getSimulation: () => simulation
    });
    _diagLoopTimings = frameDiag.loopTimings;
  }
  // Legacy inline copy of the profiler. Dead code, see the delete note.
  if (false) (() => {
    if (window.__diag && typeof window.__diag.off === 'function') {
      try { window.__diag.off(); } catch (e) { /* previous renderer gone */ }
    }

    const syncOrig = battleRenderer.syncWithSimulation.bind(battleRenderer);
    const renderOrig = battleRenderer.render.bind(battleRenderer);

    const WINDOW = 120;    // samples kept (~4 s at 30 fps)
    const LOG_EVERY = 60;  // frames between log lines

    const frameStarts = [];
    const syncTimes = [];
    const renderTimes = [];
    let lastStartMs = 0;
    let frameCount = 0;
    _diagLoopTimings = { pre: [], tick: [], post: [] };
    // Incremented whenever SceneSetup actually refreshes the shadow map
    // this frame. Reset to 0 at every log, so the reported rate covers
    // exactly the window between two log lines.
    let shadowUpdateCount = 0;

    const push = (arr, v) => {
      arr.push(v);
      if (arr.length > WINDOW) arr.shift();
    };
    const avg = (arr) => arr.length
      ? arr.reduce((a, b) => a + b, 0) / arr.length
      : 0;
    const p95 = (arr) => {
      if (!arr.length) return 0;
      const s = arr.slice().sort((a, b) => a - b);
      return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))];
    };

    battleRenderer.syncWithSimulation = function (...args) {
      const t = performance.now();
      const r = syncOrig(...args);
      push(syncTimes, performance.now() - t);
      return r;
    };

    battleRenderer.render = function (...args) {
      const tStart = performance.now();
      if (lastStartMs > 0) push(frameStarts, tStart - lastStartMs);
      lastStartMs = tStart;

      const shadowBefore = sceneSetup._lastShadowUpdateMs;
      const r = renderOrig(...args);
      if (sceneSetup._lastShadowUpdateMs !== shadowBefore) shadowUpdateCount++;
      push(renderTimes, performance.now() - tStart);

      frameCount++;
      if (frameCount % LOG_EVERY === 0) {
        const info = sceneSetup.renderer.info;

        // One-off scene census on the first log line. Cheap enough not to
        // run every log, but the total mesh/sprite count is the single
        // most useful number for the "is this a draw-call problem"
        // question.
        let meshCount = -1;
        let spriteCount = -1;
        if (frameCount === LOG_EVERY) {
          meshCount = 0;
          spriteCount = 0;
          sceneSetup.scene.traverse((o) => {
            if (o.isMesh) meshCount++;
            else if (o.isSprite) spriteCount++;
          });
        }

        const avgFrame = avg(frameStarts);
        const avgSync = avg(syncTimes);
        const avgRender = avg(renderTimes);
        const other = avgFrame - avgSync - avgRender;

        // Partition of `other` from the loop-section timings. Loop work =
        // pre + tick + post; post = prep + sync + UI + render, so the
        // pre/sync/render portions of post are subtracted to isolate the
        // prep+UI slice. raf = whatever remains of the frame after loop
        // work finishes — the browser's wait for the next rAF slot.
        const lt = _diagLoopTimings;
        const avgPre  = lt && lt.pre.length  ? avg(lt.pre)  : 0;
        const avgTick = lt && lt.tick.length ? avg(lt.tick) : 0;
        const avgPost = lt && lt.post.length ? avg(lt.post) : 0;
        const avgUi   = Math.max(0, avgPost - avgSync - avgRender);
        const loopMs  = avgPre + avgTick + avgPost;
        const rafMs   = Math.max(0, avgFrame - loopMs);
        const fps = avgFrame > 0 ? 1000 / avgFrame : 0;
        const soldierCount = simulation && simulation.getAllSoldiers
          ? simulation.getAllSoldiers().length
          : -1;

        // Unique materials currently attached to anything in the scene.
        // The single clearest signal that the tint cache is working:
        // before it, every soldier owned a body and shield material of
        // its own (hundreds in a big battle). After it, matching tints
        // share one instance, so this should land in the tens.
        const uniqueMats = (() => {
          const s = new Set();
          sceneSetup.scene.traverse((o) => {
            if (!(o.isMesh || o.isSprite || o.isPoints || o.isLine)) return;
            const m = o.material;
            if (!m) return;
            if (Array.isArray(m)) for (const mm of m) s.add(mm);
            else s.add(m);
          });
          return s.size;
        })();

        // LOD tier histogram. A healthy battle should show most soldiers
        // in tier 2-3; if everything is tier 1, LOD is not doing its job
        // and that alone explains a low FPS.
        const tierHisto = [0, 0, 0, 0, 0];
        if (battleRenderer.views) {
          for (const view of battleRenderer.views.values()) {
            const t = view._tier;
            if (t >= 0 && t <= 4) tierHisto[t]++;
          }
        }

        // Shadow-refresh rate over the window. With the adaptive interval
        // in place this holds near 30 Hz when frames are fast and backs
        // off toward 10 Hz as frame time climbs — the opposite of the old
        // behaviour, where slow frames refreshed shadows MORE often
        // relative to the work being done.
        const windowSeconds = (LOG_EVERY * avgFrame) / 1000;
        const shadowHz = windowSeconds > 0
          ? shadowUpdateCount / windowSeconds
          : 0;
        shadowUpdateCount = 0;

        console.log('%c[instancing]', 'color:#8c8', battleRenderer.getInstancingStats());
        if (simulation && simulation.tickProfile) {
          console.log('%c[tick-diag]', 'color:#c8a', simulation.tickProfile.drainReport());
        }

        const census = meshCount >= 0
          ? ` | census mesh=${meshCount} sprite=${spriteCount}`
          : '';

        console.log(
          `%c[diag] fps=${fps.toFixed(1)} ` +
          `frame=${avgFrame.toFixed(1)}ms (p95 ${p95(frameStarts).toFixed(1)})`,
          'color:#8ac;font-weight:bold',
          `| sync=${avgSync.toFixed(1)}ms ` +
          `render=${avgRender.toFixed(1)}ms ` +
          `other=${other.toFixed(1)}ms ` +
          `| pre=${avgPre.toFixed(1)} tick=${avgTick.toFixed(1)} ` +
          `ui=${avgUi.toFixed(1)} raf=${rafMs.toFixed(1)} ` +
          `| calls=${info.render.calls} tris=${info.render.triangles} ` +
          `| geoms=${info.memory.geometries} tex=${info.memory.textures} ` +
          `progs=${info.programs ? info.programs.length : '?'} ` +
          `| mats=${uniqueMats} ` +
          `shadowHz=${shadowHz.toFixed(1)} ` +
          `tiers=${tierHisto[0]}/${tierHisto[1]}/${tierHisto[2]}/${tierHisto[3]}/${tierHisto[4]} ` +
          `| soldiers=${soldierCount}${census}`
        );
      }

      return r;
    };

    // === Draw-call census ===
    // Wraps three.js's lowest-level per-draw entry point so we count
    // every draw call the renderer issues — main pass and shadow pass
    // alike — keyed by the geometry being drawn. Every builder's
    // geometry is cached and shared, so one entry per shape aggregates
    // every mesh using that shape across the whole battle. The vertex
    // count and bounding-box dimensions of each entry identify which
    // shape it is unambiguously.
    //
    // Usage: run the battle for a few seconds, then from the console:
    //     window.__diag.dumpCensus()
    // Prints a table sorted by descending call count. The top row is
    // the shape eating the most draw calls.
    const _drawCounts = new Map();
    // three.js's WebGLRenderer assigns renderBufferDirect as an INSTANCE
    // property inside its constructor (this.renderBufferDirect = ...), not
    // as a prototype method. Patching the prototype therefore has no
    // effect on the actual call target — the instance's own property
    // shadows it. Patch the instance directly. There is exactly one
    // renderer instance for the page lifetime, so this is stable.
    const _renderer = sceneSetup.renderer;
    const _origRenderBufferDirect = _renderer.renderBufferDirect;
    _renderer.renderBufferDirect = function (
      camera, scene, geometry, material, object, group
    ) {
      _drawCounts.set(geometry.uuid, (_drawCounts.get(geometry.uuid) || 0) + 1);
      return _origRenderBufferDirect.call(
        this, camera, scene, geometry, material, object, group);
    };

    function _dumpDrawCensus() {
      // Metadata for every geometry currently in the scene: vertex
      // count and bounding-box size. Cross-referenced against the
      // draw counters below to produce human-readable rows.
      const meta = new Map();
      sceneSetup.scene.traverse((o) => {
        if (!o.isMesh) return;
        const g = o.geometry;
        if (!g || meta.has(g.uuid)) return;
        const pos = g.attributes.position;
        const verts = pos ? pos.count : 0;
        if (!g.boundingBox) g.computeBoundingBox();
        const bb = g.boundingBox;
        const size = bb
          ? `${(bb.max.x - bb.min.x).toFixed(2)}x` +
            `${(bb.max.y - bb.min.y).toFixed(2)}x` +
            `${(bb.max.z - bb.min.z).toFixed(2)}`
          : '?';
        meta.set(g.uuid, { verts, size });
      });

      const rows = [];
      let total = 0;
      for (const [uuid, count] of _drawCounts) {
        const m = meta.get(uuid);
        rows.push({
          geom: uuid.slice(0, 8),
          calls: count,
          verts: m ? m.verts : '?',
          bbox: m ? m.size : '?'
        });
        total += count;
      }
      rows.sort((a, b) => b.calls - a.calls);

      console.log(
        `[draw-census] ${rows.length} unique geometries, ` +
        `${total} total draw calls in the sampled window`);
      console.table(rows.slice(0, 30));
      _drawCounts.clear();
    }

    window.__diag = {
      off() {
        battleRenderer.syncWithSimulation = syncOrig;
        battleRenderer.render = renderOrig;
        _renderer.renderBufferDirect = _origRenderBufferDirect;
        _diagLoopTimings = null;
        console.log('[diag] disabled');
      },
      dumpCensus: _dumpDrawCensus,
      matCensus: () => battleRenderer.dumpMaterialCensus(),
      bisect: () => new RenderBisect(sceneSetup, battleRenderer).run(),
      flickerAudit: (on) => battleRenderer.setFlickerAudit(on),
      frameStarts,
      syncTimes,
      renderTimes
    };

    console.log(
      '%c[diag] frame profiler attached — logs every 60 frames. ' +
      'window.__diag.off() to detach.',
      'color:#8ac'
    );
  })();
  // === END FRAME DIAGNOSTIC ============================================

  AIDebugLog.onCorridorEvent = (evt) => battleRenderer.pushCorridorEvent(evt);
  const orderPreviewView = new OrderPreviewView(sceneSetup.scene);
  const selectionBoxView = new SelectionBoxView(document.body);
  const hudView = new HudView(hudElement);

  // Cheats button (debug HUD only, single-player, "wv" profile). Opening
  // the panel pauses the sim; closing restores the previous pause state.
  // simulation is declared further down; the click fires long after.
  hudView.onCheatsClick = () => {
    if (mp || !isCheatUser()) return;
    _pausedBeforePauseMenu = isPaused;
    isPaused = true;
    pauseIndicator.classList.toggle('hidden', !isPaused);
    cheatController.open({
      simulation,
      playerTeamId: scenario.playerTeamId,
      campaignState: activeCampaignBattle ? activeCampaignBattle.state : null,
      onClose: () => {
        isPaused = _pausedBeforePauseMenu;
        pauseIndicator.classList.toggle('hidden', !isPaused);
      }
    });
  };

  const simulation = new BattleSimulation(units, {
    playerTeamId: scenario.playerTeamId
  });
  if (activeCampaignBattle) activeCampaignBattle.simulation = simulation;



  if (isGuest) simulation.tickEnabled = false;
  if (RENDER_DIAG_ENABLED) simulation.tickProfile = new TickProfiler();

  // AI is constructed only in single-player. In MP (networked or local)
  // both teams are human-driven.
  if (!mp) {
    simulation.battleAI = new BattleAI(simulation.units, scenario.aiTeamIds, {
      valiantDefenceTeamIds: scenario.valiantDefenceTeamIds,
      // Per-team difficulty for Custom Battle; null/undefined for every
      // other scenario shape, in which case BattleAI falls back to the
      // global AITierPreference.
      tierNameByTeamId: scenario.aiTierByTeamId || null
    });
  }

  // --- Same-device controller ---
  // Owns the turn-based state machine (or, in free-pause mode, returns a
  // fixed "both active" state). Constructed before deployment so its
  // beginBattle() hook can be wired into the deployment panel's onStart.
  //
  // Declared with `let` because selectionController is constructed below;
  // onStateChange guards against the (impossible in practice) case of a
  // state change firing before that.
  let localController = null;
  let selectionController = null;
  if (isLocal) {
    localController = new LocalMultiplayerController({
      mode: mp.localMode,
      intervalSeconds: mp.localIntervalSeconds,
      onStateChange: () => {
        if (selectionController) {
          selectionController.controllableTeamIds =
            new Set(localController.getControllableTeamIds());
          selectionController.clearSelection();
        }
      },
      // Turn-based deploy: the controller's End Deploy button drives the
      // deployment phase's own end. Lazy reference so the controller can
      // be constructed before deploymentPhase is assigned below.
      onDeployComplete: () => {
        if (deploymentPhase) deploymentPhase.startBattle();
      }
    });
    // Space handler reads these. localTurnBasedActive gates out the
    // pause toggle; currentLocalController is the disposable handle
    // battleFlow.onResolved uses to tear down the HUD.
    currentLocalController = localController;
    if (mp.localMode === 'turnBased') localTurnBasedActive = true;
  }

  // --- Deployment phase ---
  // SP: standard DeploymentPhase (player drags their team, clicks Start Battle).
  // Local MP: standard DeploymentPhase with BOTH teams marked as player
  //           teams — both players can reposition simultaneously, both
  //           zones are drawn.
  // Networked MP: MPDeploymentPhase (hidden simultaneous placement).
  const deploymentZoneView = new DeploymentZoneView(sceneSetup.scene);

  let deploymentPhase = null;      // SP + local MP — passed to OrderDragController
  let mpDeploymentPhase = null;    // Networked MP only
  // Lays the lines out again once the terrain exists (set per deployment path).
  let refitLinesToTerrain = null;

  // Zones the terrain generator keeps open (no trees, water or mud).
  const terrainClearZones = [];

  // Turn-based local MP handles deployment in two gated sub-phases, each
  // driven by the local controller's own HUD (a per-player End Deploy
  // button). It must NOT create the default DeploymentPanel — that panel
  // would show a single Start Battle button and imply both players go at
  // once. Free-pause local MP and SP still use the panel.
  const localTurnBased = isLocal && mp.localMode === 'turnBased';

  if (!mp || isLocal) {
    const playerTeams = isLocal ? ['blue', 'red'] : [scenario.playerTeamId];

    if (!localTurnBased) {
      // Free-pause local MP shows the red army bar along the top of the
      // screen; push the deployment panel below it so the Start Battle
      // button and its hint are not overlapped. Single-player and
      // networked MP keep the default 16px offset.
      const panelTop = isLocal ? '100px' : undefined;
      // eslint-disable-next-line no-new
      new DeploymentPanel(document.body, {
        top: panelTop,
        hint: isLocal
          ? 'Both players may reposition units inside their zones, then start the battle.'
          : undefined,
        onStart: () => { if (deploymentPhase) deploymentPhase.startBattle(); }
      });
    }

    deploymentPhase = new DeploymentPhase(simulation, {
      playerTeamIds: playerTeams,
      onBattleStart: () => {
        deploymentZoneView.hideAll();
        if (localController) localController.beginBattle();
      }
    });
    simulation.deploymentPhase = deploymentPhase;
    refitLinesToTerrain = () => deploymentPhase.refitToTerrain();
    for (const zoneTeamId of ['blue', 'red']) {
      const zone = deploymentPhase.getZone(zoneTeamId);
      if (zone) terrainClearZones.push(zone);
    }

    for (const teamId of playerTeams) {
      const zone = deploymentPhase.getZone(teamId);
      if (zone) {
        deploymentZoneView.show(
          teamId,
          zone,
          DeploymentConfig.playerZoneColor,
          DeploymentConfig.zoneFillOpacity,
          DeploymentConfig.zoneOutlineOpacity
        );
      }
    }
  } else {
    // Networked MP deployment (both peers hidden-rearrange). Unchanged
    // from the pre-local-MP implementation.
    const planner = new DeploymentPlanner();
    planner.register(StandardDeployment);

    const myUnits = simulation.units.filter(u => u.teamId === mp.playerTeamId);
    const peerUnits = simulation.units.filter(u => u.teamId === mp.otherTeamId);

    const myPlan = planner.plan(myUnits, peerUnits);
    const peerPlan = planner.plan(peerUnits, myUnits);
    // Both peers derive the same two zones, so both clear identical terrain.
    if (myPlan.zone) terrainClearZones.push(myPlan.zone);
    if (peerPlan.zone) terrainClearZones.push(peerPlan.zone);

    for (const p of myPlan.placements) p.unit.issueInstantMoveOrder(p.x, p.z, p.facing);
    for (const p of peerPlan.placements) p.unit.issueInstantMoveOrder(p.x, p.z, p.facing);
    // Both peers run this on the same terrain, so they agree on the result.
    refitLinesToTerrain = () => {
      for (const plan of [myPlan, peerPlan]) {
        if (!plan.zone) continue;
        for (const p of plan.placements) p.unit.issueInstantMoveOrder(p.x, p.z, p.facing);
        fitPlacementsToTerrain(plan.placements, simulation.units, plan.zone);
        separateAll(plan.placements.map(p => p.unit), simulation.units, () => plan.zone);
      }
    };

    if (mp.deploymentSeconds > 0) {
      mpDeploymentPhase = new MPDeploymentPhase(simulation, {
        myTeamId: mp.playerTeamId,
        otherTeamId: mp.otherTeamId,
        session: mp.session,
        seconds: mp.deploymentSeconds,
        myZone: myPlan.zone,
        otherZone: peerPlan.zone,
        onComplete: () => {
          deploymentZoneView.hideAll();
          if (mpHost) mpHost.start();
        }
      });
      simulation.deploymentPhase = mpDeploymentPhase;

      if (myPlan.zone) {
        deploymentZoneView.show(
          mp.playerTeamId,
          myPlan.zone,
          DeploymentConfig.playerZoneColor,
          DeploymentConfig.zoneFillOpacity,
          DeploymentConfig.zoneOutlineOpacity
        );
      }
      if (peerPlan.zone) {
        deploymentZoneView.show(
          mp.otherTeamId,
          peerPlan.zone,
          DeploymentConfig.enemyZoneColor,
          DeploymentConfig.zoneFillOpacity,
          DeploymentConfig.zoneOutlineOpacity
        );
      }
    }
  }

  // --- Terrain: hills, obstacles, pathfinding ---
  // Seed sources: host via lobby (MP), saved snapshot (campaign resume),
  // previous page load (Ctrl+R / Restart), else random. Built BEFORE the
  // snapshot is applied so restored soldiers stand on the right ground.
  const snapshotTerrain = scenario.resumeSnapshot
    ? SnapshotCodec.peekTerrainMeta(scenario.resumeSnapshot)
    : null;
  const terrainPreset = (mp && mp.terrainPreset)
    || (snapshotTerrain && snapshotTerrain.preset)
    || scenario.terrainPreset
    || 'normal';
  // wasBootInProgress, not bootInProgress: the paint-frame await above
  // has already let the boot microtask clear the flag. The snapshot
  // captured at the top of startScenario is what the Restart-reuse
  // contract actually needs.
  const terrainSeed = TerrainSession.resolve({
    reuse: wasBootInProgress,
    mpSeed: mp ? mp.terrainSeed : null,
    snapshotSeed: snapshotTerrain ? snapshotTerrain.seed : null,
    scenarioSeed: scenario.terrainSeed
  });
  // The 'auto' mosaic only comes from Custom Battle (it sets terrainBiome
  // itself); every other battle gets one biome picked by the seed. A saved
  // battle keeps the biome it was fought on (old saves were all 'auto').
  const terrainBiome = snapshotTerrain
    ? (snapshotTerrain.biome || 'auto')
    : (!scenario.terrainBiome || scenario.terrainBiome === 'random' || scenario.terrainBiome === 'auto'
      ? singleBiomeIdFor(terrainSeed) : scenario.terrainBiome);
  // Campaign only: remember this battle's biome for the goblin Gauntlet
  // (CampaignGauntlet.js), which reads the LAST battle's biome to nudge
  // its weighted-random winner roll.
  if (activeCampaignBattle) activeCampaignBattle.state.lastBiomeId = terrainBiome;
  const battleTerrain = setupBattleTerrain({
    simulation,
    sceneSetup,
    units,
    zones: terrainClearZones,
    biome: terrainBiome,
    ruinType: scenario.terrainRuinType || 'random',
    seed: terrainSeed,
    preset: terrainPreset
  });
  // Lines were laid out on flat ground; now that lakes exist, fit them to it.
  if (battleTerrain.terrain && refitLinesToTerrain && !scenario.resumeSnapshot) refitLinesToTerrain();
  const terrainView = battleTerrain.view;
  contourTerrainView = terrainView;
  if (terrainView) terrainView.surface.setContoursVisible(contoursVisible);
  SnapshotCodec.setTerrainMeta(battleTerrain.terrain
    ? { seed: terrainSeed, preset: terrainPreset, biome: terrainBiome }
    : null);

  // Pre-build/pre-compile every unit look's LOD models before the battle is
  // visible, per the lodWarmup setting — see BattleRenderer.warmupLod. Awaited
  // here (not fire-and-forget) so 'full'/'auto' actually extend the loading
  // screen rather than racing the first rendered frame; 'background' returns
  // immediately and keeps working via requestIdleCallback.
  await battleRenderer.warmupLod(
    units.flatMap((u) => u.soldiers),
    GraphicsMode.lodWarmup
  );

  // Resume-from-snapshot: if the campaign builder attached a mid-battle
  // snapshot (easy difficulty + Save & Exit), skip the deployment phase
  // so the battle is already live, then apply the saved soldier state.
  // Applied AFTER deployment setup so the deployment phase's own
  // start-of-battle positioning runs first and the snapshot overwrites
  // it — a no-op when deploymentPhase is null (MP paths don't carry a
  // resume snapshot).
  if (scenario.resumeSnapshot) {
    if (deploymentPhase) deploymentPhase.startBattle();
    try {
      // SnapshotCodec.decode mutates every soldier's pos/hp/state/etc.
      // Unit IDs must be stable across buildCampaignScenario calls for
      // this to match — they are, because the builder reads the same
      // state.roster / state.aiRoster the snapshot was captured from.
      // If any unit fails to match, that unit simply stays at its
      // post-deployment position — the "start-of-battle" fallback.
      SnapshotCodec.decode(scenario.resumeSnapshot, simulation.unitsById);
      simulation._tick = Math.max(0, JSON.parse(scenario.resumeSnapshot).t || 0);
    } catch (e) {
      console.warn('[campaign] resume snapshot failed to apply', e);
    }
    scenario.resumeSnapshot = null;
  }

  const powerBalanceView = new PowerBalanceView();
  const campaignBonusIndicator = activeCampaignBattle ? createBonusIndicator() : null;

  const cameraController = new CameraController(canvas, sceneSetup);

  // Controllable teams: SP and networked MP only allow the local player's
  // team. Local MP allows both, with the controller dynamically gating.
  const initialControllableTeams = isLocal
    ? ['blue', 'red']
    : [scenario.playerTeamId];

  selectionController = new SelectionController(
    canvas,
    sceneSetup,
    simulation.units,
    battleRenderer,
    selectionBoxView,
    initialControllableTeams
  );

  if (localController) {
    selectionController.controllableTeamIds =
      new Set(localController.getControllableTeamIds());
  }

  const orderDragController = new OrderDragController(
    canvas,
    sceneSetup,
    selectionController,
    orderPreviewView,
    deploymentPhase || mpDeploymentPhase
  );

  if (!isTouchDevice()) {
    new TerrainHoverTip(canvas, (e) => orderDragController._groundPickFromEvent(e));
  }

  if (isTouchDevice()) {
    new TouchControls({
      canvas,
      sceneSetup,
      selectionController,
      orderDragController,
      toolbar: new TouchToolbar(selectionController),
      onUnitInfo: (unit) => unitInfoPanel.open(unit),
      onTouch: () => unitInfoPanel.close()
    });
  }

  // Cheat C key action (single-player, "wv" profile). attach() resets the
  // selection to Nothing, so it can only be armed through the cheat panel.
  CheatKeyAction.attach({
    simulation,
    playerTeamId: scenario.playerTeamId,
    enabled: () => battleActive && !mp && isCheatUser() && !cheatController.isOpen(),
    pickGround: (clientX, clientY) =>
      orderDragController._groundPickFromEvent({ clientX, clientY })
  });

  // --- Multiplayer controllers (networked) ---
  let mpHost = null;
  let mpGuest = null;

  if (isHost) {
    mpHost = new HostController(mp.session, simulation, {
      guestTeamId: mp.otherTeamId
    });
    if (!mpDeploymentPhase) mpHost.start();
  } else if (isGuest) {
    mpGuest = new GuestController(mp.session, simulation, {
      playerTeamId: mp.playerTeamId
    });
    mpGuest.announce();
  }

  // MP pause controller. Constructed after mpHost / mpGuest so it can
  // hook into the same session. Stored on the module-level currentMPPause.
  let mpPause = null;
  if (mp && mp.pauseMode) {
    mpPause = new MPPauseController({
      mode: mp.pauseMode,
      session: mp.session,
      isHost,
      myTeamId: mp.playerTeamId,
      otherTeamId: mp.otherTeamId
    });
    currentMPPause = mpPause;
  }

  // Unified peer-left handler (networked only).
  if (mp && (isHost || isGuest)) {
    const handlePeerLeft = () => {
      if (mpPause) {
        mpPause.dispose();
        if (currentMPPause === mpPause) currentMPPause = null;
        mpPause = null;
      }
      if (mpHost) mpHost.stop();
      if (mpDeploymentPhase) mpDeploymentPhase.abort();
      isPaused = true;
      battleResultView.show('peer-left', { onReturn: returnToMainMenu });
    };
    mp.session.on('peerLeft', handlePeerLeft);
  }

  // MP host/guest badge (networked only).
  let mpBadge = null;
  if (mp && (isHost || isGuest)) {
    mpBadge = document.createElement('div');
    const roleWord = isHost ? 'HOST' : 'GUEST';
    const roleColor = isHost ? '#8fd08f' : '#d0a08f';
    const teamLabel = mp.playerTeamId === 'blue' ? 'Blue' : 'Red';
    mpBadge.style.cssText = [
      'position:fixed', 'top:8px', 'left:8px',
      'z-index:14',
      'padding:4px 10px',
      'background:rgba(20,30,45,0.78)',
      'border:1px solid #3a4a5e', 'border-radius:4px',
      'font-family:monospace', 'font-size:11px',
      'letter-spacing:1px',
      'color:#eef2f8', 'pointer-events:none', 'user-select:none'
    ].join(';');
    mpBadge.innerHTML =
      `You: <b style="color:${roleColor}">${roleWord}</b> · ${teamLabel}`;
    document.body.appendChild(mpBadge);
  }

  // Guest order forwarding (networked only). Unchanged.
  if (isGuest) {
    orderDragController._issueGroupOrder = function (unitsArg, x, z, facing, width, directMarch = false) {
      const explicitFacing = facing !== undefined && facing !== null;
      const ids = unitsArg.map(u => u.id);
      const opts = { directMarch: !!directMarch, forceFacing: explicitFacing, byPlayer: true };

      if (width) {
        mpGuest.sendOrder('formation', ids, { x, z, facing, width, opts });
      } else {
        mpGuest.sendOrder('move', ids, { x, z, facing, opts });
      }
      return true;
    };

    orderDragController._issueAttackOrder = function (unitsArg, target, houndsOnly = false, part = null) {
      mpGuest.sendOrder('attack', unitsArg.map(u => u.id), { targetUnitId: target.id, houndsOnly: !!houndsOnly, part });
      orderPreviewView.flashAttackPart(target, part, houndsOnly);
    };
  }

  // Debug-inspect wiring.
  selectionController.onDebugSelectionChanged = (unit) => {
    // The first time a debug target is set in this battle, enable
    // battle-wide history logging. This flips two independent flags:
    //   - simulation.debugHistoryEnabled: MoraleSystem attaches a per-
    //     tick morale breakdown to every soldier.
    //   - hudView.enableHistory(): the HUD's registry starts tracking
    //     every unit's field diffs and per-soldier events.
    // Both are idempotent and both STAY ON for the rest of the battle,
    // regardless of whether the debug target is later cleared. This is
    // intentional — the history log is a record of the battle, not of
    // the debug session.
    if (unit) {
      simulation.debugHistoryEnabled = true;
      hudView.enableHistory();
    }
    hudToggle.style.display = unit ? 'inline-block' : 'none';
    hudView.setCheatsAvailable(!mp && isCheatUser());
    if (!unit) hudElement.classList.add('hidden');
    fpsCounter.setDebugOverride(!!unit);
    const intentInfo = findIntentInfo(simulation.battleAI, unit);
    hudView.setDebugInfo(unit ? { unit, intentInfo } : null);
    battleRenderer.setDebugPathUnit(unit);
    if (terrainView) terrainView.setDebugPaths(!!unit);
    battleRenderer.setDebugCorridorUnit(unit);
    battleRenderer.setDebugModeOn(
      !!unit,
      () => selectionController.selectedUnits
    );
  };

  const armyBarView = new ArmyBarView(
    armyBarElement,
    selectionController,
    scenario.playerTeamId,
    (unit) => {
      const c = unit.getCenter();
      sceneSetup.panCamera(
        c.x - sceneSetup.cameraTarget.x,
        c.z - sceneSetup.cameraTarget.z
      );
    }
  );
  armyBarView.onUnitInfo = (unit, cardEl) => unitInfoPanel.open(unit, cardEl);

  // Local MP: a second army bar for the OTHER team, anchored to the top
  // of the screen. Blue stays on the existing bottom bar (armyBarElement),
  // red gets a new fixed top bar. Created dynamically because it has no
  // purpose outside local MP.
  let armyBarRedView = null;
  let armyBarRedElement = null;
  if (isLocal) {
    // Red army bar layout is driven entirely from a scoped <style> block
    // with !important on the load-bearing properties. #armyBar's own
    // layout comes from style.css, and an id-scoped rule there was
    // beating inline cssText (cards stacked vertically, container grew
    // to fill the screen, read as a black overlay). !important beats any
    // id-scoped stylesheet rule regardless of source order.
    //
    // max-height + overflow-y:hidden is a hard backstop: even if a future
    // .army-card rule forces wrapping, the bar can never grow tall enough
    // to cover the battlefield.
    //
    // Position depends on mode:
    //   free-pause  — top of screen. Both army bars visible at once, red
    //                 on top, blue (from #armyBar) on the bottom.
    //   turn-based  — bottom of screen, same slot as the blue bar. Only
    //                 one bar is ever visible at a time, so they can
    //                 share the position.
    // Background is transparent in both modes: the red bar is chrome over
    // the canvas, not a dimming layer.
    const redTop = localTurnBased ? 'auto' : '0';
    const redBottom = localTurnBased ? '0' : 'auto';
    // No border at all. The earlier bottom border in free-pause read as a
    // stray line across the top of the screen even after the black
    // background was removed. The bar is pure chrome over the canvas.
    const redBorder = 'border: none !important;';

    if (!document.getElementById('armyBarRedStyles')) {
      const st = document.createElement('style');
      st.id = 'armyBarRedStyles';
      st.textContent = [
        '#armyBarRed {',
        '  position: fixed !important;',
        '  top: ' + redTop + ' !important;',
        '  bottom: ' + redBottom + ' !important;',
        '  left: 0 !important;',
        '  right: 0 !important;',
        '  height: auto !important;',
        '  max-height: 25vh !important;',
        '  z-index: 15 !important;',
        '  display: flex !important;',
        '  flex-direction: row !important;',
        '  flex-wrap: nowrap !important;',
        '  align-items: flex-end !important;',
        '  justify-content: center !important;',
        '  gap: 6px !important;',
        '  padding: 6px 8px !important;',
        '  box-sizing: border-box !important;',
        '  overflow-x: auto !important;',
        '  overflow-y: hidden !important;',
        '  background: transparent !important;',
        '  ' + redBorder,
        '  box-shadow: none !important;',
        '  pointer-events: auto !important;',
        '}',
        '#armyBarRed > .army-card {',
        '  flex: 0 0 auto !important;',
        '}'
      ].join('\n');
      document.head.appendChild(st);
    }

    armyBarRedElement = document.createElement('div');
    armyBarRedElement.id = 'armyBarRed';
    document.body.appendChild(armyBarRedElement);

    armyBarRedView = new ArmyBarView(
      armyBarRedElement,
      selectionController,
      'red',
      (unit) => {
        const c = unit.getCenter();
        sceneSetup.panCamera(
          c.x - sceneSetup.cameraTarget.x,
          c.z - sceneSetup.cameraTarget.z
        );
      }
    );
    armyBarRedView.onUnitInfo = (unit, cardEl) => unitInfoPanel.open(unit, cardEl);
  }

  const commandBarView = new CommandBarView(commandBarElement, armyBarElement);

  if (isGuest) {
    commandBarView.onSetFireAtWill = (newState) => {
      const rangedIds = [];
      for (const u of selectionController.selectedUnits) {
        const lead = u.soldiers && u.soldiers[0];
        if (lead && lead.unitTypeDef && isRanged(lead.unitTypeDef)) {
          rangedIds.push(u.id);
        }
      }
      if (rangedIds.length) mpGuest.sendOrder('fireAtWill', rangedIds, { value: newState });
    };
    commandBarView.onStop = () => {
      const ids = Array.from(selectionController.selectedUnits).map(u => u.id);
      if (ids.length) mpGuest.sendOrder('stop', ids, {});
    };
    // Crew run toggle. The local flag is mirrored too so the guest's button
    // shows the new state at once; the host stays authoritative.
    commandBarView.onSetCrewDontWait = (newState) => {
      const ids = [];
      for (const u of selectionController.selectedUnits) {
        const lead = u.soldiers && u.soldiers[0];
        if (lead && lead.unitTypeDef && lead.unitTypeDef.crew) {
          u.setCrewDontWait(newState);
          ids.push(u.id);
        }
      }
      if (ids.length) mpGuest.sendOrder('crewDontWait', ids, { value: newState });
    };
    // Shield root. Mirrored locally so the guest's button reflects the new
    // state at once; the host stays authoritative.
    commandBarView.onSetRootActive = (newState) => {
      const ids = [];
      for (const u of selectionController.selectedUnits) {
        if (u.canRoot && u.canRoot()) {
          u.setRootActive(newState);
          ids.push(u.id);
        }
      }
      if (ids.length) mpGuest.sendOrder('root', ids, { value: newState });
    };
    // Leave battle. leavingBattle is mirrored locally so the button cannot
    // be armed twice for the same unit.
    // The host does not know the charge order yet (HostController), so a
    // click on the guest must not change the mirrored unit.
    commandBarView.onAdjustCharge = () => {};
    commandBarView.onAbandonBeasts = () => {};
    commandBarView.onRecallHounds = () => {
      const ids = [];
      for (const u of selectionController.selectedUnits) {
        if (u.companions && u.companions.length > 0 && u.companionKind !== 'chargob') ids.push(u.id);
      }
      if (ids.length) mpGuest.sendOrder('recallHounds', ids, {});
    };
    commandBarView.onLeaveBattle = () => {
      const ids = [];
      for (const u of selectionController.selectedUnits) {
        if (u.canLeaveBattle && u.canLeaveBattle()) {
          u.leavingBattle = true;
          ids.push(u.id);
        }
      }
      if (ids.length) mpGuest.sendOrder('leaveBattle', ids, {});
    };
  } else {
    commandBarView.onSetFireAtWill = (newState) => {
      for (const u of selectionController.selectedUnits) {
        const lead = u.soldiers && u.soldiers[0];
        if (lead && lead.unitTypeDef && isRanged(lead.unitTypeDef)) {
          u.fireAtWill = newState;
        }
      }
    };
    commandBarView.onStop = () => {
      for (const u of selectionController.selectedUnits) u.stopOrder();
    };
  }

  const battleFlow = new BattleFlowController({
    simulation,
    playerTeamId: scenario.playerTeamId,
    onResolved: (outcome) => {
      if (campaignBonusIndicator) campaignBonusIndicator.remove();
      if (mpHost) mpHost.stop();
      if (mpPause) { mpPause.dispose(); if (currentMPPause === mpPause) currentMPPause = null; }
      if (mpBadge && mpBadge.parentNode) mpBadge.parentNode.removeChild(mpBadge);
      if (localController) localController.dispose();
      if (currentLocalController === localController) currentLocalController = null;
      localTurnBasedActive = false;
      battleActive = false;
      if (instantCoinToggleEl) instantCoinToggleEl.style.display = 'none';
      if (turnCoinIndicatorEl) turnCoinIndicatorEl.style.display = 'none';
      if (onBattleEnded) {
        onBattleEnded(simulation);
      } else {
        battleResultView.show(outcome, { onReturn: returnToMainMenu, simulation });
      }
    }
  });

  // Loading overlay stays up until the renderer has actually drawn once.
  // The terrain build above is synchronous and completed before this
  // point, but the FIRST frame is what paints the battlefield — hiding
  // earlier just swaps the overlay for a blank canvas.
  let loadingDone = false;

  const tickIntervalMs = 1000 / CombatConfig.tickRateHz;
  let lastTickTime = performance.now();
  let lastFrameTime = performance.now();
  let speedTickDebt = 0;

  // Pause-transition tracking, used to fire one-shot cleanups on the
  // frame the effective pause state flips false -> true. Currently used
  // to clear lingering commit flashes, whose fade timer does not advance
  // while paused (update() receives a zero visual delta in that state)
  // and would otherwise sit frozen on screen for the duration of the
  // pause.
  let lastEffectivePaused = false;

  function loop(now) {
    requestAnimationFrame(loop);

    const _tA = _diagLoopTimings ? performance.now() : 0;

    fpsCounter.update(now);
    sceneSetup.beginFrame();

    const frameDelta = (now - lastFrameTime) / 1000;
    lastFrameTime = now;

    // Speed-up never applies to networked sims.
    const speed = (mpPause || mpHost || mpGuest) ? 1 : gameSpeed;

    if (mpPause) mpPause.update(frameDelta);
    // Scaled so a turn-based interval always covers the same game time.
    if (localController) localController.update(frameDelta * speed);

    // Effective pause state: MP pause controller OR local turn controller
    // OR the SP Space-bar flag. In MP the controller owns it; in SP the
    // local isPaused flag does.
    let effectivePaused;
    if (mpPause) effectivePaused = mpPause.isPaused();
    else effectivePaused = isPaused;
    if (localController && localController.isPaused()) effectivePaused = true;
    // Nothing can be seen without a GL context. A networked battle goes on.
    if (sceneSetup.contextLost && !mpPause) effectivePaused = true;

    const visualDelta = effectivePaused ? 0 : frameDelta * speed;
    // Turn-based owns the pause state, so only the speed buttons show there.
    speedControl.sync(
      battleActive && !mpPause && !mpHost && !mpGuest,
      gameSpeed, effectivePaused, !localTurnBasedActive,
      localController ? armyBarRedElement : null);

    // SP "PAUSED" indicator is suppressed in turn-based local MP. The sim
    // is legitimately frozen during every coin toss and every player's
    // turn, but showing "PAUSED" during those phases reads as a stuck
    // game — especially with Space disabled. The local controller's own
    // HUD banner already names the phase.
    const showSPPause = effectivePaused && !localTurnBasedActive;
    pauseIndicator.classList.toggle('hidden', !showSPPause);

    // One-shot cleanup on the frame effective pause flips on. Currently
    // only the commit flashes: they freeze in place while paused (the
    // fade timer only advances on a non-zero visual delta) and read as
    // stuck UI rather than feedback, so they are removed rather than
    // allowed to linger. A flash issued WHILE paused is unaffected —
    // that one was just shown and its fade resumes on unpause.
    if (effectivePaused && !lastEffectivePaused) {
      orderPreviewView.clearFlashes();
    }
    lastEffectivePaused = effectivePaused;

    // Local MP: army bars appear / disappear with the turn cycle. Blue
    // bar is the existing bottom bar; red bar is the added top bar.
    if (localController) {
      const lst = localController.getState();
      armyBarElement.style.display = lst.showBlueBar ? '' : 'none';
      if (armyBarRedElement) {
        armyBarRedElement.style.display = lst.showRedBar ? '' : 'none';
      }

      // Turn-coin indicator below the Restart button. Shown only when a
      // player is actively taking their turn — activeTeamId is null
      // during interval, coin-toss, and post-battle phases, so the coin
      // disappears by itself at those moments.
      if (turnCoinIndicatorEl) {
        if (lst.activeTeamId) {
          const isBlue = lst.activeTeamId === 'blue';
          turnCoinIndicatorEl.textContent = isBlue ? 'P1' : 'P2';
          turnCoinIndicatorEl.style.background = isBlue
            ? 'radial-gradient(circle at 35% 30%, #4a80b8 0%, #1e3a52 100%)'
            : 'radial-gradient(circle at 35% 30%, #b84a4a 0%, #521e1e 100%)';
          turnCoinIndicatorEl.style.display = 'flex';

          // Recompute position each visible frame. getBoundingClientRect
          // on two small elements is cheap, and it keeps the coin under
          // the speed buttons, centred on Restart, even if the top bar
          // reflows.
          const r = restartButton.getBoundingClientRect();
          const below = speedControl.el.getBoundingClientRect().bottom || r.bottom;
          turnCoinIndicatorEl.style.left = (r.left + r.width / 2 - 20) + 'px';
          turnCoinIndicatorEl.style.top = (below + 6) + 'px';
        } else {
          turnCoinIndicatorEl.style.display = 'none';
        }
      }
    }

    powerBalanceView.show();
    powerBalanceView.update(simulation.units);
    powerBalanceView.tick();
    if (campaignBonusIndicator) campaignBonusIndicator.textContent = `${fastBattleBonus(simulation._tick)} gold`;

    cameraController.update(frameDelta);
    orderPreviewView.update(visualDelta);

    // Ctrl-held order-destination reveal. For every CONTROLLABLE unit
    // with a pending order (move or attack), draw the same formation
    // ghost markers the drag preview uses, at the unit's CURRENT order
    // destination and current formation width. Reads live state each
    // frame, so the reveal tracks a moving attack target and reflects a
    // fresh order the instant it is issued.
    //
    // Scope is every controllable unit, not just the selected ones —
    // the reveal is a battlefield-wide "what are my army's orders?"
    // overlay. Selected units are tinted blue, unselected pale cyan, so
    // the player can still read at a glance which orders belong to their
    // current selection. Non-controllable (enemy) units are skipped:
    // showing AI order destinations would leak intent.
    //
    // Skipped during a live drag: the drag preview is already showing
    // the pending formation at the drag's own destination, and painting
    // both reads as garbage.
    if (selectionController.ctrlKeyDown &&
        !orderDragController.isOrderDragging) {
      const markers = [];
      for (const u of simulation.units) {
        if (!selectionController.isControllable(u)) continue;
        const dest = u.getOrderDestination(simulation.unitsById);
        if (!dest) continue;
        const isSelected = selectionController.selectedUnits.has(u);
        const slots = u.previewFormationSlots(
          dest.x, dest.z, dest.facing, dest.width
        );
        for (const s of slots) {
          markers.push({
            x: s.x, z: s.z, facing: dest.facing, selected: isSelected
          });
        }
      }
      orderPreviewView.showOrderDestinations(markers);
    } else {
      orderPreviewView.hideOrderDestinations();
    }

    if (mpDeploymentPhase && mpDeploymentPhase.isActive()) {
      mpDeploymentPhase.update(frameDelta);
    }

    const _tB = _diagLoopTimings ? performance.now() : 0;

    let meleeEvents = [];
    let rangedEvents = [];
    // Speed 1 keeps the original one-tick-per-interval pacing. At any other
    // speed a time accumulator runs zero or more ticks per frame (capped so
    // a slow frame cannot snowball).
    let tickCount = 0;
    if (effectivePaused || speed === 1) {
      speedTickDebt = 0;
      if (!effectivePaused && now - lastTickTime >= tickIntervalMs) {
        lastTickTime = now;
        tickCount = 1;
      }
    } else {
      speedTickDebt += Math.min(frameDelta, 0.1) * 1000 * speed;
      lastTickTime = now;
      while (speedTickDebt >= tickIntervalMs && tickCount < speed * 2) {
        speedTickDebt -= tickIntervalMs;
        tickCount++;
      }
      if (speedTickDebt > tickIntervalMs) speedTickDebt = tickIntervalMs;
    }
    let anyTicked = false;
    const tickStart = performance.now();
    for (let i = 0; i < tickCount; i++) {
      // At high speed a big battle cannot always keep up: run fewer ticks
      // rather than let the frame rate collapse.
      if (i > 0 && performance.now() - tickStart > MAX_TICK_MS_PER_FRAME) break;
      const ticked = battleFlow.step();
      if (ticked) battleRenderer.noteSimTick();
      if (ticked) {
        anyTicked = true;
        const melee = simulation.combatResolutionSystem.drainEvents();
        const ranged = simulation.projectileSystem.drainEvents();
        meleeEvents = meleeEvents.length ? meleeEvents.concat(melee) : melee;
        rangedEvents = rangedEvents.length ? rangedEvents.concat(ranged) : ranged;
      } else {
        break;
      }
    }
    if (anyTicked) {
      // Arm the HUD's sim-tick notification. The registry consumes
      // this in the hudView.update() call below and runs its per-unit
      // diffs exactly once per tick — not once per render frame. The
      // arrays are shared read-only with the renderer; no consumer
      // mutates them.
      SfxManager.playEvents(meleeEvents, rangedEvents);
      hudView.notifySimTick(meleeEvents, rangedEvents);

      if (mpHost) mpHost.afterTick();
    }

    const _tC = _diagLoopTimings ? performance.now() : 0;

    let allSoldiers = simulation.getAllSoldiers();
    const hiddenTeam = (mpDeploymentPhase && mpDeploymentPhase.isActive())
      ? mpDeploymentPhase.getHiddenTeamId()
      : null;
    if (hiddenTeam) {
      allSoldiers = allSoldiers.filter(s => s.teamId !== hiddenTeam);
    }
    // allSoldiersById is built lazily below: only the debug HUD reads it.
    const projectiles = simulation.projectileSystem.getActiveProjectiles();

    battleRenderer.syncWithSimulation(
      allSoldiers,
      simulation.unitsById,
      meleeEvents,
      rangedEvents,
      projectiles,
      visualDelta,
      !simulation.deploymentPhase?.isActive()
    );
    // The HUD is only meaningful while a debug target is selected. When
    // hudToggle is hidden (no debug target), skip the whole update — the
    // panel's per-unit registry diffs and text build are not free, and
    // nothing the player can see would change.
    if (hudToggle.style.display !== 'none') {
      // Reuse the sim's per-tick id map when it covers the same soldiers (not in
      // guest mirror mode, not while a team is hidden). Building a fresh Map of
      // every soldier each frame is a big allocation with 1k soldiers.
      const simById = simulation._soldiersById;
      const allSoldiersById = simById.size === allSoldiers.length
        ? simById
        : new Map(allSoldiers.map(s => [s.id, s]));
      hudView.update(simulation.units, allSoldiersById, selectionController.selectedUnits);
    }
    armyBarView.update(simulation.units);
    if (armyBarRedView) armyBarRedView.update(simulation.units);
    commandBarView.update(selectionController.selectedUnits);
    if (terrainView) terrainView.syncPaths(simulation.unitsById);
    battleRenderer.render();

    if (!loadingDone) {
      loadingDone = true;
      LoadingScreen.hide();
    }

    const _tD = _diagLoopTimings ? performance.now() : 0;
    _recordLoopTimings(_tB - _tA, _tC - _tB, _tD - _tC);
  }

  requestAnimationFrame(loop);
}

// --- Same-device launcher -------------------------------------------------

// Called by LocalMultiplayerSetup when the player clicks Start Battle.
// Builds the scenario from either a PlayableScenarios entry or a
// previously configured custom roster, then hands off to startScenario
// with a local role.
function startLocalMultiplayerBattle(config) {
  menuElement.classList.add('hidden');
  ActiveScenario.clear();
  ActiveCustomBattle.clear();
  CampaignState.clear();

  let scenario;
  if (config.customRosters) {
    scenario = buildCustomScenario(
      config.customRosters.blueRoster,
      config.customRosters.redRoster,
      'blue', // both teams are human: the "player" team is always blue
      null,
      config.customRosters.biome || 'auto',
      config.customRosters.ruinType || 'random'
    );
  } else {
    scenario = PlayableScenarios.find(s => s.id === config.scenarioId);
    if (!scenario) {
      // Unresolvable force source. Clear the persistence slot so a
      // boot-resume with a stale scenarioId does not loop through this
      // failure on every reload — the slot survives only while it can
      // actually be rebuilt.
      ActiveLocalMultiplayer.clear();
      menu.show();
      return;
    }
  }

  // Persist the config so a hard refresh re-enters local MP with the
  // same forces and mode. Written only AFTER the scenario resolved, so
  // a bad payload cannot survive as a persisted slot. The stored shape
  // is exactly the config LocalMultiplayerSetup builds, which is also
  // what startLocalMultiplayerBattle consumes — so resume flows through
  // the same code path as a fresh launch with no adapter needed.
  ActiveLocalMultiplayer.set({
    mode: config.mode,
    intervalSeconds: config.intervalSeconds,
    scenarioId: config.scenarioId,
    customRosters: config.customRosters
  });

  startScenario(scenario, undefined, {
    role: 'local',
    localMode: config.mode,
    localIntervalSeconds: config.intervalSeconds
  });
}

// --- Multiplayer launcher -------------------------------------------------

function otherTeamId(teamId) {
  if (teamId === 'blue') return 'red';
  if (teamId === 'red') return 'blue';
  return null;
}

// Called by MPLobby once both peers have readied and the match scenario
// has been built on both ends. main.js takes over from here.
function startMultiplayerBattle(info) {
  const {
    session,
    scenario,
    deploymentSeconds,
    pauseMode,
    terrainSeed,
    terrainPreset,
    playerTeamId,
    otherTeamId: peerTeamId
  } = info;

  menuElement.classList.add('hidden');
  ActiveScenario.clear();
  ActiveCustomBattle.clear();
  CampaignState.clear();

  startScenario(scenario, undefined, {
    role: session.role,          // 'host' | 'guest'
    session,
    playerTeamId,
    otherTeamId: peerTeamId,
    terrainSeed,
    terrainPreset,
    deploymentSeconds,
    pauseMode
  });
}

// --- Boot -----------------------------------------------------------------

const sagaSave = SagaState.load();
const campaign = CampaignState.load();
// True when the player chose "Save & Exit" from a campaign battle. In
// that case boot must NOT auto-launch the battle — it must show the
// menu and wait for the player to click Campaign → Continue. Set by
// saveCampaignAndExit; cleared by any path that actually starts a
// battle (launchCampaignBattle / CampaignFlow.onEnterBattle).
const campaignPaused = CampaignSession.isPaused();
// An explicitly launched custom battle takes precedence over saved campaigns.
const activeCustomBattle = ActiveCustomBattle.load();

if (!activeCustomBattle && sagaSave && sagaSave.phase === 'battle' && sagaSave.battle && !sagaSave.pausedInBattle) {
  launchSagaBattle(sagaSave);
} else if (!activeCustomBattle && campaign && !campaignPaused) {
  if (campaign.phase === 'battle') {
    launchCampaignBattle(campaign);
  } else {
    campaignFlow.resume(campaign);
  }
} else if (!activeCustomBattle && campaign && campaignPaused) {
  // Player intentionally exited — show the menu. The campaign slot is
  // intact and reachable via Campaign → Continue.
  menu.show();
} else {
  // Keep a saved campaign's pause flag while resuming a custom battle.
  // Without a campaign the flag is stale and can be cleared.
  if (!campaign) CampaignSession.clearPaused();

  const localMP = ActiveLocalMultiplayer.load();
  const activeScenarioId = ActiveScenario.get();
  const baseScenario = activeScenarioId
    ? PlayableScenarios.find(s => s.id === activeScenarioId)
    : null;
  // Non-null only when the last launch came from ScenarioMenu's
  // "Custom player setup" path — i.e. a resolved copy whose
  // playerTeamId / aiTeamIds / aiTierByTeamId were overridden from the
  // author-declared defaults. Merged over the base entry so Ctrl+R (and
  // the Restart button) resume the SAME customized battle, not the
  // author default.
  //
  // Without this merge, a both-AI (spectator) launch silently reverted
  // to player-vs-AI on reload: boot looked up the base PlayableScenarios
  // entry, which carries playerTeamId 'blue'. The persisted overrides
  // are what carry the actual role selection across the reload.
  const scenarioOverrides = activeScenarioId
    ? ActiveScenario.getOverrides()
    : null;
  const customBattle = baseScenario ? null : activeCustomBattle;

  if (localMP) {
    // Hard-refresh resume of a same-device battle. Routed through the
    // normal local launcher rather than duplicated here, so the force
    // source, mode, and interval are resolved through exactly one code
    // path — the same one the setup panel's Start Battle button uses.
    startLocalMultiplayerBattle(localMP);
  } else if (baseScenario && scenarioOverrides) {
    // Customized scenario — merge and launch. Base supplies
    // name/description/camera hints/build(); overrides supply
    // playerTeamId / aiTeamIds / aiTierByTeamId. Both Ctrl+R and the
    // Restart button take this branch identically, matching the plain
    // scenario behaviour below (restarting a battle resumes it).
    startScenario({ ...baseScenario, ...scenarioOverrides });
  } else if (baseScenario) {
    // Plain scenario, either Ctrl+R or Restart — resume as before.
    startScenario(baseScenario);
  } else if (customBattle) {
    // Pass playerTeamId through VERBATIM — do NOT use `?? 'blue'` here.
    // `null` is a meaningful value for this field: it means spectator
    // mode (both teams AI), which is a valid Custom Battle setup. A
    // nullish-coalescing fallback collapses spectator back to blue on
    // every Restart-button reload, silently turning a 2-AI battle into
    // a player-vs-AI one.
    //
    // buildCustomScenario already normalises this argument correctly
    // (blue / red / null), and treats an older save's `undefined` as
    // blue — so passing the raw value through is safe for every payload
    // shape in storage.
    startScenario(buildCustomScenario(
      customBattle.blueRoster,
      customBattle.redRoster,
      customBattle.playerTeamId,
      customBattle.aiTierByTeamId || null,
      // Terrain override survives a Restart. Older payloads predate this
      // field; 'auto' is the correct default for them.
      customBattle.biome || 'auto',
      // Ruin archetype override. Same reasoning as biome above; older
      // payloads fall back to 'random' (seed-derived archetype).
      customBattle.ruinType || 'random'
    ));
  } else {
    if (activeScenarioId) ActiveScenario.clear();
    menu.show();
  }
}

// The page was reloaded with Model View open: reopen it on top.
if (ModelViewerSession.load()) modelViewer.open();

// Boot complete. The battle-resume path has already removed #bootLoading
// synchronously inside LoadingScreen._ensure() (called from
// startScenario's first line). The menu path did not touch it — remove
// the placeholder now so the main menu is visible underneath it.
{
  const boot = document.getElementById('bootLoading');
  if (boot && boot.parentNode) boot.parentNode.removeChild(boot);
}
