// Open-Meteo lookups. Weather gets the date and a position rounded to about 1 km; terrain gets route points.
import { toLatLon } from './ride.js';
const DAY = 86400;
const day = (t) => new Date(t * 1000).toISOString().slice(0, 10);

async function get(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`lookup failed (${r.status})`);
  return r.json();
}

export function weatherUrl(ride, now = Date.now() / 1000) {
  const [lat, lon] = toLatLon(ride, ride.n >> 1), end = ride.start + ride.n;
  const host = now - end < 7 * DAY ? 'https://api.open-meteo.com/v1/forecast' : 'https://archive-api.open-meteo.com/v1/archive';
  return `${host}?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&start_date=${day(ride.start)}&end_date=${day(end)}&hourly=temperature_2m,surface_pressure,wind_speed_10m,wind_direction_10m&wind_speed_unit=ms&timeformat=unixtime&timezone=GMT`;
}

/** Average the hours of the ride. Wind is averaged as a vector. */
export function averageWeather(json, start, end) {
  const h = json.hourly, use = h.time.map((t, i) => i).filter((i) => h.time[i] > start - 2700 && h.time[i] < end + 2700 && h.wind_speed_10m[i] !== null && h.temperature_2m[i] !== null && h.surface_pressure[i] !== null);
  if (!use.length) throw new Error('no weather for that time');
  const mean = (f) => use.reduce((s, i) => s + f(i), 0) / use.length, a = (i) => (h.wind_direction_10m[i] * Math.PI) / 180;
  const x = mean((i) => h.wind_speed_10m[i] * Math.sin(a(i))), y = mean((i) => h.wind_speed_10m[i] * Math.cos(a(i)));
  return { wind10: Math.hypot(x, y), windFrom: ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360, temp: mean((i) => h.temperature_2m[i]), press: mean((i) => h.surface_pressure[i]) };
}

export const lookupWeather = async (ride) => averageWeather(await get(weatherUrl(ride)), ride.start, ride.start + ride.n);

/** Road height from the terrain model, at most 1,000 points along the route. */
export async function lookupTerrain(ride) {
  const total = ride.d[ride.n - 1], step = Math.max(60, total / 999), at = [];
  for (let i = 0, next = 0; i < ride.n; i++) if (ride.d[i] >= next) { at.push(i); next = ride.d[i] + step; }
  if (at.at(-1) !== ride.n - 1) at.push(ride.n - 1);
  const batches = []; for (let k = 0; k < at.length; k += 100) batches.push(at.slice(k, k + 100));
  const parts = [];
  for (const b of batches) { const c = b.map((i) => toLatLon(ride, i)); parts.push((await get(`https://api.open-meteo.com/v1/elevation?latitude=${c.map((p) => p[0].toFixed(5))}&longitude=${c.map((p) => p[1].toFixed(5))}`)).elevation); }
  return spreadHeights(ride, at, parts.flat());
}

export function spreadHeights(ride, at, e) {
  if (e.length !== at.length || e.some((v) => !Number.isFinite(v))) throw new Error('terrain data was incomplete');
  const s = e.map((v, i) => { let a = 0, w = 0; for (let k = -2; k <= 2; k++) if (e[i + k] !== undefined) { const q = 3 - Math.abs(k); a += e[i + k] * q; w += q; } return a / w; });
  const out = new Float64Array(ride.n); let k = 0;
  for (let i = 0; i < ride.n; i++) { while (k < at.length - 2 && at[k + 1] < i) k++; const a = at[k], b = at[k + 1] ?? a, span = ride.d[b] - ride.d[a]; out[i] = s[k] + (s[k + 1] - s[k]) * (span > 0 ? Math.min(1, Math.max(0, (ride.d[i] - ride.d[a]) / span)) : 0); }
  return out;
}
