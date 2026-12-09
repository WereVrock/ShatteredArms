// ===== LodWarmupDriver.js =====
// Drives the warm-up jobs LodWarmup.js enumerates: builds + GPU-warms each
// one, batches the (not free) renderer.compile() call instead of paying it
// per job, and paces a long pass with setTimeout slices ('full'/'auto') or
// requestIdleCallback ('background'). Split out of BattleRenderer.js, which
// still exposes warmupLod() as a thin call-through — see the comment there
// for the full story (what this is for, mode semantics, the main.js call
// site).
import { collectVariants, warmupJobs, buildJobModel } from './LodWarmup.js';

// Jobs per compile() call: batches the compile instead of paying it per
// job, while still flushing often enough that an 'auto' timeout lands on a
// clean boundary.
const JOBS_PER_COMPILE = 16;
const SLICE_MS = 6;

//   renderer        the owning BattleRenderer (needs ._instancer and
//                    .sceneSetup; nothing here is stored back on it)
//   allSoldiers      every soldier in the battle (both teams)
//   mode             'full' | 'background' | 'auto'
//   autoDeadlineMs   'auto' only: how long to try the eager pass before
//                    giving up and finishing in the background
export async function runLodWarmup(renderer, allSoldiers, mode, autoDeadlineMs = 5000) {
  const variants = collectVariants(allSoldiers);
  const jobs = warmupJobs(variants);
  // Classic (non-instanced) rendering groups added to the scene just to
  // give compile() something to reach — removed again by flushCompile.
  const pendingGroups = [];

  const runJob = (job) => {
    // One bad variant (a build-time exception) must never hang the whole
    // battle start — drain()/scheduleBackground() both call this from a
    // plain function with nothing upstream to catch a throw, and an
    // uncaught throw here would abandon drain()'s promise forever (see
    // the exception this guard was added for: a battle that never got
    // past "Generating battlefield").
    try {
      const group = buildJobModel(job);
      if (renderer._instancer.enabled) {
        renderer._instancer.warmUp(group);
      } else {
        // Classic (non-instanced) rendering draws each soldier's own
        // group directly, so the model has to actually be in the scene,
        // visible, for the compile() call below to reach its material.
        renderer.sceneSetup.scene.add(group);
        pendingGroups.push(group);
      }
    } catch (e) {
      console.warn('[lod-warmup] job failed, skipping:', job, e);
    }
  };

  const flushCompile = () => {
    renderer._instancer.forceCompileVisible(true);
    try {
      renderer.sceneSetup.renderer.compile(renderer.sceneSetup.scene, renderer.sceneSetup.camera);
    } catch (e) {
      // A failed warm-up compile only costs the stutter it was trying to
      // avoid — never worth blocking or crashing a battle over.
      console.warn('[lod-warmup] compile failed:', e);
    }
    renderer._instancer.forceCompileVisible(false);
    for (const g of pendingGroups) renderer.sceneSetup.scene.remove(g);
    pendingGroups.length = 0;
  };

  // Drains `jobs` in SLICE_MS chunks (so a long 'full'/'auto' pass still
  // yields to the browser between chunks) until done or `deadline` (an
  // absolute performance.now() timestamp, or 0 for "no deadline") passes.
  const drain = (deadline) => new Promise((resolve) => {
    let sinceCompile = 0;
    const step = () => {
      const sliceUntil = performance.now() + SLICE_MS;
      let r = jobs.next();
      while (!r.done) {
        runJob(r.value);
        sinceCompile++;
        if (sinceCompile >= JOBS_PER_COMPILE) { flushCompile(); sinceCompile = 0; }
        if (deadline && performance.now() >= deadline) { resolve('timeout'); return; }
        if (performance.now() >= sliceUntil) break;
        r = jobs.next();
      }
      if (r.done) {
        if (sinceCompile > 0) flushCompile();
        resolve('done');
        return;
      }
      setTimeout(step, 8);
    };
    step();
  });

  // Opportunistic continuation: a slice per idle callback (or a timed
  // fallback where requestIdleCallback doesn't exist), same budget shape
  // as BattleTerrainSetup's scheduleProgressiveUpgrade.
  const scheduleBackground = () => {
    const onIdle = () => {
      const sliceUntil = performance.now() + SLICE_MS;
      let sinceCompile = 0;
      let r = jobs.next();
      while (!r.done && performance.now() < sliceUntil) {
        runJob(r.value);
        sinceCompile++;
        r = jobs.next();
      }
      if (sinceCompile > 0) flushCompile();
      if (!r.done) {
        if (typeof requestIdleCallback === 'function') {
          requestIdleCallback(onIdle, { timeout: 2000 });
        } else {
          setTimeout(onIdle, 500);
        }
      }
    };
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(onIdle, { timeout: 2000 });
    } else {
      setTimeout(onIdle, 500);
    }
  };

  if (mode === 'background') {
    scheduleBackground();
    return;
  }
  if (mode === 'full') {
    await drain(0);
    return;
  }
  // 'auto' (and any unrecognised value, as a safe fallback).
  const result = await drain(performance.now() + autoDeadlineMs);
  if (result === 'timeout') scheduleBackground();
}
