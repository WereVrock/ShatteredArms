// ===== TickProfiler.js =====
// Per-section timing for BattleSimulation.tick(). Off by default: the
// simulation holds `tickProfile = null` and pays one null check per
// section. When an instance is attached (the render diagnostic does this),
// every section records the time since the previous mark.
//
// drainReport() returns one line: average ms per tick for each section,
// largest first, with the worst single tick in brackets (an average hides
// spikes), and resets the counters. addTime() adds a nested stopwatch that is
// reported with a leading ". " and overlaps the sequential sections.
export class TickProfiler {
  constructor() {
    this._sums = new Map();
    this._maxes = new Map();
    this._nested = new Map();
    this._ticks = 0;
    this._last = 0;
    this._tickStart = 0;
    this._totalSum = 0;
    this._totalMax = 0;
    this._slow = 0;
  }

  begin() {
    this._ticks++;
    this._tickStart = performance.now();
    this._last = this._tickStart;
  }

  mark(name) {
    const now = performance.now();
    const d = now - this._last;
    this._sums.set(name, (this._sums.get(name) || 0) + d);
    if (d > (this._maxes.get(name) || 0)) this._maxes.set(name, d);
    this._last = now;
  }

  addTime(name, ms) {
    this._nested.set(name, (this._nested.get(name) || 0) + ms);
  }

  end() {
    const d = performance.now() - this._tickStart;
    this._totalSum += d;
    if (d > this._totalMax) this._totalMax = d;
    if (d > 50) this._slow++;
  }

  drainReport() {
    if (this._ticks === 0) return 'no ticks sampled';

    const rows = Array.from(this._sums.entries()).sort((a, b) => b[1] - a[1]);
    const parts = rows.map(([name, sum]) =>
      `${name}=${(sum / this._ticks).toFixed(2)}(${(this._maxes.get(name) || 0).toFixed(0)})`);
    const nested = Array.from(this._nested.entries()).sort((a, b) => b[1] - a[1])
      .map(([name, sum]) => `. ${name}=${(sum / this._ticks).toFixed(2)}`);
    const report =
      `ticks=${this._ticks} sim.total=${(this._totalSum / this._ticks).toFixed(2)}ms/tick ` +
      `(max ${this._totalMax.toFixed(0)}, over50ms=${this._slow}) | ` + parts.join(' ') +
      (nested.length ? ' || ' + nested.join(' ') : '');

    this._sums.clear();
    this._maxes.clear();
    this._nested.clear();
    this._ticks = 0;
    this._totalSum = 0;
    this._totalMax = 0;
    this._slow = 0;
    return report;
  }
}