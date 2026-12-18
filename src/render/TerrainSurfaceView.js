import * as THREE from 'three';
import { TerrainTypes, TerrainType } from '../config/TerrainConfig.js';
import { bridgeBedHeight } from '../sim/BridgeTiers.js';
import { BiomeList } from '../config/BiomeConfig.js';
import { BiomeVisuals, TERRAIN_TYPE_KEY } from '../config/BiomeVisuals.js';
import { vnoise } from '../sim/TerrainNoise.js';
import {
  buildDetailTexture, buildSurfaceMaskTexture, buildEmberMaskTexture, buildReachMaskTexture
} from './TerrainDetailTextures.js';

// Pixels per terrain cell, per axis, in the colour overlay texture.
// The INITIAL battle-load build uses this smaller value so the first
// frame after a battle load ships quickly (this was the value that made
// load fast before the 5x buffer made the texture build dominate). A
// follow-up idle callback re-builds the overlay at TARGET_TEX_SCALE and
// swaps it into the shader — see upgradeOverlayTexture() and
// BattleTerrainSetup.scheduleProgressiveUpgrade(). Players get a fast
// load followed by the authored crispness a moment later.
const TEX_SCALE = 2;
const TARGET_TEX_SCALE = 3;
// Must equal SceneSetup's GROUND_EXTENT: the base UV span matches the flat
// ground's plane so the grass texture tiles identically.
const GROUND_UV_SPAN = 6000;
// Terrain cells per chunk edge. See the previous version of this file — the
// chunk grid is what makes frustum culling work on the terrain mesh.
const CHUNK_CELLS = 48;
// World units covered by one repeat of the detail texture, per pattern.
const TILE = { grain: 7.0, ripple: 6.5, blotch: 15.0, rock: 9.5, cobble: 3.6 };

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

// The displaced ground: a heightfield mesh over the generated region,
// split into CHUNK_CELLS×CHUNK_CELLS tiles. Each chunk is ONE mesh with
// ONE material that samples both the base grass texture and the terrain
// colour overlay, blending them in the fragment shader.
//
// The overlay texture is built at the FAST TEX_SCALE first and swapped
// for the authored TARGET_TEX_SCALE via upgradeOverlayTexture() once the
// browser is idle. Chunk geometry is never rebuilt — only the sampler
// uniform is reassigned, which is a pointer write.
export class TerrainSurfaceView {
  constructor(parent, terrain, groundMaterial) {
    this.terrain = terrain;
    this._parent = parent;
    this._meshes = [];
    this._disposables = [];
    this._contourUniform = { value: 0 };

    const b = terrain.bounds;
    const cs = terrain.cellSize;
    const r = terrain.region || b;
    const ix0 = Math.max(0, Math.floor((r.minX - b.minX) / cs));
    const iz0 = Math.max(0, Math.floor((r.minZ - b.minZ) / cs));
    const ix1 = Math.min(terrain.cols, Math.ceil((r.maxX - b.minX) / cs));
    const iz1 = Math.min(terrain.rows, Math.ceil((r.maxZ - b.minZ) / cs));
    const cx = ix1 - ix0;
    const cz = iz1 - iz0;
    this._ix0 = ix0;
    this._iz0 = iz0;
    this._cx = cx;
    this._cz = cz;

    // Initial (fast) overlay texture.
    this._currentTexScale = TEX_SCALE;
    this._overlayTex = this._buildOverlayTexture(TEX_SCALE);
    // Populated by onBeforeCompile below; upgradeOverlayTexture() uses it
    // to swap the sampler WITHOUT recompiling the shader or touching any
    // chunk geometry.
    this._overlayUniform = null;

    const detailTex = buildDetailTexture();
    const maskTex = buildSurfaceMaskTexture(terrain, ix0, iz0, cx, cz);
    const emberTex = buildEmberMaskTexture(terrain, ix0, iz0, cx, cz);
    const reachTex = buildReachMaskTexture(terrain, ix0, iz0, cx, cz);

    // White 1x1 placeholder, used when groundMaterial.map is null. Keeps
    // USE_MAP always on so a texture toggle does NOT trigger a shader
    // recompile — just a texture swap.
    this._placeholderTex = new THREE.DataTexture(
      new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
    this._placeholderTex.needsUpdate = true;

    const mergedMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      map: groundMaterial.map || this._placeholderTex,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    });

    mergedMat.onBeforeCompile = (shader) => {
      shader.uniforms.contourEnabled = this._contourUniform;
      shader.uniforms.overlayMap = { value: this._overlayTex };
      shader.uniforms.detailTex = { value: detailTex };
      shader.uniforms.maskTex = { value: maskTex };
      shader.uniforms.emberTex = { value: emberTex };
      shader.uniforms.reachTex = { value: reachTex };
      // Beaches read as static noise with the full grain; calm them.
      shader.uniforms.detailAmp = { value: this.terrain.dominantBiome === 'seaside' ? 0.1 : 0.24 };
      // Stable reference so upgradeOverlayTexture() can replace the
      // sampled texture in place.
      this._overlayUniform = shader.uniforms.overlayMap;

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `
          #include <common>
          attribute vec2 overlayUv;
          varying vec2 vOverlayUv;
          varying vec2 vGroundXZ;
          varying float vGroundHeight;
          varying float vGroundUp;
        `)
        .replace('#include <begin_vertex>', `
          #include <begin_vertex>
          vOverlayUv = overlayUv;
          vGroundXZ = position.xz;
          vGroundHeight = position.y;
          vGroundUp = normal.y;
        `);

      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `
          #include <common>
          uniform float contourEnabled;
          varying float vGroundHeight;
          varying float vGroundUp;
          uniform sampler2D overlayMap;
          uniform sampler2D detailTex;
          uniform sampler2D maskTex;
          uniform sampler2D emberTex;
          uniform sampler2D reachTex;
          uniform float detailAmp;
          varying vec2 vOverlayUv;
          varying vec2 vGroundXZ;
        `)
        .replace('#include <map_fragment>', `
          #include <map_fragment>
          vec4 ovCol = texture2D(overlayMap, vOverlayUv);
          vec4 surf = texture2D(maskTex, vOverlayUv);
          float grain = texture2D(detailTex, vGroundXZ / ${TILE.grain.toFixed(1)}).r;
          float ripple = texture2D(detailTex, vGroundXZ / ${TILE.ripple.toFixed(1)}).g;
          float blotch = texture2D(detailTex, vGroundXZ / ${TILE.blotch.toFixed(1)}).b;
          float rock = texture2D(detailTex, vGroundXZ / ${TILE.rock.toFixed(1)}).a;
          float cobble = texture2D(detailTex, vGroundXZ / ${TILE.cobble.toFixed(1)}).a;
          vec3 ovRgb = ovCol.rgb * (1.0 + (grain - 0.5) * detailAmp);
          vec4 emb = texture2D(emberTex, vOverlayUv);
          float ember = emb.r;
          // Sand: wind ripples.
          ovRgb *= 1.0 + surf.g * (ripple - 0.5) * (0.1 + detailAmp);
          // Mud: dark churned blotches with standing water in the lowest ones.
          ovRgb *= 1.0 + surf.r * (blotch - 0.5) * 0.7;
          float wet = surf.r * (1.0 - ember) * smoothstep(0.38, 0.30, blotch);
          float rim = surf.r * (1.0 - ember) * smoothstep(0.47, 0.38, blotch) * (1.0 - wet);
          ovRgb *= 1.0 - rim * 0.22;
          ovRgb = mix(ovRgb, ovRgb * 0.5 + vec3(0.010, 0.014, 0.015) * (0.8 + grain * 0.4), wet * 0.85);
          // Rocky ground and cobbled roads: stones with joints.
          ovRgb *= mix(1.0, 0.66 + rock * 0.52, surf.b);
          ovRgb *= mix(1.0, 0.58 + cobble * 0.62, surf.a);
          diffuseColor.rgb = mix(diffuseColor.rgb, ovRgb, ovCol.a);
          // Open ground: broad lush and dry patches plus blade-sized grain,
          // so meadows are never one flat colour.
          float meadow = clamp(1.0 - surf.r - surf.g - surf.b - surf.a, 0.0, 1.0) * (1.0 - ember);
          float broad = texture2D(detailTex, vGroundXZ / 83.0).b;
          float patchy = texture2D(detailTex, vGroundXZ.yx / 31.0 + 0.37).b;
          float tuft = texture2D(detailTex, vGroundXZ / 2.9).r;
          diffuseColor.rgb *= 1.0 + meadow * ((broad - 0.5) * 0.42 + (tuft - 0.5) * 0.34);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(1.30, 1.13, 0.78),
            meadow * smoothstep(0.52, 0.72, patchy));
          // Volcanic ground: thin glowing seams between the basalt plates,
          // wider on the soft (mud) spots.
          float seamTone = texture2D(detailTex, vGroundXZ / 11.0).a;
          float seam = smoothstep(0.34, 0.10, seamTone);
          float hot = smoothstep(0.56, 0.72, texture2D(detailTex, vGroundXZ / 47.0 + 0.19).b);
          // Heat varies along a seam, so the net never looks stamped on.
          float heat = smoothstep(0.30, 0.70, texture2D(detailTex, vGroundXZ / 6.1 + 0.53).r);
          float glow = ember * seam * max(hot, surf.r * 0.85) * (0.2 + 0.8 * heat);
          diffuseColor.rgb *= 1.0 - glow * 0.6;
          // Runnels of lava down the volcano, broken into crust and melt.
          float melt = emb.b * (0.35 + 0.65 * smoothstep(0.35, 0.65,
            texture2D(detailTex, vGroundXZ / 9.0 + 0.71).r));
          diffuseColor.rgb *= 1.0 - melt * 0.8;
          // One line every two world-height units, antialiased in screen space.
          float contourPhase = abs(fract(vGroundHeight / 2.0 + 0.5) - 0.5);
          float contourWidth = max(fwidth(vGroundHeight / 2.0), 0.0001);
          float contour = 1.0 - smoothstep(contourWidth * 0.5, contourWidth * 1.5, contourPhase);
          // Flat ground sits at one height, so a whole meadow could land on a
          // line and go dark: lines fade out where the slope is under ~3-7 degrees.
          contour *= 1.0 - smoothstep(0.9925, 0.9993, vGroundUp);
          // Contours double as a map of where armies can go: brown lines on
          // walkable ground, bold red lines (and a faint red wash) where nobody can.
          float cut = texture2D(reachTex, vOverlayUv).r;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.08, 0.04), cut * contourEnabled * 0.14);
          vec3 lineCol = mix(vec3(0.06, 0.045, 0.025), vec3(0.86, 0.07, 0.03), cut);
          diffuseColor.rgb = mix(diffuseColor.rgb, lineCol, contour * contourEnabled * mix(0.8, 0.95, cut));
        `)
        .replace('#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          totalEmissiveRadiance += vec3(1.0, 0.23, 0.025) * glow * (0.55 + grain * 0.9);
          totalEmissiveRadiance += vec3(1.0, 0.30, 0.03) * melt * (0.8 + grain * 0.7);
          totalEmissiveRadiance += vec3(0.30, 0.055, 0.008) * emb.g * emb.g * (0.6 + grain * 0.6);
        `);
    };

    this._syncMaterial = () => {
      const targetMap = groundMaterial.map || this._placeholderTex;
      if (mergedMat.map !== targetMap) mergedMat.map = targetMap;
      if (!mergedMat.color.equals(groundMaterial.color)) {
        mergedMat.color.copy(groundMaterial.color);
      }
    };

    this._disposables.push(mergedMat, this._overlayTex, detailTex, maskTex, emberTex, reachTex,
      this._placeholderTex);

    for (let jz = 0; jz < cz; jz += CHUNK_CELLS) {
      const nz = Math.min(CHUNK_CELLS, cz - jz);
      for (let jx = 0; jx < cx; jx += CHUNK_CELLS) {
        const nx = Math.min(CHUNK_CELLS, cx - jx);
        this._buildChunk(ix0 + jx, iz0 + jz, nx, nz, mergedMat);
      }
    }
  }

  setContoursVisible(on) { this._contourUniform.value = on ? 1 : 0; }

  _buildChunk(cellX0, cellZ0, nx, nz, material) {
    const terrain = this.terrain;
    const b = terrain.bounds;
    const cs = terrain.cellSize;
    const H = terrain.height;
    const vx = nx + 1;
    const vz = nz + 1;
    const count = vx * vz;

    const pos = new Float32Array(count * 3);
    const nor = new Float32Array(count * 3);
    const uvBase = new Float32Array(count * 2);
    const uvOver = new Float32Array(count * 2);

    // Under a bridge the river bed shows, not the raised deck bank.
    const vh = (gx, gz) => {
      const bed = bridgeBedHeight(terrain, gx, gz);
      return bed === null ? H.getVertex(gx, gz) : bed;
    };
    for (let j = 0; j < vz; j++) {
      for (let i = 0; i < vx; i++) {
        const gi = cellX0 + i;
        const gj = cellZ0 + j;
        const x = b.minX + gi * cs;
        const z = b.minZ + gj * cs;
        const k = j * vx + i;

        pos[k * 3] = x;
        pos[k * 3 + 1] = vh(gi, gj);
        pos[k * 3 + 2] = z;

        const nxV = (vh(gi - 1, gj) - vh(gi + 1, gj)) / (2 * cs);
        const nzV = (vh(gi, gj - 1) - vh(gi, gj + 1)) / (2 * cs);
        const inv = 1 / Math.sqrt(nxV * nxV + 1 + nzV * nzV);
        nor[k * 3] = nxV * inv;
        nor[k * 3 + 1] = inv;
        nor[k * 3 + 2] = nzV * inv;

        uvBase[k * 2] = (x + GROUND_UV_SPAN / 2) / GROUND_UV_SPAN;
        uvBase[k * 2 + 1] = 0.5 - z / GROUND_UV_SPAN;
        uvOver[k * 2] = (cellX0 - this._ix0 + i) / this._cx;
        uvOver[k * 2 + 1] = (cellZ0 - this._iz0 + j) / this._cz;
      }
    }

    const IndexArray = count > 65535 ? Uint32Array : Uint16Array;
    const idx = new IndexArray(nx * nz * 6);
    let w = 0;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * vx + i, bb = a + 1, c = a + vx, d = c + 1;
        idx[w++] = a; idx[w++] = c; idx[w++] = bb;
        idx[w++] = bb; idx[w++] = c; idx[w++] = d;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvBase, 2));
    geo.setAttribute('overlayUv', new THREE.BufferAttribute(uvOver, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();

    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.onBeforeRender = this._syncMaterial;
    this._parent.add(mesh);
    this._meshes.push(mesh);
    this._disposables.push(geo);
  }

  // texScale is the pixels-per-cell used for THIS build. Default is the
  // fast TEX_SCALE used at load time; upgradeOverlayTexture() passes the
  // higher TARGET_TEX_SCALE.
  _buildOverlayTexture(texScale = TEX_SCALE) {
    const steps = this._overlaySteps(texScale);
    let r = steps.next();
    while (!r.done) r = steps.next();
    return r.value;
  }

  // The same build as a generator that yields every few rows, so the
  // upgrade can be spread over many frames. Returns the texture.
  *_overlaySteps(texScale) {
    const t = this.terrain;
    // Beach sand reads as static noise with the normal grain; calm it.
    const grain = t.dominantBiome === 'seaside' ? 0.3 : 1;
    const W = this._cx * texScale;
    const H = this._cz * texScale;
    const data = new Uint8Array(W * H * 4);
    const grass = TerrainTypes[0].color;

    const cellCount = t.cols * t.rows;
    const tintR = new Uint8Array(cellCount);
    const tintG = new Uint8Array(cellCount);
    const tintB = new Uint8Array(cellCount);
    const tintA = new Uint8Array(cellCount);

    for (let iz = 0; iz < t.rows; iz++) {
      if ((iz & 31) === 31) yield;
      for (let ix = 0; ix < t.cols; ix++) {
        const idx = iz * t.cols + ix;
        const type = t.bridgeWet && t.bridgeWet[idx] ? TerrainType.SHALLOW_WATER : t.types[idx];
        const def = TerrainTypes[type];
        const biomeId = t.biomeGrid ? BiomeList[t.biomeGrid[idx]].id : null;
        const override = biomeId && BiomeVisuals[biomeId] &&
          BiomeVisuals[biomeId].ground &&
          BiomeVisuals[biomeId].ground[TERRAIN_TYPE_KEY[type]];
        // Plain grass is see-through unless the biome repaints it.
        if (def.alpha === 0 && !override) continue;

        let color = def.color;
        let alpha = def.alpha;
        if (override) {
          if (override.color) color = override.color;
          else if (Array.isArray(override)) color = override;
          if (typeof override.alpha === 'number') alpha = override.alpha;
        }

        const snowH = biomeId && BiomeVisuals[biomeId] && BiomeVisuals[biomeId].snowHeight;
        if (snowH !== undefined) {
          const cellH = t.heightAt(t.cellCenterX(ix), t.cellCenterZ(iz));
          if (cellH > snowH) {
            const snowAmt = Math.min(1, (cellH - snowH) / 4);
            const blend = snowAmt * 0.88;
            color = [
              color[0] + (255 - color[0]) * blend,
              color[1] + (255 - color[1]) * blend,
              color[2] + (255 - color[2]) * blend
            ];
          }
        }

        tintR[idx] = color[0];
        tintG[idx] = color[1];
        tintB[idx] = color[2];
        tintA[idx] = alpha * 255;
      }
    }

    // Border warp and large-scale shade are smooth noise, so one sample per
    // 2x2 pixel block is enough (and cuts the noise work 4x).
    const JIT_BLOCK = 2;
    const jitW = Math.ceil(W / JIT_BLOCK);
    const jitH = Math.ceil(H / JIT_BLOCK);
    const warpX = new Float32Array(jitW * jitH);
    const warpZ = new Float32Array(jitW * jitH);
    const shadeField = new Float32Array(jitW * jitH);
    for (let jy = 0; jy < jitH; jy++) {
      if ((jy & 31) === 31) yield;
      for (let jx = 0; jx < jitW; jx++) {
        const u = this._ix0 + (jx * JIT_BLOCK + 1) / texScale;
        const v = this._iz0 + (jy * JIT_BLOCK + 1) / texScale;
        const off = jy * jitW + jx;
        warpX[off] = (vnoise(u * 0.34 + 13.1, v * 0.34, 7) - 0.5) * 1.7 +
          (vnoise(u * 0.9, v * 0.9 + 5.3, 8) - 0.5) * 0.45;
        warpZ[off] = (vnoise(u * 0.34, v * 0.34 + 71.7, 11) - 0.5) * 1.7 +
          (vnoise(u * 0.9 + 9.7, v * 0.9, 12) - 0.5) * 0.45;
        shadeField[off] = 1 + ((vnoise(u * 0.13, v * 0.13, 3) - 0.5) * 0.2 +
          (vnoise(u * 0.55, v * 0.55, 4) - 0.5) * 0.09) * grain;
      }
    }

    // Each pixel blends the four cells around its (warped) position, so
    // borders between ground types are soft curves rather than speckle.
    const lastX = t.cols - 1;
    const lastZ = t.rows - 1;
    for (let pz = 0; pz < H; pz++) {
      if ((pz & 31) === 31) yield;
      const jitterRow = (pz >> 1) * jitW;
      const v = this._iz0 + (pz + 0.5) / texScale - 0.5;
      for (let px = 0; px < W; px++) {
        const jOff = jitterRow + (px >> 1);
        const u = this._ix0 + (px + 0.5) / texScale - 0.5;
        const sx = u + warpX[jOff];
        const sz = v + warpZ[jOff];
        const fx0 = Math.floor(sx);
        const fz0 = Math.floor(sz);
        const x0 = clamp(fx0, 0, lastX);
        const x1 = clamp(fx0 + 1, 0, lastX);
        const row0 = clamp(fz0, 0, lastZ) * t.cols;
        const row1 = clamp(fz0 + 1, 0, lastZ) * t.cols;
        const c00 = row0 + x0, c10 = row0 + x1, c01 = row1 + x0, c11 = row1 + x1;
        const a00 = tintA[c00], a10 = tintA[c10], a01 = tintA[c01], a11 = tintA[c11];

        const idx = (pz * W + px) * 4;
        if ((a00 | a10 | a01 | a11) === 0) {
          data[idx] = grass[0]; data[idx + 1] = grass[1]; data[idx + 2] = grass[2]; data[idx + 3] = 0;
          continue;
        }

        let tx = sx - fx0;
        let tz = sz - fz0;
        tx = tx * tx * (3 - 2 * tx);
        tz = tz * tz * (3 - 2 * tz);
        // Colours weighted by alpha, so bare grass does not darken edges.
        const w00 = a00 * (1 - tx) * (1 - tz);
        const w10 = a10 * tx * (1 - tz);
        const w01 = a01 * (1 - tx) * tz;
        const w11 = a11 * tx * tz;
        const sum = w00 + w10 + w01 + w11;
        if (sum <= 0) {
          data[idx] = grass[0]; data[idx + 1] = grass[1]; data[idx + 2] = grass[2]; data[idx + 3] = 0;
          continue;
        }
        const k = shadeField[jOff] / sum;
        data[idx]     = Math.min(255, (tintR[c00] * w00 + tintR[c10] * w10 + tintR[c01] * w01 + tintR[c11] * w11) * k);
        data[idx + 1] = Math.min(255, (tintG[c00] * w00 + tintG[c10] * w10 + tintG[c01] * w01 + tintG[c11] * w11) * k);
        data[idx + 2] = Math.min(255, (tintB[c00] * w00 + tintB[c10] * w10 + tintB[c01] * w01 + tintB[c11] * w11) * k);
        data[idx + 3] = sum;
      }
    }

    const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    if (THREE.SRGBColorSpace !== undefined) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  // Progressive quality upgrade. Rebuilds the overlay texture at
  // targetScale and swaps it into the shader uniform — no chunk geometry
  // is touched, no shader recompile, no per-frame cost. Called from
  // BattleTerrainSetup.scheduleProgressiveUpgrade() after the first
  // render has shipped. Safe to call at any time: no-op when the shader
  // has not compiled yet, or when targetScale is not higher than the
  // current scale (never downgrades).
  // `run(steps)` drives the build generator and resolves with its result.
  async upgradeOverlayTexture(targetScale, run) {
    if (!this._overlayUniform) return;   // shader not compiled yet
    if (targetScale <= this._currentTexScale) return;

    const newTex = await run(this._overlaySteps(targetScale));
    if (this._meshes.length === 0) { newTex.dispose(); return; } // disposed
    const oldTex = this._overlayTex;

    this._overlayUniform.value = newTex;
    this._overlayTex = newTex;
    this._currentTexScale = targetScale;

    // Release the old texture immediately so VRAM is reclaimed without
    // waiting for the whole view to be disposed.
    if (oldTex) oldTex.dispose();

    this._disposables.push(newTex);
  }

  dispose() {
    for (const m of this._meshes) this._parent.remove(m);
    for (const d of this._disposables) d.dispose();
    this._meshes.length = 0;
    this._disposables.length = 0;
  }
}