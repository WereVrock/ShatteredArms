import * as THREE from 'three';

// Molten rock: dark plates of crust drifting on a glowing melt. Same vertex
// data as the water surface (aWater = wet, depth), see WaterField.

const VERTEX = /* glsl */`
attribute vec2 aWater;
varying vec2 vWater;
varying vec3 vWorld;
#include <fog_pars_vertex>
void main() {
  vWater = aWater;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */`
uniform float uTime;
varying vec2 vWater;
varying vec3 vWorld;
#include <fog_pars_fragment>

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  vec2 p = vWorld.xz;
  float t = uTime;
  float wet = vWater.x + (vnoise(p * 0.8) - 0.5) * 0.22;
  if (wet < 0.45) discard;
  float sd = clamp((wet - 0.45) / 0.5, 0.0, 1.0);

  // A slow swirl bends the crust.
  vec2 warp = vec2(vnoise(p * 0.18 + t * 0.05), vnoise(p * 0.18 + 31.0 - t * 0.04)) - 0.5;
  vec2 q = p * 0.42 + warp * 3.2;
  float a = vnoise(q + vec2(t * 0.07, t * 0.03));
  float b = vnoise(q * 1.35 + 17.0 - vec2(t * 0.05, t * 0.08));
  float seam = pow(clamp(1.0 - abs(a - b) * 3.4, 0.0, 1.0), 3.0);
  float pool = smoothstep(0.50, 0.78, vnoise(p * 0.11 + warp * 2.0 - t * 0.03));
  float depth = clamp(vWater.y, 0.0, 1.0);

  vec3 crust = vec3(0.045, 0.012, 0.008) + vec3(0.07, 0.012, 0.0) * vnoise(p * 2.4);
  float heat = clamp(seam + pool * (0.45 + 0.4 * depth), 0.0, 1.0);
  // Churn right against the banks.
  heat = max(heat, (1.0 - smoothstep(0.10, 0.36, sd)) * (0.55 + 0.45 * vnoise(p * 1.7 + t * 0.4)));
  vec3 col = mix(crust, vec3(0.95, 0.12, 0.004), smoothstep(0.05, 0.55, heat));
  col = mix(col, vec3(1.45, 0.62, 0.05), smoothstep(0.55, 1.0, heat));
  col *= 0.92 + 0.08 * sin(t * 1.3 + p.x * 0.2 + p.y * 0.17);

  gl_FragColor = vec4(col, smoothstep(0.0, 0.08, sd));
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export function createLavaMaterial() {
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    { uTime: { value: 0 } }
  ]);
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    fog: true,
    polygonOffset: true,
    // Small: a stronger pull draws the lava over the low bank and feet.
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
}
