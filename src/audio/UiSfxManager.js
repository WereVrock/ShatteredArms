// UI interaction sounds: button clicks and checkbox/select toggles, with a
// small synth fallback when a sample hasn't decoded yet. Separate from
// SfxManager (battle sound effects) with its own enable/volume settings
// (uiSfxEnabled, uiSfxVolume) — both also scaled by the shared masterVolume.
//
// Usage: UiSfxManager.init() once at boot. Wires its own delegated
// listeners (click on buttons, change on checkboxes/selects), so no other
// file needs to call play() for everyday UI sounds.
import { SettingsStore } from '../ui/settings/SettingsStore.js';
import { UI_SFX_FILES } from './UiSfxCatalog.js';

const SAMPLE_URL = new URL('../../sounds/', import.meta.url);
const FILES_OF = {};
for (const f of UI_SFX_FILES) (FILES_OF[f.group] || (FILES_OF[f.group] = [])).push(f.id);

const buffers = {};
const loading = {};
let samplesRequested = false;

let ctx = null;
let master = null;
let unlocked = false;

function masterVol() {
  const v = SettingsStore.get().masterVolume;
  return typeof v === 'number' ? v : 1;
}

function settings() {
  const s = SettingsStore.get();
  const vol = typeof s.uiSfxVolume === 'number' ? s.uiSfxVolume : 0.6;
  return { on: s.uiSfxEnabled !== false, vol: vol * masterVol() };
}

function ensureCtx() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.connect(ctx.destination);
  applyVolume();
  return ctx;
}

function applyVolume() {
  if (!master) return;
  const { on, vol } = settings();
  master.gain.value = on ? vol * 0.6 : 0;
}

function loadFile(id) {
  if (loading[id]) return loading[id];
  return (loading[id] = fetch(new URL(id + '.mp3', SAMPLE_URL))
    .then(r => r.arrayBuffer())
    .then(b => ctx.decodeAudioData(b))
    .then(buf => { buffers[id] = buf; return buf; })
    .catch(() => null));
}

function loadSamples() {
  if (samplesRequested || !ctx) return;
  samplesRequested = true;
  for (const f of UI_SFX_FILES) loadFile(f.id);
}

function playBuffer(buf) {
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = 1 + (Math.random() * 2 - 1) * 0.04;
  const g = ctx.createGain();
  g.gain.value = 0.9;
  src.connect(g); g.connect(master);
  src.start();
}

// Short pitched blip, used only until a group's sample has decoded (or if
// decoding ever fails) — same "never silent" fallback idea as SfxManager.
const FALLBACK_FREQ = { click: 1000, hover: 1400, confirm: 700, error: 220, toggle: 850 };
function playSynth(group) {
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  o.type = group === 'error' ? 'square' : 'sine';
  o.frequency.setValueAtTime(FALLBACK_FREQ[group] || 900, t);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.5, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  o.connect(g); g.connect(master);
  o.start(t);
  o.stop(t + 0.1);
}

function isInteractive(el) {
  return !!(el && el.closest && el.closest('button, [role="button"]'));
}

export const UiSfxManager = {
  init() {
    const unlock = () => {
      if (unlocked) return;
      unlocked = true;
      ensureCtx();
      loadSamples();
      if (ctx && ctx.state === 'suspended') ctx.resume();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    window.addEventListener('touchstart', unlock, { once: true });
    SettingsStore.subscribe(applyVolume);

    // Delegated so every button across every menu/panel gets a click
    // sound without each file calling in. Capture phase so it still
    // fires if a handler elsewhere stops propagation.
    document.addEventListener('click', (e) => {
      if (isInteractive(e.target)) this.play('click');
    }, true);
    document.addEventListener('change', (e) => {
      const el = e.target;
      if (el && (el.tagName === 'SELECT' ||
          (el.tagName === 'INPUT' && el.type === 'checkbox'))) {
        this.play('toggle');
      }
    }, true);
  },

  names: Object.keys(FILES_OF),
  files: UI_SFX_FILES,

  // name is a group ('click' | 'hover' | 'confirm' | 'error' | 'toggle').
  play(name) {
    if (!ensureCtx()) return;
    loadSamples();
    if (!settings().on) return;
    if (ctx.state === 'suspended') ctx.resume();
    const ids = (FILES_OF[name] || []).filter(id => buffers[id]);
    if (ids.length) playBuffer(buffers[ids[(Math.random() * ids.length) | 0]]);
    else playSynth(name);
  }
};
