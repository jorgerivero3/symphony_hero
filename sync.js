// Maps positions in the music (quarters, in playing order) to seconds of video.
// A "shape" says how the tempo breathes; taps pin that shape to one recording.

const at = (xs, ys, x) => {
  let a = 0, b = xs.length - 1;
  if (x <= xs[0]) return ys[0] + (x - xs[0]) * slope(xs, ys, 0);
  if (x >= xs[b]) return ys[b] + (x - xs[b]) * slope(xs, ys, b - 1);
  while (b - a > 1) { const c = (a + b) >> 1; if (xs[c] <= x) a = c; else b = c; }
  return ys[a] + (x - xs[a]) * (ys[b] - ys[a]) / (xs[b] - xs[a] || 1);
};
const slope = (xs, ys, i) => (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i] || 1) || 1;

// Real performance timings: one column if it is this very recording, else the typical shape.
export function shapeFromTimings({ head, rows }, ref, reach, graces) {
  const q = head.indexOf('qstamp'), cols = head.map((h, i) => /^\d+_tstamp$/.test(h) ? i : -1).filter(i => i >= 0);
  const seen = new Set(), keep = rows.filter(r => !seen.has(r[q]) && seen.add(r[q]) && cols.every(c => r[c] !== '' && !isNaN(r[c])));
  const p = keep.map(r => +r[q]), series = c => keep.map(r => +r[c]);
  const clean = t => { let m = -Infinity; return t.map(v => m = Math.max(v, m + 1e-4)); };
  const sq = head.indexOf('score_qstamp'), skip = keep.map((r, i) => i > 0 && i < keep.length - 1 && !!graces?.has((+r[sq]).toFixed(3)));
  const even = t => reach ? smooth(p, t, reach, skip) : t, one = head.indexOf(ref);
  if (one >= 0) return { p, t: clean(even(series(one))), raw: clean(series(one)), exact: true };
  const all = cols.map(series).map(t => { const a = t[0], L = t.at(-1) - a; return { L, u: t.map(v => (v - a) / L) }; });
  const mid = a => { const s = [...a].sort((x, y) => x - y), n = s.length >> 1; return s.length % 2 ? s[n] : (s[n - 1] + s[n]) / 2; };
  const u = p.map((_, i) => mid(all.map(s => s.u[i]))), L = mid(all.map(s => s.L));
  return { p, t: clean(even(u.map(v => v * L))) };
}

// Fits a gently bending line through the timings, ignoring points that stick out.
function smooth(p, t, reach, skip) {
  let trust = p.map((_, i) => skip[i] ? 0 : 1);
  const fit = (x, w, lo) => {
    const S = [0, 0, 0, 0, 0], Y = [0, 0, 0]; let n = 0;
    for (let i = lo; i < p.length && p[i] < x + w; i++) {
      const d = p[i] - x, k = (1 - Math.min(1, Math.abs(d / w)) ** 3) ** 3 * trust[i]; if (k <= 0) continue; n++;
      let z = k; for (let j = 0; j < 5; j++) { S[j] += z; if (j < 3) Y[j] += z * t[i]; z *= d; }
    }
    const [a, b, c, d, e] = S, det = a * (c * e - d * d) - b * (b * e - c * d) + c * (b * d - c * c);
    return n < 5 || Math.abs(det) < 1e-9 ? null : (Y[0] * (c * e - d * d) - b * (Y[1] * e - d * Y[2]) + c * (Y[1] * d - c * Y[2])) / det;
  };
  const pass = () => { let lo = 0; return p.map((x, i) => { while (p[lo] <= x - reach) lo++; let l2 = lo; while (l2 > 0 && p[l2] > x - reach * 2) l2--; return fit(x, reach, lo) ?? fit(x, reach * 2, l2) ?? t[i]; }); };
  let y = pass();
  for (let r = 0; r < 4; r++) {
    const res = t.map((v, i) => v - y[i]), abs = res.filter((_, i) => !skip[i]).map(Math.abs).sort((a, b) => a - b), s = abs[abs.length >> 1] * 1.4826 * 5 + 1e-6;
    trust = res.map((v, i) => skip[i] || Math.abs(v) >= s ? 0 : (1 - (v / s) ** 2) ** 2); y = pass();
  }
  return y;
}

export function shapeFromTempo(bars) {
  const p = [], t = []; let s = 0;
  for (const b of bars) { p.push(b.p); t.push(s); s += b.len * 60 / b.tempo; }
  const e = bars.at(-1); p.push(e.p + e.len); t.push(s);
  return { p, t };
}

export class Sync {
  constructor(shape, length) { this.shape = shape; this.length = length; this.taps = []; this.hint = { start: 0, end: null }; this.build(); }
  shapeAt(p) { return at(this.shape.p, this.shape.t, p); }
  get ready() { return this.taps.length > 0; }
  build() {
    const B = p => this.shapeAt(p), T = this.taps, L = this.length, A = T.map(a => [B(a.p), a.t]);
    if (!A.length) A.push([B(0), this.hint.start]);
    const first = A[0], last = A.at(-1), exact = this.shape.exact, end = this.hint.end;
    // Overall pace: from the length of the recording if known, then from the latest 40 seconds of taps.
    const guess = end ? (end - first[1]) / (B(L) - first[0]) : 1, pace = !exact && guess > .6 && guess < 1.7 ? guess : 1; let r = pace;
    if (A.length > 1) {
      let k = A.length - 2; while (k > 0 && last[1] - A[k][1] < 40) k--;
      r = (last[1] - A[k][1] + 15 * pace) / (last[0] - A[k][0] + 15);
    }
    if (exact) r = Math.min(1.04, Math.max(.96, r));
    r = Math.min(2.5, Math.max(.4, r || 1));
    A.push([last[0] + 1e4, last[1] + 1e4 * r]);
    A.unshift([first[0] - 1e4, first[1] - 1e4 * (T.length > 1 ? (A[1][1] - first[1]) / (A[1][0] - first[0]) : r)]);
    this.b = A.map(a => a[0]); this.s = A.map(a => a[1]);
  }
  time(p) { return at(this.b, this.s, this.shapeAt(p)); }
  pos(t) { return at(this.shape.t, this.shape.p, at(this.s, this.b, t)); }
  tap(p, t) {
    this.taps = this.taps.filter(a => a.p < p - 1e-6 ? a.t < t - .15 : a.p > p + 1e-6 && a.t > t + .15);
    this.taps.push({ p, t }); this.taps.sort((x, y) => x.p - y.p); this.build();
  }
  // Steady taps on known beats of a mapped recording. The middle value ignores a stray tap.
  lock(hits) {
    const off = hits.map(h => h.t - this.shapeAt(h.p)).sort((a, b) => a - b), n = off.length >> 1;
    this.taps = [{ p: hits[0].p, t: this.shapeAt(hits[0].p) + (off.length % 2 ? off[n] : (off[n - 1] + off[n]) / 2) }]; this.build();
  }
  shift(d) { if (!this.taps.length) this.taps = [{ p: 0, t: this.hint.start }]; this.taps.forEach(a => a.t += d); this.build(); }
}

// A smooth clock over a player that reports its time only now and then.
export class Clock {
  constructor() { this.base = 0; this.wall = 0; this.rate = 1; this.on = false; this.seen = -1; this.grace = 0; }
  now(w = performance.now()) { return this.on ? this.base + (w - this.wall) / 1000 * this.rate : this.base; }
  set(t) { this.base = t; this.wall = performance.now(); this.seen = -1; }
  feed(t, playing, rate) {
    const w = performance.now(), cur = this.now(w);
    if (playing && !this.on) this.grace = w + 700;
    // For a moment after it starts, YouTube can report up to a second too much.
    const early = w < this.grace && t - cur > .05 && t - cur < 1.2;
    if (playing !== this.on || rate !== this.rate) { this.base = early || Math.abs(t - cur) < .3 ? cur : t; this.wall = w; this.on = playing; this.rate = rate; }
    if (early) return;
    if (t === this.seen) return; this.seen = t;
    const e = t - this.now(w);
    this.base = Math.abs(e) > .3 || !playing ? t : this.now(w) + e * .12; this.wall = w;
  }
}
