import test from 'node:test';
import assert from 'node:assert/strict';
import { averageWeather, weatherUrl, spreadHeights } from '../js/weather.js';

const ride = { n: 7200, start: 1781424000, x: new Float64Array(7200), y: new Float64Array(7200), lat0: 50.23456, lon0: 19.65432, d: Float64Array.from({ length: 7200 }, (_, i) => i * 10) };

test('weather is averaged over the ride only, with wind as a vector', () => {
  const t = [-2, -1, 0, 1, 2, 3, 4].map((h) => ride.start + h * 3600);
  const w = averageWeather({ hourly: { time: t, temperature_2m: [0, 0, 10, 12, 14, 0, 0], surface_pressure: [1, 1, 1000, 1002, 1004, 1, 1], wind_speed_10m: [9, 9, 3, 3, 3, 9, 9], wind_direction_10m: [180, 180, 350, 0, 10, 180, 180] } }, ride.start, ride.start + ride.n);
  assert.equal(w.temp, 12); assert.equal(w.press, 1002); assert.ok(Math.min(w.windFrom, 360 - w.windFrom) < 1e-6); assert.ok(w.wind10 > 2.9 && w.wind10 < 3);
  assert.throws(() => averageWeather({ hourly: { time: [0], temperature_2m: [1], surface_pressure: [1], wind_speed_10m: [1], wind_direction_10m: [1] } }, ride.start, ride.start + 100));
});

test('position is rounded before it is sent, and old rides use the archive', () => {
  const old = weatherUrl(ride, ride.start + 30 * 86400), fresh = weatherUrl(ride, ride.start + 86400);
  assert.match(old, /^https:\/\/archive-api\.open-meteo\.com/); assert.match(fresh, /^https:\/\/api\.open-meteo\.com/); assert.match(old, /latitude=50\.23&longitude=19\.65&/);
});

test('terrain heights are spread along the route', () => {
  const at = [0, 1000, 2000, 7199], h = spreadHeights(ride, at, [100, 100, 100, 100]); assert.ok(h.every((v) => Math.abs(v - 100) < 1e-9));
  assert.throws(() => spreadHeights(ride, at, [1, 2])); assert.throws(() => spreadHeights(ride, at, [1, 2, null, 4]));
});
