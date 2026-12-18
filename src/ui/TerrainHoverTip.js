import { TerrainType, TerrainTypes, ObstacleKind } from '../config/TerrainConfig.js';
import { RuinModels, RuinTypes } from '../config/RuinConfig.js';
import { obstacleSignedDistance } from '../sim/TerrainGeometry.js';
import { ActiveTerrain } from '../session/ActiveTerrain.js';
import { tacticalRect } from '../render/TacticalFraming.js';

// Names the ground (or obstacle) under a resting mouse and says what it does.
// Mouse only: touch devices never create it.

const DWELL_MS = 220;
const REFRESH_MS = 300;    // the camera can move under a still cursor
const STEEP = 0.2;        // rise over run that is worth mentioning
const NAMES = {
  [TerrainType.GRASS]: 'Grassland',
  [TerrainType.ROAD]: 'Dirt road',
  [TerrainType.MUD]: 'Mud',
  [TerrainType.SAND]: 'Sand',
  [TerrainType.SHALLOW_WATER]: 'Shallow water',
  [TerrainType.FOREST_FLOOR]: 'Forest floor',
  [TerrainType.ROCKY]: 'Rocky ground',
  [TerrainType.DEEP_WATER]: 'Deep water',
  [TerrainType.ROAD_STONE]: 'Stone road',
  [TerrainType.BRIDGE_WOOD]: 'Wooden bridge',
  [TerrainType.VOLCANO]: 'Volcano',
  [TerrainType.CLIFF]: 'Cliff face'
};
const OBSTACLES = {
  [ObstacleKind.TREE]: ['Tree', 'Blocks the way. The trunk stops arrows.'],
  [ObstacleKind.PALM]: ['Palm', 'Blocks the way. The trunk stops arrows.'],
  [ObstacleKind.ROCK]: ['Boulder', 'Impassable. Stops arrows.'],
  [ObstacleKind.WALL]: ['Wall', 'Impassable. Stops arrows.'],
  [ObstacleKind.COLUMN]: ['Column', 'Impassable. Stops arrows.'],
  [ObstacleKind.CACTUS]: ['Cactus', 'Blocks the way. Stops arrows.'],
  [ObstacleKind.BUSH]: ['Bush', 'Blocks the way. Arrows fly over it.'],
  [ObstacleKind.SCENERY]: ['Obstacle', 'Blocks the way. Stops arrows.']
};

function paceText(multiplier) {
  const percent = Math.round((multiplier - 1) * 100);
  return (percent > 0 ? '+' : '−') + Math.abs(percent) + '%';
}

// { title, lines } for the world point (x, z).
export function describeTerrainAt(terrain, x, z, near = []) {
  terrain.queryObstacles(x, z, 1, near);
  for (const o of near) {
    if (obstacleSignedDistance(o, x, z) > 0.15) continue;
    if (o.kind === ObstacleKind.RUIN) {
      const model = RuinModels[o.modelId];
      const type = model && RuinTypes.find((t) => t.id === model.type);
      return { title: type ? type.displayName : 'Ruins', lines: ['Impassable. Stops arrows.'] };
    }
    if (o.kind === ObstacleKind.ROCK && o.ridge) {
      return { title: 'Rock ridge', lines: ['Impassable. Go round it.'] };
    }
    const entry = OBSTACLES[o.kind];
    if (entry) return { title: entry[0], lines: [entry[1]] };
  }

  const type = terrain.typeAt(x, z);
  const def = TerrainTypes[type];
  const cell = terrain.cellIndexAt(x, z);
  const dune = type === TerrainType.SAND && cell >= 0 && terrain.duneMask &&
    terrain.duneMask[cell] === 1;
  const lines = [];
  if (def.blocked) {
    lines.push('Impassable. Cross at a bridge or ford.');
  } else if (def.foot === 1 && def.mounted === 1) {
    lines.push('Open ground: normal pace.');
  } else {
    lines.push(`Pace: foot ${paceText(def.foot)}, mounted ${paceText(def.mounted)}`);
    if (def.foot < 1) lines.push('Running suffers even more.');
  }
  if (type === TerrainType.MUD) lines.push('Troops sink deep into it.');
  if (type === TerrainType.SAND) lines.push('Feet sink into the loose sand.');
  if (!def.blocked) {
    if (terrain.hasElevation) {
      const slope = Math.hypot(
        terrain.heightAt(x + 1, z) - terrain.heightAt(x - 1, z),
        terrain.heightAt(x, z + 1) - terrain.heightAt(x, z - 1)) / 2;
      if (slope > STEEP) lines.push('Steep slope: slow and tiring uphill.');
    }
    if (terrain.isHot(x, z)) lines.push('Scorching heat: troops tire faster.');
  }
  // Lava is water cells underneath (see TerrainLavaPass).
  const lava = def.blocked && cell >= 0 && terrain.lavaMask && terrain.lavaMask[cell] === 1;
  const title = lava ? 'Lava' : dune ? 'Sand dune' : NAMES[type] || def.name;
  return { title, lines };
}

export class TerrainHoverTip {
  // pickGround({clientX, clientY}) -> {x, z} or null
  constructor(canvas, pickGround) {
    this._canvas = canvas;
    this._pickGround = pickGround;
    this._near = [];
    this._pos = null;
    this._timer = 0;
    this._text = '';

    const el = document.createElement('div');
    el.className = 'terrain-tip';
    el.style.cssText = 'position:fixed;z-index:40;display:none;pointer-events:none;' +
      'max-width:260px;padding:6px 10px;border:1px solid rgba(190,150,90,0.55);' +
      'border-radius:6px;background:rgba(22,18,14,0.9);color:#d9cfbd;' +
      'font:12px/1.4 Georgia,serif;box-shadow:0 3px 10px rgba(0,0,0,0.4)';
    this._title = el.appendChild(document.createElement('div'));
    this._title.style.cssText = 'font-weight:bold;color:#f1dfb4;font-size:13px';
    this._body = el.appendChild(document.createElement('div'));
    this._body.style.whiteSpace = 'pre-line';
    document.querySelectorAll('.terrain-tip').forEach((old) => old.remove());
    document.body.appendChild(el);
    this._el = el;

    canvas.addEventListener('pointermove', (e) => this._onMove(e));
    canvas.addEventListener('pointerleave', () => this._hide());
    canvas.addEventListener('pointerdown', () => this._hide());
    canvas.addEventListener('wheel', () => this._hide(), { passive: true });
  }

  _onMove(e) {
    if (e.pointerType !== 'mouse' || e.buttons !== 0) {
      this._hide();
      return;
    }
    this._pos = { clientX: e.clientX, clientY: e.clientY };
    if (this._el.style.display === 'none') {
      // Waits for the mouse to come to rest.
      this._schedule(DWELL_MS);
    } else {
      this._show();
    }
  }

  _schedule(ms) {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this._show(), ms);
  }

  _hide() {
    clearTimeout(this._timer);
    this._el.style.display = 'none';
  }

  _show() {
    const terrain = ActiveTerrain.get();
    // A panel may have opened over a resting cursor since the last look.
    const overField = this._pos &&
      document.elementFromPoint(this._pos.clientX, this._pos.clientY) === this._canvas;
    let point = terrain && overField ? this._pickGround(this._pos) : null;
    // Only the map itself has terrain info: the tent table and ground round it do not.
    if (point) {
      const r = tacticalRect(terrain);
      if (point.x < r.minX || point.x > r.maxX || point.z < r.minZ || point.z > r.maxZ) point = null;
    }
    if (!point) {
      this._hide();
      return;
    }
    const info = describeTerrainAt(terrain, point.x, point.z, this._near);
    const text = info.lines.join('\n');
    if (info.title + text !== this._text) {
      this._text = info.title + text;
      this._title.textContent = info.title;
      this._body.textContent = text;
    }
    const el = this._el;
    el.style.display = 'block';
    const { clientX, clientY } = this._pos;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    el.style.left = (clientX + 18 + w > innerWidth ? clientX - w - 12 : clientX + 18) + 'px';
    el.style.top = (clientY + 20 + h > innerHeight ? clientY - h - 12 : clientY + 20) + 'px';
    this._schedule(REFRESH_MS);
  }
}
