// Wiring of the chargob tuning sandbox (chargob-sim.html): loop, mouse,
// keyboard and the top controls.
import { CombatConfig } from '../config/CombatConfig.js';
import { UnitTypes } from '../config/UnitTypes.js';
import { World, ENEMY_TYPES, PRESETS, CHARGOB_TYPE, sizeOf } from './world.js';
import { createCamera, draw } from './draw.js';
import { buildTuning } from './panel.js';
import { TIPS, attachTip } from './tips.js';

const $ = (id) => document.getElementById(id);
const canvas = $('field');
const ctx = canvas.getContext('2d');
const cam = createCamera(canvas);
const world = new World();
buildTuning($('tuning'));
for (const id of ['pause', 'step', 'reset', 'speed', 'handlers', 'follow', 'autoCharge',
  'preset', 'enemyMode', 'enemyType', 'legend']) {
  attachTip($(id).closest('label') || $(id), TIPS[id]);
}

let paused = false;
let speed = 1;
let drag = null;
let pan = null;

function fill(select, entries) {
  for (const [value, text] of entries) select.add(new Option(text, value));
}

fill($('preset'), Object.keys(PRESETS).map((k) => [k, k]));
fill($('enemyType'), ENEMY_TYPES.map((k) => {
  const t = UnitTypes[k];
  return [k, `${t.race} ${t.displayName} x${sizeOf(k)}`];
}));
$('handlers').value = world.handlerCount;
$('handlers').step = 3;

function reset() {
  world.handlerCount = Math.max(3, Number($('handlers').value) || sizeOf(CHARGOB_TYPE));
  world.presetName = $('preset').value;
  world.experimental = $('experimental').checked;
  world.catchersOn = $('catchers').checked;
  world.reset();
}

$('preset').onchange = reset;
$('handlers').onchange = reset;
$('experimental').onchange = reset;
$('catchers').onchange = reset;
$('reset').onclick = reset;
$('enemyMode').onchange = () => world.setEnemyMode($('enemyMode').value);
$('autoCharge').onchange = () => { world.autoCharge = $('autoCharge').checked; };
$('follow').onchange = () => { cam.follow = $('follow').checked; };
$('speed').onchange = () => { speed = Number($('speed').value); };
$('pause').onclick = () => togglePause();
$('step').onclick = () => { paused = true; world.tick(); showPause(); };

function showPause() { $('pause').textContent = paused ? 'Devam (boşluk)' : 'Durdur (boşluk)'; }
function togglePause() { paused = !paused; showPause(); }

addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' && e.target.type === 'number') return;
  if (e.code === 'Space') { e.preventDefault(); togglePause(); }
  if (e.key === 'r' || e.key === 'R') reset();
});

function mouse(e) {
  const r = canvas.getBoundingClientRect();
  return { sx: e.clientX - r.left, sy: e.clientY - r.top };
}

function enemyAt(p) {
  for (const u of world.enemies) {
    for (const s of u.soldiers) {
      if (s.isAlive() && Math.hypot(s.pos.x - p.x, s.pos.z - p.z) < 0.7) return u;
    }
  }
  return null;
}

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => {
  const m = mouse(e);
  const p = cam.toWorld(m.sx, m.sy);
  if (e.button === 2) drag = { ...p, ...m, sx0: m.sx, sy0: m.sy };
  else if (e.button === 0 && e.shiftKey) world.spawnEnemy($('enemyType').value, p.x, p.z);
  else pan = m;
});
addEventListener('mousemove', (e) => {
  const m = mouse(e);
  if (drag) Object.assign(drag, m);
  if (pan) {
    cam.x -= (m.sx - pan.sx) / cam.zoom;
    cam.z -= (m.sy - pan.sy) / cam.zoom;
    pan = m;
    cam.follow = false;
    $('follow').checked = false;
  }
});
addEventListener('mouseup', () => {
  pan = null;
  if (!drag) return;
  const d = drag;
  drag = null;
  const unit = world.chargob;
  const dragged = Math.hypot(d.sx - d.sx0, d.sy - d.sy0) > 12;
  const target = !dragged && enemyAt(d);
  if (target) {
    unit.issueAttackOrder(target);
    return;
  }
  const c = unit.getCenter();
  const facing = dragged
    ? Math.atan2(d.sx - d.sx0, d.sy - d.sy0)
    : Math.atan2(d.x - c.x, d.z - c.z);
  unit.issueMoveOrder(d.x, d.z, facing, { forceFacing: dragged });
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const m = mouse(e);
  const before = cam.toWorld(m.sx, m.sy);
  cam.zoom = Math.max(4, Math.min(80, cam.zoom * Math.exp(-e.deltaY * 0.001)));
  const after = cam.toWorld(m.sx, m.sy);
  cam.x += before.x - after.x;
  cam.z += before.z - after.z;
}, { passive: false });

function status() {
  const m = world.metrics();
  $('status').textContent = [
    `süre ${m.seconds.toFixed(0)}s   faz ${m.phase}${m.combat ? ' (savaş)' : ''}`,
    `goblin ${m.handlers}   beast ${m.beasts}   stray ${m.strays}   getiren ${m.fetchers}   kaçıp charge eden ${m.charging}`,
    `önde: sürü merkezinin önünde ${m.front}, en öndeki beastin de önünde ${m.leading}`,
    `köpek ${m.hounds}   yakalayan ${m.catching}   kayıp beast: şimdiye dek en çok ${m.strayMax}, toplam ${m.strayTime.toFixed(0)} beast·sn`,
    `dövüşen goblin ${m.engaged}`,
    `ölen goblin ${m.losses.handlers} (önde ölen ${m.losses.handlersFront})`,
    `ölen beast ${m.losses.beasts}   ölen düşman ${m.losses.enemies}`,
    `baskı ${m.motion.toFixed(2)}  yay gecikmesi ${m.lag.toFixed(2)}  kontrol ${m.control.toFixed(2)}  şok ${m.shock.toFixed(1)}`
  ].join('\n');
}

let last = performance.now();
let owed = 0;
function frame(now) {
  const elapsed = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!paused) {
    owed += elapsed * speed * CombatConfig.tickRateHz;
    let budget = 40;
    while (owed >= 1 && budget-- > 0) {
      world.tick();
      owed -= 1;
    }
    if (owed > 1) owed = 0;
  }
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  draw(ctx, canvas, cam, world, drag);
  status();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// For scripted checks from the console.
window.chargobSim = { world, cam, reset };
