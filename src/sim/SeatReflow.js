// ===== SeatReflow.js =====
// Keeps officers and bannermen on their seats (see OfficerSeats.js) after the
// grid was re-laid out. Unit re-deals formation slots by world position on
// every order, turn and casualty, which knows nothing about ranks: without this
// step the captain ends up wherever he happened to walk.
//
// Call right after slots were written to the soldiers' formationOffset. Swaps
// offsets (and ranks) so each leader holds his seat; everybody else just
// changes places with him, so nobody is added or lost.

import { officerIndices, bannerPrimaryIndex, captainSeat, firstFree, fanOut } from './OfficerSeats.js';
import { FormationGrid } from './FormationGrid.js';

const keyOf = (x, z) => Math.round(x * 100) + ',' + Math.round(z * 100);

// `alive`: the soldiers just laid out, `cols`: the column count used.
export function reseatLeaders(unit, alive, cols, spacing) {
  const total = alive.length;
  if (total < 2 || (!unit.officers || unit.officers.length === 0) && !unit.hasBanner) return;

  const aliveSet = new Set(alive);
  const officers = (unit.officers || []).filter((s) => aliveSet.has(s));
  const carriers = [];
  if (unit.hasBanner && unit.bannerSlots) {
    for (const sl of unit.bannerSlots) {
      if (sl.carrierId == null) continue;
      const s = alive.find((a) => a.id === sl.carrierId);
      if (s && !s.officer) carriers.push(s);
    }
  }
  if (officers.length === 0 && carriers.length === 0) return;

  const slots = FormationGrid.computeSlots(total, cols, spacing);
  const byKey = new Map();
  for (let j = 0; j < total; j++) byKey.set(keyOf(slots[j].x, slots[j].z), j);
  // Who holds each slot index now.
  const holder = new Array(total).fill(null);
  for (const s of alive) {
    const j = byKey.get(keyOf(s.formationOffset.x, s.formationOffset.z));
    if (j !== undefined) holder[j] = s;
  }
  if (holder.some((h) => !h)) return; // offsets not on the grid (crew etc.): leave alone

  const seatOf = new Map();
  const hasBanner = carriers.length > 0;
  const defs = officers.map((s) => s.officer);
  const offIdx = officerIndices(total, defs, cols, hasBanner);
  officers.forEach((s, i) => { if (offIdx[i] >= 0) seatOf.set(s, offIdx[i]); });

  const taken = new Set(seatOf.values());
  const capIdx = officers.findIndex((s) => s.officer.rank === 'captain');
  const capSeat = capIdx >= 0 && offIdx[capIdx] >= 0 ? offIdx[capIdx] : captainSeat(total, cols);
  carriers.forEach((s, k) => {
    const wants = [];
    if (k === 0) wants.push(...fanOut(bannerPrimaryIndex(total, cols), total));
    else for (let d = 1; d < total; d++) wants.push(capSeat + d, capSeat - d);
    const i = firstFree(wants, total, (x) => taken.has(x));
    if (i >= 0) { taken.add(i); seatOf.set(s, i); }
  });

  const slotOf = new Map();
  holder.forEach((s, j) => slotOf.set(s, j));
  for (const [s, want] of seatOf) {
    const at = slotOf.get(s);
    if (at === want) continue;
    const other = holder[want];
    const a = s.formationOffset, ar = s.formationRank;
    s.formationOffset = other.formationOffset; s.formationRank = other.formationRank;
    other.formationOffset = a; other.formationRank = ar;
    holder[want] = s; holder[at] = other;
    slotOf.set(s, want); slotOf.set(other, at);
  }
}
