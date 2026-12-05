// ===== CheatKeyActions.js =====
// Actions the cheat "C key" can run at the cursor's ground point.
// Pure sim logic, no DOM. Each action is { id, label, run(sim, playerTeamId, point) }
// and returns a short status message. `run` is null for the "nothing" entry.
//
// The warlord blast actions call CombatResolutionSystem.applyBloodFuryBlast,
// the same method the warlord's own Blood Fury uses, so tuning the warlord
// (CombatConfig.bloodFury, the blood_fury skill node) tunes the cheat too.

import { findNode } from '../campaign/ChampionSkills.js';
import { killSoldier } from './BattleCheats.js';

// Area blast radius (world units) around the cursor. Blood Fury itself is
// single-target, so this number exists only for the cheat.
export const AREA_BLAST_RADIUS = 6.0;

function nearestSoldier(sim, p, accept) {
  let best = null;
  let bestD = Infinity;
  for (const s of sim.getAllSoldiers()) {
    if (!s.isAlive()) continue;
    if (accept && !accept(s)) continue;
    const dx = s.pos.x - p.x;
    const dz = s.pos.z - p.z;
    const d = dx * dx + dz * dz;
    if (d < bestD) { bestD = d; best = s; }
  }
  return best;
}

function findWarlord(sim, preferredTeamId) {
  let any = null;
  for (const u of sim.units) {
    const c = u.championSoldier;
    if (!c || !c.isAlive()) continue;
    if (c.teamId === preferredTeamId) return c;
    if (!any) any = c;
  }
  return any;
}

function blastMassOf(champion) {
  const own = champion.combatMods && champion.combatMods.blastMassMult;
  const found = findNode('blood_fury');
  const skillMult = found ? found.node.effect.blastMassMult : 1;
  return champion.effectiveMass * (own ?? skillMult ?? 1);
}

function killNearestSoldier(sim, playerTeamId, p) {
  const s = nearestSoldier(sim, p);
  if (!s) return 'No living soldier on the field.';
  killSoldier(s);
  return `Killed ${s.unitTypeDef.id || 'soldier'} #${s.id}.`;
}

function killNearestUnit(sim, playerTeamId, p) {
  const s = nearestSoldier(sim, p);
  if (!s) return 'No living soldier on the field.';
  const unit = sim.unitsById.get(s.unitId);
  if (!unit) {
    killSoldier(s);
    return `Killed #${s.id} (unit not found).`;
  }
  let n = 0;
  for (const m of [...unit.soldiers, ...unit.companions]) {
    if (!m.isAlive()) continue;
    killSoldier(m);
    n++;
  }
  return `Killed unit ${unit.id} (${n} soldiers).`;
}

function blastNearestEnemy(sim, playerTeamId, p) {
  const champ = findWarlord(sim, playerTeamId);
  if (!champ) return 'No living champion on the field.';
  const target = nearestSoldier(sim, p, s => s.teamId !== champ.teamId);
  if (!target) return 'No enemy soldier to blast.';
  sim.combatResolutionSystem.applyBloodFuryBlast(champ, target, blastMassOf(champ), champ);
  return `Warlord blast on ${target.unitTypeDef.id || 'soldier'} #${target.id}.`;
}

function blastArea(sim, playerTeamId, p) {
  const champ = findWarlord(sim, playerTeamId);
  if (!champ) return 'No living champion on the field.';
  const r2 = AREA_BLAST_RADIUS * AREA_BLAST_RADIUS;
  // Snapshot first: the blast kills soldiers and queues thralls.
  const targets = [];
  for (const s of sim.getAllSoldiers()) {
    if (!s.isAlive() || s.teamId === champ.teamId) continue;
    const dx = s.pos.x - p.x;
    const dz = s.pos.z - p.z;
    if (dx * dx + dz * dz <= r2) targets.push(s);
  }
  const mass = blastMassOf(champ);
  const origin = { pos: { x: p.x, z: p.z } };
  for (const t of targets) {
    sim.combatResolutionSystem.applyBloodFuryBlast(champ, t, mass, origin);
  }
  return `Warlord blast hit ${targets.length} enemies (radius ${AREA_BLAST_RADIUS}).`;
}

export const KEY_ACTIONS = [
  { id: 'none', label: 'Nothing', run: null },
  { id: 'kill-soldier', label: 'Kill nearest soldier / animal', run: killNearestSoldier },
  { id: 'kill-unit', label: 'Kill nearest unit', run: killNearestUnit },
  { id: 'blast-target', label: 'Warlord blast: nearest enemy to cursor', run: blastNearestEnemy },
  { id: 'blast-area', label: 'Warlord blast: area at cursor', run: blastArea }
];