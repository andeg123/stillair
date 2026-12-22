import test from 'node:test';
import assert from 'node:assert/strict';
import { Decoder, Stream } from '@garmin/fitsdk';
import { simulate, sampleCourse, lapCourse } from '../js/simulate.js';
import { writeFit, parseFit, crc16 } from '../js/fit.js';
import { buildRide } from '../js/ride.js';
import { airDensity, flatPower, flatSpeed } from '../js/physics.js';
import { scan } from '../js/scan.js';
import { fitCda, fitWind } from '../js/solve.js';

const env = (o = {}) => ({ mass: 82, crr: 0.0042, eff: 0.97, wind: 1.1, windFrom: 270, rho: airDensity(14, 1006), ...o });
const make = (recs) => buildRide(parseFit(writeFit(recs)));
const course = sampleCourse(), recs = simulate(course);

test('files we write are read the same by the official Garmin SDK', () => {
  const file = writeFit(recs), d = new Decoder(Stream.fromByteArray([...file]));
  assert.ok(d.checkIntegrity());
  const { messages, errors } = d.read(); assert.equal(errors.length, 0);
  const mine = parseFit(file).records, theirs = messages.recordMesgs;
  assert.equal(mine.length, theirs.length); assert.equal(mine.length, recs.length);
  for (let i = 0; i < mine.length; i += 97) {
    assert.equal(mine[i].t * 1000, theirs[i].timestamp.getTime());
    assert.equal(mine[i].power, theirs[i].power);
    assert.ok(Math.abs(mine[i].speed - theirs[i].enhancedSpeed) < 1e-6);
    assert.ok(Math.abs(mine[i].alt - theirs[i].enhancedAltitude) < 1e-6);
    assert.ok(Math.abs(mine[i].lat - (theirs[i].positionLat * 180) / 2 ** 31) < 1e-9);
  }
});

test('reads big-endian fields, developer fields and compressed timestamps', () => {
  const b = []; const p = (...x) => b.push(...x);
  p(0x60, 0, 1, 0, 20, 2, 253, 4, 0x86, 7, 2, 0x84, 1, 0, 3, 0); // big endian, 3 developer bytes
  p(0, 0x40, 0, 0, 0x1e, 0, 200, 9, 9, 9);
  p(0x41, 0, 1, 0, 20, 1, 7, 2, 0x84); // no timestamp field
  p(0x80 | (1 << 5) | 0x1f, 0, 210, 0x80 | (1 << 5) | 0x01, 0, 220); // rolls over
  const f = new Uint8Array([12, 0x10, 0, 0, b.length, 0, 0, 0, 46, 70, 73, 84, ...b, 0, 0]), c = crc16(f, 0, f.length - 2); f[f.length - 2] = c & 255; f[f.length - 1] = c >> 8;
  const { records, warnings } = parseFit(f);
  assert.deepEqual(warnings, []); assert.deepEqual(records.map((r) => r.power), [200, 210, 220]);
  assert.deepEqual(records.map((r) => r.t - records[0].t), [0, 1, 3]);
});

test('bad files fail with a clear message, cut files keep what they had', () => {
  assert.throws(() => parseFit(new TextEncoder().encode('hello there, not a fit file')), /not a FIT file/);
  assert.throws(() => parseFit(new Uint8Array(3)), /not a FIT file/);
  const cut = parseFit(writeFit(recs).slice(0, 40000)); assert.ok(cut.records.length > 500); assert.ok(cut.warnings.length);
  assert.throws(() => make(recs.map((r) => ({ ...r, power: null }))), /no power/);
  assert.throws(() => make(recs.map((r) => ({ ...r, lat: null, lon: null }))), /no GPS/);
});

test('physics helpers match known values', () => {
  assert.ok(Math.abs(airDensity(15, 1013.25, 0) - 1.225) < 0.001);
  const e = { mass: 80, crr: 0.004, rho: 1.2, eff: 1 }; const v = flatSpeed(0.3, 250, e); assert.ok(Math.abs(flatPower(0.3, v, e) - 250) < 0.01);
});

test('the scanner finds each kind of road and skips braking, coasting and drafting', () => {
  const r = scan(make(recs), env()); const kinds = r.list.map((s) => s.kind);
  for (const k of ['laps', 'back', 'road', 'climb']) assert.ok(kinds.includes(k), k);
  const laps = r.list.find((s) => s.kind === 'laps'); assert.equal(laps.count, 5); assert.ok(Math.abs(laps.lapLen - 2400) < 25);
  assert.ok(r.left.draft > 4 && r.left.draft < 6.5); assert.ok(r.left.coast > 2);
  assert.ok(Math.abs(r.list.find((s) => s.kind === 'climb').mass - 82) < 2);
});

test('true CdA is recovered inside the stated margin on most of 60 noisy rides', () => {
  const tally = {};
  for (let seed = 1; seed <= 60; seed++) {
    const cda = 0.2 + (seed % 13) * 0.012, wind = (seed % 5) * 0.7;
    // the wind typed in is also wrong by a little, as a forecast would be
    const typed = Math.max(0, wind + ((seed % 3) - 1) * 0.4);
    const r = scan(make(simulate(course, { cda, seed, wind, windFrom: seed * 37 })), env({ wind: typed, windFrom: seed * 37 + ((seed % 7) - 3) * 5 }));
    for (const s of r.list) if (s.result) { const t = (tally[s.kind] ??= { n: 0, inside: 0, err: 0, bias: 0, margin: 0 }), e = s.result.cda - cda; t.n++; t.err += Math.abs(e); t.bias += e; t.margin += s.result.margin; if (Math.abs(e) <= s.result.margin) t.inside++; }
  }
  for (const [k, t] of Object.entries(tally)) console.log(`${k.padEnd(5)} n=${t.n} inside=${((t.inside / t.n) * 100).toFixed(0)}% mean error=${(t.err / t.n).toFixed(4)} bias=${(t.bias / t.n).toFixed(4)} mean margin=${(t.margin / t.n).toFixed(4)}`);
  for (const k of ['laps', 'back']) { assert.ok(tally[k].n >= 58, k); assert.ok(tally[k].inside / tally[k].n >= 0.8); assert.ok(tally[k].err / tally[k].n < 0.006); }
});

test('laps with a braking point still work, and no laps are invented on a plain ride', () => {
  const r = scan(make(simulate(lapCourse(6, 2000, 240, 4, 3), { seed: 8 })), env()); const s = r.list.find((q) => q.kind === 'laps');
  assert.ok(s && s.legs.length >= 2); assert.ok(Math.abs(s.result.cda - 0.274) < 0.012, String(s.result.cda));
  const plain = scan(make(recs.slice(0, 900)), env()); assert.ok(!plain.list.some((q) => q.kind === 'laps' || q.kind === 'back'));
});

test('laps need no altimeter, and GPS speed alone still lands close', () => {
  const pts = lapCourse(6, 2400, 240), noAlt = make(simulate(pts, { seed: 4 }).map((r) => ({ ...r, alt: null })));
  const a = scan(noAlt, env()).list.find((s) => s.kind === 'laps'); assert.ok(Math.abs(a.result.cda - 0.274) < 0.012);
  const gps = make(simulate(pts, { seed: 4 }).map((r) => ({ ...r, speed: null }))); assert.equal(gps.speedFrom, 'gps');
  const b = scan(gps, env()).list.find((s) => s.kind === 'laps'); assert.ok(b && Math.abs(b.result.cda - 0.274) < 0.03, String(b?.result.cda));
});

test('smart recording and pauses are handled', () => {
  const pts = lapCourse(6, 2400, 240), all = simulate(pts, { seed: 6 });
  const thin = all.filter((_, i) => i % 3 === 0); const s = scan(make(thin), env()).list.find((q) => q.kind === 'laps');
  assert.ok(Math.abs(s.result.cda - 0.274) < 0.015, String(s.result.cda));
  const half = all.length >> 1, paused = all.map((r, i) => (i > half ? { ...r, t: r.t + 600 } : r)); const ride = make(paused); assert.ok(ride.gap.reduce((a, b) => a + b) > 590);
  const q = scan(ride, env()); assert.ok(q.list.some((z) => z.kind === 'laps'));
  for (const z of q.list) for (const [a, b] of z.legs) for (let i = a; i <= b; i++) assert.equal(ride.gap[i], 0);
});

test('wind can be estimated from laps, and trimming changes the data used', () => {
  const ride = make(simulate(lapCourse(6, 2400, 240, 5), { seed: 2, wind: 2, gust: 0.1 })); const s = scan(ride, env({ wind: 2 })).list.find((q) => q.kind === 'laps');
  assert.ok(Math.abs(fitWind(ride, s, env({ wind: 0 })).wind - 2) < 0.8);
  const t = fitCda(ride, s, env({ wind: 2 }), { from: s.lapStarts[1], to: s.lapStarts[4] }); assert.ok(Math.abs(t.cda - 0.274) < 0.015); assert.equal(t.legs[0].i0, s.lapStarts[1]);
});
