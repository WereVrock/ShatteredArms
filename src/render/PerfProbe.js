// ===== PerfProbe.js =====
// Developer tool: measures what each scene group costs per frame.
// Run `__perfProbe()` from the browser console during a battle.
//
// Method: renderer.render is wrapped for the duration of the probe. For each
// test the wrapper hides a group (or swaps the terrain material) just before
// the real render and restores everything right after, so no owner of those
// objects ever sees a changed state. A 1x1 readPixels after the render forces
// the GPU to finish, so the measured time is CPU + GPU for the render call
// and is not capped by vsync.
//
// Remove by deleting this file and the two lines in BattleRenderer that
// reference it.
import * as THREE from 'three';

const WARMUP_MS = 600;
const SAMPLE_MS = 2000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function median(values) {
  if (!values.length) return NaN;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

// Sorts scene objects into groups by what they are, not by who owns them.
function collectGroups(scene, ground) {
  const g = {
    terrain: [], water: [], ground: [], obstacles: [], soldiers: [], weather: []
  };
  scene.traverse((o) => {
    if (o === ground) { g.ground.push(o); return; }
    // WeatherParticles sets renderOrder 10 on its Points.
    if (o.isPoints && o.renderOrder === 10) { g.weather.push(o); return; }
    if (o.isInstancedMesh) {
      // Obstacle buckets receive shadows; soldier buckets do not.
      (o.receiveShadow ? g.obstacles : g.soldiers).push(o);
      return;
    }
    if (o.isMesh && o.geometry && o.geometry.attributes) {
      if (o.geometry.attributes.overlayUv) g.terrain.push(o);
      else if (o.geometry.attributes.aWater) g.water.push(o);
    }
  });
  return g;
}

const TESTS = [
  { name: 'baseline' },
  { name: 'resolution x0.5 (fill-rate control)', pixelScale: 0.5 },
  { name: 'terrain OFF', hide: ['terrain'] },
  { name: 'terrain -> plain textured material', swapTerrain: true },
  { name: 'ground OFF', hide: ['ground'] },
  { name: 'terrain + ground OFF', hide: ['terrain', 'ground'] },
  { name: 'water OFF', hide: ['water'] },
  { name: 'obstacles OFF', hide: ['obstacles'] },
  { name: 'soldiers OFF', hide: ['soldiers'] },
  { name: 'weather OFF', hide: ['weather'] },
  { name: 'everything above OFF',
    hide: ['terrain', 'ground', 'water', 'obstacles', 'soldiers', 'weather'] },
  { name: 'baseline (again, drift check)' }
];

export class PerfProbe {
  static _running = false;

  static async run(sceneSetup) {
    if (PerfProbe._running) {
      console.warn('[perf-probe] already running');
      return;
    }
    PerfProbe._running = true;

    const r = sceneSetup.renderer;
    const gl = r.getContext();
    const px = new Uint8Array(4);
    const hadOwnRender = Object.prototype.hasOwnProperty.call(r, 'render');
    const originalRender = r.render;
    const basic = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const prevPixelRatio = r.getPixelRatio();
    const wasAuto = sceneSetup._resolutionAuto;
    // The adaptive resolution must not change the buffer mid-measurement.
    sceneSetup._resolutionAuto = false;

    const state = { hide: [], swap: [], recording: false, samples: [] };

    r.render = function (scene, camera) {
      const hide = state.hide;
      const swap = state.swap;
      const prevVisible = hide.map((o) => o.visible);
      const prevMaterial = swap.map((o) => o.material);
      for (let i = 0; i < hide.length; i++) hide[i].visible = false;
      for (let i = 0; i < swap.length; i++) swap[i].material = basic;

      const t0 = performance.now();
      originalRender.call(r, scene, camera);
      if (state.recording) {
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        state.samples.push(performance.now() - t0);
      }

      for (let i = 0; i < hide.length; i++) hide[i].visible = prevVisible[i];
      for (let i = 0; i < swap.length; i++) swap[i].material = prevMaterial[i];
    };

    const rows = [];
    try {
      const groups = collectGroups(sceneSetup.scene, sceneSetup.ground);
      console.log('[perf-probe] objects per group: ' + Object.keys(groups)
        .map((k) => `${k}=${groups[k].length}`).join(', '));
      console.log('[perf-probe] running ' + TESTS.length + ' tests, ~' +
        Math.round(TESTS.length * (WARMUP_MS + SAMPLE_MS) / 1000) + ' s. ' +
        'Do not touch the camera.');

      let baseline = NaN;
      for (const test of TESTS) {
        // Re-collect each test: soldier buckets can be created lazily.
        const g = collectGroups(sceneSetup.scene, sceneSetup.ground);
        state.hide = [];
        for (const key of (test.hide || [])) state.hide.push(...g[key]);
        state.swap = test.swapTerrain ? g.terrain : [];
        if (test.swapTerrain && g.terrain.length) {
          basic.map = g.terrain[0].material.map || null;
          basic.needsUpdate = true;
        }
        if (test.pixelScale) r.setPixelRatio(prevPixelRatio * test.pixelScale);

        state.recording = false;
        await sleep(WARMUP_MS);
        state.samples = [];
        state.recording = true;
        await sleep(SAMPLE_MS);
        state.recording = false;

        if (test.pixelScale) r.setPixelRatio(prevPixelRatio);

        const ms = median(state.samples);
        if (test.name === 'baseline') baseline = ms;
        rows.push({
          test: test.name,
          'ms/frame': +ms.toFixed(2),
          'fps (render only)': +(1000 / ms).toFixed(0),
          'saved ms': +(baseline - ms).toFixed(2),
          frames: state.samples.length
        });
      }
    } finally {
      state.hide = [];
      state.swap = [];
      state.recording = false;
      if (hadOwnRender) r.render = originalRender;
      else delete r.render;
      r.setPixelRatio(prevPixelRatio);
      sceneSetup._resolutionAuto = wasAuto;
      basic.dispose();
      PerfProbe._running = false;
    }

    console.table(rows);
    return rows;
  }
}