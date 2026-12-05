// ===== AIProfiler.js =====
// Dev-only timing of the AI decision cycle. Off unless FrameDiagnostics turns
// it on (?diag). When off, every call is one boolean check.
//
//   begin()        start of a decision cycle
//   mark(name)     time since the previous mark / begin, recorded under `name`
//   markOnce(name) like mark, but only the first call per cycle
//   t() / add()    stopwatch for a nested section (reported with a leading dot,
//                  these overlap the sequential sections)
const sums = new Map();
const counts = new Map();
const maxes = new Map();

export const AIProfiler = {
  enabled: false,
  _last: 0,
  _once: new Set(),

  t() {
    return this.enabled ? performance.now() : 0;
  },

  begin() {
    if (!this.enabled) return;
    this._last = performance.now();
    this._once.clear();
  },

  _rec(name, ms) {
    sums.set(name, (sums.get(name) || 0) + ms);
    counts.set(name, (counts.get(name) || 0) + 1);
    if (ms > (maxes.get(name) || 0)) maxes.set(name, ms);
  },

  add(name, t0) {
    if (!this.enabled) return;
    this._rec(name, performance.now() - t0);
  },

  mark(name) {
    if (!this.enabled) return;
    const now = performance.now();
    this._rec(name, now - this._last);
    this._last = now;
  },

  markOnce(name) {
    if (!this.enabled || this._once.has(name)) return;
    this._once.add(name);
    this.mark(name);
  },

  drainReport() {
    if (sums.size === 0) return 'no AI decisions sampled';
    const rows = Array.from(sums.entries()).sort((a, b) => b[1] - a[1]);
    const text = rows.map(([name, sum]) => {
      const n = counts.get(name);
      return `${name}: n=${n} avg=${(sum / n).toFixed(2)} max=${(maxes.get(name) || 0).toFixed(1)}`;
    }).join(' | ');
    sums.clear();
    counts.clear();
    maxes.clear();
    return text;
  }
};