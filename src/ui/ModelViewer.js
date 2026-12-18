// ===== ModelViewer.js =====
// BETA, temporary. Full-screen viewer: pick any unit type, race look and
// animation, orbit the camera around it. Builds real units through
// FormationFactory and drives real SoldierViews by hand (no simulation), the
// same way MainMenuBattleView's still-image path does.
import * as THREE from 'three';
import { FormationFactory } from '../sim/FormationFactory.js';
import { SoldierView } from '../render/SoldierView.js';
import { UnitTypes } from '../config/UnitTypes.js';
import { ANIMATIONS, detectAnimations, playAnimation, moveSpeedOf, resetPose } from '../render/AnimationCatalog.js';
import { raceOf } from '../config/RaceConfig.js';
import { animatedEnabled } from '../campaign/UnitFamilies.js';
import { watchContextLoss } from '../render/ContextRecovery.js';
import { ContactShadowView } from '../render/ContactShadowView.js';
import { GraphicsMode } from '../render/GraphicsMode.js';
import { LOD_TIER_NAMES } from '../render/LodConfig.js';
import { ModelViewerSession } from './ModelViewerSession.js';
import { baseSizeFor } from '../scenarios/RosterScaling.js';

const LIGHT_GAIN = (parseInt(THREE.REVISION, 10) >= 155) ? Math.PI : 1;
const FACING = Math.PI / 2;            // +X
const SPACING = 0.9;
const TILE = 4;                        // ground checker tile (world units)
const WRAP = TILE * 10;                // seamless wrap distance for walking

const FORMATIONS = [
  { id: 1, label: '1 soldier' },
  { id: 9, label: '9 soldiers' },
  { id: 0, label: 'Full unit x1' },
  { id: -2, label: 'Full unit x2' },
  { id: -3, label: 'Full unit x3' }
];

// Every unit, filed under its race (the skeleton faction is a race of its own).
function unitList() {
  const out = [];
  for (const [key, t] of Object.entries(UnitTypes)) {
    if (!t || !(t.baseHp > 0)) continue;
    // Animated units only with the experimental-features setting on.
    if (t.race === 'animated' && !animatedEnabled()) continue;
    const label = t.displayName || t.name || key;
    const race = raceOf(t);
    // Free Folk are human but not Professionals: their own heading.
    const freeFolk = key.startsWith('freeFolk') || key === 'commanderFreeFolk';
    out.push({ key, def: t, label, raceId: freeFolk ? 'freeFolk' : race.id, raceLabel: freeFolk ? 'Free Folk' : null });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}

function raceList(units) {
  const seen = new Map();
  for (const u of units) {
    if (seen.has(u.raceId)) continue;
    const name = u.raceLabel || raceOf(u.def).displayName || u.raceId;
    seen.set(u.raceId, { id: u.raceId, label: name });
  }
  return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label));
}

function checkerTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#56713a'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#4a6432'; g.fillRect(0, 0, 32, 32); g.fillRect(32, 32, 32, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  return t;
}

export class ModelViewer {
  constructor() {
    this._root = null;
    this._raf = null;
  }

  open({ onClose } = {}) {
    if (this._root) return;
    this._onClose = onClose || null;
    this._units = unitList();
    this._races = raceList(this._units);
    const first = this._units.find(u => u.key === 'swordsman') || this._units[0];
    this._state = {
      raceId: first.raceId,
      unitId: first.key,
      team: 'blue',
      formation: 1,
      anim: 'idle',
      tier: GraphicsMode.modelDetail
    };
    // After a reload, pick up where the viewer was (unless that race is gone).
    const saved = ModelViewerSession.load();
    if (saved && this._races.some(r => r.id === saved.raceId)) Object.assign(this._state, saved);
    this._available = ANIMATIONS;
    this._views = [];
    this._soldiers = [];
    this._offsets = [];
    this._unit = null;
    this._anchor = { x: 0, z: 0 };
    this._cam = { az: 0.9, el: 0.28, dist: 6, target: 1.0 };
    this._animTime = 0;
    this._animPrev = -1;
    this._last = performance.now();
    GraphicsMode.forceAnimations = true;

    this._buildDom();
    this._buildScene();
    this._contact = new ContactShadowView(this._scene);    this._rebuildUnit();
    this._resize();
    this._raf = requestAnimationFrame((t) => this._frame(t));
  }

  close() {
    if (!this._root) return;
    cancelAnimationFrame(this._raf);
    this._raf = null;
    this._clearViews();
    window.removeEventListener('resize', this._onResize);
    if (this._unwatch) this._unwatch();
    this._renderer.dispose();
    this._root.remove();
    this._root = null;
    GraphicsMode.forceAnimations = false;
    ModelViewerSession.clear();
    if (this._onClose) this._onClose();
  }

  // --- DOM ---------------------------------------------------------------

  _buildDom() {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed;inset:0;z-index:9000;background:#9ab4d0;' +
      'font-family:inherit;color:#e8dcc0;user-select:none;touch-action:none';
    this._canvas = document.createElement('canvas');
    this._canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
    root.appendChild(this._canvas);

    const panel = document.createElement('div');
    panel.style.cssText = 'position:absolute;top:8px;left:8px;width:min(260px,70vw);max-height:calc(100% - 16px);' +
      'overflow-y:auto;box-sizing:border-box;padding:10px;display:flex;flex-direction:column;gap:8px;' +
      'background:rgba(20,16,12,0.88);border:2px solid #6a4a1e;border-radius:8px;font-size:14px';
    const title = document.createElement('div');
    title.textContent = 'Model View (beta)';
    title.style.cssText = 'font-weight:bold;font-size:16px;color:#d8b878';
    panel.appendChild(title);

    const select = (label, options, value, onChange) => {
      const wrap = document.createElement('label');
      wrap.style.cssText = 'display:flex;flex-direction:column;gap:2px';
      wrap.appendChild(Object.assign(document.createElement('span'), { textContent: label }));
      const sel = document.createElement('select');
      sel.style.cssText = 'padding:6px;background:#2a2218;color:#e8dcc0;border:1px solid #6a4a1e;border-radius:4px;font-size:15px';
      for (const o of options) {
        const opt = document.createElement('option');
        opt.value = String(o.id); opt.textContent = o.label;
        sel.appendChild(opt);
      }
      sel.value = String(value);
      sel.addEventListener('change', () => onChange(sel.value));
      wrap.appendChild(sel);
      panel.appendChild(wrap);
      return sel;
    };

    this._raceSel = select('Race', this._races, this._state.raceId, (v) => {
      this._state.raceId = v;
      this._fillUnitSelect();
      this._rebuildUnit();
    });
    this._unitSel = select('Unit', [], '', (v) => {
      this._state.unitId = v;
      this._rebuildUnit();
    });
    this._animSel = select('Animation', ANIMATIONS, this._state.anim, (v) => {
      this._state.anim = v;
      this._applyAnim();
    });
    this._fillUnitSelect();
    select('Formation', FORMATIONS, this._state.formation,
      (v) => { this._state.formation = Number(v); this._rebuildUnit(); });
    select('Team', [{ id: 'blue', label: 'Blue' }, { id: 'red', label: 'Red' }], this._state.team,
      (v) => { this._state.team = v; this._rebuildUnit(); });
    const tierOptions = Object.entries(LOD_TIER_NAMES).map(([id, label]) => ({ id: Number(id), label }));
    select('LOD', tierOptions, this._state.tier,
      (v) => { this._state.tier = Number(v); this._rebuildUnit(); });

    const zoom = document.createElement('label');
    zoom.style.cssText = 'display:flex;flex-direction:column;gap:2px';
    zoom.appendChild(Object.assign(document.createElement('span'), { textContent: 'Zoom' }));
    this._zoomInput = document.createElement('input');
    Object.assign(this._zoomInput, { type: 'range', min: '1.5', max: '40', step: '0.1' });
    this._zoomInput.value = String(this._cam.dist);
    this._zoomInput.addEventListener('input', () => { this._cam.dist = Number(this._zoomInput.value); });
    zoom.appendChild(this._zoomInput);
    panel.appendChild(zoom);

    const hint = document.createElement('div');
    hint.textContent = 'Drag to rotate, wheel to zoom.';
    hint.style.cssText = 'font-size:12px;opacity:0.7';
    panel.appendChild(hint);

    const back = document.createElement('button');
    back.type = 'button';
    back.textContent = 'Back';
    back.style.cssText = 'padding:8px;background:#3a2c1a;color:#e8dcc0;border:1px solid #b08848;border-radius:4px;font-size:15px;cursor:pointer';
    back.addEventListener('click', () => this.close());
    panel.appendChild(back);

    this._panel = panel;
    root.appendChild(panel);

    // Eye button: hides the whole panel (a portrait phone is mostly panel).
    const eye = document.createElement('button');
    eye.type = 'button';
    eye.textContent = '👁';
    eye.title = 'Hide / show menu';
    eye.style.cssText = 'position:absolute;top:8px;right:8px;width:48px;height:48px;font-size:26px;' +
      'line-height:1;background:rgba(20,16,12,0.88);color:#e8dcc0;border:2px solid #6a4a1e;' +
      'border-radius:8px;cursor:pointer;z-index:2';
    eye.addEventListener('click', () => {
      const hide = panel.style.display !== 'none';
      panel.style.display = hide ? 'none' : 'flex';
      eye.style.opacity = hide ? '0.6' : '1';
    });
    root.appendChild(eye);
    document.body.appendChild(root);
    this._root = root;

    // Orbit controls (mouse and touch via pointer events). A single
    // pointer orbits, as before; a second one down switches to pinch-zoom
    // (both pointers tracked in `pointers`, keyed by pointerId — Pointer
    // Events fire independently per finger, there's no built-in gesture).
    const pointers = new Map(); // pointerId -> {x, y}
    let dragPointerId = null;
    let pinchStartDist = 0;
    let pinchStartCamDist = 1;

    const pinchDistance = () => {
      const [a, b] = pointers.values();
      return Math.hypot(a.x - b.x, a.y - b.y);
    };

    this._canvas.addEventListener('pointerdown', (e) => {
      // Capture is best-effort: losing it just means a drag can end early
      // if the finger leaves the canvas, not that tracking should abort.
      try { this._canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) {
        dragPointerId = e.pointerId;
      } else if (pointers.size === 2) {
        // A second finger always starts a fresh pinch, even mid-drag.
        dragPointerId = null;
        pinchStartDist = pinchDistance();
        pinchStartCamDist = this._cam.dist;
      }
    });
    this._canvas.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return;

      if (pointers.size >= 2) {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pinchStartDist > 0) {
          const d = pinchDistance();
          // Fingers moving apart (d grows) zooms in (dist shrinks), the
          // same sense a map or photo app pinch uses.
          this._cam.dist = Math.max(1.5, Math.min(40, pinchStartCamDist * (pinchStartDist / d)));
          this._zoomInput.value = String(this._cam.dist);
        }
        return;
      }

      if (dragPointerId !== e.pointerId) return;
      const prev = pointers.get(e.pointerId);
      this._cam.az -= (e.clientX - prev.x) * 0.008;
      this._cam.el = Math.max(-0.1, Math.min(1.45, this._cam.el + (e.clientY - prev.y) * 0.006));
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    const end = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size === 1) {
        // One finger remains: resume orbiting from ITS current position,
        // not wherever it was when the pinch started — otherwise lifting
        // the other finger snaps the view toward that stale delta.
        const [[id, pos]] = pointers;
        dragPointerId = id;
        pointers.set(id, pos);
      } else {
        dragPointerId = null;
      }
      pinchStartDist = 0;
    };
    this._canvas.addEventListener('pointerup', end);
    this._canvas.addEventListener('pointercancel', end);
    this._canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this._cam.dist = Math.max(1.5, Math.min(40, this._cam.dist * (1 + Math.sign(e.deltaY) * 0.1)));
      this._zoomInput.value = String(this._cam.dist);
    }, { passive: false });

    this._onResize = () => this._resize();
    window.addEventListener('resize', this._onResize);
  }

  // --- scene -------------------------------------------------------------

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

    this._scene.add(new THREE.HemisphereLight(0xbcd4ee, 0x4a5a30, 0.9 * LIGHT_GAIN));
    this._sun = new THREE.DirectionalLight(0xfff2d6, 1.15 * LIGHT_GAIN);
    this._sun.castShadow = true;
    const E = 14;
    Object.assign(this._sun.shadow.camera, { left: -E, right: E, top: E, bottom: -E, near: 1, far: 120 });
    this._sun.shadow.mapSize.set(2048, 2048);
    this._sun.shadow.bias = -0.0005;
    this._sun.shadow.normalBias = 0.02;
    this._scene.add(this._sun);
    this._scene.add(this._sun.target);

    const tex = checkerTexture();
    tex.repeat.set(400 / TILE / 2 * 2, 400 / TILE / 2 * 2);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400),
      new THREE.MeshLambertMaterial({ map: tex })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this._scene.add(ground);
  }

  _resize() {
    if (!this._root) return;
    const w = this._root.clientWidth || window.innerWidth;
    const h = this._root.clientHeight || window.innerHeight;
    this._renderer.setSize(w, h, false);
    this._camera.aspect = w / h;
    this._camera.updateProjectionMatrix();
  }

  // --- unit --------------------------------------------------------------

  _clearViews() {
    for (const v of this._views) v.dispose(this._scene);
    this._views = [];
    this._soldiers = [];
    this._offsets = [];
  }

  _fillUnitSelect() {
    const list = this._units.filter(u => u.raceId === this._state.raceId);
    const sel = this._unitSel;
    sel.innerHTML = '';
    for (const u of list) {
      const opt = document.createElement('option');
      opt.value = u.key;
      opt.textContent = u.label;
      sel.appendChild(opt);
    }
    if (!list.some(u => (u.key) === this._state.unitId)) {
      this._state.unitId = sel.options[0].value;
    }
    sel.value = this._state.unitId;
  }

  // Lists what a scan of this unit found it can play.
  _refreshAnimOptions(found) {
    this._available = found;
    const sel = this._animSel;
    sel.innerHTML = '';
    for (const a of this._available) {
      const opt = document.createElement('option');
      opt.value = a.id; opt.textContent = a.label;
      sel.appendChild(opt);
    }
    if (!this._available.some(a => a.id === this._state.anim)) this._state.anim = 'idle';
    sel.value = this._state.anim;
  }

  _rebuildUnit() {
    this._clearViews();
    const entry = this._units.find(u => (u.key) === this._state.unitId);
    if (!entry) return;
    this._current = entry;
    const def = entry.def;
    let count = this._state.formation;
    // Full unit: 0 = x1, -2 = x2, -3 = x3. The size is the type's base size
    // times the level, and the level is passed on, so officers and bannermen
    // (x1 = 1, x2 = 2, x3 = 3 banners) match the game instead of being guessed
    // from a soldier count.
    let level = 0;
    if (count <= 0) {
      const mult = count === 0 ? 1 : -count;
      level = mult - 1;
      count = baseSizeFor(def) * mult;
    }

    const makeUnit = () => FormationFactory.createUnitWithCount({
      id: 'model-view',
      teamId: this._state.team,
      unitTypeDef: def,
      originX: 0,
      originZ: 0,
      facing: FACING,
      count,
      spacing: SPACING,
      officerLevel: level
    });
    const unit = makeUnit();
    this._unit = unit;

    const list = unit.soldiers.slice();
    let cx = 0, cz = 0;
    for (const s of list) { cx += s.pos.x; cz += s.pos.z; }
    cx /= list.length || 1; cz /= list.length || 1;

    let radius = 1;
    this._anchor.x = 0; this._anchor.z = 0;
    for (const s of list) {
      const off = { x: s.pos.x - cx, z: s.pos.z - cz };
      radius = Math.max(radius, Math.hypot(off.x, off.z));
      const view = new SoldierView(s, this._scene);
      view._maybeUpdateLod = () => {};
      if (this._state.tier !== view._tier) view._buildModel(this._state.tier);
      this._views.push(view);
      this._soldiers.push(s);
      this._offsets.push(off);
      s.pos.x = off.x; s.pos.z = off.z;
      s.facing = FACING;
    }
    this._cam.dist = Math.max(4.5, radius * 2.4 + 3.5);
    this._zoomInput.value = String(this._cam.dist);
    this._refreshAnimOptions(detectAnimations(makeUnit(), this._state.tier));
    this._applyAnim();
  }

  _applyAnim() {
    this._anim = ANIMATIONS.find(a => a.id === this._state.anim) || ANIMATIONS[0];
    this._animTime = 0;
    this._animPrev = -1;
    for (let i = 0; i < this._soldiers.length; i++) {
      const s = this._soldiers[i];
      resetPose(s);
      s.facing = FACING;
      this._views[i].setAimTarget(s.pos.x + 20, s.pos.z);
    }
    // Every selection change ends up here.
    ModelViewerSession.save(this._state);
  }

  // --- frame -------------------------------------------------------------

  _frame(now) {
    if (!this._root) return;
    this._raf = requestAnimationFrame((t) => this._frame(t));
    const dt = Math.min(0.1, (now - this._last) / 1000);
    this._last = now;
    this._step(dt);
    this._placeCamera();
    this._renderer.render(this._scene, this._camera);
  }

  _step(dt) {
    const soldiers = this._soldiers;
    const speed = moveSpeedOf(this._anim, soldiers[0]);

    if (speed > 0) {
      this._anchor.x += speed * dt;
      if (this._anchor.x > WRAP) {
        const d = WRAP * 2;
        this._anchor.x -= d;
        for (const v of this._views) v._prevWalkX -= d;
      }
    }

    for (let i = 0; i < soldiers.length; i++) {
      const s = soldiers[i];
      s.pos.x = this._anchor.x + this._offsets[i].x;
      s.pos.z = this._anchor.z + this._offsets[i].z;
    }

    playAnimation(this._anim, soldiers, this._views, this._animPrev, this._animTime);
    this._animPrev = this._animTime;
    this._animTime += dt;

    for (const v of this._views) {
      v.sync(this._camera.position, EMPTY, dt);
    }
    // Thin legs skip the sun's shadow map; the blob anchors the feet.
    this._contact.update(null, soldiers, this._anchor, () => 0);
  }

  _placeCamera() {
    const c = this._cam;
    const tx = this._anchor.x;
    const tz = this._anchor.z;
    const ty = c.target;
    this._camera.position.set(
      tx + Math.sin(c.az) * Math.cos(c.el) * c.dist,
      ty + Math.sin(c.el) * c.dist,
      tz + Math.cos(c.az) * Math.cos(c.el) * c.dist
    );
    this._camera.lookAt(tx, ty, tz);
    // Steep sun: the shadow stays under the figure instead of trailing away.
    this._sun.position.set(tx - 6, 25, tz - 9);
    this._sun.target.position.set(tx, 0, tz);
    this._sun.target.updateMatrixWorld();
  }
}

const EMPTY = new Map();
