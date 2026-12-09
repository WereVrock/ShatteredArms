// ===== SagaMap3D.js =====
// The 3D country map of the Saga. Placeholder shapes only (boxes, cones,
// discs): it shows what lies where, nothing more. Names are DOM labels over
// the canvas. Draws on demand (pan, zoom, new data); there is no frame loop.
import * as THREE from 'three';
import { watchContextLoss } from '../render/ContextRecovery.js';

const AREA_STYLE = {
  marsh:  { color: 0x4a5a3a, height: -0.2, rough: 0.25 },
  hills:  { color: 0x7a6a4a, height: 4.2,  rough: 1.6 },
  fields: { color: 0x9a8a4a, height: 0.2,  rough: 0.15 },
  forest: { color: 0x2f4a2c, height: 0.8,  rough: 0.6 }
};
const BASE_COLOR = 0x5f6b3c;
const PATH_COLOR = { road: 0xd8b878, marsh: 0x8a9a5a, hill: 0xa89878, wood: 0x6a8a4a, ferry: 0x7ac0f0 };
const WIDTH = { minX: -8, maxX: 108, minZ: -36, maxZ: 32 };

function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export class SagaMap3D {
  constructor() {
    this.host = document.createElement('div');
    this.host.className = 'saga-map3d';
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.canvas = this.renderer.domElement;
    this.host.appendChild(this.canvas);
    this.labelLayer = document.createElement('div');
    this.labelLayer.className = 'saga-labels';
    this.host.appendChild(this.labelLayer);
    watchContextLoss(this.canvas, { onRestored: () => this.render() });

    this.camera = new THREE.PerspectiveCamera(38, 1, 1, 900);
    this.target = new THREE.Vector3(20, 0, 0);
    this.dist = 92;
    this.regionKey = null;
    this.labels = [];
    this.onPick = null;
    this._bindInput();
    if (window.ResizeObserver) new ResizeObserver(() => this.render()).observe(this.host);
  }

  // ---------------------------------------------------------------- land
  _riverZ(x) {
    const r = this.region.river;
    if (x <= r[0][0]) return r[0][1];
    for (let i = 1; i < r.length; i++) {
      if (x <= r[i][0]) {
        const f = (x - r[i - 1][0]) / (r[i][0] - r[i - 1][0]);
        return r[i - 1][1] + (r[i][1] - r[i - 1][1]) * f;
      }
    }
    return r[r.length - 1][1];
  }

  // Height and colour of the ground at a point.
  _ground(x, z, color) {
    let h = 0.5;
    color.setHex(BASE_COLOR);
    const tint = new THREE.Color();
    for (const a of this.region.areas) {
      const d = Math.hypot((x - a.x) / a.rx, (z - a.z) / a.rz);
      const w = THREE.MathUtils.clamp((1.15 - d) / 0.45, 0, 1);
      if (!w) continue;
      const st = AREA_STYLE[a.kind];
      const bump = Math.sin(x * 0.55) * Math.cos(z * 0.7) + hash(Math.floor(x / 3), Math.floor(z / 3)) - 0.5;
      h += w * (st.height + bump * st.rough);
      color.lerp(tint.setHex(st.color), w);
    }
    const rd = Math.abs(z - this._riverZ(x));
    const bank = THREE.MathUtils.clamp((rd - 1.6) / 3, 0, 1);
    h = -1 + (h + 1) * bank;
    if (bank < 0.5) color.lerp(tint.setHex(0x7a6a48), 0.7);
    // The sea of drowned Saltmere beyond Ashwater.
    const sea = THREE.MathUtils.clamp((x - 101) / 4, 0, 1);
    h = h * (1 - sea) - 1.4 * sea;
    color.offsetHSL(0, 0, (hash(x, z) - 0.5) * 0.04);
    return h;
  }

  heightAt(x, z) {
    return Math.max(0, this._ground(x, z, new THREE.Color()));
  }

  _mesh(geo, color, x, y, z, parent) {
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }));
    m.position.set(x, y, z);
    (parent || this.land).add(m);
    return m;
  }

  _buildLand(map, region) {
    this.region = region;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x14110d);
    this.scene.add(new THREE.HemisphereLight(0xfff0d8, 0x303028, 2.1));
    const sun = new THREE.DirectionalLight(0xffe0b0, 1.6);
    sun.position.set(-30, 60, 25);
    this.scene.add(sun);
    this.land = new THREE.Group();
    this.dynamic = new THREE.Group();
    this.scene.add(this.land, this.dynamic);

    const w = WIDTH.maxX - WIDTH.minX;
    const d = WIDTH.maxZ - WIDTH.minZ;
    const geo = new THREE.PlaneGeometry(w, d, 150, 90);
    geo.rotateX(-Math.PI / 2);
    geo.translate(WIDTH.minX + w / 2, 0, WIDTH.minZ + d / 2);
    const pos = geo.attributes.position;
    const colors = [];
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, this._ground(pos.getX(i), pos.getZ(i), c));
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    this.land.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));

    // Water: one sheet at sea level; the river bed and the sea lie below it.
    const water = new THREE.PlaneGeometry(w, d);
    water.rotateX(-Math.PI / 2);
    this._mesh(water, 0x2e5a72, WIDTH.minX + w / 2, -0.25, WIDTH.minZ + d / 2);

    this._buildPlants(map);
    for (const n of Object.values(map.nodes)) this._buildProp(n);
    this._buildPaths(map);
  }

  // Trees in the forest, reed tufts in the marshes.
  _buildPlants(map) {
    const sites = Object.values(map.nodes);
    const clearOfSites = (x, z) => sites.every(n => Math.hypot(n.x - x, n.z - z) > 3);
    const sets = [
      { kind: 'forest', count: 260, geo: new THREE.ConeGeometry(0.8, 2.4, 5), color: 0x1f3a22, lift: 1.2 },
      { kind: 'marsh', count: 130, geo: new THREE.ConeGeometry(0.25, 1.1, 4), color: 0x8a9a5a, lift: 0.5 },
      { kind: 'hills', count: 60, geo: new THREE.DodecahedronGeometry(0.8, 0), color: 0x6a6458, lift: 0.3 }
    ];
    const dummy = new THREE.Object3D();
    for (const set of sets) {
      const areas = this.region.areas.filter(a => a.kind === set.kind);
      const mesh = new THREE.InstancedMesh(set.geo, new THREE.MeshLambertMaterial({ color: set.color, flatShading: true }), set.count);
      let n = 0;
      for (let i = 0; n < set.count && i < set.count * 4; i++) {
        const a = areas[i % areas.length];
        const r = Math.sqrt(hash(i, 3.1)), t = hash(i, 7.7) * Math.PI * 2;
        const x = a.x + Math.cos(t) * r * a.rx, z = a.z + Math.sin(t) * r * a.rz;
        if (!clearOfSites(x, z) || Math.abs(z - this._riverZ(x)) < 3) continue;
        dummy.position.set(x, this.heightAt(x, z) + set.lift, z);
        dummy.scale.setScalar(0.7 + hash(i, 1.3) * 0.7);
        dummy.updateMatrix();
        mesh.setMatrixAt(n++, dummy.matrix);
      }
      mesh.count = n;
      this.land.add(mesh);
    }
  }

  // Rough stand-ins for the landmarks.
  _buildProp(n) {
    const y = this.heightAt(n.x, n.z);
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const cone = (r, h, s = 4) => new THREE.ConeGeometry(r, h, s);
    if (n.prop === 'cairn') {
      for (let i = 0; i < 9; i++) {
        const a = i / 9 * Math.PI * 2;
        this._mesh(box(0.6, 1.4, 0.4), 0x8a8478, n.x + Math.cos(a) * 2.2, y + 0.6, n.z + Math.sin(a) * 2.2);
      }
    } else if (n.prop === 'town') {
      for (const [dx, dz] of [[-2.4, -1], [-1, -2.6], [1.8, -2], [2.6, 0.4]]) {
        this._mesh(box(1.4, 1.2, 1.4), 0xb8a080, n.x + dx, y + 0.6, n.z + dz);
        this._mesh(cone(1.2, 0.9), 0x8a3a2a, n.x + dx, y + 1.65, n.z + dz).rotation.y = Math.PI / 4;
      }
    } else if (n.prop === 'bridge') {
      this._mesh(box(2.2, 0.35, 8), 0x7a5a30, n.x, 0.55, n.z);
      for (const dx of [-1, 1]) this._mesh(box(0.15, 0.5, 8), 0x5a4020, n.x + dx, 0.95, n.z);
    } else if (n.prop === 'camp') {
      for (const [dx, dz] of [[-2.4, 0], [0, -2.6], [2.4, -0.4], [1.2, 1.8]]) {
        this._mesh(cone(1.1, 1.8), 0x9a2a22, n.x + dx, y + 0.9, n.z + dz);
      }
    } else if (n.prop === 'chapel') {
      this._mesh(box(3, 2.6, 4.2), 0x9a968a, n.x + 0.6, y + 1.1, n.z - 2.6);
      this._mesh(box(1.4, 5, 1.4), 0x8a867a, n.x - 1.4, y + 2.3, n.z - 3.6);
      this._mesh(cone(1.15, 2, 4), 0x3a3a44, n.x - 1.4, y + 5.8, n.z - 3.6).rotation.y = Math.PI / 4;
    }
  }

  // A ribbon of small tubes that follows the ground between two points.
  _tube(a, b, color, radius, dashed, parent, lift = 0.25) {
    const pts = [];
    const steps = Math.max(8, Math.round(Math.hypot(b.x - a.x, b.z - a.z) * 1.4));
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
      pts.push(new THREE.Vector3(x, this.heightAt(x, z) + lift, z));
    }
    const mat = new THREE.MeshBasicMaterial({ color });
    const runs = [];
    if (dashed) for (let i = 0; i < pts.length - 1; i += 3) runs.push(pts.slice(i, i + 3));
    else runs.push(pts);
    for (const run of runs) {
      if (run.length < 2) continue;
      const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(run), run.length * 2, radius, 4, false);
      parent.add(new THREE.Mesh(geo, mat));
    }
  }

  _buildPaths(map) {
    for (const e of map.edges) {
      this._tube(map.nodes[e.a], map.nodes[e.b], PATH_COLOR[e.kind], e.kind === 'road' ? 0.2 : 0.14,
        e.kind !== 'road', this.land);
    }
  }

  // ---------------------------------------------------------------- data
  // d: { map, region, nodes:[{id, label, sub, color, glyph, state:'here'|'next'|'seen'|'dim'}],
  //      posId, route:[ids]|null, tideX, tideLabel, onPick(id) }
  update(d) {
    const key = JSON.stringify(Object.values(d.map.nodes).map(n => n.script));
    if (key !== this.regionKey) {
      this._disposeScene();
      this._buildLand(d.map, d.region);
      this.regionKey = key;
      this.focused = false;
    }
    this.onPick = d.onPick;
    this._clearGroup(this.dynamic);
    this.labelLayer.innerHTML = '';
    this.labels = [];

    for (const a of this.region.areas) {
      this._label('saga-area', a.name, a.x, a.z + (a.z > 0 ? a.rz * 0.45 : -a.rz * 0.35));
    }
    this._label('saga-area water', 'The Tallow', 33, this._riverZ(33));
    this._label('saga-area water', 'Drowned Saltmere →', 104, 8);

    for (const item of d.nodes) {
      const n = d.map.nodes[item.id];
      const y = this.heightAt(n.x, n.z);
      const disc = new THREE.CylinderGeometry(n.landmark ? 1.7 : 1.15, n.landmark ? 1.9 : 1.3, 0.55, 16);
      this._mesh(disc, new THREE.Color(item.color), n.x, y + 0.3, n.z, this.dynamic);
      if (item.state === 'next' || item.state === 'here') {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.18, 6, 28),
          new THREE.MeshBasicMaterial({ color: item.state === 'here' ? 0x9bd16a : 0xf8e0a0 }));
        ring.rotation.x = Math.PI / 2;
        ring.position.set(n.x, y + 0.65, n.z);
        this.dynamic.add(ring);
      }
      const label = this._label(`saga-site ${item.state}`, '', n.x, n.z);
      label.el.innerHTML = `<span class="gl" style="background:${item.color}">${item.glyph}</span>` +
        (item.label ? `<span class="nm">${item.label}</span>` : '') +
        (item.sub ? `<span class="sb">${item.sub}</span>` : '');
      label.el.dataset.id = item.id;
      label.el.title = item.label || 'Unexplored';
    }

    if (d.route) {
      for (let i = 1; i < d.route.length; i++) {
        this._tube(d.map.nodes[d.route[i - 1]], d.map.nodes[d.route[i]], 0xfff4c0, 0.34, false, this.dynamic, 0.5);
      }
    }

    const here = d.posId && d.map.nodes[d.posId];
    if (here) {
      const y = this.heightAt(here.x, here.z);
      this._mesh(new THREE.CylinderGeometry(0.12, 0.12, 5, 5), 0x4a3018, here.x, y + 2.8, here.z, this.dynamic);
      this._mesh(new THREE.BoxGeometry(2.2, 1.3, 0.12), 0x3a8a3a, here.x + 1.2, y + 4.6, here.z, this.dynamic);
    }

    // The Pale Tide: everything west of the front lies under it.
    const edge = Math.max(WIDTH.minX + 2.5, d.tideX);
    const depth = WIDTH.maxZ - WIDTH.minZ;
    const width = edge - WIDTH.minX;
    const fog = new THREE.Mesh(new THREE.BoxGeometry(width, 5, depth),
      new THREE.MeshBasicMaterial({ color: 0x7a5aa8, transparent: true, opacity: 0.34, depthWrite: false }));
    fog.position.set(WIDTH.minX + width / 2, 2, WIDTH.minZ + depth / 2);
    this.dynamic.add(fog);
    const front = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5.2, depth), new THREE.MeshBasicMaterial({ color: 0xc8a8f8, transparent: true, opacity: 0.7 }));
    front.position.set(edge, 2, WIDTH.minZ + depth / 2);
    this.dynamic.add(front);
    this._label('saga-tide', d.tideLabel, edge, 27);

    if (!this.focused || this.focusedPos !== d.posId) {
      const f = here || d.map.nodes[d.map.startId];
      this.target.set(f.x + 11, 0, f.z * 0.3);
      this.focused = true;
      this.focusedPos = d.posId;
    }
    this.render();
  }

  _label(cls, text, x, z) {
    const el = document.createElement('div');
    el.className = cls;
    el.textContent = text;
    this.labelLayer.appendChild(el);
    const entry = { el, pos: new THREE.Vector3(x, this.heightAt(x, z) + 0.8, z) };
    this.labels.push(entry);
    return entry;
  }

  // ---------------------------------------------------------------- draw
  render() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h || !this.scene) return;
    if (this._w !== w || this._h !== h) {
      this._w = w;
      this._h = h;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.set(this.target.x, this.dist * 0.82, this.target.z + this.dist * 0.6);
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
    const v = new THREE.Vector3();
    for (const l of this.labels) {
      v.copy(l.pos).project(this.camera);
      let px = (v.x + 1) / 2 * w;
      // The Tide label stays on screen even when its front is far behind.
      if (l.el.className === 'saga-tide') px = Math.max(10, Math.min(w - 170, px));
      l.el.style.transform = `translate(${px}px, ${(1 - v.y) / 2 * h}px)`;
    }
  }

  _bindInput() {
    let drag = null;
    const pointers = new Map();
    let pinch = 0;
    this.host.addEventListener('pointerdown', (e) => {
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      const site = e.target.closest && e.target.closest('.saga-site');
      drag = { x: e.clientX, y: e.clientY, moved: 0, id: site && site.dataset.id };
      pinch = 0;
    });
    window.addEventListener('pointermove', (e) => {
      if (!drag || !pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) this._zoom(pinch / d);
        pinch = d;
        drag.moved = 99;
        return;
      }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      const k = this.dist / Math.max(200, this.host.clientHeight) * 0.8;
      this.target.x = THREE.MathUtils.clamp(this.target.x - dx * k, 0, 100);
      this.target.z = THREE.MathUtils.clamp(this.target.z - dy * k * 1.2, -24, 22);
      this.render();
    });
    const up = (e) => {
      if (!pointers.delete(e.pointerId)) return;
      if (drag && drag.id && drag.moved < 6 && e.type === 'pointerup' && this.onPick) this.onPick(drag.id);
      if (!pointers.size) drag = null;
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    this.host.addEventListener('wheel', (e) => {
      e.preventDefault();
      this._zoom(e.deltaY > 0 ? 1.12 : 0.89);
    }, { passive: false });
  }

  _zoom(f) {
    this.dist = THREE.MathUtils.clamp(this.dist * f, 28, 150);
    this.render();
  }

  _clearGroup(group) {
    if (!group) return;
    group.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    group.clear();
  }

  _disposeScene() {
    this._clearGroup(this.land);
    this._clearGroup(this.dynamic);
  }
}
