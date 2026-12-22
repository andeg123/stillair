// Turn FIT records into an even one-second ride with position in metres, heading and distance.
const R = 6371008.8, RAD = Math.PI / 180;

export function buildRide(fit, name = 'ride.fit') {
  const rec = fit.records.filter((r) => r.t).sort((a, b) => a.t - b.t).filter((r, i, a) => !i || r.t > a[i - 1].t);
  const has = (k) => rec.filter((r) => r[k] !== null).length / Math.max(1, rec.length);
  const cover = { power: has('power'), gps: has('lat'), alt: has('alt'), speed: has('speed') };
  if (rec.length < 120) throw new Error('This file has less than two minutes of data.');
  if (cover.power < 0.3) throw new Error('This file has no power data. A power meter is needed to work out CdA.');
  if (cover.gps < 0.3) throw new Error('This file has no GPS track, so the road cannot be scanned. Indoor rides will not work.');

  const first = rec.find((r) => r.lat !== null), lat0 = first.lat, lon0 = first.lon, cos = Math.cos(lat0 * RAD);
  const t0 = rec[0].t, n = rec.at(-1).t - t0 + 1;
  if (n > 48 * 3600) throw new Error('This file covers more than two days. Split it and try again.');
  const col = () => new Float64Array(n);
  const ride = { name, start: t0, n, lat0, lon0, t: col(), x: col(), y: col(), alt: col(), v: col(), p: col(), d: col(), h: col(), gap: new Uint8Array(n), cover, warnings: [...fit.warnings] };
  // fill one channel by linear interpolation between its own valid samples
  const fill = (key, get) => {
    let prev = null;
    const good = rec.filter((r) => get(r) !== null);
    if (!good.length) return false;
    for (const r of good) {
      const i = r.t - t0, val = get(r);
      if (prev === null) for (let k = 0; k <= i; k++) ride[key][k] = val;
      else for (let k = prev.i + 1; k <= i; k++) ride[key][k] = prev.val + ((val - prev.val) * (k - prev.i)) / (i - prev.i);
      prev = { i, val };
    }
    for (let k = prev.i + 1; k < n; k++) ride[key][k] = prev.val;
    return true;
  };
  for (let i = 0; i < n; i++) ride.t[i] = i;
  fill('x', (r) => (r.lat === null ? null : (r.lon - lon0) * RAD * R * cos));
  fill('y', (r) => (r.lat === null ? null : (r.lat - lat0) * RAD * R));
  fill('alt', (r) => r.alt);
  fill('p', (r) => r.power);
  // mark holes in the recording: more than 4 s without a record, or 4 s without power
  const mark = (ok) => { let last = -1; for (const r of rec) { if (!ok(r)) continue; const i = r.t - t0; if (last >= 0 && i - last > 4) ride.gap.fill(1, last + 1, i); last = i; } if (last >= 0) ride.gap.fill(1, last + 1); };
  mark(() => true); mark((r) => r.power !== null); mark((r) => r.lat !== null);

  const smooth = (a, w) => { const o = col(); let s = 0, c = 0; for (let i = -w; i < n; i++) { if (i + w < n) { s += a[i + w]; c++; } if (i - w - 1 >= 0) { s -= a[i - w - 1]; c--; } if (i >= 0) o[i] = s / c; } return o; };
  ride.speedFrom = 'file';
  if (cover.speed > 0.3) fill('v', (r) => r.speed);
  else {
    ride.speedFrom = 'gps';
    const X = smooth(ride.x, 2), Y = smooth(ride.y, 2);
    for (let i = 1; i < n - 1; i++) ride.v[i] = Math.hypot(X[i + 1] - X[i - 1], Y[i + 1] - Y[i - 1]) / 2;
    ride.warnings.push('No speed channel was found, so speed was worked out from GPS. Expect wider margins.');
  }
  for (let i = 1; i < n; i++) ride.d[i] = ride.d[i - 1] + (ride.v[i] + ride.v[i - 1]) / 2; // distance consistent with speed
  const X = smooth(ride.x, 2), Y = smooth(ride.y, 2);
  let h = 0;
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), dx = X[b] - X[a], dy = Y[b] - Y[a]; if (Math.hypot(dx, dy) > 3) h = (Math.atan2(dx, dy) / RAD + 360) % 360; ride.h[i] = h; }
  ride.altSmooth = smooth(ride.alt, 7);
  ride.hasAlt = cover.alt > 0.3;
  if (!ride.hasAlt) ride.warnings.push('No altitude was recorded. Laps and out-and-backs still work. One-way roads need online terrain data.');
  ride.wheel = fit.devices.some((d) => d.type === 121 || d.type === 123) && ride.speedFrom === 'file';
  const temps = rec.map((r) => r.temp).filter((v) => v !== null).sort((a, b) => a - b);
  ride.temp = temps.length ? temps[temps.length >> 1] : null;
  ride.km = ride.d[n - 1] / 1000;
  return ride;
}

export const toLatLon = (ride, i) => [ride.lat0 + ride.y[i] / R / RAD, ride.lon0 + ride.x[i] / R / RAD / Math.cos(ride.lat0 * RAD)];
export const headingGap = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
