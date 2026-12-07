// Turns battle-viewer frames (window.__frames()) into a short event timeline:
// first contact, cavalry positions at contact, and for every unit that broke
// (fighting men under 35% of its start, or gone) which enemy units were on it
// in the 60 ticks before, and from which side (front / flank / rear).
const short = id => id.replace('spearman', 'spear').replace('horsemen', 'horse').replace('archer', 'arch');
const kind = id => /horse/.test(id) ? 'cav' : /archer/.test(id) ? 'arch' : 'foot';

function side(u, e) {
  // Where e stands relative to u's facing: front / flank / rear.
  const fx = Math.sin(u.fac), fz = Math.cos(u.fac);
  const dx = e.x - u.x, dz = e.z - u.z, d = Math.hypot(dx, dz) || 1;
  const c = (dx * fx + dz * fz) / d;
  return c > 0.5 ? 'front' : c < -0.5 ? 'REAR' : 'FLANK';
}

export function analyse(frames, { touch = 7 } = {}) {
  const out = [];
  const start = new Map();
  for (const u of frames[0].u) start.set(u.id, u.fight);
  const at = (f, id) => f.u.find(u => u.id === id);

  // First contact between foot units, and where cavalry stood then.
  let contact = null;
  for (const f of frames) {
    for (const a of f.u) for (const b of f.u) {
      if (a.team === 'blue' && b.team === 'red' && kind(a.id) === 'foot' && kind(b.id) === 'foot' &&
          Math.hypot(a.x - b.x, a.z - b.z) < touch) { contact = f; break; }
    }
    if (contact) break;
  }
  if (contact) {
    out.push(`contact t=${contact.tick}`);
    for (const u of contact.u) if (kind(u.id) !== 'foot') {
      const near = contact.u.filter(e => e.team !== u.team).map(e => [e, Math.hypot(e.x - u.x, e.z - u.z)]).sort((p, q) => p[1] - q[1])[0];
      out.push(`  ${u.team} ${short(u.id)} at (${u.x.toFixed(0)},${u.z.toFixed(0)}) tgt=${u.tgt ? short(u.tgt) : '-'} nearest enemy ${near ? short(near[0].id) + ' ' + near[1].toFixed(0) + 'm' : '-'}`);
    }
  }

  // Breaks.
  const broken = new Set();
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    for (const [id, s0] of start) {
      if (broken.has(id)) continue;
      const u = at(f, id);
      if (u && u.fight >= 0.35 * s0) continue;
      broken.add(id);
      const prev = frames[Math.max(0, i - 6)];
      const pu = at(prev, id) || at(frames[Math.max(0, i - 1)], id);
      const hitters = new Map();
      for (let j = Math.max(0, i - 6); j <= i; j++) {
        const g = frames[j], me = at(g, id);
        if (!me) continue;
        for (const e of g.u) {
          if (e.team === me.team) continue;
          const d = Math.hypot(e.x - me.x, e.z - me.z);
          if (d < touch + (kind(e.id) === 'cav' ? 2 : 0)) hitters.set(e.id, side(me, e));
        }
      }
      const hs = [...hitters].map(([e, s]) => `${short(e)}@${s}`).join(' ') || 'nobody close (arrows / morale)';
      out.push(`t=${f.tick} BREAK ${f.u.length && (pu ? pu.team : '?')} ${short(id)} (fight ${pu ? pu.fight : '?'}->${u ? u.fight : 0}, officers ${pu ? pu.off : '?'}) by ${hs}`);
    }
  }
  const last = frames[frames.length - 1];
  const sum = t => last.u.filter(u => u.team === t).reduce((a, u) => a + u.fight, 0);
  out.push(`end t=${last.tick} blue ${sum('blue')} red ${sum('red')} fighting`);
  return out.join('\n');
}

// Plays the 5-match step in the viewer page: `tier` against `ref`, both sides,
// both build orders, plus one repeat. Results land on window.__res
// (window.__done = true at the end). Each entry: header line + timeline.
export async function runSeries(tier, ref = 'best_possible', sc = 'mixed') {
  const $ = id => document.getElementById(id);
  const games = [[tier, ref, 'blueFirst'], [tier, ref, 'redFirst'], [ref, tier, 'blueFirst'],
    [ref, tier, 'redFirst'], [tier, ref, 'blueFirst']];
  window.__res = []; window.__done = false; window.__series = [];
  $('sc').value = sc;
  for (const [b, r, bo] of games) {
    $('blueAi').value = b; $('redAi').value = r; $('bo').value = bo;
    $('run').click();
    await new Promise(res => { const iv = setInterval(() => { if (!$('status').textContent.startsWith('running')) { clearInterval(iv); res(); } }, 500); });
    const st = $('status').textContent;
    const ourTeam = b === tier ? 'blue' : 'red';
    const m = /margin (-?[\d.]+) for (\w+)/.exec(st);
    const margin = m ? (+m[1]) * (m[2] === ourTeam ? 1 : -1) : NaN;
    window.__series.push({ b, r, bo, margin, frames: window.__frames() });
    window.__res.push(`### us=${ourTeam} ${bo}: our margin ${margin.toFixed(2)}\n` + analyse(window.__frames()));
  }
  window.__done = true;
}
