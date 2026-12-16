// ===== SoldierInstancer.js =====
// Collapses every soldier's model parts into a handful of InstancedMesh
// draw calls.
//
// HOW IT WORKS
// SoldierView keeps building and animating its normal per-soldier mesh
// tree. When instancing is on, those trees are detached from the scene
// (so the renderer never draws or matrix-updates them) and this class
// walks them once per frame instead:
//   - computes each node's world matrix itself (skipping hidden subtrees),
//   - drops soldiers outside the camera frustum,
//   - writes every visible mesh into a bucket keyed by
//     (geometry, material "look", casts-shadow).
// Each bucket is one InstancedMesh, so draw calls (main pass AND shadow
// pass) scale with the number of distinct shapes, not soldiers.
//
// A material "look" is everything about a material EXCEPT its colour
// (type, side, vertexColors, map, ...). Colour travels per instance
// (instanceColor), so HP / shield tinting no longer splits buckets.
// The bucket material is a white clone; white x instance colour equals the
// original material colour, so the result is pixel-identical.
//
// WALK-POSE LEGS
// A foot soldier's legs are one mesh whose geometry is swapped between 17
// pre-baked poses. Bucketing by geometry would give every pose its own
// bucket (17 per body variant and tier). Instead such a mesh carries a
// `legRig` in userData: the instancer expands it into its 4 parts
// (thigh/shin, left/right) using the same pose matrices the baked
// geometries were built from, so the parts of every pose share one thigh
// geometry and one shin geometry. Pixel-identical, ~17x fewer buckets.
//
// Geometry and material are read from the mesh every frame, so tint
// material swaps, LOD rebuilds and visibility flips done by SoldierView
// need no cooperation from this class.
//
// Not supported (none exist in the codebase): array materials. Such a mesh
// would not draw while instancing is on.
import * as THREE from 'three';
import { computeLegPoseParts } from './SoldierModelComposer.js';
import { computeKneelPoseParts } from './KneelPose.js?v=leap-tuck';
import { createOutlineMaterial } from './SoldierOutline.js';

const INITIAL_CAPACITY = 32;

// Soldier bounding sphere used for frustum culling. Cavalry with a 2.4
// long lance is the widest soldier; 5 also leaves a margin so shadows of
// just-off-screen soldiers do not pop in.
const CULL_RADIUS = 15;
const CULL_CENTER_Y = 1;

const IDENTITY = new THREE.Matrix4();
const HIDDEN_LOOK = Object.freeze({ hidden: true });

// Scratch matrix for expanded leg parts.
const _legWorld = new THREE.Matrix4();

// Marks the first `floats` entries of an attribute dirty. Uses the partial
// upload API when the installed three.js has it, falls back to the older
// updateRange object, and otherwise uploads the whole buffer.
function touchAttribute(attr, floats) {
  if (typeof attr.addUpdateRange === 'function') {
    if (typeof attr.clearUpdateRanges === 'function') attr.clearUpdateRanges();
    attr.addUpdateRange(0, floats);
  } else if (attr.updateRange) {
    attr.updateRange.offset = 0;
    attr.updateRange.count = floats;
  }
  attr.needsUpdate = true;
}

// Everything one soldier wrote into the buckets during its last full walk:
// the destination bucket, the material (for its colour) and the world
// matrix of every emitted part. Replaying it reproduces that walk's output
// without touching the scene graph.
class PartRecord {
  constructor() {
    this.generation = -1;
    this.cast = false;
    this.count = 0;
    this.buckets = [];
    this.materials = [];
    this.matrices = new Float32Array(16 * 8);
  }

  begin(generation, cast) {
    this.generation = generation;
    this.cast = cast;
    this.count = 0;
  }

  push(bucket, material, matrix) {
    const k = this.count++;
    if ((k + 1) * 16 > this.matrices.length) {
      const grown = new Float32Array(this.matrices.length * 2);
      grown.set(this.matrices);
      this.matrices = grown;
    }
    this.buckets[k] = bucket;
    this.materials[k] = material;
    matrix.toArray(this.matrices, k * 16);
  }

  matches(generation, cast) {
    return this.generation === generation && this.cast === cast;
  }
}

export class SoldierInstancer {
  constructor(scene, enabled = true) {
    this.scene = scene;
    this.enabled = !!enabled;

    // Diagnostic switches, driven by RenderBisect only.
    this.debugHidden = false;
    this.debugNoCast = false;

    // geometry -> Map<number (lookId*2 + cast), bucket>
    this._buckets = new Map();
    // Flat list of every bucket, for the per-frame reset / finalize loops.
    this._all = [];

    // material -> look. Materials are few (tinted materials are shared),
    // so the look string is computed once per material.
    this._looks = new WeakMap();
    this._lookByKey = new Map();
    this._nextLookId = 1;

    this._frustum = new THREE.Frustum();
    this._projView = new THREE.Matrix4();
    this._sphere = new THREE.Sphere();

    this._drawnSoldiers = 0;
    this._culledSoldiers = 0;

    // Bumped by dispose() so records that point at discarded buckets are
    // never replayed.
    this._generation = 0;

    // Every adopted view, so the rebuild check can scan them without
    // depending on the one-shot iterable update() receives.
    this._views = [];

    // What the buckets were last rebuilt from (see _needsRebuild).
    this._sigValid = false;
    this._sigGeneration = -1;
    this._sigProjView = new Float64Array(16);
    this._sigShadowX = NaN;
    this._sigShadowZ = NaN;
    this._sigShadowRange = NaN;
    this._sigHidden = false;
    this._sigNoCast = false;

    // True when the last update() rebuilt the buckets, false when it
    // found nothing changed and left them as they were.
    this.rebuiltLastUpdate = true;
    // PartRecord being filled by the walk in progress, or null.
    this._rec = null;
    // Opacity level of the view being walked (1 = solid).
    this._fade = 1;
    // Outline look of the highlighted view being walked (view._highlight =
    // 'friend' | 'enemy'), or null. Looks are made on first use.
    this._hlLook = null;
    this._outlineLooks = {};

    this._cpuMsSum = 0;
    this._cpuFrames = 0;
  }

  // Called for every newly created SoldierView. SoldierView adds its own
  // group to the scene in its constructor; when instancing is on that group
  // must come back out.
  adopt(view) {
    this._views.push(view);
    if (this.enabled) this.scene.remove(view.group);
  }

  // Removes an adopted view (death props come and go during a battle).
  release(view) {
    const i = this._views.indexOf(view);
    if (i >= 0) this._views.splice(i, 1);
    this.scene.remove(view.group);
    this._sigValid = false;
  }

  // Switches between instanced and classic rendering at runtime.
  setEnabled(on, views) {
    on = !!on;
    if (on === this.enabled) return;
    this.enabled = on;
    this._sigValid = false;

    for (const view of views) {
      if (on) this.scene.remove(view.group);
      else this.scene.add(view.group);
    }

    if (!on) {
      for (let i = 0; i < this._all.length; i++) {
        const b = this._all[i];
        b.n = 0;
        b.mesh.count = 0;
        b.mesh.visible = false;
      }
    }
  }

  // Rebuilds every bucket from the current soldier poses. Must run after
  // all SoldierView.sync calls and before the renderer draws.
  //
  //   views        iterable of SoldierView
  //   camera       the main camera
  //   shadowCenter { x, z } the point shadow range is measured from
  //   shadowRange  world units; Infinity (or <= 0) = every soldier casts
  update(views, camera, shadowCenter, shadowRange) {
    if (!this.enabled) {
      this.rebuiltLastUpdate = true;
      return;
    }

    const t0 = performance.now();

    camera.updateMatrixWorld();
    this._projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._projView);

    if (!this._needsRebuild(shadowCenter, shadowRange)) {
      this.rebuiltLastUpdate = false;
      this._cpuMsSum += performance.now() - t0;
      this._cpuFrames++;
      return;
    }
    this.rebuiltLastUpdate = true;

    const all = this._all;
    for (let i = 0; i < all.length; i++) all[i].n = 0;

    const useRange = shadowRange > 0 && isFinite(shadowRange);
    const range2 = shadowRange * shadowRange;
    const sx = shadowCenter.x;
    const sz = shadowCenter.z;

    const sphere = this._sphere;
    sphere.radius = CULL_RADIUS;

    let drawn = 0;
    let culled = 0;

    for (const view of views) {
      const group = view.group;
      if (!group.visible) continue;

      // Cull sphere centred CULL_CENTER_Y above the soldier's FEET, not at
      // a fixed world Y. group.position.y now carries the terrain height
      // under the soldier, so a fixed y=1 sphere on a hilltop would sit
      // below the actual model and cull visible soldiers (or, on a slope,
      // cull them outright as the camera pans and the frustum boundary
      // sweeps their real Y). The XZ cull and shadow-range logic below are
      // unaffected — they only compare x and z.
      const p = group.position;
      sphere.center.set(p.x, p.y + CULL_CENTER_Y, p.z);
      // Hysteresis on the per-soldier frustum-cull decision.
      //
      // The raw intersectsSphere check flips frame-to-frame for a
      // soldier whose bounding sphere sits right on the frustum
      // boundary — which is exactly what a soldier at the screen edge
      // is during a camera pan. Floating-point precision and the fact
      // that the frustum planes are recomputed every frame make the
      // boolean genuinely unstable there: visible -> culled -> visible
      // -> culled, one flip per frame.
      //
      // Each flip removes the soldier from its instanced bucket for
      // that frame, so the body is not drawn. The shadow map, though,
      // is refreshed on a ~30 Hz throttle (see SceneSetup.render), so
      // on the flip frames the previous shadow is still in the map.
      // Net effect: "the body briefly disappears while its shadow
      // stays where it was" — the flicker this patch removes.
      //
      // Fix: a wider radius for the currently-visible case. A soldier
      // that was visible last frame has to be well outside the frustum
      // (2.5x the normal cull radius) before it is dropped this frame.
      // A soldier that was culled re-enters as soon as it touches the
      // normal radius, so recovery is immediate. The boundary therefore
      // has a proper dead band and cannot flip per frame.
      //
      // The per-view flag needs no initialisation: undefined !== false,
      // so a fresh view starts on the "visible" branch (normal-radius
      // cull) — the safe default.
      sphere.radius = (view._cullVisible === false)
        ? CULL_RADIUS
        : CULL_RADIUS * 2.5;
      const inFrustum = this._frustum.intersectsSphere(sphere);
      sphere.radius = CULL_RADIUS;
      if (!inFrustum) {
        view._cullVisible = false;
        culled++;
        continue;
      }
      view._cullVisible = true;

      let cast = true;
      if (useRange) {
        const dx = p.x - sx;
        const dz = p.z - sz;
        cast = dx * dx + dz * dz <= range2;
      }

      this._drawView(view, group, cast);
      drawn++;
    }

    // Buckets created during the walk were appended to _all; the loop
    // above is finished, so iterating here is safe.
    for (let i = 0; i < all.length; i++) this._finalize(all[i]);

    this._drawnSoldiers = drawn;
    this._culledSoldiers = culled;

    this._cpuMsSum += performance.now() - t0;
    this._cpuFrames++;
  }

  // One-line summary for the frame diagnostic. Also resets the CPU timer.
  describe() {
    let active = 0;
    let instances = 0;
    for (const b of this._all) {
      if (b.n > 0) {
        active++;
        instances += b.n;
      }
    }
    const cpu = this._cpuFrames > 0 ? this._cpuMsSum / this._cpuFrames : 0;
    this._cpuMsSum = 0;
    this._cpuFrames = 0;

    return `enabled=${this.enabled} buckets=${active}/${this._all.length} ` +
      `parts=${instances} soldiers=${this._drawnSoldiers} culled=${this._culledSoldiers} ` +
      `cpu=${cpu.toFixed(2)}ms`;
  }

  dispose() {
    for (const b of this._all) {
      this.scene.remove(b.mesh);
      b.mesh.dispose();
    }
    for (const look of this._lookByKey.values()) look.material.dispose();
    this._all.length = 0;
    this._generation++;
    this._buckets.clear();
    this._lookByKey.clear();
  }

  // Pre-creates whatever bucket (InstancedMesh + material) a throwaway
  // model's parts need, so no real soldier is ever the first to trigger that
  // bucket's GPU buffer allocation mid-battle. `group` is a model built by
  // LodWarmup.buildJobModel and never added to the scene itself — only its
  // parts are walked and written into bucket arrays, then immediately rolled
  // back to whatever was there before (0 for a freshly created bucket), so
  // nothing from this call is ever drawn. See forceCompileVisible for making
  // a new bucket's shader actually compile ahead of time too.
  warmUp(group) {
    if (!this.enabled) return;
    const before = new Map();
    for (const b of this._all) before.set(b, b.n);

    group.updateMatrixWorld(true);
    this._drawView({ group, _dirty: true, _partRecord: null }, group, true);

    for (const b of this._all) {
      const n = before.has(b) ? before.get(b) : 0;
      b.n = n;
      b.mesh.count = n;
      if (n === 0) b.mesh.visible = false;
    }
  }

  // Temporarily makes every currently-empty bucket's InstancedMesh visible
  // (count stays 0, so nothing actually draws) so a renderer.compile() call
  // reaches its material/program, then (on=false) reverts. Buckets holding
  // real soldiers are left alone either way.
  forceCompileVisible(on) {
    for (const b of this._all) {
      if (b.n === 0) b.mesh.visible = on;
    }
  }

  // --- traversal ----------------------------------------------------------

  // True when anything that decides the buckets' contents changed since the
  // last rebuild: the camera frustum, the shadow centre or range, a debug
  // switch, a discarded bucket set, or a visible view whose sync rewrote
  // its nodes. A culled dirty view is ignored: only a camera change can
  // bring it back, and the frustum check catches that.
  _needsRebuild(shadowCenter, shadowRange) {
    const pv = this._projView.elements;
    const last = this._sigProjView;

    let changed = !this._sigValid
      || this._sigGeneration !== this._generation
      || this._sigShadowX !== shadowCenter.x
      || this._sigShadowZ !== shadowCenter.z
      || this._sigShadowRange !== shadowRange
      || this._sigHidden !== this.debugHidden
      || this._sigNoCast !== this.debugNoCast;

    for (let i = 0; !changed && i < 16; i++) {
      if (pv[i] !== last[i]) changed = true;
    }

    if (!changed) {
      const views = this._views;
      for (let i = 0; i < views.length; i++) {
        const view = views[i];
        if (view._dirty && view._cullVisible !== false) {
          changed = true;
          break;
        }
      }
    }

    if (changed) {
      for (let i = 0; i < 16; i++) last[i] = pv[i];
      this._sigValid = true;
      this._sigGeneration = this._generation;
      this._sigShadowX = shadowCenter.x;
      this._sigShadowZ = shadowCenter.z;
      this._sigShadowRange = shadowRange;
      this._sigHidden = this.debugHidden;
      this._sigNoCast = this.debugNoCast;
    }
    return changed;
  }

  // Draws one soldier. A view whose sync was skipped since its last walk has
  // exactly the same node tree, so its recorded parts are replayed instead
  // of walking the tree again. The record is also rebuilt when the shadow
  // flag changed, since that selects a different bucket.
  _drawView(view, group, cast) {
    let record = view._partRecord;
    if (!record) record = view._partRecord = new PartRecord();

    // A highlighted soldier always walks: the replay record holds no outline.
    const hl = view._highlight ? this._outlineLook(view._highlight) : null;
    if (!hl && !view._dirty && record.matches(this._generation, cast)) {
      this._replay(record, group);
      return;
    }

    // A fading corpse (render/CorpseFate.js) draws through translucent look
    // variants and casts no shadow.
    const fade = view._fadeLevel !== undefined && view._fadeLevel < 1 ? view._fadeLevel : 1;
    if (fade < 1) cast = false;
    record.begin(this._generation, cast);
    this._rec = record;
    this._fade = fade;
    this._hlLook = fade < 1 ? null : hl;
    this._walk(group, IDENTITY, cast);
    this._hlLook = null;
    this._fade = 1;
    this._rec = null;
    view._dirty = false;
  }

  _outlineLook(kind) {
    let look = this._outlineLooks[kind];
    if (!look) {
      look = this._outlineLooks[kind] = {
        hidden: false, id: this._nextLookId++, material: createOutlineMaterial(kind)
      };
    }
    return look;
  }

  // One extra instance of a part, drawn as the soldier's outline hull.
  _emitOutline(geometry, matrix) {
    const bucket = this._bucketFor(geometry, this._hlLook, false);
    if (bucket.n >= bucket.cap) this._grow(bucket);
    const i = bucket.n++;
    matrix.toArray(bucket.matArr, i * 16);
    const o = i * 3;
    bucket.colArr[o] = 1;
    bucket.colArr[o + 1] = 1;
    bucket.colArr[o + 2] = 1;
  }

  // Writes a recorded soldier into the buckets. Mirrors the write in
  // _emitPart; the colour is read from the material again so a material
  // whose colour changes in place is never replayed stale.
  _replay(record, group) {
    const { count, buckets, materials, matrices } = record;

    for (let k = 0; k < count; k++) {
      const bucket = buckets[k];
      if (bucket.n >= bucket.cap) this._grow(bucket);

      const i = bucket.n++;
      const src = k * 16;
      const dst = i * 16;
      const matArr = bucket.matArr;
      for (let j = 0; j < 16; j++) matArr[dst + j] = matrices[src + j];

      const c = materials[k].color;
      const o = i * 3;
      bucket.colArr[o] = c.r;
      bucket.colArr[o + 1] = c.g;
      bucket.colArr[o + 2] = c.b;
    }

    // Keep the flicker audit fed: the first emitted part is the body mesh.
    if (count > 0) {
      group._auditDrawnX = matrices[12];
      group._auditDrawnZ = matrices[14];
    }
  }

  // Computes world matrices top-down and emits every visible mesh. Hidden
  // subtrees are skipped entirely (their matrices are not needed).
  _walk(node, parentWorld, soldierCast) {
    // Top-level call for a view's root group: reset the audit slot for
    // this view. `parentWorld === IDENTITY` only ever matches the very
    // first call of the walk (see `_walk(group, IDENTITY, cast)` in
    // update()); every nested call passes a real node's matrixWorld.
    if (parentWorld === IDENTITY) {
      node._auditDrawnX = undefined;
      node._auditDrawnZ = undefined;
      this._auditCurrentRoot = node;
    }

    if (node.matrixAutoUpdate) node.updateMatrix();
    node.matrixWorld.multiplyMatrices(parentWorld, node.matrix);

    if (node.isMesh) this._emit(node, soldierCast);

    const children = node.children;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (child.visible) this._walk(child, node.matrixWorld, soldierCast);
    }
  }

  _emit(mesh, soldierCast) {
    const material = mesh.material;
    if (!material) return;

    const rig = mesh.userData.legRig;
    if (rig) {
      this._emitLegs(mesh, rig, material, soldierCast);
      return;
    }

    const geometry = mesh.geometry;
    if (!geometry) return;
    this._emitPart(geometry, material, mesh.matrixWorld,
      soldierCast && mesh.castShadow === true);
  }

  // Expands a walk-pose leg mesh into its thigh / shin parts for the pose
  // SoldierView last selected. The per-pose local matrices are computed
  // once per rig (shared by every soldier of the same variant and tier).
_emitLegs(mesh, rig, material, soldierCast) {
    const idx = mesh.userData.poseIdx | 0;
    let parts = rig.local[idx];
    if (!parts) {
      if (idx > rig.poseCount) {
        // Kneel poses live after the walk poses: poseCount + 1 + stage.
        parts = computeKneelPoseParts(rig.left, rig.right, idx - rig.poseCount - 1);
      } else {
        parts = computeLegPoseParts(
          rig.left, rig.right,
          idx === 0 ? -1 : (idx - 1) / rig.poseCount
        );
      }
      rig.local[idx] = parts;
    }

    const cast = soldierCast && mesh.castShadow === true;
    for (let i = 0; i < parts.length; i++) {
      _legWorld.multiplyMatrices(mesh.matrixWorld, parts[i].matrix);
      this._emitPart(parts[i].geometry, material, _legWorld, cast);
    }
  }

  _emitPart(geometry, material, matrix, cast) {
    if (material.visible === false) return;

    let look = this._looks.get(material);
    if (!look) look = this._registerLook(material);
    if (look.hidden) return;
    if (this._fade < 1) look = this._fadeLook(look, this._fade);

    const bucket = this._bucketFor(geometry, look, cast);

    if (bucket.n >= bucket.cap) this._grow(bucket);

    const i = bucket.n++;
    matrix.toArray(bucket.matArr, i * 16);

    const c = material.color;
    const o = i * 3;
    bucket.colArr[o] = c.r;
    bucket.colArr[o + 1] = c.g;
    bucket.colArr[o + 2] = c.b;

    if (this._rec) this._rec.push(bucket, material, matrix);
    if (this._hlLook && geometry.attributes.normal) this._emitOutline(geometry, matrix);

    // Audit tracking: record the FIRST mesh emitted per view per frame.
    //
    // Every body builder adds its merged body mesh (torso + head) to the
    // body group BEFORE adding legs, helmet, weapons, or quiver, so the
    // first mesh the walk reaches for any soldier is the body mesh. The
    // body mesh's local position is (0, 0, 0) inside the rider, and the
    // rider's local position is (0, mountHeight, 0) — Y only. So the
    // body's world XZ equals view.group.position XZ exactly. That makes
    // it the correct reference for the flicker audit: "was this soldier
    // drawn, and if so at the position the scene graph says it should
    // be?". Legs, weapons, and shields all sit at offsets from that and
    // are intentionally not used.
    //
    // The slot is cleared in _walk at the start of each view's walk and
    // filled exactly once per frame (the first mesh emitted claims it,
    // subsequent parts are ignored via the `=== undefined` guard).
    const root = this._auditCurrentRoot;
    if (root && root._auditDrawnX === undefined) {
      root._auditDrawnX = matrix.elements[12];
      root._auditDrawnZ = matrix.elements[14];
    }
  }

  // --- looks and buckets --------------------------------------------------

  _registerLook(material) {
    if (Array.isArray(material)) {
      this._looks.set(material, HIDDEN_LOOK);
      return HIDDEN_LOOK;
    }

    const key = [
      material.type,
      material.side,
      material.vertexColors ? 1 : 0,
      material.map ? material.map.uuid : '',
      material.transparent ? 1 : 0,
      material.opacity,
      material.alphaTest,
      material.flatShading ? 1 : 0,
      material.fog ? 1 : 0,
      material.emissive ? material.emissive.getHex() : 0
    ].join('|');

    let look = this._lookByKey.get(key);
    if (!look) {
      const clone = material.clone();
      clone.color.setHex(0xffffff);
      look = { hidden: false, id: this._nextLookId++, material: clone };
      this._lookByKey.set(key, look);
    }
    this._looks.set(material, look);
    return look;
  }

  // Translucent twin of a look, one per opacity level (levels are quantized by
  // CorpseFate, so a handful of extra buckets at most).
  _fadeLook(look, level) {
    const key = 'fade|' + look.id + '|' + level;
    let v = this._lookByKey.get(key);
    if (!v) {
      const clone = look.material.clone();
      clone.transparent = true;
      clone.opacity = level;
      v = { hidden: false, id: this._nextLookId++, material: clone };
      this._lookByKey.set(key, v);
    }
    return v;
  }

  _bucketFor(geometry, look, cast) {
    let perGeometry = this._buckets.get(geometry);
    if (!perGeometry) {
      perGeometry = new Map();
      this._buckets.set(geometry, perGeometry);
    }

    const key = look.id * 2 + (cast ? 1 : 0);
    let bucket = perGeometry.get(key);
    if (!bucket) {
      const mesh = this._buildMesh(geometry, look, cast, INITIAL_CAPACITY);
      this.scene.add(mesh);
      bucket = {
        geometry,
        look,
        cast,
        mesh,
        cap: INITIAL_CAPACITY,
        n: 0,
        matArr: mesh.instanceMatrix.array,
        colArr: mesh.instanceColor.array
      };
      perGeometry.set(key, bucket);
      this._all.push(bucket);
    }
    return bucket;
  }

  _buildMesh(geometry, look, cast, capacity) {
    const mesh = new THREE.InstancedMesh(geometry, look.material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const colors = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    colors.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = colors;

    mesh.castShadow = cast;
    mesh.receiveShadow = false;
    // Instance positions change every frame; the CPU cull above replaces
    // three.js's per-object cull.
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    // Picking never touches scene geometry (see BattleRenderer).
    mesh.raycast = () => {};
    mesh.count = 0;
    mesh.visible = false;
    return mesh;
  }

  // Doubles a bucket's capacity. The InstancedMesh is replaced (not just
  // its arrays) so the old GPU buffers are released through dispose().
  _grow(bucket) {
    const next = this._buildMesh(bucket.geometry, bucket.look, bucket.cast, bucket.cap * 2);
    next.instanceMatrix.array.set(bucket.matArr);
    next.instanceColor.array.set(bucket.colArr);

    this.scene.remove(bucket.mesh);
    bucket.mesh.dispose();
    this.scene.add(next);

    bucket.mesh = next;
    bucket.cap *= 2;
    bucket.matArr = next.instanceMatrix.array;
    bucket.colArr = next.instanceColor.array;
  }

  _finalize(bucket) {
    const mesh = bucket.mesh;
    if (bucket.n === 0 || this.debugHidden) {
      mesh.count = 0;
      mesh.visible = false;
      return;
    }
    mesh.castShadow = bucket.cast && !this.debugNoCast;
    mesh.visible = true;
    mesh.count = bucket.n;
    touchAttribute(mesh.instanceMatrix, bucket.n * 16);
    touchAttribute(mesh.instanceColor, bucket.n * 3);
  }
}
