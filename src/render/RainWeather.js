// ===== RainWeather.js =====
// A single rain shower per battle, chosen by biome (config/RainConfig.js).
// Render only. `sync` rolls the dice when a new terrain appears; `update`
// advances the shower clock and returns the current wetness 0..1 (the
// renderer uses it to grey the sky and dim the sun). Streaks are one
// LineSegments mesh that wraps around the camera target like WeatherParticles.

import * as THREE from 'three';
import { RainConfig, RAIN_FADE_SECONDS } from '../config/RainConfig.js';

const MAX_STREAKS = 1400;
const LOW_SCALE = 0.4;
const SPAWN_Y = 30;
const FALL_SPEED = 46;
const SLANT = 6;          // sideways drift, world units / s
const STREAK_LEN = 1.5;

const rand = (lo, hi) => lo + Math.random() * (hi - lo);

export class RainWeather {
  constructor(scene) {
    this.scene = scene;
    this._terrain = null;
    this._plan = null;      // { start, end, power } in seconds, or null (dry battle)
    this._clock = 0;
    this._wet = 0;
    this._quality = 'full';
    this._lines = null;
    this._rel = null;
    this._xz = null;
    this._bounds = 120;
    this._cap = 0;
  }

  get wetness() { return this._wet; }

  setQuality(q) {
    this._quality = (q === 'off' || q === 'low') ? q : 'full';
    if (this._quality === 'off') this._disposeMesh();
  }

  // New terrain object = new battle: roll the weather again.
  sync(terrain, bounds) {
    this._bounds = bounds || 120;
    if (terrain === this._terrain) return;
    this._terrain = terrain;
    this._clock = 0;
    this._wet = 0;
    this._plan = null;
    this._disposeMesh();
    const cfg = terrain && RainConfig[terrain.dominantBiome];
    if (!cfg || Math.random() >= cfg.chance) return;
    const early = Math.random() < cfg.early;
    const start = early ? 0 : rand(cfg.startS[0], cfg.startS[1]);
    const len = rand(cfg.lengthS[0], cfg.lengthS[1]);
    this._plan = { start, end: start + len, power: rand(cfg.power[0], cfg.power[1]) };
  }

  // Shower envelope: ramps in over the fade time, holds, ramps out; a shower
  // that is already running at battle start skips the ramp-in.
  _envelope() {
    const p = this._plan;
    if (!p) return 0;
    const t = this._clock;
    const f = RAIN_FADE_SECONDS;
    const inn = p.start <= 0 ? 1 : Math.min(1, Math.max(0, (t - p.start) / f));
    const out = Math.min(1, Math.max(0, (p.end - t) / f));
    return Math.min(inn, out) * p.power;
  }

  update(dt, cameraTarget, heightAt) {
    if (dt > 0 && this._plan) this._clock += dt;
    const level = this._envelope();
    this._wet = level;
    if (this._plan && this._clock > this._plan.end) this._plan = null;   // over for good

    if (level <= 0.01 || this._quality === 'off') {
      if (this._lines) this._lines.visible = false;
      return;
    }
    if (!this._lines) this._build();
    const lines = this._lines;
    lines.visible = true;
    const scale = this._quality === 'low' ? LOW_SCALE : 1;
    const n = Math.max(8, Math.round(this._cap * scale * level));
    lines.geometry.setDrawRange(0, n * 2);
    lines.material.opacity = 0.18 + 0.27 * level;

    if (!(dt > 0)) return;
    const pos = lines.geometry.attributes.position.array;
    const rel = this._rel, xz = this._xz, b = this._bounds;
    const cx = cameraTarget.x, cz = cameraTarget.z;
    const dy = FALL_SPEED * dt;
    const dx = SLANT * dt;
    const k = STREAK_LEN / FALL_SPEED;
    for (let i = 0; i < n; i++) {
      xz[i * 2] += dx;
      if (xz[i * 2] - cx > b) xz[i * 2] -= b * 2;
      else if (xz[i * 2] - cx < -b) xz[i * 2] += b * 2;
      const z = xz[i * 2 + 1];
      if (z - cz > b) xz[i * 2 + 1] -= b * 2;
      else if (z - cz < -b) xz[i * 2 + 1] += b * 2;
      rel[i] -= dy;
      if (rel[i] < 0) rel[i] += SPAWN_Y;
      const x = xz[i * 2], zz = xz[i * 2 + 1];
      const y = (heightAt ? heightAt(x, zz) : 0) + rel[i];
      const o = i * 6;
      pos[o] = x;               pos[o + 1] = y;                   pos[o + 2] = zz;
      pos[o + 3] = x - SLANT * k; pos[o + 4] = y + STREAK_LEN;    pos[o + 5] = zz;
    }
    lines.geometry.attributes.position.needsUpdate = true;
  }

  _build() {
    const cap = MAX_STREAKS;
    this._cap = cap;
    this._rel = new Float32Array(cap);
    this._xz = new Float32Array(cap * 2);
    const b = this._bounds;
    for (let i = 0; i < cap; i++) {
      this._rel[i] = Math.random() * SPAWN_Y;
      this._xz[i * 2] = (Math.random() - 0.5) * b * 2;
      this._xz[i * 2 + 1] = (Math.random() - 0.5) * b * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cap * 6), 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xb8c4d0, transparent: true, opacity: 0.3, depthWrite: false, fog: false
    });
    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    lines.renderOrder = 11;
    this.scene.add(lines);
    this._lines = lines;
  }

  _disposeMesh() {
    if (!this._lines) return;
    this.scene.remove(this._lines);
    this._lines.geometry.dispose();
    this._lines.material.dispose();
    this._lines = null;
  }

  dispose() { this._disposeMesh(); this._terrain = null; this._plan = null; }
}
