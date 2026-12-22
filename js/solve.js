// CdA from a stretch. A stretch is { kind, i0, i1, legs:[[i0,i1],...], pairs:[[i,j,f],...], lapStarts, chunks }
// pairs say "sample i and the point j+f are the same place on the road".
import { G, veParts } from './physics.js';

export const windSafe = (kind) => kind === 'laps' || kind === 'back';

function legParts(ride, st, env, from, to) {
  const legs = [];
  for (const [a, b] of st.legs) {
    const i0 = Math.max(a, from), i1 = Math.min(b, to);
    if (i1 - i0 < 20) continue;
    legs.push({ i0, i1, ...veParts(ride, i0, i1, env) });
  }
  return legs;
}

// least squares for [CdA, offsets...]; rows are {b, plus, minus, a}
function lsq(rows, k) {
  const n = k + 1, M = Array.from({ length: n }, () => new Float64Array(n + 1));
  for (const r of rows) {
    const c = [[0, r.b]]; if (r.plus !== r.minus) { if (r.plus >= 0) c.push([r.plus + 1, -1]); if (r.minus >= 0) c.push([r.minus + 1, 1]); }
    for (const [i, x] of c) { for (const [j, y] of c) M[i][j] += x * y; M[i][n] += x * r.a; }
  }
  for (let i = 1; i < n; i++) M[i][i] += 1e-6;
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    if (Math.abs(M[p][i]) < 1e-12) return null; [M[i], M[p]] = [M[p], M[i]];
    for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i] / M[i][i]; if (f) for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}

const lerp = (a, j, f) => (f ? a[j] + (a[j + 1] - a[j]) * f : a[j]);

/** Best CdA for the given conditions. opts.from/to trim the stretch, opts.alt picks a height source. */
export function fitCda(ride, st, env, { from = st.i0, to = st.i1, alt = ride.altSmooth } = {}) {
  const legs = legParts(ride, st, env, from, to);
  if (!legs.length) return null;
  const legOf = (i) => legs.findIndex((l) => i >= l.i0 && i <= l.i1);
  const rows = [];
  if (st.pairs) for (const [i, j, f] of st.pairs) {
    const p = legOf(i), q = legOf(j); if (p < 0 || q < 0 || (f && j + 1 > legs[q].i1)) continue;
    const P = legs[p], Q = legs[q];
    // heights: A_p - c B_p + o_p = A_q - c B_q + o_q
    rows.push({ a: lerp(Q.A, j - Q.i0, f) - P.A[i - P.i0], b: lerp(Q.B, j - Q.i0, f) - P.B[i - P.i0], plus: q, minus: p });
  }
  let mode = 'closure';
  if (rows.length < 30) {
    if (!alt) return null;
    mode = 'height'; rows.length = 0;
    legs.forEach((l, k) => { for (let i = l.i0; i <= l.i1; i++) rows.push({ a: l.A[i - l.i0] - alt[i], b: l.B[i - l.i0], plus: k, minus: -1 }); });
  }
  const s = lsq(rows, legs.length);
  return s && Number.isFinite(s[0]) ? { cda: s[0], mode, legs, offsets: s.slice(1) } : null;
}

/** Separate answers: one per lap, per slice of an out-and-back, or per quarter of a road. */
export function splits(ride, st, env, { from = st.i0, to = st.i1, alt = ride.altSmooth } = {}) {
  const out = [], sums = (a, b) => { const leg = st.legs.find((l) => a >= l[0] && b <= l[1]); if (!leg || a < from || b > to || b <= a) return null; const q = veParts(ride, a, b, env); return { A: q.A.at(-1), B: q.B.at(-1) }; };
  if (st.kind === 'laps') {
    for (let k = 0; k + 1 < st.lapStarts.length; k++) { const q = sums(st.lapStarts[k], st.lapStarts[k + 1]); if (q) out.push({ name: `Lap ${k + 1}`, cda: q.A / q.B }); }
  } else if (st.kind === 'back') {
    st.chunks.forEach(([a, b, c, d], k) => { const p = sums(a, b), q = sums(c, d); if (p && q) out.push({ name: `Part ${k + 1}`, cda: (p.A + q.A) / (p.B + q.B) }); });
  } else if (alt) {
    const n = Math.max(2, Math.min(5, Math.round((ride.d[to] - ride.d[from]) / 1000)));
    for (let k = 0; k < n; k++) { const a = Math.round(from + ((to - from) * k) / n), b = Math.round(from + ((to - from) * (k + 1)) / n), q = sums(a, b); if (q) out.push({ name: `Part ${k + 1}`, cda: (q.A - (alt[b] - alt[a])) / q.B }); }
  }
  return out.filter((s) => Number.isFinite(s.cda));
}

/** Full answer: CdA, margin and where the margin comes from. */
export function solve(ride, st, env, opts = {}) {
  const base = fitCda(ride, st, env, opts); if (!base) return null;
  const at = (change) => fitCda(ride, st, { ...env, ...change }, opts)?.cda ?? base.cda;
  const dev = (a, b) => Math.max(Math.abs(at(a) - base.cda), b ? Math.abs(at(b) - base.cda) : 0);
  const parts = splits(ride, st, env, opts), n = parts.length;
  let scatter = 0.02;
  if (n >= 2) {
    const m = parts.reduce((s, p) => s + p.cda, 0) / n, sd = Math.sqrt(parts.reduce((s, p) => s + (p.cda - m) ** 2, 0) / (n - 1));
    const t = [0, 0, 4, 2.4, 2, 1.8, 1.7][Math.min(n, 6)]; // few laps deserve less trust
    scatter = Math.max(0.0015, (sd / Math.sqrt(n)) * t / 1.2);
  }
  const dw = 0.4 + 0.3 * env.wind;
  const wind = Math.hypot(dev({ wind: env.wind + dw }, { wind: Math.max(0, env.wind - dw) }), env.wind > 0.3 ? dev({ windFrom: env.windFrom + 20 }, { windFrom: env.windFrom - 20 }) : 0);
  let height = 0;
  if (base.mode === 'height') { const B = base.legs.reduce((s, l) => s + l.B.at(-1), 0); height = 1.2 / B; }
  // out and back: the wind is never quite the same both ways; allow 0.2 m/s between the legs
  let gust = 0;
  if (st.kind === 'back') { let d = 0, t = 0; for (const l of base.legs) { d += ride.d[l.i1] - ride.d[l.i0]; t += l.i1 - l.i0; } gust = (base.cda * 0.2) / (d / t); }
  return {
    cda: base.cda, mode: base.mode, parts, scatter, windErr: wind, heightErr: height, gustErr: gust,
    margin: Math.hypot(scatter, wind, height, gust),
    shared: Math.hypot(dev({ crr: env.crr + 0.0005 }, { crr: env.crr - 0.0005 }), dev({ eff: env.eff * 1.015 }, { eff: env.eff * 0.985 })),
  };
}

/** Curves for drawing: virtual elevation for any CdA, each leg set to the device height where it has one. */
export function curves(ride, st, env, cda, { from = st.i0, to = st.i1, alt = ride.altSmooth } = {}) {
  const legs = legParts(ride, st, env, from, to), out = []; let ss = 0, n = 0;
  for (const l of legs) {
    const m = l.A.length, ve = new Float64Array(m); const w = Math.min(m, 30); let off = 0;
    for (let k = 0; k < m; k++) ve[k] = l.A[k] - cda * l.B[k];
    // pin to the first half minute, so a wrong CdA shows as drift
    if (alt) for (let k = 0; k < w; k++) off += (alt[l.i0 + k] - ve[k]) / w;
    for (let k = 0; k < m; k++) { ve[k] += off; if (alt) { ss += (ve[k] - alt[l.i0 + k]) ** 2; n++; } }
    out.push({ i0: l.i0, i1: l.i1, ve });
  }
  return { legs: out, rms: n ? Math.sqrt(ss / n) : null };
}

/** Find the wind speed that makes the drawn road fit the recorded height best (laps and out-and-backs only). */
export function fitWind(ride, st, env, opts = {}) {
  const alt = opts.alt ?? ride.altSmooth; if (!windSafe(st.kind) || !alt) return null;
  const cost = (wind) => { // spread of virtual minus device height, with the offset and a slow linear drift taken out
    const e = { ...env, wind }, f = fitCda(ride, st, e, opts); if (!f) return Infinity; let ss = 0;
    for (const l of f.legs) { const m = l.A.length; let sr = 0, sk = 0, skk = 0, srk = 0, r2 = 0; for (let k = 0; k < m; k++) { const r = l.A[k] - f.cda * l.B[k] - alt[l.i0 + k]; sr += r; sk += k; skk += k * k; srk += r * k; r2 += r * r; } const b = (m * srk - sr * sk) / (m * skk - sk * sk), a = (sr - b * sk) / m; ss += r2 - a * sr - b * srk; }
    return ss;
  };
  let best = 0, low = Infinity; for (let w = 0; w <= 6.01; w += 0.1) { const c = cost(w); if (c < low) { low = c; best = w; } }
  return { wind: Math.round(best * 10) / 10, gain: 1 - Math.sqrt(low / cost(env.wind)) };
}

/** Total mass implied by a climb, given a CdA. */
export function climbMass(ride, st, env, cda, alt = ride.altSmooth) {
  let a = 40, b = 200;
  const rise = alt[st.i1] - alt[st.i0];
  for (let k = 0; k < 40; k++) { const m = (a + b) / 2, q = veParts(ride, st.i0, st.i1, { ...env, mass: m }); if (q.A.at(-1) - cda * q.B.at(-1) > rise) a = m; else b = m; }
  return a;
}
export { G };
