// Find stretches of a ride that suit the Chung method.
import { G, dragPerCdA } from './physics.js';
import { headingGap } from './ride.js';
import { solve, climbMass } from './solve.js';

const KIND = { laps: 'Repeated laps', back: 'Out and back', road: 'One-way road', climb: 'Climb' };

function flags(ride, env) {
  const n = ride.n, W = env.mass * G, stop = new Uint8Array(n), coast = new Uint8Array(n), draft = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (ride.gap[i] || ride.v[i] < 2.2) stop[i] = 1;
  // braking: speed falls faster than air, tyres and slope can explain
  for (let i = 3; i < n - 3; i++) {
    const acc = (ride.v[i + 1] - ride.v[i - 1]) / 2, ds = ride.d[Math.min(n - 1, i + 8)] - ride.d[Math.max(0, i - 8)];
    const slope = ds > 20 ? (ride.altSmooth[Math.min(n - 1, i + 8)] - ride.altSmooth[Math.max(0, i - 8)]) / ds : 0;
    const lost = -env.mass * acc - W * (Math.max(-0.12, Math.min(0.12, slope)) + env.crr) - 0.45 * dragPerCdA(ride.v[i], ride.h[i], env.wind, env.windFrom, env.rho);
    if (acc < -0.35 && lost > 28) for (let k = -3; k <= 3; k++) stop[i + k] = Math.max(stop[i + k], 2);
  }
  let run = 0; for (let i = 0; i <= n; i++) { if (i < n && ride.p[i] < 25) run++; else { if (run >= 10) coast.fill(1, i - run, i); run = 0; } }
  // drafting: far less drag than usual for minutes at a time
  if (ride.hasAlt) {
    const half = 45, est = new Float64Array(n).fill(NaN), pool = []; const E = new Float64Array(n), Q = new Float64Array(n);
    for (let i = 1; i < n; i++) { const ds = ride.d[i] - ride.d[i - 1]; E[i] = E[i - 1] + env.eff * ride.p[i] - 0.5 * env.mass * (ride.v[i] ** 2 - ride.v[i - 1] ** 2) - env.crr * W * ds - W * (ride.altSmooth[i] - ride.altSmooth[i - 1]); Q[i] = Q[i - 1] + dragPerCdA(ride.v[i], ride.h[i], env.wind, env.windFrom, env.rho) * ds; }
    for (let i = half; i < n - half; i++) { let bad = 0; for (let k = i - half; k <= i + half; k += 3) if (stop[k] || ride.v[k] < 7) { bad = 1; break; } if (!bad) { est[i] = (E[i + half] - E[i - half]) / (Q[i + half] - Q[i - half]); pool.push(est[i]); } }
    if (pool.length > 300) { pool.sort((a, b) => a - b); const mid = pool[Math.floor(pool.length * 0.6)]; let r = 0; for (let i = 0; i <= n; i++) { if (i < n && est[i] < mid * 0.76) r++; else { if (r >= 90) draft.fill(1, Math.max(0, i - r - half + 10), Math.min(n, i + half - 10)); r = 0; } } }
  }
  return { stop, coast, draft };
}

function grid(ride) {
  const m = new Map(), key = (a, b) => a * 100003 + b;
  for (let i = 0; i < ride.n; i++) { if (ride.gap[i]) continue; const k = key(Math.floor(ride.x[i] / 25), Math.floor(ride.y[i] / 25)); (m.get(k) ?? m.set(k, []).get(k)).push(i); }
  return (i, f) => { const a = Math.floor(ride.x[i] / 25), b = Math.floor(ride.y[i] / 25); for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) for (const j of m.get(key(a + p, b + q)) ?? []) f(j); };
}

// nearest point to sample i on the track around sample j, as [j, fraction]
function project(ride, i, j) {
  let best = [j, 0], bd = Infinity;
  for (let k = Math.max(0, j - 2); k < Math.min(ride.n - 1, j + 2); k++) {
    const dx = ride.x[k + 1] - ride.x[k], dy = ride.y[k + 1] - ride.y[k], L = dx * dx + dy * dy || 1;
    const f = Math.max(0, Math.min(1, ((ride.x[i] - ride.x[k]) * dx + (ride.y[i] - ride.y[k]) * dy) / L)), e = Math.hypot(ride.x[i] - ride.x[k] - f * dx, ride.y[i] - ride.y[k] - f * dy);
    if (e < bd) { bd = e; best = f > 0.999 ? [k + 1, 0] : [k, f]; }
  }
  return [...best, bd];
}

const pieces = (a, b, ok, min) => { const out = []; let s = -1; for (let i = a; i <= b + 1; i++) { if (i <= b && ok(i)) { if (s < 0) s = i; } else if (s >= 0) { if (i - 1 - s >= min) out.push([s, i - 1]); s = -1; } } return out; };

function findLaps(ride, near, stop, taken) {
  const n = ride.n, next = new Int32Array(n).fill(-1), found = [];
  for (let i = 0; i < n; i++) {
    if (stop[i] === 1 || ride.v[i] < 4) continue;
    let bj = -1, bd = 18, first = Infinity;
    near(i, (j) => { if (j < i + 45 || stop[j] === 1 || ride.d[j] - ride.d[i] < 400 || headingGap(ride.h[i], ride.h[j]) > 40 || j > first + 25) return; const e = Math.hypot(ride.x[i] - ride.x[j], ride.y[i] - ride.y[j]); if (e < 18 && j < first - 25) { first = j; bd = e; bj = j; } else if (e < bd) { bd = e; bj = j; } });
    next[i] = bj;
  }
  let i = 0;
  while (i < n) {
    if (next[i] < 0) { i++; continue; }
    const L = () => ride.d[next[i]] - ride.d[i], L0 = L(), s = i; let miss = 0, end = i;
    while (i < n && miss < 12) { if (next[i] >= 0 && Math.abs(L() - L0) < Math.max(40, L0 * 0.03)) { end = i; miss = 0; } else miss++; i++; }
    const span = ride.d[end] - ride.d[s];
    if (span > L0 * 0.93 && L0 < 25000) {
      // split where braking or a stop breaks the energy balance, keep the parts that still overlap
      const a = s, b = next[end], legs = pieces(a, b, (k) => !stop[k] && !taken[k], 40);
      const pairs = []; for (let k = a; k <= end; k++) if (next[k] >= 0) { const [j, f, e] = project(ride, k, next[k]); if (e < 18) pairs.push([k, j, f]); }
      const starts = [a]; let k = a; while (next[k] >= 0 && next[k] <= b) { k = next[k]; starts.push(k); }
      if (starts.length === 2 || ride.d[b] - ride.d[starts.at(-1)] > L0 * 0.93) starts.push(b);
      const used = legs.reduce((q, l) => q + ride.d[l[1]] - ride.d[l[0]], 0);
      if (legs.length && used > L0 * 1.2) found.push({ kind: 'laps', i0: a, i1: b, legs, pairs, lapStarts: starts, lapLen: L0, count: Math.round((ride.d[b] - ride.d[a]) / L0) });
    }
    i = Math.max(i, end + 1);
  }
  // overlapping finds: keep the longest
  found.sort((p, q) => ride.d[q.i1] - ride.d[q.i0] - ride.d[p.i1] + ride.d[p.i0]);
  const keep = []; for (const f of found) if (!keep.some((g) => f.i0 < g.i1 && g.i0 < f.i1)) keep.push(f);
  return keep;
}

function findBacks(ride, near, stop, taken) {
  const n = ride.n, opp = new Int32Array(n).fill(-1), out = [];
  for (let i = 0; i < n; i++) {
    if (taken[i] || stop[i] === 1) continue;
    let bj = -1, bd = 25;
    near(i, (j) => { if (j <= i + 5 || taken[j] || stop[j] === 1 || headingGap(ride.h[i], ride.h[j]) < 145) return; const e = Math.hypot(ride.x[i] - ride.x[j], ride.y[i] - ride.y[j]); if (e < bd) { bd = e; bj = j; } });
    opp[i] = bj;
  }
  let i = 0;
  while (i < n) {
    if (opp[i] < 0) { i++; continue; }
    const s = i; let end = i, miss = 0, S = ride.d[i] + ride.d[opp[i]];
    while (i < n && miss < 15) { const S1 = opp[i] >= 0 ? ride.d[i] + ride.d[opp[i]] : NaN; if (Math.abs(S1 - S) < 60) { S = S * 0.9 + S1 * 0.1; end = i; miss = 0; } else miss++; i++; }
    if (ride.d[end] - ride.d[s] < 1000) continue;
    const a = s, m = end, c = opp[end], b = opp[s];
    if (c - m > 1800) continue; // too long between legs, the wind may have changed
    const legs = [...pieces(a, m, (k) => !stop[k], 60), ...pieces(c, b, (k) => !stop[k], 60)];
    const out1 = legs.filter((l) => l[1] <= m), back = legs.filter((l) => l[0] >= c), len = (q) => q.reduce((t, l) => t + ride.d[l[1]] - ride.d[l[0]], 0);
    if (len(out1) < 900 || len(back) < 900) continue;
    const pairs = [], inLeg = (k) => legs.some((l) => k >= l[0] && k <= l[1]);
    for (let k = a; k <= m; k++) if (opp[k] >= 0 && inLeg(k)) { const [j, f, e] = project(ride, k, opp[k]); if (e < 25 && inLeg(j) && (!f || inLeg(j + 1))) pairs.push([k, j, f]); }
    // equal slices, each ridden both ways
    const chunks = [], parts = Math.max(2, Math.min(5, Math.round((ride.d[m] - ride.d[a]) / 900)));
    for (let q = 0; q < parts; q++) { const p = Math.round((pairs.length - 1) * (q / parts)), r = Math.round((pairs.length - 1) * ((q + 1) / parts)); if (pairs[r] && pairs[p]) chunks.push([pairs[p][0], pairs[r][0], pairs[r][1], pairs[p][1]]); }
    if (pairs.length > 60) out.push({ kind: 'back', i0: a, i1: b, legs, pairs, chunks, turn: Math.round((m + c) / 2), oneWay: ride.d[m] - ride.d[a] });
  }
  out.sort((p, q) => q.oneWay - p.oneWay);
  const keep = []; for (const f of out) if (!keep.some((g) => f.i0 < g.i1 && g.i0 < f.i1)) keep.push(f);
  return keep;
}

function findRoads(ride, stop, coast, draft, taken) {
  const out = [], alt = ride.altSmooth, km = (a, b) => ride.d[b] - ride.d[a], n = ride.n;
  const slope = (i) => { const a = Math.max(0, i - 20), b = Math.min(n - 1, i + 20), ds = km(a, b); return ds > 40 ? (alt[b] - alt[a]) / ds : 0; };
  const S = Float64Array.from({ length: n }, (_, i) => slope(i));
  if (ride.hasAlt) for (const [a, b] of pieces(0, n - 1, (i) => !stop[i] && !coast[i] && !taken[i] && S[i] > 0.03, 90)) {
    if (km(a, b) >= 900 && alt[b] - alt[a] > 35) { out.push({ kind: 'climb', i0: a, i1: b, legs: [[a, b]], grade: (alt[b] - alt[a]) / km(a, b) }); taken.fill(1, a, b + 1); }
  }
  for (let [a, b] of pieces(0, n - 1, (i) => !stop[i] && !coast[i] && !draft[i] && !taken[i] && Math.abs(S[i]) < 0.035 && ride.v[i] > 6, 100)) {
    // drop the run-up while speed is still building
    let mid = 0; for (let i = a; i <= b; i++) mid += ride.v[i] / (b - a + 1); while (a < b && ride.v[a] < mid * 0.85) a++; while (b > a && ride.v[b] < mid * 0.85) b--;
    if (b > a && km(a, b) >= 1800) out.push({ kind: 'road', i0: a, i1: b, legs: [[a, b]] });
  }
  return out;
}

export function describe(ride, st, env) {
  const km = (a, b) => (ride.d[b] - ride.d[a]) / 1000, dist = st.legs.reduce((s, l) => s + km(l[0], l[1]), 0);
  let sum = 0, n = 0; const all = []; for (const [a, b] of st.legs) for (let i = a; i <= b; i++) { sum += ride.v[i]; n++; all.push(ride.v[i]); }
  all.sort((a, b) => a - b); const lo = all[Math.floor(n * 0.05)], hi = all[Math.floor(n * 0.95)];
  return { name: KIND[st.kind], km: dist, fromKm: ride.d[st.i0] / 1000, speed: sum / n, lo, hi, minutes: n / 60, density: env.rho };
}

export function grade(st, r) {
  if (st.kind === 'climb' || !r || r.cda < 0.12 || r.cda > 0.7) return { bars: st.kind === 'climb' ? 0 : 1, label: st.kind === 'climb' ? 'Check only' : 'Low' };
  const m = r.margin; let bars = m < 0.007 ? 4 : m < 0.012 ? 3 : m < 0.025 ? 2 : 1;
  if (st.kind === 'road' || r.mode === 'height') bars = Math.min(bars, 2);
  if (r.parts.length < 3) bars = Math.min(bars, 3);
  return { bars, label: ['', 'Low', 'Fair', 'Good', 'High'][bars] };
}

export function scan(ride, env, alt = ride.hasAlt ? ride.altSmooth : null) {
  const { stop, coast, draft } = flags(ride, env), taken = new Uint8Array(ride.n), near = grid(ride);
  const laps = findLaps(ride, near, stop, taken); laps.forEach((s) => taken.fill(1, s.i0, s.i1 + 1));
  const backs = findBacks(ride, near, stop, taken); backs.forEach((s) => s.legs.forEach((l) => taken.fill(1, l[0], l[1] + 1)));
  const list = [...laps, ...backs, ...findRoads(ride, stop, coast, draft, taken)];
  list.forEach((s, i) => { s.id = `${s.kind}-${i}`; s.info = describe(ride, s, env); s.result = s.kind === 'climb' ? null : solve(ride, s, env, { alt }); s.grade = grade(s, s.result); });
  const usable = list.filter((s) => s.result).sort((a, b) => b.grade.bars - a.grade.bars || a.result.margin - b.result.margin), best = usable[0];
  for (const s of list) if (s.kind === 'climb') s.mass = climbMass(ride, s, env, best?.result.cda ?? 0.32, alt ?? ride.altSmooth);
  // account for every kilometre that was not used
  const used = new Uint8Array(ride.n); list.forEach((s) => s.legs.forEach((l) => used.fill(1, l[0], l[1] + 1)));
  const left = { brake: 0, coast: 0, draft: 0, short: 0, used: 0 };
  for (let i = 1; i < ride.n; i++) { const ds = (ride.d[i] - ride.d[i - 1]) / 1000; left[used[i] ? 'used' : stop[i] ? 'brake' : coast[i] ? 'coast' : draft[i] ? 'draft' : 'short'] += ds; }
  return { list: [...usable, ...list.filter((s) => !s.result)], left, best };
}
