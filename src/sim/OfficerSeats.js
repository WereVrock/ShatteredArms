// ===== OfficerSeats.js =====
// Which soldier indices of a fresh grid unit are its officers and banner
// carriers. Shared by Officers.js and Bannerman.js so the two never collide.
// Indices run back-to-front, left to right (row 0 = back; an incomplete row
// goes to the back, as FormationGrid does).
//
//   captain       back row, centre
//   1st lieutenant front row, right end (first column); in a 2-wide column beside the
//                  bannerman, in a single file directly behind him
//   2nd lieutenant middle row, left end (as the unit sees it: last column,
//                  since slot x grows toward the unit's left)
//   1st banner    front row centre (row behind it when the front row is 3 or
//                  fewer wide; 4th from the front in a single file)
//   2nd banner    beside the captain

// Row lengths from back (index 0) to front.
export function rowLayout(count, cols) {
  const safeCols = Math.max(1, Math.min(cols, count));
  const fullRows = Math.floor(count / safeCols);
  const remainder = count % safeCols;
  const rowLengths = [];
  if (remainder > 0) rowLengths.push(remainder);
  for (let i = 0; i < fullRows; i++) rowLengths.push(safeCols);
  return rowLengths;
}

function rowStarts(rowLengths) {
  const starts = [];
  let at = 0;
  for (const len of rowLengths) { starts.push(at); at += len; }
  return starts;
}

// Index of the captain's seat (centre of the back row).
export function captainSeat(total, cols) {
  const rl = rowLayout(total, cols);
  return Math.floor((rl[0] - 1) / 2);
}

// Index of the first banner's seat, before officer-collision avoidance.
export function bannerPrimaryIndex(total, cols) {
  if (cols <= 1) return Math.max(0, total - 4); // 4th from the front
  const rl = rowLayout(total, cols);
  let rowIdx = rl[rl.length - 1] > 3 ? rl.length - 1 : rl.length - 2;
  if (rowIdx < 0) rowIdx = rl.length - 1;
  return rowStarts(rl)[rowIdx] + Math.floor((rl[rowIdx] - 1) / 2);
}

// First free index among `wants`, in order; -1 when none.
export function firstFree(wants, total, isTaken) {
  for (const i of wants) if (i >= 0 && i < total && !isTaken(i)) return i;
  return -1;
}

// Candidate list fanning out from `want`: want, want-1, want+1, want-2 ...
export function fanOut(want, total) {
  const out = [want];
  for (let d = 1; d < total; d++) out.push(want - d, want + d);
  return out;
}

// Seats for `defs` (captain first, as Officers.plan gives them). Entries are
// -1 when no seat is left. `hasBanner`: a bannerman seat is reserved.
export function officerIndices(total, defs, cols, hasBanner) {
  const rl = rowLayout(total, cols);
  const starts = rowStarts(rl);
  const banner = hasBanner ? bannerPrimaryIndex(total, cols) : -1;
  const taken = new Set();
  if (banner >= 0) taken.add(banner);

  // Front row, unit's right end = first column (slot x grows to the left).
  const frontRight = starts[starts.length - 1];
  let beside = frontRight;
  if (banner >= 0 && cols <= 1) {
    beside = banner - 1; // single file: right behind him
  } else if (banner >= 0 && cols === 2) {
    const r = starts.findIndex((s, i) => banner >= s && banner < s + rl[i]);
    const partner = banner + 1 < starts[r] + rl[r] ? banner + 1 : banner - 1;
    beside = partner;
  }
  const midRow = Math.floor((rl.length - 1) / 2);

  let lieutenants = 0;
  return defs.map((d) => {
    let want;
    if (d.rank === 'captain') want = captainSeat(total, cols);
    else if (lieutenants++ === 0) want = beside;
    else want = starts[midRow] + rl[midRow] - 1; // +x is the unit's left
    const idx = firstFree(fanOut(want, total), total, (i) => taken.has(i));
    if (idx >= 0) taken.add(idx);
    return idx;
  });
}
