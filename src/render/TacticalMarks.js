// ===== TacticalMarks.js =====
// Trees, rocks, bushes and mud as seen from straight above, painted once per
// terrain onto a transparent canvas laid over the tactical map's ground
// picture. Render only; reads terrain.obstacles and terrain.typeAt.
import { ObstacleKind, TerrainType } from '../config/TerrainConfig.js';

export const MARKS_PX_PER_UNIT = 2;
const MUD_STEP = 2.5;

function hash(x, z) {
  let h = Math.imul(Math.round(x * 16) ^ 0x9e3779b1, 0x85ebca6b) ^ Math.imul(Math.round(z * 16) ^ 0xc2b2ae35, 0x27d4eb2f);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return ((h >>> 0) % 10000) / 10000;
}

function blob(g, x, y, r, fill, edge, lobes = 7, seed = 0.5) {
  g.beginPath();
  for (let i = 0; i <= lobes * 2; i++) {
    const a = (i / (lobes * 2)) * Math.PI * 2;
    const k = 0.82 + 0.3 * hash(seed * 100 + i, seed * 37);
    const px = x + Math.cos(a) * r * k, py = y + Math.sin(a) * r * k;
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.closePath();
  g.fillStyle = fill; g.fill();
  if (edge) { g.strokeStyle = edge; g.lineWidth = Math.max(1, r * 0.12); g.stroke(); }
}

const CROWN = {
  standard: ['#4f7a3a', '#2c4a22'], round: ['#6a9a48', '#3a5c2a'],
  pine: ['#2f5a3a', '#16301f'], dead: ['#6e5b45', '#3d3126']
};

function drawTree(g, o, X, Y) {
  const s = o.scale || 1;
  const [fill, edge] = CROWN[o.variant] || CROWN.standard;
  const r = (o.variant === 'dead' ? 1.1 : o.variant === 'pine' ? 1.5 : 2.0) * s * MARKS_PX_PER_UNIT;
  g.fillStyle = 'rgba(0,0,0,0.22)';           // shadow to the south-east
  g.beginPath(); g.ellipse(X + r * 0.3, Y + r * 0.3, r, r, 0, 0, 7); g.fill();
  blob(g, X, Y, r, fill, edge, 6, hash(o.x, o.z));
  g.fillStyle = 'rgba(255,255,220,0.18)';     // light from the north-west
  g.beginPath(); g.ellipse(X - r * 0.28, Y - r * 0.28, r * 0.45, r * 0.4, 0, 0, 7); g.fill();
}

function drawRock(g, o, X, Y) {
  const r = Math.max(0.9, o.r || 1) * MARKS_PX_PER_UNIT;
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.beginPath(); g.ellipse(X + r * 0.2, Y + r * 0.25, r, r * 0.9, 0, 0, 7); g.fill();
  blob(g, X, Y, r, '#8a8780', '#4a4742', 5, hash(o.x, o.z));
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.beginPath(); g.ellipse(X - r * 0.25, Y - r * 0.25, r * 0.4, r * 0.3, 0, 0, 7); g.fill();
}

function drawSmall(g, o, X, Y, fill, edge, size) {
  const r = size * (o.scale || 1) * MARKS_PX_PER_UNIT;
  blob(g, X, Y, r, fill, edge, 5, hash(o.x, o.z));
}

export function buildMarks(terrain, rect) {
  const w = Math.max(2, Math.round((rect.maxX - rect.minX) * MARKS_PX_PER_UNIT));
  const h = Math.max(2, Math.round((rect.maxZ - rect.minZ) * MARKS_PX_PER_UNIT));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  if (!terrain) return c;
  const g = c.getContext('2d');
  const toX = x => (x - rect.minX) * MARKS_PX_PER_UNIT;
  const toY = z => (z - rect.minZ) * MARKS_PX_PER_UNIT;

  // Mud: wet dark blotches with a dull sheen so it reads apart from plain ground.
  for (let z = rect.minZ; z < rect.maxZ; z += MUD_STEP) {
    for (let x = rect.minX; x < rect.maxX; x += MUD_STEP) {
      if (terrain.typeAt(x, z) !== TerrainType.MUD) continue;
      const j = hash(x, z), k = hash(z, x);
      const X = toX(x + (j - 0.5) * MUD_STEP), Y = toY(z + (k - 0.5) * MUD_STEP);
      blob(g, X, Y, MUD_STEP * 0.9 * MARKS_PX_PER_UNIT, 'rgba(48,33,20,0.55)', null, 6, j);
      g.fillStyle = 'rgba(150,120,90,0.22)';
      g.beginPath(); g.ellipse(X - 2, Y - 2, 3 + j * 3, 1.6 + k * 1.5, 0.4, 0, 7); g.fill();
    }
  }

  const list = (terrain.obstacles || []).slice().sort((a, b) => a.z - b.z);
  for (const o of list) {
    if (o.x === undefined) continue;
    const X = toX(o.x), Y = toY(o.z);
    switch (o.kind) {
      case ObstacleKind.TREE: drawTree(g, o, X, Y); break;
      case ObstacleKind.ROCK: drawRock(g, o, X, Y); break;
      case ObstacleKind.BUSH: drawSmall(g, o, X, Y, '#5d8442', '#34502a', 0.9); break;
      case ObstacleKind.PALM: drawSmall(g, o, X, Y, '#5f9a48', '#2f5a2a', 1.8); break;
      case ObstacleKind.CACTUS: drawSmall(g, o, X, Y, '#6f9a58', '#3c5c34', 0.6); break;
      case ObstacleKind.COLUMN: drawSmall(g, o, X, Y, '#c9c3b4', '#6c675c', 0.5); break;
      default: break;
    }
  }
  return c;
}
