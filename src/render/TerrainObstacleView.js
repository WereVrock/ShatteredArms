import * as THREE from 'three';
import { ObstacleKind, TerrainConfig } from '../config/TerrainConfig.js';
import { BiomeList } from '../config/BiomeConfig.js';
import { BiomeTint, DEFAULT_TREE_TINT } from '../config/BiomeTint.js';
import { BiomeVisuals, DEFAULT_ROCK } from '../config/BiomeVisuals.js';
import {
  buildCrownGeometry, buildCrownGeometryT0, buildCrownFarGeometry, buildTrunkGeometryT0, buildBushGeometry, buildPalmGeometry,
  buildBoulderGeometry, buildPineTierGeometry, buildDeadTreeGeometry,
  buildCactusGeometry, buildColumnGeometry, buildLogGeometry,
  buildLogStubGeometry, buildLogRootGeometry, concatGeometries, baseFootprint,
  BOULDER_VARIANTS, BUSH_VARIANTS, CACTUS_VARIANTS, COLUMN_VARIANTS,
  DEAD_TREE_STYLES, PALM_STYLES, STANDARD_CROWNS
} from './mesh/FloraModels.js';
import { buildRuinGeometry, ruinVariantCount } from './RuinModelBuilder.js';
import { hash2 } from '../sim/TerrainNoise.js';
import { buildSceneryGeometry, SCENERY_VARIANTS } from './BiomeSceneryBuilder.js';
import { addHarborBoats } from './mesh/HarborBoat.js';
import { TreeLod } from './TreeLod.js';

// Biome of the cell an obstacle sits in. Terrain stores biomeGrid as a
// Uint8Array indexed the same way as types. Null when the terrain
// pre-dates the grid (old saved battle).
function biomeAtCell(terrain, x, z) {
  if (!terrain.biomeGrid) return null;
  const i = terrain.cellIndexAt(x, z);
  if (i < 0) return null;
  return BiomeList[terrain.biomeGrid[i]];
}

// How far trunks, rocks and walls sink below the lowest ground point under
// their foot, so slopes never leave a gap under them.
const SINK = 0.15;

// Spatial bucket size (world units) for obstacle instanced meshes.
// Previously each obstacle kind was ONE InstancedMesh with
// frustumCulled = false — with the 5x buffer (±1000) that meant every
// tree, rock, ruin and camp prop was submitted to BOTH the camera pass
// and the shadow pass every frame, regardless of visibility. Chunking
// each kind into ~256-unit buckets gives three.js a tight bounding
// sphere per bucket, so frustum culling finally works — both against
// the main camera and the shadow camera. A typical battle camera now
// submits ~10-20% of the total instance work instead of 100%.
//
// Smaller = finer culling (better FPS), more draw calls.
// Larger = coarser culling, fewer draw calls.
// 256 keeps both manageable at the 5x buffer extent.
const OBSTACLE_CHUNK_SIZE = 256;

// Stable per-obstacle roll in [0, 1): from its position, so a tree keeps its
// looks whatever list or bucket it ends up in.
function roll(o, k) {
  return hash2(Math.floor(o.x * 53) + k * 7919, Math.floor(o.z * 53) - k * 131, 900 + k);
}
function pick(o, n, k) { return Math.min(n - 1, Math.floor(roll(o, k) * n)); }

// Round-tree layouts: crown lobes (seed, scale xyz, offset xyz).
const ROUND_LAYOUTS = [
  [[11, 1.5, 1.3, 0, 3.3, 0], [23, 0.95, 0.9, 0.9, 2.7, 0.3], [37, 1.05, 0.95, -0.8, 2.9, -0.5]],
  [[13, 1.25, 1.05, 0.55, 3.0, 0], [29, 1.2, 1.0, -0.6, 3.1, 0.2], [47, 0.9, 0.85, 0, 3.75, -0.2]],
  [[17, 1.1, 1.0, 0, 2.8, 0], [31, 0.95, 1.0, 0.1, 3.7, 0.1], [53, 0.7, 0.75, -0.05, 4.45, 0]],
  // Twin crowns under a small cap.
  [[19, 1.3, 1.1, 0.7, 3.0, 0], [41, 1.3, 1.1, -0.7, 3.2, 0.1], [59, 0.8, 0.8, 0, 4.0, 0]],
  // Low, spreading.
  [[61, 1.7, 0.8, 0, 2.9, 0], [67, 1.0, 0.7, 1.2, 2.6, 0.4], [71, 1.0, 0.7, -1.1, 2.7, -0.5]],
  // Tall and narrow.
  [[73, 1.0, 1.2, 0, 3.4, 0], [79, 0.85, 1.0, 0.2, 4.5, 0.1], [83, 0.6, 0.7, 0, 5.3, 0]]
];
// Pine layouts: tiers (radius, height, base y) and trunk height.
const PINE_LAYOUTS = [
  { trunk: 1.8, tiers: [[1.6, 2.5, 1.1], [1.2, 2.2, 2.5], [0.8, 1.9, 3.8]] },
  { trunk: 2.2, tiers: [[1.25, 2.0, 1.2], [1.0, 1.9, 2.3], [0.75, 1.7, 3.3], [0.5, 1.5, 4.2]] },
  { trunk: 1.4, tiers: [[1.9, 2.2, 0.8], [1.35, 2.0, 1.9], [0.7, 1.6, 2.9]] },
  // Tall narrow spruce, five tiers.
  { trunk: 2.6, tiers: [[1.1, 1.8, 1.4], [0.95, 1.7, 2.3], [0.8, 1.6, 3.1], [0.62, 1.4, 3.9], [0.42, 1.3, 4.6]] },
  // Broad two-tier fir.
  { trunk: 1.2, tiers: [[2.1, 2.0, 0.7], [1.2, 1.8, 1.8]] },
  // Small young pine.
  { trunk: 1.6, tiers: [[1.4, 2.2, 1.0], [0.9, 2.0, 2.3]] }
];

const _up = new THREE.Vector3(0, 1, 0);
const _n = new THREE.Vector3();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();

// Instanced trees, rocks, walls, columns, bushes, cacti and palms standing
// on the heightfield. Every obstacle kind is split into spatial buckets
// (see OBSTACLE_CHUNK_SIZE) so off-screen instances are frustum-culled.
export class TerrainObstacleView {
  constructor(parent, terrain) {
    this.terrain = terrain;
    this._parent = parent;
    this._meshes = [];
    this._disposables = [];
    this._tilt = new THREE.Quaternion();
    // Trees pick a model per tree from the shared LOD tiers (TreeLod.js).
    this._trees = new TreeLod(parent, this._meshes);
    // Ruins and camp props: close-up (tier 0) detail models, same tiers.
    this._props = new TreeLod(parent, this._meshes, { closeLook: true });

    this._buildTrees();
    this._buildRocks();
    this._buildWalls();
    this._buildColumns();
    this._buildBushes();
    this._buildCacti();
    this._buildPalms();
    this._buildRuins();
    this._buildScenery();
    addHarborBoats(this);

    // Cache per-mesh bucket centers for the optional distance-culling
    // optimization. Runs once per battle; no per-frame cost.
    this._collectBucketCenters();
  }

  // Snapshot each registered mesh's bounding-sphere centre so
  // updateVisibility can decide per-frame whether the bucket is close
  // enough to render. The bounding sphere was computed at build time
  // (see the computeBoundingSphere calls in each _buildX method).
  _collectBucketCenters() {
    this._bucketEntries = [];
    for (const mesh of this._meshes) {
      if (mesh.userData.lodManaged) continue; // tree meshes: TreeLod drives them
      if (!mesh.boundingSphere) mesh.computeBoundingSphere();
      if (!mesh.boundingSphere) continue;
      const c = mesh.boundingSphere.center;
      this._bucketEntries.push({ mesh, cx: c.x, cz: c.z });
    }
  }

  // Optional distance culling, driven by the cullDistantObstacles
  // setting. When cameraTarget is null, every bucket is visible (the
  // default — full quality). When a point is supplied, buckets whose
  // center is more than CULL_DISTANCE world units away are hidden.
  // Cheap: one squared-distance test per mesh.
  //
  // CULL_DISTANCE is generous — the battlefield around the camera
  // target is never touched, only the far ring (usually fog-covered),
  // where the visual cost of distant obstacles is lowest.
  // cameraPos ({x, z}, optional) feeds the tree LOD (TreeLod.js), which also
  // honours the distance cull through cameraTarget.
  updateVisibility(cameraTarget, cameraPos = null) {
    if (!this._bucketEntries) return;
    const limitSq = 400 * 400;
    for (const entry of this._bucketEntries) {
      let inRange = true;
      if (cameraTarget) {
        const dx = entry.cx - cameraTarget.x;
        const dz = entry.cz - cameraTarget.z;
        inRange = (dx * dx + dz * dz) < limitSq;
      }
      if (entry.mesh.visible !== inRange) entry.mesh.visible = inRange;
    }
    this._trees.update(cameraPos, cameraTarget);
    this._props.update(cameraPos, cameraTarget);
  }

  // Hands a finished ruin / camp prop mesh to the prop LOD with its close-up
  // geometry (null = none: the model keeps one look at every distance).
  _lodProp(mesh, geoT0, list, geoT3 = null) {
    if (!mesh || !(geoT0 || geoT3) || !list.length) return;
    const bs = OBSTACLE_CHUNK_SIZE;
    const bx = Math.floor(list[0].x / bs), bz = Math.floor(list[0].z / bs);
    this._props.attach(mesh, geoT0, geoT3, [bx * bs, bz * bs, (bx + 1) * bs, (bz + 1) * bs]);
  }

  // Hands a finished tier-1 tree mesh to the LOD. geoT0 / geoT3: close-up and
  // simplified models (null = reuse the standard one). `list` is its bucket.
  _lodTree(mesh, geoT0, geoT3, list) {
    if (!mesh || !list.length) return;
    const bs = OBSTACLE_CHUNK_SIZE;
    const bx = Math.floor(list[0].x / bs), bz = Math.floor(list[0].z / bs);
    this._trees.attach(mesh, geoT0, geoT3, [bx * bs, bz * bs, (bx + 1) * bs, (bz + 1) * bs]);
  }

  _of(kind) { return this.terrain.obstacles.filter(o => o.kind === kind); }

  // Groups obstacles by spatial bucket. Returns a Map from a stable key
  // to the list of obstacles in that bucket. Insertion order is
  // preserved (obstacles pushed in terrain.obstacles order).
  _bucketBySpatial(obstacles) {
    const bs = OBSTACLE_CHUNK_SIZE;
    const map = new Map();
    for (const o of obstacles) {
      const bx = Math.floor(o.x / bs);
      const bz = Math.floor(o.z / bs);
      const key = bx + ',' + bz;
      let list = map.get(key);
      if (!list) { list = []; map.set(key, list); }
      list.push(o);
    }
    return map;
  }

  // Runs makeMeshFn(list) once per non-empty spatial bucket. Each call
  // is expected to create its own InstancedMesh (or several, for multi-
  // part obstacles like trees) and register them via _registerMesh.
  _bucketedMeshes(obstacles, makeMeshFn) {
    const buckets = this._bucketBySpatial(obstacles);
    for (const list of buckets.values()) {
      makeMeshFn(list);
    }
  }

  // Splits `list` by `keyOf(o)` (a small integer) into arrays.
  _split(list, n, keyOf) {
    const out = Array.from({ length: n }, () => []);
    for (const o of list) out[keyOf(o)].push(o);
    return out;
  }

  // Registers a freshly created InstancedMesh with the view: adds it to
  // the scene graph, tracks it for disposal, and applies shadow flags.
  // frustumCulled stays at its default (true) — this is the whole point
  // of chunking. `label` names the obstacle kind (debug / tests).
  _registerMesh(mesh, label = '') {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = label;
    this._parent.add(mesh);
    this._meshes.push(mesh);
    return mesh;
  }

  _finish(mesh) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }

  // Fits a model's foot to the ground. ax / az: half extents of the foot
  // along the model's local X / Z; yaw: its Y rotation (three.js sense).
  // follow 0 keeps the model upright, 1 tilts it with the slope, capped at
  // maxTilt radians. The tilt is left in this._tilt (identity when upright).
  // `square` adds the corners of a box foot (walls, buildings).
  // Returns the base height: the lowest ground point under the foot,
  // measured from the tilted base, so no part of the foot hangs in the air.
  _groundFit(x, z, ax, az, yaw = 0, follow = 0, maxTilt = 0, square = false) {
    const hAt = (px, pz) => this.terrain.heightAt(px, pz);
    const hc = hAt(x, z);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const pts = [];
    for (const ring of [1, 0.55]) {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const lx = Math.cos(a) * ax * ring, lz = Math.sin(a) * az * ring;
        const dx = lx * c + lz * s, dz = -lx * s + lz * c;
        pts.push(dx, dz, hAt(x + dx, z + dz) - hc);
      }
    }
    if (square) {
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const lx = sx * ax, lz = sz * az;
        const dx = lx * c + lz * s, dz = -lx * s + lz * c;
        pts.push(dx, dz, hAt(x + dx, z + dz) - hc);
      }
    }
    let tx = 0, tz = 0;
    if (follow > 0 && maxTilt > 0) {
      let sxx = 0, sxz = 0, szz = 0, sxh = 0, szh = 0;
      for (let i = 0; i < pts.length; i += 3) {
        const dx = pts[i], dz = pts[i + 1], dh = pts[i + 2];
        sxx += dx * dx; sxz += dx * dz; szz += dz * dz; sxh += dx * dh; szh += dz * dh;
      }
      const det = sxx * szz - sxz * sxz;
      if (det > 1e-6) {
        tx = follow * (sxh * szz - szh * sxz) / det;
        tz = follow * (szh * sxx - sxh * sxz) / det;
        const slope = Math.hypot(tx, tz);
        const cap = Math.tan(maxTilt);
        if (slope > cap) { tx *= cap / slope; tz *= cap / slope; }
      }
    }
    let low = 0;
    for (let i = 0; i < pts.length; i += 3) {
      low = Math.min(low, pts[i + 2] - tx * pts[i] - tz * pts[i + 1]);
    }
    if (tx || tz) this._tilt.setFromUnitVectors(_up, _n.set(-tx, 1, -tz).normalize());
    else this._tilt.identity();
    return hc + low;
  }

  // Tint of foliage for the biome under (x, z), varied by two rolls.
  _leafColor(col, o, k, hueJitter = null) {
    const biome = biomeAtCell(this.terrain, o.x, o.z);
    const tint = (biome && BiomeTint[biome.id]) ? BiomeTint[biome.id].tree : DEFAULT_TREE_TINT;
    col.setHSL(
      tint.hue + (hueJitter === null ? roll(o, k) * tint.hueRange : hueJitter),
      tint.sat,
      tint.lit + roll(o, k + 1) * tint.litRange
    );
    return col;
  }

  _trunkMaterial() {
    if (!this._barkMat) {
      this._barkMat = new THREE.MeshLambertMaterial({ color: 0x5a4630 });
      this._disposables.push(this._barkMat);
    }
    return this._barkMat;
  }

  _leafMaterial(doubleSide = false) {
    const key = doubleSide ? '_leafMat2' : '_leafMat';
    if (!this[key]) {
      this[key] = new THREE.MeshLambertMaterial({
        color: 0xffffff, flatShading: true, vertexColors: true,
        side: doubleSide ? THREE.DoubleSide : THREE.FrontSide
      });
      this._disposables.push(this[key]);
    }
    return this[key];
  }

  _buildTrees() {
    const trees = this._of(ObstacleKind.TREE);
    if (!trees.length) return;
    const buckets = { standard: [], dead: [], pine: [], round: [] };
    for (const o of trees) {
      let v = o.variant;
      if (!v) {
        // Backward compat for pre-variant saved terrain.
        const biome = biomeAtCell(this.terrain, o.x, o.z);
        const style = (biome && BiomeVisuals[biome.id] &&
          BiomeVisuals[biome.id].treeStyle) || 'standard';
        v = (style === 'dead') ? 'dead' : 'standard';
      }
      if (buckets[v]) buckets[v].push(o);
      else buckets.standard.push(o);
    }
    if (buckets.standard.length) this._buildStandardTrees(buckets.standard);
    if (buckets.dead.length)     this._buildDeadTrees(buckets.dead);
    if (buckets.pine.length)     this._buildPineTrees(buckets.pine);
    if (buckets.round.length)    this._buildRoundTrees(buckets.round);
  }

  // Broadleaf: a trunk (some lean) running up into one of three crown
  // shapes. The trunk ends inside the crown, so the crown never floats.
  _buildStandardTrees(trees) {
    const trunkGeo = new THREE.CylinderGeometry(0.10, 0.17, 1, 6);
    trunkGeo.translate(0, 0.5, 0);
    const crownGeos = STANDARD_CROWNS.map((c) => buildCrownGeometry(c.seed, c));
    this._disposables.push(trunkGeo, ...crownGeos);
    const hiGeos = STANDARD_CROWNS.map((c) => buildCrownGeometryT0(c.seed, c));
    const farGeos = STANDARD_CROWNS.map((c) => buildCrownFarGeometry(c.seed, c));
    const trunkHi = buildTrunkGeometryT0(0.10, 0.17, 1, 10);
    this._disposables.push(...hiGeos, ...farGeos, trunkHi);
    const trunkMat = this._trunkMaterial();
    const crownMat = this._leafMaterial();

    const d = new THREE.Object3D();
    const col = new THREE.Color();
    const crownOf = (o) => pick(o, crownGeos.length, 6);

    this._bucketedMeshes(trees, (list) => {
      const trunks = this._registerMesh(
        new THREE.InstancedMesh(trunkGeo, trunkMat, list.length), 'tree-trunk');
      const groups = this._split(list, crownGeos.length, crownOf);
      const crowns = groups.map((g, k) => g.length
        ? this._registerMesh(new THREE.InstancedMesh(crownGeos[k], crownMat, g.length), 'tree-crown')
        : null);
      const slot = new Array(crownGeos.length).fill(0);

      list.forEach((o, i) => {
        const s = o.scale;
        const trunkH = TerrainConfig.tree.trunkHeight * s;
        const rot = roll(o, 1) * Math.PI * 2;
        const lean = roll(o, 7) < 0.4 ? (roll(o, 8) - 0.5) * 0.3 : 0;
        const hc = this.terrain.heightAt(o.x, o.z);
        const base = this._groundFit(o.x, o.z, 0.17 * s, 0.17 * s) - SINK;
        const crownY = hc + trunkH + 0.9 * s - base;

        d.position.set(o.x, base, o.z);
        d.rotation.set(lean, rot, 0, 'YXZ');
        const thick = s * (0.8 + roll(o, 16) * 0.55);
        d.scale.set(thick, crownY - 0.3 * s, thick);
        d.updateMatrix();
        trunks.setMatrixAt(i, d.matrix);
        trunks.setColorAt(i, col.setScalar(0.8 + roll(o, 9) * 0.35));

        // Crown centre sits on the (possibly leaning) trunk axis.
        _v.set(0, crownY, 0).applyQuaternion(d.quaternion);
        d.position.set(o.x + _v.x, base + _v.y, o.z + _v.z);
        d.rotation.set(0, rot, 0, 'YXZ');
        // Uneven stretch so neighbours do not read as copies.
        const wide = 1.2 + roll(o, 4) * 0.35;
        d.scale.set(wide * s, (0.95 + roll(o, 5) * 0.45) * s, wide * s);
        d.updateMatrix();
        const k = crownOf(o);
        const mesh = crowns[k];
        mesh.setMatrixAt(slot[k], d.matrix);
        mesh.setColorAt(slot[k], this._leafColor(col, o, 2));
        slot[k]++;
      });

      this._finish(trunks);
      this._lodTree(trunks, trunkHi, null, list);
      crowns.forEach((m, k) => {
        if (!m) return;
        this._finish(m);
        this._lodTree(m, hiGeos[k], farGeos[k], list);
      });
    });
  }

  // Dead trees: recursive skeletons in five shapes (one a broken snag).
  _buildDeadTrees(dead) {
    const VARIANTS = DEAD_TREE_STYLES.length;
    const groups = this._split(dead, VARIANTS, (o) => pick(o, VARIANTS, 10));
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    this._disposables.push(mat);
    const d = new THREE.Object3D();
    const col = new THREE.Color();

    groups.forEach((list, v) => {
      if (!list.length) return;
      const geo = buildDeadTreeGeometry(v);
      const geoHi = buildDeadTreeGeometry(v, true);
      this._disposables.push(geo, geoHi);

      this._bucketedMeshes(list, (bucketList) => {
        const mesh = this._registerMesh(
          new THREE.InstancedMesh(geo, mat, bucketList.length), 'tree-dead');
        bucketList.forEach((o, i) => {
          const r = DEAD_TREE_STYLES[v].r * o.scale;
          d.position.set(o.x, this._groundFit(o.x, o.z, r, r) - SINK * 0.5, o.z);
          d.rotation.set(0, roll(o, 1) * Math.PI * 2, 0);
          d.scale.setScalar(o.scale);
          d.updateMatrix();
          mesh.setMatrixAt(i, d.matrix);
          mesh.setColorAt(i, col.setScalar(0.85 + roll(o, 11) * 0.30));
        });
        this._finish(mesh);
        this._lodTree(mesh, geoHi, null, bucketList);
      });
    });
  }

  // Pines: three layouts (classic, slender four-tier, squat), tiers merged
  // into one crown mesh per layout.
  _buildPineTrees(pines) {
    const layouts = PINE_LAYOUTS.map((L, k) => {
      const trunk = new THREE.CylinderGeometry(0.20, 0.14, L.trunk, 5);
      trunk.translate(0, L.trunk / 2, 0);
      const crown = concatGeometries(L.tiers.map(([r, h, y], j) =>
        buildPineTierGeometry(r, h, 301 + k * 17 + j).translate(0, y, 0)));
      const trunkHi = buildTrunkGeometryT0(0.20, 0.14, L.trunk, 8);
      const crownHi = concatGeometries(L.tiers.map(([r, h, y], j) =>
        buildPineTierGeometry(r, h, 301 + k * 17 + j, 18).translate(0, y, 0)));
      const crownFar = concatGeometries(L.tiers.map(([r, h, y], j) =>
        buildPineTierGeometry(r, h, 301 + k * 17 + j, 6).translate(0, y, 0)));
      this._disposables.push(trunk, crown, trunkHi, crownHi, crownFar);
      return { trunk, crown, trunkHi, crownHi, crownFar };
    });
    const trunkMat = this._trunkMaterial();
    const coneMat = this._leafMaterial(true);
    const layoutOf = (o) => pick(o, layouts.length, 12);

    const d = new THREE.Object3D();
    const col = new THREE.Color();

    this._split(pines, layouts.length, layoutOf).forEach((group, k) => {
      if (!group.length) return;
      this._bucketedMeshes(group, (list) => {
        const trunks = this._registerMesh(
          new THREE.InstancedMesh(layouts[k].trunk, trunkMat, list.length), 'tree-trunk');
        const cones = this._registerMesh(
          new THREE.InstancedMesh(layouts[k].crown, coneMat, list.length), 'tree-pine');
        list.forEach((o, i) => {
          const s = o.scale;
          d.position.set(o.x, this._groundFit(o.x, o.z, 0.2 * s, 0.2 * s) - SINK, o.z);
          d.rotation.set((roll(o, 13) - 0.5) * 0.06, roll(o, 1) * Math.PI * 2, 0, 'YXZ');
          const w = s * (0.85 + roll(o, 18) * 0.35);
          d.scale.set(w, s * (0.88 + roll(o, 14) * 0.3), w);
          d.updateMatrix();
          trunks.setMatrixAt(i, d.matrix);
          cones.setMatrixAt(i, d.matrix);
          trunks.setColorAt(i, col.setScalar(0.8 + roll(o, 9) * 0.35));
          cones.setColorAt(i, this._leafColor(col, o, 2));
        });
        this._finish(trunks);
        this._finish(cones);
        this._lodTree(trunks, layouts[k].trunkHi, null, list);
        this._lodTree(cones, layouts[k].crownHi, layouts[k].crownFar, list);
      });
    });
  }

  // Round broadleaf: three crown layouts, lobes merged per layout with
  // their brightness offsets baked in.
  _buildRoundTrees(rounds) {
    const trunkGeo = new THREE.CylinderGeometry(0.26, 0.18, 2.4, 5);
    trunkGeo.translate(0, 1.2, 0);
    this._disposables.push(trunkGeo);
    const crownGeos = ROUND_LAYOUTS.map((lobes) => concatGeometries(
      lobes.map(([seed, sxz, sy, x, y, z]) =>
        buildCrownGeometry(seed).scale(sxz, sy, sxz).translate(x, y, z)),
      lobes.map((_, j) => 0.94 + j * 0.05)));
    this._disposables.push(...crownGeos);
    const hiGeos = ROUND_LAYOUTS.map((lobes) => concatGeometries(
      lobes.map(([seed, sxz, sy, x, y, z]) =>
        buildCrownGeometryT0(seed).scale(sxz, sy, sxz).translate(x, y, z)),
      lobes.map((_, j) => 0.94 + j * 0.05)));
    const farGeos = ROUND_LAYOUTS.map((lobes) => concatGeometries(
      lobes.map(([seed, sxz, sy, x, y, z]) =>
        buildCrownFarGeometry(seed).scale(sxz, sy, sxz).translate(x, y, z)),
      lobes.map((_, j) => 0.94 + j * 0.05)));
    const trunkHi = buildTrunkGeometryT0(0.26, 0.18, 2.4, 10);
    this._disposables.push(...hiGeos, ...farGeos, trunkHi);
    const trunkMat = this._trunkMaterial();
    const crownMat = this._leafMaterial();
    const layoutOf = (o) => pick(o, crownGeos.length, 15);

    const d = new THREE.Object3D();
    const col = new THREE.Color();

    this._bucketedMeshes(rounds, (list) => {
      const trunks = this._registerMesh(
        new THREE.InstancedMesh(trunkGeo, trunkMat, list.length), 'tree-trunk');
      const groups = this._split(list, crownGeos.length, layoutOf);
      const crowns = groups.map((g, k) => g.length
        ? this._registerMesh(new THREE.InstancedMesh(crownGeos[k], crownMat, g.length), 'tree-round')
        : null);
      const slot = new Array(crownGeos.length).fill(0);

      list.forEach((o, i) => {
        const s = o.scale;
        d.position.set(o.x, this._groundFit(o.x, o.z, 0.26 * s, 0.26 * s) - SINK, o.z);
        d.rotation.set((roll(o, 19) - 0.5) * 0.12, roll(o, 1) * Math.PI * 2, 0, 'YXZ');
        const wide = s * (0.85 + roll(o, 16) * 0.35);
        d.scale.set(wide, s * (0.85 + roll(o, 17) * 0.4), wide);
        d.updateMatrix();
        trunks.setMatrixAt(i, d.matrix);
        trunks.setColorAt(i, col.setScalar(0.8 + roll(o, 9) * 0.35));
        const k = layoutOf(o);
        crowns[k].setMatrixAt(slot[k], d.matrix);
        crowns[k].setColorAt(slot[k], this._leafColor(col, o, 2));
        slot[k]++;
      });

      this._finish(trunks);
      this._lodTree(trunks, trunkHi, null, list);
      crowns.forEach((m, k) => {
        if (!m) return;
        this._finish(m);
        this._lodTree(m, hiGeos[k], farGeos[k], list);
      });
    });
  }

  _buildRocks() {
    const rocks = this._of(ObstacleKind.ROCK);
    if (!rocks.length) return;
    const t = this.terrain;

    const mat = new THREE.MeshLambertMaterial({
      color: 0xffffff, flatShading: true, vertexColors: true
    });
    this._disposables.push(mat);

    const d = new THREE.Object3D();
    const col = new THREE.Color();
    const rockColor = (o) => {
      const biome = biomeAtCell(t, o.x, o.z);
      const v = biome && BiomeVisuals[biome.id];
      return (v && v.rock) || DEFAULT_ROCK;
    };

    // Ridge rocks get loose stones at their feet (decoration, no collision).
    const rubble = [];
    for (const o of rocks) {
      if (!o.ridge) continue;
      for (let k = 0; k < 3; k++) {
        const a = hash2(Math.floor(o.x * 10) + k, Math.floor(o.z * 10), 61) * Math.PI * 2;
        const reach = o.r * (0.85 + hash2(Math.floor(o.x * 10), Math.floor(o.z * 10) + k, 62) * 0.45);
        rubble.push({
          x: o.x + Math.cos(a) * reach, z: o.z + Math.sin(a) * reach,
          r: 0.18 + hash2(k, Math.floor(o.x * 7 + o.z * 13), 63) * 0.32,
          rot: a * 3, ridge: false, loose: true
        });
      }
    }

    // Cliff rocks are collision only: the sculpted face is the wall (TerrainCliffSculpt).
    const all = rocks.filter(o => !o.cliff).concat(rubble);
    const variantOf = (o) => Math.min(BOULDER_VARIANTS - 1, Math.floor(
      hash2(Math.floor(o.x * 31), Math.floor(o.z * 31), 17) * BOULDER_VARIANTS));
    this._split(all, BOULDER_VARIANTS, variantOf).forEach((list, variant) => {
      if (!list.length) return;
      const geo = buildBoulderGeometry(variant);
      this._disposables.push(geo);

      this._bucketedMeshes(list, (bucket) => {
        const mesh = this._registerMesh(new THREE.InstancedMesh(geo, mat, bucket.length), 'rock');

        bucket.forEach((o, i) => {
          // Ridge rocks stand tall and jagged, so the barrier reads as one.
          const spike = roll(o, 3);
          const tall = o.ridge ? 1.0 + spike * spike * 1.7 : 0.62 + spike * 0.35;
          const tilt = o.ridge ? 0.7 : 0.35;
          const sx = o.r * (o.ridge ? 0.85 + roll(o, 8) * 0.45 : 1.1);
          // Rest on the slope: the boulder leans with the ground, and its
          // flat foot (~0.85 of its width) sits on the lowest point under it.
          const base = this._groundFit(o.x, o.z, sx * 0.85, o.r * 0.85, o.rot, 0.8, 0.35);
          _q.setFromEuler(_e.set((roll(o, 4) - 0.5) * tilt, o.rot, (roll(o, 5) - 0.5) * tilt));
          d.quaternion.copy(this._tilt).multiply(_q);
          d.scale.set(sx, o.r * tall, o.r);
          const lift = o.r * (o.ridge ? 0.5 : 0.24);
          // The random tilt raises one edge of the foot; sink it back.
          const edge = Math.sin(tilt * 0.5) * sx * 0.85;
          d.position.set(o.x, base + Math.min(lift, 0.45 * o.r * tall) - edge - SINK * 0.5, o.z);
          d.updateMatrix();
          mesh.setMatrixAt(i, d.matrix);
          col.set(rockColor(o)).multiplyScalar(
            (o.ridge ? 0.72 : o.loose ? 0.85 : 0.95) + roll(o, 6) * 0.28);
          mesh.setColorAt(i, col);
        });
        this._finish(mesh);
      });
    });
  }

  _buildWalls() {
    const all = this._of(ObstacleKind.WALL);
    if (!all.length) return;
    const stoneWalls = [];
    const fallenLogs = [];
    for (const w of all) {
      if (w.bridge) continue;
      if (w.logStyle) fallenLogs.push(w);
      else stoneWalls.push(w);
    }
    this._buildStoneWalls(stoneWalls);
    this._buildFallenLogs(fallenLogs);
  }

  _buildStoneWalls(walls) {
    if (!walls.length) return;
    const t = this.terrain;

    // Chop each wall into ~2 unit blocks so it follows the slope.
    const blocks = [];
    for (const w of walls) {
      const len = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
      const n = Math.max(1, Math.ceil(len / 2.2));
      const ang = -Math.atan2(w.z2 - w.z1, w.x2 - w.x1);
      for (let i = 0; i < n; i++) {
        const f = (i + 0.5) / n;
        blocks.push({
          x: w.x1 + (w.x2 - w.x1) * f, z: w.z1 + (w.z2 - w.z1) * f,
          len: len / n, ang, h: w.height, t: w.thickness, wood: !!w.wood
        });
      }
    }

    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this._disposables.push(geo, mat);

    const d = new THREE.Object3D();
    const col = new THREE.Color();

    this._bucketedMeshes(blocks, (list) => {
      const mesh = this._registerMesh(new THREE.InstancedMesh(geo, mat, list.length), 'wall');

      list.forEach((b, i) => {
        const h = b.h * (0.9 + roll(b, 8) * 0.2);
        // Top follows the centre; the foot reaches the lowest corner.
        const top = t.heightAt(b.x, b.z) + h;
        const bottom = this._groundFit(b.x, b.z, b.len * 0.515, b.t / 2, b.ang, 0, 0, true) - SINK;
        d.position.set(b.x, (top + bottom) / 2, b.z);
        d.rotation.set(0, b.ang, 0);
        d.scale.set(b.len * 1.03, top - bottom, b.t);
        d.updateMatrix();
        mesh.setMatrixAt(i, d.matrix);
        const biome = biomeAtCell(t, b.x, b.z);
        const look = biome && BiomeVisuals[biome.id];
        const g = (0.46 + roll(b, 9) * 0.12) * ((look && look.wallShade) || 1);
        if (b.wood) col.setRGB(0.30 + g * 0.2, 0.20 + g * 0.14, 0.11 + g * 0.08);
        else col.setRGB(g, g * 0.97, g * 0.9);
        mesh.setColorAt(i, col);
      });

      this._finish(mesh);
    });
  }

  // Fallen logs lie along the slope (pitched end to end), with a root plate
  // on most and one or two broken branch stubs. Boat logs float level.
  _buildFallenLogs(logs) {
    if (!logs.length) return;
    const t = this.terrain;

    const geo = buildLogGeometry();
    const stubGeo = buildLogStubGeometry();
    const rootGeo = buildLogRootGeometry();
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, flatShading: true });
    this._disposables.push(geo, stubGeo, rootGeo, mat);

    const d = new THREE.Object3D();
    const col = new THREE.Color();

    this._bucketedMeshes(logs, (list) => {
      const details = { stub: [], root: [] };
      const mesh = this._registerMesh(new THREE.InstancedMesh(geo, mat, list.length), 'log');

      list.forEach((o, i) => {
        const len = Math.hypot(o.x2 - o.x1, o.z2 - o.z1);
        const ang = -Math.atan2(o.z2 - o.z1, o.x2 - o.x1);
        const cx = (o.x1 + o.x2) / 2;
        const cz = (o.z1 + o.z2) / 2;
        const boat = o.floatY !== undefined;
        let y, pitch = 0;
        if (boat) {
          y = o.floatY + 0.22;
        } else {
          // Rest on both ends; lift a little over a hump in between.
          const h1 = t.heightAt(o.x1, o.z1), h2 = t.heightAt(o.x2, o.z2);
          let hump = 0;
          for (const f of [0.25, 0.5, 0.75]) {
            const h = t.heightAt(o.x1 + (o.x2 - o.x1) * f, o.z1 + (o.z2 - o.z1) * f);
            hump = Math.max(hump, h - (h1 + (h2 - h1) * f));
          }
          pitch = Math.atan2(h2 - h1, len);
          y = (h1 + h2) / 2 + 0.2 + Math.min(0.3, Math.max(0, hump - 0.12));
        }

        d.position.set(cx, y, cz);
        d.rotation.set(0, ang, pitch, 'YXZ');
        d.scale.set(len, boat ? 1.8 : 1, boat ? 1.8 : 1);
        d.updateMatrix();
        mesh.setMatrixAt(i, d.matrix);
        mesh.setColorAt(i, col.setScalar(0.8 + roll(o, 50) * 0.35));

        if (boat) return;
        // Details ride on the log's frame, unstretched.
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        if (roll(o, 51) < 0.65) {
          _m2.makeTranslation(len / 2 - 0.02, 0, 0);
          details.root.push(_m.copy(d.matrix).multiply(_m2).clone());
        }
        const stubs = 1 + (roll(o, 52) < 0.5 ? 1 : 0);
        for (let k = 0; k < stubs; k++) {
          const f = (roll(o, 53 + k) - 0.5) * 0.6;
          const spin = (roll(o, 55 + k) - 0.5) * 2.2;
          _m2.makeRotationX(spin).setPosition(f * len, 0, 0);
          details.stub.push(_m.copy(d.matrix).multiply(_m2).clone());
        }
      });
      this._finish(mesh);

      for (const [key, g] of [['stub', stubGeo], ['root', rootGeo]]) {
        const mats = details[key];
        if (!mats.length) continue;
        const dm = this._registerMesh(new THREE.InstancedMesh(g, mat, mats.length), 'log-' + key);
        mats.forEach((m, i) => dm.setMatrixAt(i, m));
        this._finish(dm);
      }
    });
  }

  // Columns: plain drums, fluted columns with base and capital, and broken
  // stumps with a jagged top.
  _buildColumns() {
    const columns = this._of(ObstacleKind.COLUMN);
    if (!columns.length) return;
    const t = this.terrain;
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    this._disposables.push(mat);
    const d = new THREE.Object3D();
    const col = new THREE.Color();

    this._split(columns, COLUMN_VARIANTS, (o) => pick(o, COLUMN_VARIANTS, 16)).forEach((group, v) => {
      if (!group.length) return;
      const geo = buildColumnGeometry(v);
      this._disposables.push(geo);
      this._bucketedMeshes(group, (list) => {
        const mesh = this._registerMesh(new THREE.InstancedMesh(geo, mat, list.length), 'column');
        list.forEach((o, i) => {
          const h = o.height * (0.6 + roll(o, 10) * 0.55);
          const tilt = (roll(o, 11) - 0.5) * 0.18;
          const foot = o.r * (v === 0 ? 1.16 : 1.3);
          const base = this._groundFit(o.x, o.z, foot, foot) - SINK - Math.abs(tilt) * foot;
          const hc = t.heightAt(o.x, o.z);
          d.position.set(o.x, base, o.z);
          d.rotation.set(tilt, roll(o, 12) * Math.PI * 2, tilt * 0.5);
          d.scale.set(o.r * 2, hc + h - base, o.r * 2);
          d.updateMatrix();
          mesh.setMatrixAt(i, d.matrix);
          const g = 0.5 + roll(o, 13) * 0.16;
          col.setRGB(g, g * 0.96, g * 0.88);
          mesh.setColorAt(i, col);
        });
        this._finish(mesh);
      });
    });
  }

  _buildBushes() {
    const bushes = this._of(ObstacleKind.BUSH);
    if (!bushes.length) return;
    const cfg = TerrainConfig.bush;
    const mat = this._leafMaterial();

    const d = new THREE.Object3D();
    const col = new THREE.Color();

    this._split(bushes, BUSH_VARIANTS, (o) => pick(o, BUSH_VARIANTS, 20)).forEach((group, v) => {
      if (!group.length) return;
      const geo = buildBushGeometry(v);
      this._disposables.push(geo);
      this._bucketedMeshes(group, (list) => {
        const mesh = this._registerMesh(new THREE.InstancedMesh(geo, mat, list.length), 'bush');
        list.forEach((o, i) => {
          const s = o.scale;
          const rx = cfg.radius * s * 1.15;
          const yaw = roll(o, 21) * Math.PI * 2;
          const base = this._groundFit(o.x, o.z, rx * 0.8, rx * 0.8, yaw, 1, 0.4);
          d.position.set(o.x, base - SINK * 0.5, o.z);
          _q.setFromAxisAngle(_up, yaw);
          d.quaternion.copy(this._tilt).multiply(_q);
          d.scale.set(rx, cfg.height * s * 0.95, rx);
          d.updateMatrix();
          mesh.setMatrixAt(i, d.matrix);
          mesh.setColorAt(i, this._leafColor(col, o, 22, (roll(o, 23) - 0.3) * 0.05));
        });
        this._finish(mesh);
      });
    });
  }

  // Cacti: two-armed saguaro, tall one-armed with buds, barrel clusters.
  // Colours are baked; instances vary brightness only.
  _buildCacti() {
    const cacti = this._of(ObstacleKind.CACTUS);
    if (!cacti.length) return;
    const cfg = TerrainConfig.cactus;
    const R = cfg.radius * 1.5;   // visual radius — wider than collision
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, flatShading: true });
    this._disposables.push(mat);

    const d = new THREE.Object3D();
    const col = new THREE.Color();

    this._split(cacti, CACTUS_VARIANTS, (o) => pick(o, CACTUS_VARIANTS, 30)).forEach((group, v) => {
      if (!group.length) return;
      const geo = buildCactusGeometry(cfg.height, R, v);
      this._disposables.push(geo);
      this._bucketedMeshes(group, (list) => {
        const mesh = this._registerMesh(new THREE.InstancedMesh(geo, mat, list.length), 'cactus');
        list.forEach((o, i) => {
          // Uniform scale keeps arm proportions intact.
          const s = o.scale * (0.85 + roll(o, 31) * 0.30);
          const foot = (v === 2 ? 0.6 : R) * s;
          d.position.set(o.x, this._groundFit(o.x, o.z, foot, foot) - SINK * 0.5, o.z);
          d.rotation.set(0, roll(o, 32) * Math.PI * 2, 0);
          d.scale.setScalar(s);
          d.updateMatrix();
          mesh.setMatrixAt(i, d.matrix);
          mesh.setColorAt(i, col.setScalar(0.85 + roll(o, 33) * 0.20));
        });
        this._finish(mesh);
      });
    });
  }

  _buildPalms() {
    const palms = this._of(ObstacleKind.PALM);
    if (!palms.length) return;
    const cfg = TerrainConfig.palm;
    const mat = this._leafMaterial(true);

    const d = new THREE.Object3D();
    const col = new THREE.Color();

    this._split(palms, PALM_STYLES.length, (o) => pick(o, PALM_STYLES.length, 40)).forEach((group, v) => {
      if (!group.length) return;
      const geo = buildPalmGeometry(cfg.trunkHeight, cfg.crownRadius, PALM_STYLES[v]);
      this._disposables.push(geo);
      this._bucketedMeshes(group, (list) => {
        const mesh = this._registerMesh(new THREE.InstancedMesh(geo, mat, list.length), 'palm');
        list.forEach((o, i) => {
          const s = o.scale;
          d.position.set(o.x, this._groundFit(o.x, o.z, 0.2 * s, 0.2 * s) - SINK, o.z);
          d.rotation.set(0, roll(o, 41) * Math.PI * 2, 0);
          d.scale.set(s, s * (0.85 + roll(o, 42) * 0.35), s);
          d.updateMatrix();
          mesh.setMatrixAt(i, d.matrix);
          mesh.setColorAt(i, col.setScalar(0.88 + roll(o, 43) * 0.24));
        });
        this._finish(mesh);
      });
    });
  }

  // Places a rigid model (ruin, camp prop) on the ground: it leans part
  // way with the slope (less for tall ones, which would look toppled) and
  // sinks until its whole foot touches the ground.
  _placeRigid(d, o, foot, yaw, height) {
    const maxTilt = height > 4 ? 0.04 : height > 2.6 ? 0.08 : 0.2;
    const base = this._groundFit(o.x, o.z, foot.ax, foot.az, yaw, 0.7, maxTilt, true);
    _q.setFromAxisAngle(_up, yaw);
    d.quaternion.copy(this._tilt).multiply(_q);
    d.position.set(o.x, base - SINK * 0.4, o.z);
  }

  // Ruin models: detailed merged geometry (RuinModelBuilder), one
  // InstancedMesh per (model, variant, spatial bucket).
  _buildRuins() {
    const ruins = this._of(ObstacleKind.RUIN);
    if (!ruins.length) return;
    const variantOf = (o) => {
      const n = ruinVariantCount(o.modelId);
      return Math.floor(hash2(Math.floor(o.x * 100), Math.floor(o.z * 100), 31) * n) % n;
    };

    const byModel = new Map();
    for (const o of ruins) {
      const key = o.modelId + '|' + variantOf(o);
      if (!byModel.has(key)) byModel.set(key, []);
      byModel.get(key).push(o);
    }

    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this._disposables.push(mat);
    const d = new THREE.Object3D();
    const col = new THREE.Color();

    for (const [key, list] of byModel) {
      const [modelId, variant] = key.split('|');
      const geo = buildRuinGeometry(modelId, Number(variant));
      if (!geo) continue;
      this._disposables.push(geo);
      const foot = baseFootprint(geo);
      const geoClose = buildRuinGeometry(modelId, Number(variant), true);
      if (geoClose) this._disposables.push(geoClose);
      const geoLow = buildRuinGeometry(modelId, Number(variant), 'low');
      if (geoLow) this._disposables.push(geoLow);

      this._bucketedMeshes(list, (bucketList) => {
        const mesh = this._registerMesh(
          new THREE.InstancedMesh(geo, mat, bucketList.length), 'ruin');

        bucketList.forEach((o, i) => {
          // Negative: obstacle rotation turns +X towards +Z.
          this._placeRigid(d, o, foot, -(o.rot || 0), o.height || 2);
          d.scale.set(1, 1, 1);
          d.updateMatrix();
          mesh.setMatrixAt(i, d.matrix);

          const hash = hash2(Math.floor(o.x * 100), Math.floor(o.z * 100), 9);
          col.setScalar(0.90 + hash * 0.18);
          mesh.setColorAt(i, col);
        });

        this._finish(mesh);
        this._lodProp(mesh, geoClose, bucketList, geoLow);
      });
    }
  }

  // Camp-style scenery props — one InstancedMesh per (modelId, variant,
  // bucket). Variants are the prop kit rebuilt with another seed.
  _buildScenery() {
    const sites = this._of(ObstacleKind.SCENERY);
    if (!sites.length) return;

    const byModel = new Map();
    for (const o of sites) {
      const key = o.modelId + '|' + pick(o, SCENERY_VARIANTS, 60);
      if (!byModel.has(key)) byModel.set(key, []);
      byModel.get(key).push(o);
    }

    const d = new THREE.Object3D();
    const col = new THREE.Color();

    for (const [key, list] of byModel) {
      const [modelId, variant] = key.split('|');
      const built = this._sceneryGeometry(modelId, Number(variant));
      if (!built) continue;

      this._bucketedMeshes(list, (bucketList) => {
        const mesh = this._registerMesh(
          new THREE.InstancedMesh(built.geometry, built.material, bucketList.length), 'scenery');

        bucketList.forEach((o, i) => {
          this._placeRigid(d, o, built.foot, o.rot || 0, o.height || 2);
          d.scale.set(1, 1, 1);
          d.updateMatrix();
          mesh.setMatrixAt(i, d.matrix);

          const hash = hash2(Math.floor(o.x * 100), Math.floor(o.z * 100), 9);
          col.setScalar(0.92 + hash * 0.12);
          mesh.setColorAt(i, col);
        });

        this._finish(mesh);
        this._lodProp(mesh, built.close, bucketList);
      });
    }
  }

  _sceneryGeometry(modelId, variant) {
    if (!this._sceneryGeoCache) this._sceneryGeoCache = new Map();
    const key = modelId + '|' + variant;
    let built = this._sceneryGeoCache.get(key);
    if (built) return built;
    built = buildSceneryGeometry(modelId, variant);
    if (built) {
      built.foot = baseFootprint(built.geometry);
      this._sceneryGeoCache.set(key, built);
      this._disposables.push(built.geometry, built.material);
      if (built.close) this._disposables.push(built.close);
    }
    return built;
  }

  dispose() {
    for (const m of this._meshes) this._parent.remove(m);
    for (const d of this._disposables) d.dispose();
    this._meshes.length = 0;
    this._disposables.length = 0;
    if (this._sceneryGeoCache) this._sceneryGeoCache.clear();
  }
}
