// ===== GraphicsBenchmarkScreen.js =====
// First-launch (and manually re-runnable) quick device test: renders a
// formation of real soldiers at the Medium preset's cost for ~1.5s, times
// the frames, and applies whichever preset the measured fps calls for —
// aiming to land the player at or above a 30fps floor without them having
// to find the graphics menu themselves.
//
// Built the same way ModelViewer drives a standalone preview scene
// (FormationFactory + SoldierView + ContactShadowView, no simulation), but
// stripped to just what the timing run needs: no camera orbit, no
// unit/race pickers, one fixed formation.
import * as THREE from 'three';
import { FormationFactory } from '../sim/FormationFactory.js';
import { SoldierView } from '../render/SoldierView.js';
import { UnitTypes } from '../config/UnitTypes.js';
import { ContactShadowView } from '../render/ContactShadowView.js';
import { watchContextLoss } from '../render/ContextRecovery.js';
import { SettingsStore } from './settings/SettingsStore.js';

const FACING = Math.PI / 2;
const SOLDIER_COUNT = 96;
const MEDIUM_SHADOW_MAP_SIZE = 1024;   // matches SHADOW_MAP_SIZES.medium in SceneSetup.js
const MEDIUM_TIER = 1;                 // matches PRESETS.medium.modelDetail in SettingsStore.js
const WARMUP_MS = 350;                 // let the GPU/driver settle before sampling
const SAMPLE_MS = 1300;

// Measured-fps -> preset. Thresholds sit above the 30fps floor the slower
// tiers target, because this synthetic scene is lighter than a real battle
// (one unit, no terrain decoration, no UI) — a device that barely clears a
// threshold here would likely dip below it once a real battle is busier.
function pickPreset(fps) {
  if (fps < 20) return 'ultraLow';
  if (fps < 35) return 'low';
  if (fps < 70) return 'medium';
  return 'high';   // 'max' is manual only: no LOD, far heavier than this test scene
}

export class GraphicsBenchmarkScreen {
  constructor() {
    this._root = null;
    this._raf = null;
  }

  // onDone() is called exactly once, whether the test ran to completion or
  // the player skipped it. Callers should not call show() again until then.
  show({ onDone } = {}) {
    if (this._root) return;
    this._onDone = onDone || null;
    this._finished = false;
    this._buildDom();
    this._buildScene();
    this._buildFormation();
    this._frames = 0;
    this._start = null;
    this._last = performance.now();
    this._raf = requestAnimationFrame((t) => this._frame(t));
  }

  _finish(resultText) {
    if (this._finished) return;
    this._finished = true;
    if (resultText) this._statusEl.textContent = resultText;
    const close = () => this._close();
    // Brief pause so the player can read what was picked, when there is
    // something to read (skip closes immediately with no text).
    if (resultText) setTimeout(close, 900);
    else close();
  }

  _close() {
    if (!this._root) return;
    cancelAnimationFrame(this._raf);
    this._raf = null;
    for (const v of this._views) v.dispose(this._scene);
    this._views = [];
    window.removeEventListener('resize', this._onResize);
    if (this._unwatch) this._unwatch();
    this._renderer.dispose();
    this._root.remove();
    this._root = null;
    const onDone = this._onDone;
    this._onDone = null;
    if (onDone) onDone();
  }

  _skip() {
    SettingsStore.set('hasRunGraphicsBenchmark', true);
    this._finish(null);
  }

  // --- DOM -----------------------------------------------------------------

  _buildDom() {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed;inset:0;z-index:9500;background:#9ab4d0;' +
      'font-family:inherit;color:#e8dcc0;user-select:none;touch-action:none';
    this._canvas = document.createElement('canvas');
    this._canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
    root.appendChild(this._canvas);

    const panel = document.createElement('div');
    panel.style.cssText = 'position:absolute;left:50%;bottom:36px;transform:translateX(-50%);' +
      'width:min(420px,88vw);box-sizing:border-box;padding:16px 20px;display:flex;' +
      'flex-direction:column;align-items:center;gap:10px;text-align:center;' +
      'background:rgba(20,16,12,0.88);border:2px solid #6a4a1e;border-radius:8px';

    const title = document.createElement('div');
    title.textContent = 'Checking your device';
    title.style.cssText = 'font-weight:bold;font-size:16px;color:#d8b878';
    panel.appendChild(title);

    this._statusEl = document.createElement('div');
    this._statusEl.textContent = 'Measuring how fast this device renders a battle…';
    this._statusEl.style.cssText = 'font-size:13px;opacity:0.9';
    panel.appendChild(this._statusEl);

    const skip = document.createElement('button');
    skip.type = 'button';
    skip.textContent = 'Skip (keep current settings)';
    skip.style.cssText = 'padding:8px 14px;background:#3a2c1a;color:#e8dcc0;' +
      'border:1px solid #b08848;border-radius:4px;font-size:14px;cursor:pointer';
    skip.addEventListener('click', () => this._skip());
    panel.appendChild(skip);

    root.appendChild(panel);
    document.body.appendChild(root);
    this._root = root;

    this._onResize = () => this._resize();
    window.addEventListener('resize', this._onResize);
  }

  // --- scene -----------------------------------------------------------------

  _buildScene() {
    this._renderer = new THREE.WebGLRenderer({
      canvas: this._canvas, antialias: true, powerPreference: 'high-performance'
    });
    this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this._renderer.shadowMap.enabled = true;
    this._renderer.shadowMap.type = THREE.PCFShadowMap;
    this._unwatch = watchContextLoss(this._canvas, { onRestored: () => {} });

    this._scene = new THREE.Scene();
    const sky = new THREE.Color(0x9ab4d0);
    this._scene.background = sky;
    this._scene.fog = new THREE.Fog(sky, 60, 220);
    this._camera = new THREE.PerspectiveCamera(42, 1, 0.1, 600);
    this._camera.position.set(0, 7, 16);
    this._camera.lookAt(0, 0.6, 0);

    this._scene.add(new THREE.HemisphereLight(0xbcd4ee, 0x4a5a30, 0.9));
    this._sun = new THREE.DirectionalLight(0xfff2d6, 1.15);
    this._sun.castShadow = true;
    const E = 14;
    Object.assign(this._sun.shadow.camera, { left: -E, right: E, top: E, bottom: -E, near: 1, far: 120 });
    this._sun.shadow.mapSize.set(MEDIUM_SHADOW_MAP_SIZE, MEDIUM_SHADOW_MAP_SIZE);
    this._sun.shadow.bias = -0.0005;
    this._sun.shadow.normalBias = 0.02;
    this._sun.position.set(-6, 25, -9);
    this._sun.target.position.set(0, 0, 0);
    this._scene.add(this._sun, this._sun.target);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400),
      new THREE.MeshLambertMaterial({ color: 0x4a6432 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this._scene.add(ground);

    this._contact = new ContactShadowView(this._scene);
    this._resize();
  }

  _resize() {
    if (!this._root) return;
    const w = this._root.clientWidth || window.innerWidth;
    const h = this._root.clientHeight || window.innerHeight;
    this._renderer.setSize(w, h, false);
    this._camera.aspect = w / h;
    this._camera.updateProjectionMatrix();
  }

  _buildFormation() {
    const unit = FormationFactory.createUnitWithCount({
      id: 'graphics-benchmark',
      teamId: 'blue',
      unitTypeDef: UnitTypes.swordsman,
      originX: 0,
      originZ: 0,
      facing: FACING,
      count: SOLDIER_COUNT,
      spacing: 0.9
    });
    this._soldiers = unit.soldiers.slice();
    let cx = 0, cz = 0;
    for (const s of this._soldiers) { cx += s.pos.x; cz += s.pos.z; }
    cx /= this._soldiers.length || 1; cz /= this._soldiers.length || 1;

    this._views = [];
    this._offsets = [];
    for (const s of this._soldiers) {
      const off = { x: s.pos.x - cx, z: s.pos.z - cz };
      this._offsets.push(off);
      s.pos.x = off.x; s.pos.z = off.z;
      s.facing = FACING;
      s.gaitRunning = true;
      const view = new SoldierView(s, this._scene);
      view._maybeUpdateLod = () => {};
      if (view._tier !== MEDIUM_TIER) view._buildModel(MEDIUM_TIER);
      this._views.push(view);
    }
  }

  // --- frame -----------------------------------------------------------------

  _frame(now) {
    if (!this._root) return;
    this._raf = requestAnimationFrame((t) => this._frame(t));
    if (this._start === null) this._start = now;
    const elapsed = now - this._start;
    const dt = Math.min(0.1, (now - this._last) / 1000);
    this._last = now;

    for (const s of this._soldiers) s.pos.x += 1.2 * dt;
    for (const v of this._views) v.sync(this._camera.position, EMPTY, dt);
    this._contact.update(null, this._soldiers, { x: 0, z: 0 }, () => 0);
    this._renderer.render(this._scene, this._camera);

    if (elapsed > WARMUP_MS) this._frames++;
    if (elapsed - WARMUP_MS >= SAMPLE_MS) {
      const fps = this._frames / ((elapsed - WARMUP_MS) / 1000);
      const preset = pickPreset(fps);
      SettingsStore.applyPreset(preset);
      SettingsStore.set('hasRunGraphicsBenchmark', true);
      this._finish(`Set graphics quality to "${preset}" (measured ~${Math.round(fps)} fps).`);
    }
  }
}

const EMPTY = new Map();
