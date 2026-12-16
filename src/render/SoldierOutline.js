// Silhouette outline for highlighted soldiers (the "soldier highlight" setting).
//
// Inverted hull: the soldier's own geometry is drawn a second time with
// back faces only, pushed outward along its normals in VIEW space by a few
// pixels' worth of world distance (it grows with camera distance, so the
// line stays about 2 px wide at any zoom). The soldier itself covers the
// middle, so only a rim shows. SoldierInstancer writes these extra
// instances (see _emitOutline), so a highlighted unit costs one more
// instance per part and no new draw call per soldier.
import * as THREE from 'three';

export const OUTLINE_COLORS = {
  friend: 0x3df06a,
  enemy: 0xff3030
};

// World-space rim: fixed part + part that grows with the camera distance.
const BASE_WIDTH = 0.02;
const PER_DISTANCE = 0.0018;

export function createOutlineMaterial(kind) {
  const mat = new THREE.MeshBasicMaterial({
    color: OUTLINE_COLORS[kind] ?? OUTLINE_COLORS.enemy,
    side: THREE.BackSide,
    fog: false
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      {
        vec3 hullN = normal;
        #ifdef USE_INSTANCING
          hullN = mat3(instanceMatrix) * hullN;
        #endif
        hullN = normalize(normalMatrix * hullN);
        float hullD = max(-mvPosition.z, 1.0);
        mvPosition.xyz += hullN * (${BASE_WIDTH.toFixed(4)} + hullD * ${PER_DISTANCE.toFixed(5)});
        gl_Position = projectionMatrix * mvPosition;
      }`
    );
  };
  mat.customProgramCacheKey = () => 'soldierOutline';
  return mat;
}
