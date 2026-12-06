// Top-down 2D drawing of the sandbox world. Screen right = +X, down = +Z.
import { ChargobHerdConfig as H } from '../config/ChargobHerdConfig.js';
import { ChargobRing } from '../sim/ChargobRing.js';

const ENEMY_COLORS = ['#4a7dff', '#35b7c9', '#8f6cff', '#4fbf6a', '#d46ad4'];

export function createCamera(canvas) {
  const cam = { x: 0, z: -4, zoom: 20, follow: false };
  cam.toScreen = (x, z) => [
    canvas.width / 2 + (x - cam.x) * cam.zoom,
    canvas.height / 2 + (z - cam.z) * cam.zoom
  ];
  cam.toWorld = (sx, sy) => ({
    x: cam.x + (sx - canvas.width / 2) / cam.zoom,
    z: cam.z + (sy - canvas.height / 2) / cam.zoom
  });
  return cam;
}

function disc(ctx, x, y, r, fill, stroke, width = 1) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}

function line(ctx, x1, y1, x2, y2, color, width = 1) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function hpBar(ctx, x, y, w, f) {
  if (f >= 0.999) return;
  ctx.fillStyle = '#000';
  ctx.fillRect(x - w / 2, y, w, 3);
  ctx.fillStyle = f > 0.5 ? '#6f6' : '#f55';
  ctx.fillRect(x - w / 2, y, w * Math.max(0, f), 3);
}

function soldier(ctx, cam, s, fill, radius, ring) {
  const [x, y] = cam.toScreen(s.pos.x, s.pos.z);
  const r = radius * cam.zoom;
  if (!s.isAlive()) {
    if (s.state === 'extracted') return;
    line(ctx, x - r, y - r, x + r, y + r, '#555');
    line(ctx, x - r, y + r, x + r, y - r, '#555');
    return;
  }
  const routing = s.state === 'routing' || s.state === 'shattered';
  disc(ctx, x, y, r, routing ? '#888' : fill, ring || '#111', ring ? 2.5 : 1);
  if (s.state === 'engaged') disc(ctx, x, y, r + 2, null, '#fff', 1);
  if (s.state === 'knockedDown') disc(ctx, x, y, r * 0.4, '#000');
  line(ctx, x, y, x + Math.sin(s.facing) * r * 1.7, y + Math.cos(s.facing) * r * 1.7, '#eee');
  hpBar(ctx, x, y - r - 6, r * 2.4, s.hp / s.maxHp);
}

function beast(ctx, cam, b) {
  if (!b.isAlive()) return soldier(ctx, cam, b, '#733', 0.5);
  const [x, y] = cam.toScreen(b.pos.x, b.pos.z);
  const z = cam.zoom;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-b.facing);
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.5 * z, 0.9 * z, 0, 0, Math.PI * 2);
  ctx.fillStyle = b.beastStray ? '#d9791d' : (b.chargeActive ? '#e33' : '#8a4b35');
  ctx.fill();
  ctx.strokeStyle = b.state === 'engaged' ? '#fff' : '#000';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  disc(ctx, 0, 0.8 * z, 0.22 * z, '#e8c9a0', '#000');
  ctx.restore();
  hpBar(ctx, x, y - z - 4, z * 1.4, b.hp / b.maxHp);
}

function herdOverlay(ctx, cam, world) {
  const herd = world.chargob._herd;
  if (!herd) return;
  const S = H.metersPerPx;
  const [cx, cy] = cam.toScreen(herd.cx, herd.cz);

  ctx.beginPath();
  for (let i = 0; i <= 64; i++) {
    const a = i / 64 * Math.PI * 2;
    const r = ChargobRing.radiusAt(herd, a) * S;
    const [x, y] = cam.toScreen(herd.arcX + Math.sin(a) * r, herd.arcZ + Math.cos(a) * r);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = '#ffffff55';
  ctx.stroke();
  ctx.setLineDash([]);

  for (const side of [-1, 1]) {
    const a = herd.f + side * herd.open / 2;
    const r = ChargobRing.radiusAt(herd, a) * S * 1.4;
    const [x, y] = cam.toScreen(herd.arcX + Math.sin(a) * r, herd.arcZ + Math.cos(a) * r);
    line(ctx, cx, cy, x, y, '#ffcc4466');
  }
  line(ctx, cx, cy, cx + Math.sin(herd.f) * 2 * cam.zoom, cy + Math.cos(herd.f) * 2 * cam.zoom, '#ffcc44', 2);
  disc(ctx, cx, cy, 3, '#ffcc44');

  if (herd.phase === 'move') {
    const [gx, gy] = cam.toScreen(herd.goalX, herd.goalZ);
    line(ctx, cx, cy, gx, gy, '#7f7a', 1);
    disc(ctx, gx, gy, 5, null, '#7f7', 2);
  }
  if (herd.combat) {
    const [ex, ey] = cam.toScreen(herd.cx, herd.cz);
    disc(ctx, ex, ey, H.engageR * S * cam.zoom, null, '#f552');
  }
}

function grid(ctx, canvas, cam) {
  const step = 5;
  const a = cam.toWorld(0, 0);
  const b = cam.toWorld(canvas.width, canvas.height);
  for (let x = Math.floor(a.x / step) * step; x <= b.x; x += step) {
    const [sx] = cam.toScreen(x, 0);
    line(ctx, sx, 0, sx, canvas.height, '#ffffff10');
  }
  for (let z = Math.floor(a.z / step) * step; z <= b.z; z += step) {
    const sy = cam.toScreen(0, z)[1];
    line(ctx, 0, sy, canvas.width, sy, '#ffffff10');
  }
}

export function draw(ctx, canvas, cam, world, drag) {
  const unit = world.chargob;
  if (cam.follow) {
    const c = unit._herd ? { x: unit._herd.cx, z: unit._herd.cz } : unit.getCenter();
    cam.x = c.x;
    cam.z = c.z;
  }
  ctx.fillStyle = '#26301f';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  grid(ctx, canvas, cam);
  herdOverlay(ctx, cam, world);

  world.enemies.forEach((u, i) => {
    const color = ENEMY_COLORS[i % ENEMY_COLORS.length];
    for (const s of u.soldiers) soldier(ctx, cam, s, color, 0.3);
    for (const s of u.companions) soldier(ctx, cam, s, color, 0.3);
    if (!u.isDefeated()) {
      const c = u.getCenter();
      const [x, y] = cam.toScreen(c.x, c.z);
      ctx.fillStyle = '#fff';
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${u.soldiers[0].unitTypeDef.displayName} (${u.getAliveCount()})`, x, y - 1.6 * cam.zoom);
    }
  });

  for (const b of unit.companions) beast(ctx, cam, b);
  for (const h of unit.catchers) soldier(ctx, cam, h, h.catchId !== null ? '#ffe14a' : '#c9b037', 0.3);
  const m = world.metrics();
  for (const s of unit.soldiers) {
    // Red rim: ahead of the foremost beast.
    const leading = unit._herd && s.isAlive() && world.forward(s.pos) > m.beastFront;
    // Blue rim: fetching a stray.
    const rim = s.herdFetchId !== null ? '#4fc3ff' : (leading ? '#ff2020' : null);
    soldier(ctx, cam, s, '#d8486a', 0.28, rim);
  }

  if (drag) {
    const [x, y] = cam.toScreen(drag.x, drag.z);
    disc(ctx, x, y, 6, null, '#7f7', 2);
    line(ctx, x, y, drag.sx, drag.sy, '#7f7', 2);
  }
}
