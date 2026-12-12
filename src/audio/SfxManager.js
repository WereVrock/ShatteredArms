// Battle sound effects: recorded samples (SfxCatalog.js) with a procedural
// WebAudio fallback built from noise bursts, filters and oscillators.
//
// Usage: SfxManager.init() once, then SfxManager.playEvents(events, ranged)
// with the melee / ranged event arrays drained from the sim each frame.
// Events carry no positions, so loudness follows how many of a kind arrive
// in one frame (square-root scaled, capped), and each kind is rate-limited
// so a big melee reads as a roar instead of a machine gun.
//
// Settings: sfxEnabled (bool), sfxVolume (0..1), sfxDisabled (file ids) in SettingsStore.
import { SettingsStore } from '../ui/settings/SettingsStore.js';
import { SFX_FILES, synthId } from './SfxCatalog.js';

const MAX_VOICES = 28;
const MIN_GAP_MS = { hit: 45, block: 60, death: 220, fire: 70, thud: 80, stagger: 120, break: 150 };

// Recorded samples (SfxCatalog.js, sounds/CREDITS.txt). Loaded after the
// first gesture; until a group has an enabled, decoded file, the synthesised
// sound below is the fallback. Files and fallbacks listed in the
// sfxDisabled setting are skipped (switched on/off in sfx-test.html).
const SAMPLE_URL = new URL('../../sounds/', import.meta.url);
const FILES_OF = {};
for (const f of SFX_FILES) (FILES_OF[f.group] || (FILES_OF[f.group] = [])).push(f.id);
// Per-group gain and playback-rate spread.
const SAMPLE_MIX = {
  hit: { gain: 0.9, rate: 0.1 }, arrowHit: { gain: 0.8, rate: 0.08 },
  fire: { gain: 0.6, rate: 0.08 }, block: { gain: 0.7, rate: 0.1 },
  death: { gain: 0.45, rate: 0.12 }, break: { gain: 0.7, rate: 0.08 },
  thud: { gain: 0.8, rate: 0.1 }
};
// id -> { buf, norm } once decoded; norm evens out loudness between sources.
const buffers = {};
const loading = {};
let samplesRequested = false;

function disabledSet() {
  const d = SettingsStore.get().sfxDisabled;
  return new Set(Array.isArray(d) ? d : []);
}

function loadFile(id) {
  if (loading[id]) return loading[id];
  return (loading[id] = fetch(new URL(id + '.mp3', SAMPLE_URL))
    .then(r => r.arrayBuffer())
    .then(b => ctx.decodeAudioData(b))
    .then(buf => {
      let peak = 0;
      for (let c = 0; c < buf.numberOfChannels; c++) {
        const d = buf.getChannelData(c);
        for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; }
      }
      buffers[id] = { buf, norm: peak > 0 ? Math.min(4, Math.max(0.5, 0.9 / peak)) : 1 };
      return buffers[id];
    })
    .catch(() => null));
}

function loadSamples() {
  if (samplesRequested || !ctx) return;
  samplesRequested = true;
  const off = disabledSet();
  for (const f of SFX_FILES) if (!off.has(f.id)) loadFile(f.id);
}

function startBuffer(entry, group, amp, rateMul = 1) {
  const mix = SAMPLE_MIX[group] || { gain: 0.7, rate: 0.08 };
  const src = ctx.createBufferSource();
  src.buffer = entry.buf;
  src.playbackRate.value = rateMul * (1 + (Math.random() * 2 - 1) * mix.rate);
  const g = ctx.createGain();
  g.gain.value = mix.gain * entry.norm * amp;
  src.connect(g); g.connect(master);
  src.start();
  voices++;
  src.onended = () => { voices--; };
}

// Returns true when a recorded sample played.
function playSample(group, amp, off) {
  const ids = (FILES_OF[group] || []).filter(id => buffers[id] && !off.has(id));
  if (!ids.length) return false;
  startBuffer(buffers[ids[(Math.random() * ids.length) | 0]], group, amp);
  return true;
}

function playSound(name, amp) {
  const off = disabledSet();
  if (playSample(name, amp, off)) return;
  if (!off.has(synthId(name))) SOUNDS[name](amp);
}

let ctx = null;
let master = null;
let noiseBuf = null;
let voices = 0;
let unlocked = false;
const lastPlay = {};

function settings() {
  const s = SettingsStore.get();
  const master = typeof s.masterVolume === 'number' ? s.masterVolume : 1;
  const vol = typeof s.sfxVolume === 'number' ? s.sfxVolume : 0.6;
  return { on: s.sfxEnabled !== false, vol: vol * master };
}

function ensureCtx() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp);
  comp.connect(ctx.destination);
  const len = ctx.sampleRate;
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  applyVolume();
  return ctx;
}

function applyVolume() {
  if (!master) return;
  const { on, vol } = settings();
  master.gain.value = on ? vol * 0.5 : 0;
}

function end(node, t) {
  voices++;
  node.onended = () => { voices--; };
  node.stop(t);
}

// Filtered noise burst with an exponential frequency sweep.
function noise(type, f0, f1, q, dur, gain, delay = 0) {
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loopStart = Math.random() * 0.5;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t, Math.random() * 0.5);
  end(src, t + dur + 0.02);
}

function tone(wave, f0, f1, dur, gain, delay = 0) {
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  o.type = wave;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master);
  o.start(t);
  end(o, t + dur + 0.02);
}

const j = (v, spread = 0.15) => v * (1 + (Math.random() * 2 - 1) * spread);

const SOUNDS = {
  // Blade or spear on flesh.
  hit(a) {
    noise('bandpass', j(2800), 1100, 1.2, 0.09, 0.5 * a);
    tone('sine', j(150), 55, 0.12, 0.45 * a);
  },
  // Arrow striking a body: shorter, duller.
  arrowHit(a) {
    noise('lowpass', j(1800), 500, 0.8, 0.06, 0.35 * a);
    tone('sine', j(110), 60, 0.08, 0.3 * a);
  },
  // Weapon on shield: metallic clank (inharmonic pair).
  block(a) {
    const f = j(720, 0.2);
    tone('square', f, f * 0.97, 0.14, 0.12 * a);
    tone('square', f * 1.52, f * 1.5, 0.1, 0.09 * a);
    noise('highpass', 3500, 2500, 0.7, 0.05, 0.3 * a);
  },
  break(a) {
    noise('bandpass', 1500, 300, 0.8, 0.28, 0.6 * a);
    tone('sawtooth', 420, 90, 0.22, 0.2 * a);
  },
  // Soldier falls: low groan-thud.
  death(a) {
    tone('sawtooth', j(190), 70, 0.28, 0.12 * a);
    noise('lowpass', 700, 200, 0.7, 0.22, 0.25 * a);
  },
  // Bow twang + string whoosh.
  fire(a) {
    tone('triangle', j(340), 140, 0.09, 0.18 * a);
    noise('bandpass', 3400, 1600, 1.5, 0.14, 0.2 * a, 0.01);
  },
  // Knockdown / charge impact.
  thud(a) {
    tone('sine', j(95), 38, 0.24, 0.8 * a);
    noise('lowpass', 500, 120, 0.7, 0.18, 0.4 * a);
  }
};

function trigger(name, count) {
  if (voices > MAX_VOICES) return;
  const now = performance.now();
  const gap = MIN_GAP_MS[name === 'arrowHit' ? 'hit' : name] ?? 60;
  if (now - (lastPlay[name] || 0) < gap) return;
  lastPlay[name] = now;
  const amp = Math.min(1, 0.45 + 0.2 * Math.sqrt(count));
  playSound(name, amp);
}

export const SfxManager = {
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
  },

  // For the sound test page.
  names: Object.keys(SOUNDS),
  files: SFX_FILES,
  synthId,
  _ready() {
    if (!ensureCtx()) return false;
    loadSamples();
    if (ctx.state === 'suspended') ctx.resume();
    applyVolume();
    return true;
  },
  // Plays one sound as the game would (random enabled file, else synth).
  preview(name) {
    if (this._ready()) playSound(name, 1);
  },
  // Plays one file by id (or synthId(group)), even when it is disabled.
  previewFile(id) {
    if (!this._ready()) return;
    if (id.startsWith('synth:')) { SOUNDS[id.slice(6)](1); return; }
    const f = SFX_FILES.find(x => x.id === id);
    if (f) loadFile(id).then(entry => { if (entry) startBuffer(entry, f.group, 1, 1); });
  },
  // Switches a file (or synth fallback) on or off; persisted in settings.
  setEnabled(id, on) {
    const off = disabledSet();
    if (on) off.delete(id); else off.add(id);
    SettingsStore.set('sfxDisabled', [...off]);
    if (on && ctx && samplesRequested && !id.startsWith('synth:')) loadFile(id);
  },
  isEnabled(id) { return !disabledSet().has(id); },

  // melee and ranged are the event arrays drained from the sim this frame.
  playEvents(melee, ranged) {
    if (!ctx || ctx.state !== 'running' || !master || !settings().on) return;
    const c = { hit: 0, arrowHit: 0, block: 0, death: 0, fire: 0, thud: 0, break: 0 };
    for (const e of melee) {
      switch (e.type) {
        case 'hit': c.hit++; break;
        case 'block': case 'brace': case 'braceCounter': c.block++; break;
        case 'death': c.death++; break;
        case 'shieldBreak': c.break++; break;
        case 'knockdown': c.thud++; break;
      }
    }
    for (const e of ranged) {
      switch (e.type) {
        case 'fire': c.fire++; break;
        case 'hit': c.arrowHit++; break;
        case 'block': c.block++; break;
        case 'death': c.death++; break;
        case 'shieldBreak': c.break++; break;
      }
    }
    for (const k in c) if (c[k] > 0) trigger(k, c[k]);
  }
};
