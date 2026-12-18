// ===== BattleReport.js =====
// Pure end-of-battle statistics + rating, shared by BattleResultView (custom
// battles / scenarios) and CampaignBattleSummary. Reads the finished sim only.

// Per team: everyone who took the field, split by how the battle left them.
//   rallied = broke and ran at least once (routCountThisBattle) but is back in the fight.
export function teamCounts(simulation, teamId) {
  const r = { total: 0, dead: 0, fled: 0, routing: 0, rallied: 0, surviving: 0, everRouted: 0 };
  for (const unit of simulation.units) {
    if (unit.teamId !== teamId) continue;
    for (const s of unit.soldiers) {
      r.total++;
      const broke = (s.routCountThisBattle || 0) > 0;
      if (broke) r.everRouted++;
      if (s.state === 'dead') r.dead++;
      else if (s.state === 'extracted' || s.state === 'shattered') r.fled++;
      else if (s.isRouting || s.state === 'routing') r.routing++;
      else { r.surviving++; if (broke) r.rallied++; }
    }
  }
  r.lost = r.dead + r.fled + r.routing;
  r.lostFrac = r.total ? r.lost / r.total : 0;
  r.deadFrac = r.total ? r.dead / r.total : 0;
  return r;
}

// Rating tiers. Win ladder is by our losses and by how lopsided the exchange was
// (ratio = enemy lost fraction / ours); loss ladder by how much we still took.
export function rateBattle(us, enemy, won) {
  const ours = us.lostFrac, theirs = enemy.lostFrac;
  const ratio = theirs / Math.max(ours, 0.03);
  if (won) {
    if (ours >= 0.6 || (ours >= 0.45 && ratio < 1.6)) return tier('Pyrrhic Victory', '#d8a060', 'Won, but the army is in ruins.', 2);
    if (ours <= 0.05 && theirs >= 0.5) return tier('Flawless Victory', '#f4e08a', 'Almost no blood paid for the field.', 8);
    if (ours <= 0.15 && ratio >= 4) return tier('Decisive Victory', '#d8f0a0', 'The enemy broke and we barely bled.', 7);
    if (ratio >= 2.5) return tier('Crushing Victory', '#c8e6a0', 'A lopsided exchange in our favour.', 6);
    if (ratio >= 1.5) return tier('Clear Victory', '#b8dc98', 'We took the field with acceptable losses.', 5);
    if (ratio >= 1.0) return tier('Hard-Won Victory', '#a8cc90', 'A costly fight, but ours.', 4);
    return tier('Narrow Victory', '#98b888', 'We lost more men than the enemy, yet held on.', 3);
  }
  if (theirs >= 0.5 && ratio >= 1.0) return tier('Honourable Defeat', '#e0c890', 'The enemy paid dearly for the field.', 4);
  if (ours >= 0.9) return tier('Annihilation', '#d06060', 'Nothing is left of the army.', 0);
  if (ratio < 0.2 && ours >= 0.6) return tier('Rout', '#e07070', 'Broken and hunted down.', 1);
  if (ratio < 0.5) return tier('Crushing Defeat', '#e08080', 'The enemy barely felt it.', 1);
  if (ratio < 1.0) return tier('Defeat', '#e6a0a0', 'The enemy holds the field.', 2);
  return tier('Narrow Defeat', '#e6b0a0', 'It could have gone either way.', 3);
}

function tier(name, color, blurb, stars) { return { name, color, blurb, stars }; }

export function starsText(stars) {
  const n = Math.max(0, Math.min(8, stars));
  return '★'.repeat(n) + '☆'.repeat(8 - n);
}

function pct(x) { return Math.round(x * 100) + '%'; }

// Lines of text for one side.
export function sideLine(label, c, enemySide) {
  const kill = enemySide ? 'killed' : 'dead';
  return `${label} — ${kill}: ${c.dead}, fled: ${c.fled + c.routing}, rallied after routing: ${c.rallied}, remaining: ${c.surviving} of ${c.total}`;
}

// Builds the stats block (DOM) for a finished battle.
export function buildReportElement(simulation, won) {
  const us = teamCounts(simulation, 'blue'), enemy = teamCounts(simulation, 'red');
  const rating = rateBattle(us, enemy, won);
  const box = document.createElement('div');
  const head = document.createElement('div');
  head.textContent = rating.name;
  head.style.cssText = `font-size:20px;font-weight:bold;letter-spacing:2px;color:${rating.color};margin-bottom:4px`;
  const stars = document.createElement('div');
  stars.textContent = starsText(rating.stars);
  stars.style.cssText = `font-size:16px;letter-spacing:3px;color:${rating.color};margin-bottom:4px`;
  const blurb = document.createElement('div');
  blurb.textContent = `${rating.blurb} (losses: ours ${pct(us.lostFrac)}, enemy ${pct(enemy.lostFrac)})`;
  blurb.style.cssText = 'font-size:12px;color:#99a;margin-bottom:14px';
  box.append(head, stars, blurb);
  for (const text of [sideLine('Our soldiers', us, false), sideLine('Enemy soldiers', enemy, true)]) {
    const p = document.createElement('p');
    p.textContent = text;
    p.style.cssText = 'font-size:13px;margin:6px 0';
    box.appendChild(p);
  }
  return box;
}
