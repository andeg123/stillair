// Simulated rides with a known CdA, used for the sample ride and for testing.
import { G, dragPerCdA, airDensity } from './physics.js';

export function rng(seed) { let s = seed >>> 0 || 1; const u = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; u.normal = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()); return u; }

// A course is a list of points every few metres: x, y, road height, plus what the rider does there.
class Course {
  constructor() { this.pts = []; this.x = 0; this.y = 0; this.e = 60; this.h = 0; }
  push(watts, tag, brake) { this.pts.push({ x: this.x, y: this.y, e: this.e, watts, tag, brake }); }
  /** Ride `len` metres turning by `turn` degrees in all, with a height profile (0..1 -> metres above the start). */
  go(len, turn, watts, tag, rise = () => 0, brake = 0) {
    const n = Math.max(1, Math.round(len / 5)), e0 = this.e;
    for (let i = 1; i <= n; i++) {
      this.h += turn / n; const a = (this.h * Math.PI) / 180;
      this.x += Math.sin(a) * (len / n); this.y += Math.cos(a) * (len / n); this.e = e0 + rise(i / n);
      this.push(watts, tag, brake);
    }
    return this;
  }
  laps(count, len, watts, tag, amp, brakeLap = -1) {
    // an oval that closes exactly in position and in height
    const straight = len * 0.28, bend = (len - 2 * straight) / 2, x0 = this.x, y0 = this.y, h0 = this.h, e0 = this.e;
    for (let l = 0; l < count; l++) {
      const from = this.pts.length;
      this.go(straight, 0, watts, tag).go(bend, 180, watts, tag).go(straight, 0, watts, tag).go(bend, 180, watts, tag);
      const m = this.pts.length - from;
      for (let k = 0; k < m; k++) { const q = ((k + 1) / m) * 2 * Math.PI, P = this.pts[from + k]; P.e = e0 + amp * (1 - Math.cos(q)) + amp * 0.35 * Math.sin(2 * q); if (l === brakeLap && k > m * 0.5 && k < m * 0.54) P.brake = 6; }
      this.x = x0; this.y = y0; this.h = h0; this.e = e0;
    }
    return this;
  }
  /** Turn round and ride the last points back on the other side of the road. */
  back(from, watts, tag) {
    const leg = this.pts.slice(from); const last = leg.at(-1);
    for (const p of leg.slice(-8)) p.brake = 3.5;
    for (let i = leg.length - 1; i >= 0; i--) { const p = leg[i]; this.pts.push({ x: p.x + 5, y: p.y - 3, e: p.e, watts, tag, brake: i > leg.length - 6 ? 4.5 : 0 }); }
    this.x = leg[0].x + 5; this.y = leg[0].y - 3; this.e = leg[0].e; this.h += 180; void last;
    return this;
  }
}

export function sampleCourse(watts = 235) {
  const c = new Course(); c.h = 60;
  const roll = (a, k = 1, end = 0) => (s) => a * Math.sin(s * Math.PI * 2 * k) + end * s;
  c.go(1200, 25, 150, 'town', roll(2)).go(120, 80, 60, 'town', undefined, 5).go(1500, -40, 170, 'town', roll(3)).go(120, -70, 40, 'town', undefined, 5).go(900, 20, 180, 'town');
  c.go(5200, -34, watts, 'road', roll(5, 1.5, 6));
  c.go(150, 60, 40, 'town', undefined, 5).go(2100, -45, 180, 'town', roll(4)).go(150, -50, 40, 'town', undefined, 5);
  c.laps(5, 2400, watts + 5, 'laps', 5);
  c.go(400, 0, 180, 'town').go(150, 55, 30, 'town', undefined, 5).go(1700, 20, 185, 'town', roll(3));
  c.go(3100, 50, 275, 'climb', (s) => 176 * s + 5 * Math.sin(s * 9));
  c.go(200, 30, 60, 'top', undefined, 6).go(3400, -60, 0, 'descent', (s) => -160 * s);
  c.go(140, 70, 40, 'town', undefined, 5).go(1300, 30, 180, 'town', roll(3));
  const from = c.pts.length; c.go(4300, 14, watts + 5, 'outback', roll(6, 1, 9)); c.back(from, watts + 5, 'outback');
  c.go(140, 80, 40, 'town', undefined, 5).go(6000, 40, watts - 40, 'draft', roll(4, 2)).go(140, 60, 40, 'town', undefined, 5);
  c.go(2300, -30, 170, 'town', roll(3)).go(120, 60, 30, 'town', undefined, 5).go(1400, 40, 150, 'town', roll(2));
  return c.pts;
}

/** A simple test session: laps only. */
export function lapCourse(laps, len, watts, amp = 4, brakeLap = -1) { const c = new Course(); c.go(1000, 40, 180, 'town').laps(laps, len, watts, 'laps', amp, brakeLap).go(600, -40, 140, 'town'); return c.pts; }

/** Ride a course. Returns FIT-style records once a second. */
export function simulate(pts, o = {}) {
  const c = { cda: 0.274, crr: 0.0042, mass: 82, eff: 0.97, wind: 1.1, windFrom: 270, temp: 14, press: 1006, gust: 0.35, noise: 1, start: 1781424000, lat: 50.2, lon: 19.6, seed: 3, draft: 0.62, ...o };
  const u = rng(c.seed), rho = airDensity(c.temp, c.press), rot = 1 + 1.4 / c.mass, out = [];
  const D = [0]; for (let i = 1; i < pts.length; i++) D[i] = D[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  const kLat = 180 / Math.PI / 6371008.8, kLon = kLat / Math.cos((c.lat * Math.PI) / 180), N = c.noise;
  let d = 0, v = 4, i = 1, gx = 0, gy = 0, baro = 0, gust = 0, dirG = 0, mood = 0, sensed = 0;
  for (let s = 0; s < 6 * 3600; s++) {
    let sumP = 0; const v0 = v;
    for (let k = 0; k < 10; k++) {
      while (i < pts.length - 1 && D[i] < d) i++;
      const a = pts[i - 1], b = pts[i], ds = D[i] - D[i - 1] || 1, slope = ((b.e - a.e) / ds) * (b.tag === a.tag ? 1 : 0), head = (Math.atan2(b.x - a.x, b.y - a.y) * 180) / Math.PI;
      let P = b.watts ? Math.max(0, b.watts * (1 + mood) * (1 + Math.max(-0.35, Math.min(0.5, slope * 6)) * (b.tag === 'climb' ? 0 : 1))) : 0;
      const area = c.cda * (b.tag === 'draft' ? c.draft : 1);
      let F = (P * c.eff) / Math.max(v, 1.5) - c.crr * c.mass * G - c.mass * G * slope - area * dragPerCdA(v, head, Math.max(0, c.wind + gust), c.windFrom + dirG, rho);
      if (b.brake && v > b.brake) { F = -c.mass * 2.2; P = 0; }
      if (b.tag === 'descent' && v > 15.5) { F = Math.min(F, -8); }
      sumP += P / 10; v = Math.max(1, v + (F / (c.mass * rot)) * 0.1); d += v * 0.1;
    }
    if (d >= D.at(-1)) break;
    const a = pts[i - 1], b = pts[i], f = Math.max(0, Math.min(1, (d - D[i - 1]) / (D[i] - D[i - 1] || 1)));
    mood = mood * 0.93 + u.normal() * 0.02; gust = gust * 0.96 + u.normal() * c.gust * 0.28; dirG = dirG * 0.98 + u.normal() * 3 * (c.gust ? 1 : 0);
    gx = gx * 0.96 + u.normal() * 0.45 * N; gy = gy * 0.96 + u.normal() * 0.45 * N; baro = baro * 0.999 + u.normal() * 0.03 * N; sensed += v;
    void v0;
    out.push({ t: c.start + s, lat: c.lat + (a.y + (b.y - a.y) * f + gy) * kLat, lon: c.lon + (a.x + (b.x - a.x) * f + gx) * kLon, alt: Math.round((a.e + (b.e - a.e) * f + baro) * 5) / 5, speed: v * (1 + u.normal() * 0.002 * N), dist: d, power: Math.max(0, Math.round(sumP * (1 + u.normal() * 0.02 * N))), cadence: sumP > 5 ? 88 : 0, temp: c.temp });
  }
  return out;
}
