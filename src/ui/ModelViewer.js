// ===== ModelViewer.js =====
// BETA, temporary. Full-screen viewer: pick any unit type, race look and
// animation, orbit the camera around it. Builds real units through
// FormationFactory and drives real SoldierViews by hand (no simulation), the
// same way MainMenuBattleView's still-image path does.
import * as THREE from 'three';
import { FormationFactory } from '../sim/FormationFactory.js';
import { SoldierView } from '../render/SoldierView.js';
import { UnitTypes } from '../config/UnitTypes.js';
import { Gait } from '../sim/Gait.js';
import { raceOf, raceSupportsUndead } from '../config/RaceConfig.js';
import { watchContextLoss } from '../render/ContextRecovery.js';
import { ContactShadowView } from '../render/ContactShadowView.js';

const LIGHT_GAIN = (parseInt(THREE.REVISION, 10) >= 155) ? Math.PI : 1;
const FACING = Math.PI / 2;            // +X
const SPACING = 0.9;
const TILE = 4;                        // ground checker tile (world units)
const WRAP = TILE * 10;                // seamless wrap distance for walking

const ANIMATIONS = [
  { id: 'idle', label: 'Idle' },
  { id: 'walk', label: 'Walk' },
  { id: 'run', label: 'Run' },
  { id: 'attack', label: 'Attack (loop)' },
  { id: 'block', label: 'Block (shield flash)' },
  { id: 'command', label: 'Officer command (sword)' },
  { id: 'ranged', label: 'Bow / crossbow draw' },
  { id: 'spear', label: 'Spear raised' },
  { id: 'rout', label: 'Routing (flag)' },
  { id: 'knocked', label: 'Knocked down' },
  { id: 'death', label: 'Death (loop)' }
];

const FORMATIONS = [
  { id: 1, label: '1 soldier' },
  { id: 9, label: '9 soldiers' },
  { id: 0, label: 'Full unit' }
];

// Every unit, filed under its race. Skeletons are their own race here: the
// undead version of every unit that can rise.
function unitList() {
  const out = [];
  for (const [key, t] of Object.entries(UnitTypes)) {
    if (!t || !(t.baseHp > 0)) continue;
    const label = t.displayName || t.name || key;
    const race = raceOf(t);
    out.push({ key, def: t, label, raceId: race.id, undead: false });
    if (raceSupportsUndead(t)) {
      out.push({ key, def: t, label: 'Skeleton ' + label, raceId: 'skeleton', undead: true });
    }
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}

function raceList(units) {
  const seen = new Map();
  for (const u of units) {
    if (seen.has(u.raceId)) continue;
    const name = u.raceId === 'skeleton' ? 'Skeleton'
      : (raceOf(u.def).displayName || u.raceId);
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
    const first = this._units.find(u => u.key === 'swordsman' && !u.undead) || this._units[0];
    this._state = {
      raceId: first.raceId,
      unitId: first.key + (first.undead ? ':u' : ''),
      team: 'blue',
      formation: 1,
      anim: 'idle'
    };
    this._available = ANIMATIONS;
    this._views = [];
    this._soldiers = [];
    this._offsets = [];
    this._unit = null;
    this._anchor = { x: 0, z: 0 };
    this._cam = { az: 0.9, el: 0.28, dist: 6, target: 1.0 };
    this._clock = 0;
    this._attackTimer = 0;
    this._deathTimer = 0;
    this._last = performance.now();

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

    // Orbit controls (mouse and touch via pointer events).
    let drag = null;
    this._canvas.addEventListener('pointerdown', (e) => {
      drag = { x: e.clientX, y: e.clientY };
      this._canvas.setPointerCapture(e.pointerId);
    });
    this._canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      this._cam.az -= (e.clientX - drag.x) * 0.008;
      this._cam.el = Math.max(-0.1, Math.min(1.45, this._cam.el + (e.clientY - drag.y) * 0.006));
      drag.x = e.clientX; drag.y = e.clientY;
    });
    const end = () => { drag = null; };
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
    this._renderer = new THREE.WebGLRenderer({ canvas: this._canvas, antialias: true });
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
      opt.value = u.key + (u.undead ? ':u' : '');
      opt.textContent = u.label;
      sel.appendChild(opt);
    }
    if (!list.some(u => (u.key + (u.undead ? ':u' : '')) === this._state.unitId)) {
      this._state.unitId = sel.options[0].value;
    }
    sel.value = this._state.unitId;
  }

  // Only the animations this unit can actually play.
  _refreshAnimOptions() {
    const views = this._views;
    const can = {
      block: this._soldiers.some(s => s.hasShield),
      command: views.some(v => v._isSword),
      ranged: views.some(v => v._isBow),
      spear: views.some(v => v.soldier.unitTypeDef.weaponType === 'spear' &&
        !v.soldier.unitTypeDef.mountType),
      rout: !this._current.undead
    };
    this._available = ANIMATIONS.filter(a => can[a.id] !== false);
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
    const entry = this._units.find(u => (u.key + (u.undead ? ':u' : '')) === this._state.unitId);
    if (!entry) return;
    this._current = entry;
    const def = entry.def;
    let count = this._state.formation;
    if (count === 0) count = (def.preferredRows ? def.preferredRows * 6 : 24);

    const unit = FormationFactory.createUnitWithCount({
      id: 'model-view',
      teamId: this._state.team,
      unitTypeDef: def,
      originX: 0,
      originZ: 0,
      facing: FACING,
      count,
      spacing: SPACING,
      isUndead: entry.undead
    });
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
      this._views.push(view);
      this._soldiers.push(s);
      this._offsets.push(off);
      s.pos.x = off.x; s.pos.z = off.z;
      s.facing = FACING;
    }
    this._cam.dist = Math.max(4.5, radius * 2.4 + 3.5);
    this._zoomInput.value = String(this._cam.dist);
    this._refreshAnimOptions();
    this._applyAnim();
  }

  _applyAnim() {
    const a = this._state.anim;
    this._attackTimer = 0;
    this._deathTimer = 0;
    this._moveSpeed = 0;
    for (let i = 0; i < this._soldiers.length; i++) {
      const s = this._soldiers[i];
      const view = this._views[i];
      s.state = 'idle';
      s.isRouting = false;
      s.spearRaiseAmount = 0;
      s.gaitRunning = false;
      s.facing = FACING;
      view.setAimTarget(s.pos.x + 20, s.pos.z);
    }
    if (a === 'walk') this._moveSpeed = 1;
    if (a === 'run') {
      this._moveSpeed = 1;
      for (const s of this._soldiers) s.gaitRunning = true;
    }
    if (a === 'spear') for (const s of this._soldiers) s.spearRaiseAmount = 1;
    if (a === 'rout') for (const s of this._soldiers) s.isRouting = true;
    if (a === 'knocked') for (const s of this._soldiers) s.state = 'knockedDown';
    if (a === 'ranged') for (const s of this._soldiers) s.bowDrawMaxTicks = 45;
  }

  // --- frame -------------------------------------------------------------

  _frame(now) {
    if (!this._root) return;
    this._raf = requestAnimationFrame((t) => this._frame(t));
    const dt = Math.min(0.1, (now - this._last) / 1000);
    this._last = now;
    this._clock += dt;
    this._step(dt);
    this._placeCamera();
    this._renderer.render(this._scene, this._camera);
  }

  _step(dt) {
    const a = this._state.anim;
    const soldiers = this._soldiers;

    if (this._moveSpeed > 0 && soldiers.length) {
      const run = a === 'run';
      const base = soldiers[0].effectiveMoveSpeed || 1.5;
      const speed = run ? base * Gait.runSpeedMult(soldiers[0].unitTypeDef) : base;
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

    if (a === 'attack' || a === 'block' || a === 'command') {
      this._attackTimer -= dt;
      if (this._attackTimer <= 0) {
        this._attackTimer = a === 'command' ? 2.4 : 1.1;
        for (let i = 0; i < this._views.length; i++) {
          const v = this._views[i];
          if (a === 'attack') v.triggerAttackAnim();
          else if (a === 'block') v.triggerBlockFlash();
          else v.triggerCommandGesture();
        }
      }
    } else if (a === 'ranged') {
      // One draw cycle: cooldown counts down while the string is drawn, then resets.
      const cycle = 45;
      const phase = (this._clock * 15) % (cycle + 10);
      for (const s of soldiers) {
        s.state = 'ranged';
        s.attackCooldownTicks = phase < cycle ? Math.max(1, cycle - phase) : 0;
      }
    } else if (a === 'death') {
      this._deathTimer += dt;
      const dead = this._deathTimer > 0.6 && this._deathTimer < 4.2;
      for (const s of soldiers) s.state = dead ? 'dead' : 'idle';
      if (this._deathTimer >= 4.2) this._deathTimer = 0;
    }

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
