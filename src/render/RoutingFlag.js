import * as THREE from 'three';
import { createWhiteFlag } from './mesh/FlagBuilder.js';
import { ActiveTerrain } from '../session/ActiveTerrain.js';
import { SettingsStore } from '../ui/settings/SettingsStore.js';

let iconMaterial;
function symbolicMaterial() {
  if (iconMaterial) return iconMaterial;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.strokeStyle = '#26303c';
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(18, 12);
  ctx.lineTo(47, 12);
  ctx.lineTo(42, 23);
  ctx.lineTo(47, 34);
  ctx.lineTo(18, 34);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(17, 12);
  ctx.lineTo(17, 53);
  ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  iconMaterial = new THREE.SpriteMaterial({ map, depthTest: false, depthWrite: false,
    toneMapped: false, fog: false });
  return iconMaterial;
}

// One wrapper survives LOD rebuilds and preserves menu-demo flag suppression.
export function createRoutingFlag() {
  const flag = new THREE.Group();
  flag.add(createWhiteFlag());
  flag.visible = false;
  return flag;
}

export function syncRoutingFlag(view) {
  const { flag, soldier } = view;
  const wasVisible = flag.visible;
  const wasPhysical = flag.children[0].visible;
  flag.visible = soldier.isRouting && soldier.state !== 'dead';
  if (wasVisible !== flag.visible) view._dirty = true;
  if (!flag.visible) return;
  const symbolic = SettingsStore.get().routingFlagStyle === 'symbolic';
  flag.children[0].visible = !symbolic;
  if (wasPhysical !== !symbolic) view._dirty = true;
  if (symbolic && !flag.userData.icon) {
    const icon = new THREE.Sprite(symbolicMaterial());
    icon.scale.set(0.65, 0.65, 1);
    // Separate scene node: instanced soldier groups are removed from the scene.
    Object.defineProperty(icon, 'visible', { get: () =>
      flag.visible && !flag.children[0].visible && view.group.visible });
    icon.renderOrder = 20;
    flag.userData.icon = icon;
    view._scene.add(icon);
  }
  if (symbolic) {
    const riderHeight = view._currentModel.rider.position.y;
    flag.userData.icon.position.set(soldier.pos.x,
      ActiveTerrain.heightAt(soldier.pos.x, soldier.pos.z) + riderHeight + flag.position.y + 0.55,
      soldier.pos.z);
  }
}
