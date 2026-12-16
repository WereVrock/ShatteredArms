import * as THREE from 'three';

export const TrackShape = Object.freeze({ BOOT: 0, HOOF: 1, PAW: 2, CLOVEN: 3 });
const TILE = 64;
export const TRACK_ATLAS_COLUMNS = 4;

// White masks with soft edges. The batch supplies the soil colour and age.
export function createGroundTrackAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = TILE * TRACK_ATLAS_COLUMNS;
  canvas.height = TILE;
  const ctx = canvas.getContext('2d');
  const ellipse = (x, y, rx, ry, angle = 0) => {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
    ctx.fill();
  };

  ctx.fillStyle = '#fff';
  ctx.filter = 'blur(1.2px)';

  // Boot toe, narrow arch and separate heel. The toe points up the tile.
  ctx.beginPath();
  ctx.moveTo(19, 33);
  ctx.bezierCurveTo(14, 26, 14, 9, 25, 7);
  ctx.bezierCurveTo(39, 3, 48, 10, 47, 21);
  ctx.bezierCurveTo(46, 32, 39, 37, 30, 37);
  ctx.quadraticCurveTo(22, 37, 19, 33);
  ctx.fill();
  ellipse(30, 48, 11, 9, -0.12);

  // Horse shoe with an open heel.
  ctx.translate(TILE, 0);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(18, 50);
  ctx.bezierCurveTo(3, 27, 13, 12, 26, 10);
  ctx.bezierCurveTo(43, 5, 58, 22, 50, 40);
  ctx.lineTo(46, 50);
  ctx.stroke();

  ctx.translate(TILE, 0);
  ellipse(32, 41, 15, 13);
  ellipse(13, 29, 5, 8, -0.4);
  ellipse(24, 16, 6, 9, -0.2);
  ellipse(39, 16, 6, 9, 0.2);
  ellipse(51, 28, 5, 8, 0.4);

  ctx.translate(TILE, 0);
  ellipse(21, 29, 9, 20, 0.12);
  ellipse(43, 29, 9, 20, -0.12);
  ellipse(19, 53, 4, 5);
  ellipse(45, 53, 4, 5);

  return new THREE.CanvasTexture(canvas);
}
