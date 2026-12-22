import { parseFit, writeFit } from './fit.js';
import { buildRide } from './ride.js';
import { scan } from './scan.js';
import { solve, curves, fitCda, fitWind, windSafe } from './solve.js';
import { airDensity, stationPressure, flatPower, flatSpeed, SHELTER, G } from './physics.js';
import { simulate, sampleCourse } from './simulate.js';
import { lookupWeather, lookupTerrain } from './weather.js';
import { startTunnel } from './tunnel.js';
import { routeScene, airScene } from './scenes.js';
import { plot, panels, markTips, ticks, esc } from './chart.js';

const $ = (id) => document.getElementById(id), all = (q, el = document) => [...el.querySelectorAll(q)];
const K = '#2FE6D2', GREY = '#8FA3A3';
const S = { unit: 'metric', riderKg: null, bikeKg: null, tyre: '0.0038', surface: '1.1', crr: 0.0042, loss: 3, rides: [], cur: 0, sel: null, tune: null, mode: 'line', saved: [], cSpeed: 40 / 3.6, cWatt: 250, cDist: 40000, cut: 0.015, nextId: 1 };
const cur = () => S.rides[S.cur];
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- units ---------- */
const LB = 0.45359237, MI = 1609.344, imp = () => S.unit === 'imperial';
const U = {
  mass: { t: () => (imp() ? 'lb' : 'kg'), out: (v) => (imp() ? v / LB : v), in: (v) => (imp() ? v * LB : v), dp: 1 },
  wind: { t: () => (imp() ? 'mph' : 'm/s'), out: (v) => (imp() ? v / 0.44704 : v), in: (v) => (imp() ? v * 0.44704 : v), dp: 1 },
  temp: { t: () => (imp() ? '°F' : '°C'), out: (v) => (imp() ? v * 1.8 + 32 : v), in: (v) => (imp() ? (v - 32) / 1.8 : v), dp: 1 },
  speed: { t: () => (imp() ? 'mph' : 'km/h'), out: (v) => (v * 3600) / (imp() ? MI : 1000), in: (v) => (v * (imp() ? MI : 1000)) / 3600, dp: 1 },
  dist: { t: () => (imp() ? 'mi' : 'km'), out: (v) => v / (imp() ? MI : 1000), in: (v) => v * (imp() ? MI : 1000), dp: 1 },
  high: { t: () => (imp() ? 'ft' : 'm'), out: (v) => (imp() ? v / 0.3048 : v), dp: 1 },
  hpa: { t: () => 'hPa', out: (v) => v, in: (v) => v, dp: 0 }, pct: { t: () => '%', out: (v) => v, in: (v) => v, dp: 1 }, watt: { t: () => 'W', out: (v) => v, in: (v) => v, dp: 0 },
};
const raw = (k, v, dp = U[k].dp) => String(+U[k].out(v).toFixed(dp));
const say = (k, v, dp = U[k].dp) => `${U[k].out(v).toFixed(dp)} ${U[k].t()}`;
const clock = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, q = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${q}` : `${m}:${q}`; };
const words = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'], word = (n) => words[n] ?? String(n);
const DIRS = ['North', 'North north east', 'North east', 'East north east', 'East', 'East south east', 'South east', 'South south east', 'South', 'South south west', 'South west', 'West south west', 'West', 'West north west', 'North west', 'North north west'];
const dirName = (d) => DIRS[Math.round((((d % 360) + 360) % 360) / 22.5) % 16];

/* ---------- environment for one ride ---------- */
const mass = () => (S.riderKg || 0) + (S.bikeKg || 0);
const envOf = (r) => ({ mass: mass() || 82, crr: S.crr, eff: 1 - S.loss / 100, rho: airDensity(r.temp, r.press), wind: r.wind10 * SHELTER[r.shelter], windFrom: r.windFrom });
const altOf = (r) => (r.elev === 'online' && r.terrain ? r.terrain : r.ride.hasAlt ? r.ride.altSmooth : null);

/* ---------- loading ---------- */
let toastT; const toast = (m) => { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 5200); };
const nap = () => new Promise((r) => setTimeout(r, 20));

function addRide(ride, setup, extra = {}) {
  const mid = ride.hasAlt ? ride.altSmooth[ride.n >> 1] : 100, temp = ride.temp ?? 15;
  const r = { id: S.nextId++, ride, setup, temp, press: Math.round(stationPressure(1013, mid, temp)), wind10: 0, windFrom: 270, shelter: 'mixed', elev: 'device', terrain: null, wx: 'none', scan: null, sample: false, ...extra };
  S.rides.push(r); return r;
}

async function openFiles(files) {
  const list = [...files]; if (!list.length) return;
  if (S.rides.some((r) => r.sample)) { S.rides = []; S.saved = []; S.riderKg = S.bikeKg = null; }
  const bad = []; let first = null, n = 0;
  for (const f of list) {
    toast(`Reading ${f.name}`); await nap();
    if (/\.(gpx|tcx|gz|zip)$/i.test(f.name)) { bad.push(`${f.name}: only .fit files work. Unzip it first, or export the original FIT file.`); continue; }
    try { const ride = buildRide(parseFit(await f.arrayBuffer()), f.name); const r = addRide(ride, 'My usual setup'); first ??= r; n++; findWeather(r); }
    catch (e) { bad.push(`${f.name}: ${e.message}`); }
  }
  if (first) { S.cur = S.rides.indexOf(first); S.sel = null; show('rider'); toast(bad.length ? `${n} loaded. ${bad.join(' ')}` : n === 1 ? 'Ride loaded.' : `${n} rides loaded.`); renderRider(); }
  else toast(bad.join(' '));
}

function findWeather(r) {
  r.wx = 'busy';
  return lookupWeather(r.ride).then((w) => { if (!r.touched) { Object.assign(r, { wind10: +w.wind10.toFixed(1), windFrom: Math.round(w.windFrom), temp: +w.temp.toFixed(1), press: Math.round(w.press) }); r.scan = null; } r.wx = 'done'; }, () => { r.wx = 'failed'; }).then(() => { if (cur() === r && view === 'rider') renderRider(); });
}

function sampleRide(cda, setup, seed, wind = 1.1) {
  const windFrom = 270, file = writeFit(simulate(sampleCourse(), { cda, seed, wind, windFrom }));
  const day = { 3: 'sample-ride.fit', 11: 'sample-hoods.fit', 12: 'sample-drops.fit' }[seed] ?? 'sample-helmet.fit';
  return addRide(buildRide(parseFit(file), day), setup, { sample: true, wx: 'sample', wind10: +(wind / 0.5).toFixed(1), windFrom, temp: 14, press: 1006 });
}
async function openSample() {
  toast('Building the sample ride'); await nap();
  S.rides = []; S.saved = []; S.riderKg = 73; S.bikeKg = 9; S.crr = 0.0042; S.tyre = '0.0038'; S.surface = '1.1'; S.loss = 3; S.cur = 0; S.sel = null;
  sampleRide(0.274, 'Aero bars', 3); runScan(cur()); show('stretches'); toast('This is a simulated ride. Its true CdA is 0.274, so you can see how close the method gets.');
}

function runScan(r) { r.scan = scan(r.ride, envOf(r), altOf(r)); const f = r.scan.list[0]; if (r === cur()) { S.sel = f?.id ?? null; S.tune = null; } return r.scan; }
const ready = (r = cur()) => { if (r && !r.scan) runScan(r); return r?.scan; };

/* ---------- views ---------- */
let view = null, airSet, map, tunnel2;
const VIEWS = ['home', 'rider', 'stretches', 'analysis', 'compare'];
function show(name) { if (location.hash.slice(1) === name) route(); else location.hash = name; }
function route() {
  const want = location.hash.slice(1), name = VIEWS.includes(want) ? want : 'home';
  const open = name !== 'home' && !S.rides.length ? 'empty' : name; const changed = open !== view; view = open;
  document.body.dataset.view = open;
  all('.view').forEach((v) => { const on = v.id === `v-${open}`; v.classList.toggle('on', on); v.classList.toggle('enter', on && changed && open !== 'home'); });
  all('#bar nav a').forEach((a) => (a.hash === `#${name}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  document.querySelector('#bar [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  if (changed) { scrollTo({ top: 0, behavior: 'instant' }); if (!still()) { const w = $('wipe'); w.classList.remove('go'); void w.offsetWidth; w.classList.add('go'); } }
  ({ home: renderHome, rider: renderRider, stretches: renderStretches, analysis: renderAnalysis, compare: renderCompare })[open]?.();
}

/* ---------- landing ---------- */
let homeDone = false;
function renderHome() {
  if (!homeDone) {
    homeDone = true;
    startTunnel($('tunnel'), { shift: (w) => (w > 760 ? [0.13, 0.08] : [0.0, 0.46]), yaw: -0.52 });
    const kinds = [
      ['Repeated laps', 'Most reliable', 'Every lap must return to the same height, so the road checks the answer for you. Wind largely averages out around the loop.', 'M36 40C36 14 66 12 88 16C118 20 132 28 128 46C124 66 92 70 66 66C46 63 36 56 36 40ZM28 40C27 6 64 3 90 8C126 13 141 26 137 48C132 74 94 78 64 74C40 71 28 60 28 40Z'],
      ['Out and back', 'Very reliable', 'The same road in both directions. A headwind one way becomes a tailwind on the return, so most of a steady wind cancels.', 'M14 52C50 52 64 26 100 26H136C150 26 150 38 136 38H104C70 38 54 64 14 64'],
      ['Steady one-way road', 'Use with care', 'Common in normal rides. The answer leans on the altimeter and the wind reading, so it comes with a wider margin.', 'M12 54C54 54 60 34 98 34C120 34 130 30 148 28'],
      ['Steady climb', 'Checks weight and tyres', 'Too slow for drag to matter much, which makes climbs good for confirming your total weight.', 'M12 68L52 58L84 40L116 28L148 10'],
    ];
    $('kindList').innerHTML = kinds.map(([n, t, w, d], i) => `<div class="kind rise"><svg viewBox="0 0 160 80" aria-hidden="true"><path d="${d}" fill="none" stroke="${K}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path class="runner" pathLength="400" d="${d}" style="animation-delay:${-i * 1.1}s"/></svg><h3>${n}</h3><p>${w}</p><p class="t">${t}</p></div>`).join('');
    const io = new IntersectionObserver((e) => e.forEach((x) => { if (x.isIntersecting) { x.target.classList.remove('wait'); io.unobserve(x.target); } }), { threshold: 0.12 });
    if (!still()) all('.rise').forEach((x) => { if (x.getBoundingClientRect().top > innerHeight) { x.classList.add('wait'); io.observe(x); } });
    $('guess').addEventListener('input', drawGuess);
  }
  drawGuess();
}
function drawGuess() {
  const g = +$('guess').value, truth = 0.274, road = [], ve = []; railOf($('guess'));
  for (let i = 0; i <= 320; i++) { const s = i * 30, p = (s / 2400) * 2 * Math.PI, e = 7 * (1 - Math.cos(p)) + 2.4 * Math.sin(2 * p); road.push([s, e]); ve.push([s, e + (truth - g) * 0.0903 * s + 0.5 * Math.sin(i * 1.7) * Math.sin(i * 0.31)]); }
  const lap = (truth - g) * 0.0903 * 2400, a = Math.abs(lap).toFixed(1);
  $('gOut').textContent = g.toFixed(3);
  $('gSay').textContent = Math.abs(lap) < 0.35 ? 'Level. All four laps finish where they started, so this is the rider’s CdA.' : lap > 0 ? `Too low. The road appears to climb ${a} m every lap, which a loop cannot do.` : `Too high. The road appears to drop ${a} m every lap, which a loop cannot do.`;
  const svg = $('gPlot'), w = svg.parentNode.clientWidth; if (!w) return;
  panels(svg, w, null, { x: [0, 9600], xTicks: [0, 1, 2, 3].map((l) => [l * 2400 + 1200, `Lap ${l + 1}`]), label: 'Virtual elevation over four laps compared with the real road', panels: [{ h: Math.min(430, Math.max(260, w * 0.52)), title: 'Height in metres', lo: -60, hi: 80, n: 5, lines: [{ pts: road, stroke: GREY, width: 2 }, { pts: ve, stroke: K, width: 3.2 }] }] });
}
const railOf = (el) => el.style.setProperty('--p', `${((el.value - el.min) / (el.max - el.min)) * 100}%`);

/* ---------- rider ---------- */
const FIELDS = { riderKg: 'mass', bikeKg: 'mass', wind10: 'wind', temp: 'temp', press: 'hpa', loss: 'pct' }, RIDE = new Set(['wind10', 'temp', 'press', 'windFrom', 'shelter', 'setup']);
const tabsHtml = () => (S.rides.length < 2 ? '' : S.rides.map((r, i) => `<button type="button" data-ride="${i}" aria-pressed="${i === S.cur}">${esc(r.ride.name)}</button>`).join(''));
function renderRider() {
  const r = cur(); if (!r) return; const R = r.ride;
  $('rideTabs').innerHTML = tabsHtml();
  const when = new Date(R.start * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }), got = ['power', R.speedFrom === 'gps' ? 'speed from GPS' : R.wheel ? 'wheel speed' : 'speed', R.hasAlt ? 'altitude' : null].filter(Boolean), and = got.length > 2 ? `${got.slice(0, -1).join(', ')} and ${got.at(-1)}` : got.join(' and ');
  $('rideSay').textContent = `${R.name} is loaded: ${say('dist', R.d[R.n - 1])}${r.sample ? ', a simulated ride' : ` on ${when}`}, with ${and}. ${R.warnings.join(' ')}`;
  all('[data-unit]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.unit === S.unit)); all('.unit').forEach((u) => (u.dataset.t = U[u.dataset.u].t()));
  for (const [k, u] of Object.entries(FIELDS)) { const v = RIDE.has(k) ? r[k] : S[k], el = $(`f-${k}`); if (document.activeElement !== el) el.value = v === null ? '' : raw(u, v); }
  if (!$('f-windFrom').options.length) $('f-windFrom').innerHTML = DIRS.map((d, i) => `<option value="${i * 22.5}">${d}</option>`).join('');
  $('f-windFrom').value = String((Math.round(r.windFrom / 22.5) % 16) * 22.5); $('f-shelter').value = r.shelter; $('f-tyre').value = S.tyre; $('f-surface').value = S.surface;
  for (const [id, v] of [['f-crr', S.crr.toFixed(4)], ['f-setup', r.setup]]) if (document.activeElement !== $(id)) $(id).value = v;
  $('wxSay').textContent = { busy: 'Looking up the weather for this ride from Open-Meteo.', done: 'Filled in from Open-Meteo, which was sent the ride’s date and approximate location. Change anything that looks wrong.', failed: 'The weather could not be looked up from here. Type in what you remember, or copy it from a weather history site. Wind matters most.', sample: 'These are the conditions the sample ride was simulated in.', none: '' }[r.wx];
  $('devSay').textContent = R.hasAlt ? 'Best when it has a barometer, as most Garmin, Wahoo and Hammerhead units do.' : 'This file has none.';
  all('[name=elev]').forEach((e) => { e.checked = e.value === r.elev; e.disabled = (e.value === 'device' && !R.hasAlt) || (e.value === 'online' && r.sample); }); if (r.sample) $('onSay').textContent = 'Not available for the simulated sample ride.'; else if (!r.terrain) $('onSay').textContent = 'Sends points along your route to Open-Meteo. Less exact on bridges and in cuttings.';
  $('formErr').textContent = ''; aside();
  if (!tunnel2) tunnel2 = startTunnel($('tunnel2'), { yaw: 0.02, pitch: 0.03, zoom: 0.92, shift: () => [0.02, 0.03], drag: false, maxDpr: 1.25 }) ?? {}; aside();
}
function aside() {
  const r = cur(); if (!r) return; const e = envOf(r), v = 38 / 3.6, q = 0.5 * e.rho * v * v, cda = r.scan?.best?.result.cda ?? 0.3, F = (cda * q + e.crr * e.mass * G);
  const list = [[`Wind at the rider off by ${say('wind', 1)}`, cda * (((v + 1) / v) ** 2 - 1)], ['Power meter reading 2% high', (F * 0.02) / q], ['Crr off by 0.0005', (0.0005 * e.mass * G) / q], [`Weight off by ${imp() ? '2 lb' : '1 kg'}`, (e.crr * G * (imp() ? 0.907 : 1)) / q]], top = list[0][1];
  $('errSpeed').textContent = say('speed', v, 0);
  $('errs').innerHTML = list.map(([n, x]) => `<div>${esc(n)}<div class="b"><i style="width:${((x / top) * 72).toFixed(1)}%"></i><b>±${x.toFixed(4).replace(/0$/, '')}</b></div></div>`).join('');
  $('sums').innerHTML = [['Total weight', mass() ? say('mass', mass()) : 'Not entered'], ['Air density', `${e.rho.toFixed(3)} kg/m³`], ['Wind at the rider', say('wind', e.wind)]].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  $('airSay').textContent = e.wind < 0.15 ? 'Still air' : `${say('wind', e.wind)} at the rider, from the ${dirName(e.windFrom).toLowerCase()}`;
  tunnel2?.set?.({ flow: 0.5 + e.wind * 0.6, rough: 0.2 + e.wind * 0.3 });
}
function changed(k, val) { const r = cur(); if (RIDE.has(k)) { r[k] = val; if (k !== 'setup') { r.touched = true; r.scan = null; } } else { S[k] = val; S.rides.forEach((q) => (q.scan = null)); } S.tune = null; aside(); }
$('form').addEventListener('input', (e) => {
  const k = e.target.id.slice(2); if (!e.target.id.startsWith('f-')) return; const n = parseFloat(e.target.value); e.target.classList.remove('bad');
  if (k in FIELDS) { if (Number.isFinite(n)) changed(k, U[FIELDS[k]].in(n)); else if (k === 'riderKg' || k === 'bikeKg') changed(k, null); }
  else if (k === 'crr') { if (n > 0) changed('crr', n); }
  else if (k === 'setup') changed('setup', e.target.value);
  else if (k === 'windFrom') changed(k, n); else if (k === 'shelter') changed(k, e.target.value);
  else if (k === 'tyre' || k === 'surface') { S[k] = e.target.value; changed('crr', +(S.tyre * S.surface).toFixed(4)); $('f-crr').value = S.crr.toFixed(4); $('f-crr').classList.remove('bad'); }
});
$('form').addEventListener('change', async (e) => {
  if (e.target.name !== 'elev') return; const r = cur(); r.elev = e.target.value; r.scan = null; S.tune = null;
  if (r.elev === 'online' && !r.terrain) { $('onSay').textContent = 'Looking up the terrain.'; try { r.terrain = await lookupTerrain(r.ride); $('onSay').textContent = 'Terrain loaded.'; } catch { r.elev = 'device'; $('onSay').textContent = 'The terrain service could not be reached from here, so your device altitude is used.'; all('[name=elev]').forEach((q) => (q.checked = q.value === 'device' && r.ride.hasAlt)); } r.scan = null; }
});
$('form').addEventListener('submit', async (e) => {
  e.preventDefault(); const bad = [];
  const need = (id, ok, m) => { $(id).classList.toggle('bad', !ok); if (!ok) bad.push([id, m]); }, r = cur();
  need('f-riderKg', S.riderKg >= 30 && S.riderKg <= 200, 'Enter your weight.'); need('f-bikeKg', S.bikeKg >= 4 && S.bikeKg <= 50, 'Enter the weight of your bike and kit.'); const crr = parseFloat($('f-crr').value); need('f-crr', crr >= 0.0015 && crr <= 0.02, 'Crr should be between 0.0015 and 0.02.'); need('f-wind10', r.wind10 >= 0 && r.wind10 < 30, 'Check the wind speed.'); need('f-press', r.press > 500 && r.press < 1090, 'Air pressure should be between 500 and 1090 hPa.'); need('f-temp', r.temp > -30 && r.temp < 55, 'Check the temperature.'); need('f-loss', S.loss >= 0 && S.loss <= 10, 'Drivetrain loss should be between 0 and 10%.');
  $('formErr').textContent = bad.map((b) => b[1]).join(' '); if (bad.length) return $(bad[0][0]).focus();
  toast('Checking every kilometre'); await nap(); runScan(r); $('toast').classList.remove('on'); show('stretches');
});
all('[data-unit]').forEach((b) => b.addEventListener('click', () => { S.unit = b.dataset.unit; renderRider(); }));

/* ---------- stretches ---------- */
const bars = (n) => `<svg viewBox="0 0 44 14" aria-hidden="true">${[0, 1, 2, 3].map((i) => `<path d="M${i * 12} 1h8v12h-8z" fill="currentColor" opacity="${i < n ? 1 : 0.28}"/>`).join('')}</svg>`;
const where = (s) => (s.kind === 'laps' ? `${s.count} laps of ${say('dist', s.lapLen)}` : s.kind === 'back' ? `${say('dist', s.oneWay)} each way` : s.kind === 'climb' ? `${say('dist', s.info.km * 1000)} at ${s.grade_.toFixed(1)}%` : say('dist', s.info.km * 1000)) + `, from ${U.dist.t()} ${U.dist.out(s.info.fromKm * 1000).toFixed(1)}`;
function why(s) {
  const i = s.info, r = s.result, sp = `${U.speed.out(i.lo).toFixed(0)} to ${say('speed', i.hi, 0)}`;
  if (s.kind === 'climb') { const off = s.mass - mass(); return ['Too slow to measure drag, but useful for checking your entries.', [`At ${say('speed', i.speed, 0)}, drag is a small part of the effort.`, `The height gained fits a total weight of ${say('mass', s.mass)}. You entered ${say('mass', mass())}.`, Math.abs(off) < 2.5 ? 'That is a good match, so your weight, power meter and altimeter agree.' : 'That is a real gap. Check your weight, whether bottles were counted, and when the power meter was last zeroed.', 'It will not count towards your CdA.']]; }
  if (s.kind === 'laps') return [s.grade.bars >= 3 ? 'Strong evidence: the loop checks itself.' : 'The loop checks itself, but the laps disagree more than they should.', ['Each lap comes back to the same height, so the altimeter is not needed for the answer.', s.legs.length > 1 ? `Braking split it into ${s.legs.length} pieces. The braking was cut out.` : `You rode ${sp} and never braked hard.`, r.windErr > r.scatter ? 'Doubt about the wind is the biggest part of the margin.' : 'Differences between laps are the biggest part of the margin.']];
  if (s.kind === 'back') return ['The same road both ways, so most of a steady wind cancels.', [`You rode ${sp} over ${i.minutes.toFixed(0)} minutes.`, 'The turn was cut out because you slowed for it.', 'A change in the wind between the two legs is allowed for in the margin.']];
  return [s.grade.bars > 1 ? 'Usable as a rough check.' : 'Treat this one as a hint only.', ['Power and speed were steady for the whole stretch.', 'Nothing here can catch a wrong wind reading, which is why the margin is wide.', 'It relies on the height data being right from start to finish.']];
}
const cdaText = (s) => (s.kind === 'climb' ? 'Not used' : s.result ? `${s.result.cda.toFixed(3)} ± ${s.result.margin.toFixed(3)}` : 'No answer');
function renderStretches() {
  const r = cur(), sc = ready(r), L = sc.list, test = L.filter((s) => s.result), check = L.length - test.length, R = r.ride; L.forEach((s) => { if (s.kind === 'climb') s.grade_ = ((altOf(r) ?? R.altSmooth)[s.i1] - (altOf(r) ?? R.altSmooth)[s.i0]) / (R.d[s.i1] - R.d[s.i0]) * 100; });
  $('sTitle').textContent = !L.length ? 'No stretch here is steady enough' : `${word(test.length)} ${test.length === 1 ? 'stretch' : 'stretches'} to test${check ? `, ${word(check).toLowerCase()} to check` : ''}`;
  $('sLead').textContent = L.length ? `We checked all ${say('dist', R.d[R.n - 1])}. ${say('dist', sc.left.used * 1000)} was steady enough to use. Pick a stretch to see why it was chosen.` : 'Look for a quiet loop of 1 to 3 km you can ride without braking, do at least four laps at a steady effort, and load that ride.';
  $('rideTabs2').innerHTML = tabsHtml();
  if (!L.some((s) => s.id === S.sel)) S.sel = L[0]?.id ?? null;
  map ??= routeScene($('map'), pick); map.load(R, L, altOf(r) ?? R.altSmooth); map.select(S.sel);
  $('sList').innerHTML = L.map((s) => `<button type="button" class="st" data-st="${s.id}" aria-pressed="false"><span class="a">${s.info.name}<b>${cdaText(s)}</b></span><span>${esc(where(s))}<span class="g">${s.grade.label}${bars(s.grade.bars)}</span></span></button>`).join('');
  $('leftOut').textContent = `Left out: ${[[sc.left.brake, 'of braking, stopping and gaps'], [sc.left.coast, 'of coasting'], [sc.left.draft, 'where you were probably drafting'], [sc.left.short, 'too short or uneven to use']].filter((q) => q[0] >= 0.1).map(([k, t]) => `${say('dist', k * 1000)} ${t}`).join(', ')}.`;
  $('spdTitle').textContent = `Speed across the ride, ${U.speed.t()}`; picked(true);
}
function pick(id) { S.sel = id; S.tune = null; map.select(id); picked(); }
function picked(first) {
  const r = cur(), s = r.scan.list.find((q) => q.id === S.sel); all('.st').forEach((b) => b.setAttribute('aria-pressed', b.dataset.st === S.sel)); $('sWhy').hidden = !s;
  if (s) { const [sum, pts] = why(s); $('sWhy').innerHTML = `<div><h2 class="h3">${s.info.name}</h2><p>${esc(sum)}</p></div><ul>${pts.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>${s.result ? '<a class="cta" href="#analysis">Analyse this stretch</a>' : ''}`; }
  const R = r.ride, step = Math.max(1, Math.floor(R.n / 900)), pts = []; for (let i = 0; i < R.n; i += step) { let m = 0, c = 0; for (let k = i; k < Math.min(R.n, i + step); k++) { m += R.v[k]; c++; } pts.push([U.dist.out(R.d[i]), U.speed.out(m / c)]); }
  const top = Math.max(...pts.map((p) => p[1])), km = U.dist.out(R.d[R.n - 1]);
  plot($('spd'), (svg, w, tip) => panels(svg, w, tip, { x: [0, km], xFmt: (v) => `${+v.toFixed(1)}${v === 0 ? ` ${U.dist.t()}` : ''}`, label: 'Speed along the ride with usable stretches shaded', shade: r.scan.list.flatMap((q) => q.legs.map((l) => [U.dist.out(R.d[l[0]]), U.dist.out(R.d[l[1]]), q.id === S.sel ? 0.42 : 0.14])), panels: [{ h: 170, lo: 0, hi: Math.ceil(top / 10) * 10, lines: [{ pts, stroke: '#C9D6D8', width: 1.6, animate: first }] }], hover: (v) => { const p = pts.reduce((a, b) => (Math.abs(b[0] - v) < Math.abs(a[0] - v) ? b : a)), q = r.scan.list.find((z) => z.legs.some((l) => v >= U.dist.out(R.d[l[0]]) && v <= U.dist.out(R.d[l[1]]))); return { x: p[0], html: `${p[0].toFixed(1)} ${U.dist.t()}: <b>${p[1].toFixed(1)} ${U.speed.t()}</b>${q ? `<br>${q.info.name}` : ''}` }; } }));
}
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-pick],[data-sample],[data-jump],[data-ride],[data-st]'); if (!t) return;
  if ('pick' in t.dataset) $('files').click(); else if ('sample' in t.dataset) openSample(); else if (t.dataset.jump) $(t.dataset.jump).scrollIntoView();
  else if (t.dataset.ride) { S.cur = +t.dataset.ride; S.sel = null; S.tune = null; route(); } else if (t.dataset.st) pick(t.dataset.st);
});

/* ---------- analysis ---------- */
let A = null; // current stretch, its best fit and the drawing data
function stretch() { const sc = ready(); return sc.list.find((s) => s.id === S.sel && s.result) ?? sc.list.find((s) => s.result); }
function renderAnalysis() {
  const s = stretch(), v = $('v-analysis'); let none = $('noFit'); none?.remove();
  [...v.children].forEach((c) => (c.hidden = !s)); all('#v-analysis>*').forEach((c) => (c.style.display = s ? '' : 'none'));
  if (!s) { v.insertAdjacentHTML('beforeend', '<div id="noFit" class="headline"><h1>Nothing to analyse in this ride</h1><p>No stretch was steady enough. Try another ride, or do a few laps of a quiet loop without braking.</p></div>'); return; }
  S.sel = s.id; const r = cur(), e = envOf(r); S.tune ??= { cda: s.result.cda, crr: e.crr, wind: e.wind, windFrom: e.windFrom, loss: S.loss, from: s.i0, to: s.i1 };
  $('aName').textContent = `Your CdA on the ${{ laps: 'repeated laps', back: 'out and back', road: 'one-way road' }[s.kind]}`;
  $('saveAs').value = r.setup; $('bWind').disabled = !windSafe(s.kind) || !altOf(r); $('bWind').title = $('bWind').disabled ? 'Needs laps or an out and back with altitude' : '';
  const best = s.result.cda, lo = Math.max(0.1, Math.floor((best - 0.08) * 50) / 50), hi = lo + 0.18, km = (i) => r.ride.d[i] - r.ride.d[s.i0];
  const rows = [['cda', 'CdA, m²', lo, hi, 0.001, (x) => x.toFixed(3)], ['crr', 'Rolling resistance', 0.002, 0.009, 0.0001, (x) => x.toFixed(4)], ['wind', 'Wind at the rider', 0, 6, 0.1, (x) => say('wind', x)], ['windFrom', 'Wind from', 0, 355, 5, (x) => `${dirName(x)}, ${Math.round(x)}°`], ['loss', 'Drivetrain loss', 0, 8, 0.5, (x) => `${x.toFixed(1)}%`], ['from', 'Start of stretch', s.i0, s.i0 + Math.floor((s.i1 - s.i0) * 0.7), 1, (x) => say('dist', km(x), 2)], ['to', 'End of stretch', s.i0 + Math.ceil((s.i1 - s.i0) * 0.3), s.i1, 1, (x) => say('dist', km(x), 2)]];
  $('sliders').innerHTML = rows.map(([k, n, a, b, st]) => `<label class="slide"><span>${n}<output id="o-${k}"></output></span><input type="range" id="t-${k}" min="${a}" max="${b}" step="${st}"></label>`).join('');
  A = { s, r, rows, first: true }; if (!airSet) airSet = airScene($('air'), $('aNum')); tuned();
}
const tuneEnv = () => { const t = S.tune; return { ...envOf(cur()), crr: t.crr, wind: t.wind, windFrom: t.windFrom, eff: 1 - t.loss / 100 }; };
let shown = null, roll = 0;
function number(v) { // the big number runs up on first show, then follows the slider directly
  cancelAnimationFrame(roll); const el = $('aNum'); if (shown !== null || still()) { shown = v; el.textContent = v.toFixed(3); return; }
  shown = v; const t0 = performance.now(); const go = (t) => { const u = Math.min(1, (t - t0) / 900); el.textContent = (v * (1 - (1 - u) ** 3)).toFixed(3); if (u < 1) roll = requestAnimationFrame(go); }; roll = requestAnimationFrame(go);
}
let queued = 0;
function tuned() {
  const { s, r, rows } = A, t = S.tune, e = tuneEnv(), alt = altOf(r), opt = { from: t.from, to: t.to, alt }; const R = r.ride;
  for (const [k, , , , , f] of rows) { const el = $(`t-${k}`); el.value = t[k]; railOf(el); $(`o-${k}`).textContent = f(t[k]); el.setAttribute('aria-valuetext', f(t[k])); }
  const res = solve(R, s, e, opt); A.res = res; number(t.cda);
  if (!res) { $('aSay').textContent = 'This part is too short to solve. Widen the stretch.'; return; }
  const cv = curves(R, s, e, t.cda, opt), B = res && fitCda(R, s, e, opt).legs.reduce((a, l) => a + l.B.at(-1), 0), dist = cv.legs.reduce((a, l) => a + R.d[l.i1] - R.d[l.i0], 0);
  const off = t.cda - res.cda, unit = s.kind === 'laps' ? s.lapLen : 1000, drift = (-off * B * unit) / dist, per = s.kind === 'laps' ? 'each lap' : `every ${imp() ? '0.6 mi' : 'km'}`, m = say('high', Math.abs(drift));
  const odd = res.cda < 0.15 || res.cda > 0.6;
  $('aSay').textContent = Math.abs(off) < 0.0016 ? (odd ? `The heights line up, but ${res.cda.toFixed(3)} is outside what riders normally measure. Check your weight, the wind and the power meter.` : `The heights line up, with a margin of ±${res.margin.toFixed(3)}. Move a slider to see what breaks the fit.`) : off < 0 ? `Too low. The road seems to climb ${m} more ${per} than it really does.` : `Too high. The road seems to drop ${m} more ${per} than it really does.`;
  airSet(Math.abs(off) / 0.04);
  $('aStats').innerHTML = [['Best fit here', `${res.cda.toFixed(3)} ± ${res.margin.toFixed(3)}`], [s.kind === 'laps' ? 'Drift per lap' : `Drift per ${imp() ? '0.6 mi' : 'km'}`, `${drift >= 0 ? '+' : '−'}${m}`], ['Typical gap to the altimeter', cv.rms === null ? 'No altitude' : say('high', cv.rms)]].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  drawVe(cv, alt); cancelAnimationFrame(queued); queued = requestAnimationFrame(() => { drawParts(res); drawCrr(e, opt); drawBudget(res); }); A.first = false;
}
function drawVe(cv, alt) {
  const { s, r, first } = A, R = r.ride, d0 = R.d[s.i0], canStack = s.kind === 'laps' || s.kind === 'back', stack = canStack && S.mode === 'stack', D = (x) => U.dist.out(x), H = (x) => U.high.out(x);
  $('veMode').hidden = !canStack; $('veMode').style.display = canStack ? '' : 'none'; all('#veMode button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.m === (stack ? 'stack' : 'line')));
  $('veTitle').textContent = `Height along the ${stack ? (s.kind === 'laps' ? 'lap' : 'road') : 'stretch'}, ${U.high.t()}`;
  const step = Math.max(1, Math.floor((s.i1 - s.i0) / 700)), ve = [], dev = [], gap = []; const at = (i) => { for (const l of cv.legs) if (i >= l.i0 && i <= l.i1) return l.ve[i - l.i0]; return null; };
  let lines, end;
  if (stack) {
    const runs = [], shades = ['#C9FFF8', '#8FF3E6', '#2FE6D2', '#1FB5A6', '#168277'];
    if (s.kind === 'laps') for (let k = 0; k + 1 < s.lapStarts.length; k++) runs.push([s.lapStarts[k], s.lapStarts[k + 1], (i) => R.d[i] - R.d[s.lapStarts[k]]]);
    else { runs.push([s.i0, s.turn, (i) => R.d[i] - d0], [s.turn, s.i1, (i) => R.d[s.i1] - R.d[i]]); }
    lines = runs.map(([a, b, f], k) => { const pts = []; for (let i = a; i <= b; i += Math.max(1, step >> 1)) { const h = at(i); pts.push(h === null ? null : [D(f(i)), H(h)]); } return { pts, stroke: s.kind === 'back' ? [K, '#E9EDEC'][k] : runs.length > 5 ? K : shades[k], width: 2, animate: first }; });
    end = Math.max(...lines.flatMap((l) => l.pts.filter(Boolean).map((p) => p[0])));
    $('veKey').innerHTML = s.kind === 'back' ? `<span><i class="k1"></i>Outward</span><span><i style="background:#E9EDEC"></i>Return, drawn backwards</span>` : runs.length > 5 ? '<span><i class="k1"></i>Each lap laid over the last. At the right CdA they sit on one line.</span>' : runs.map((_, k) => `<span><i style="background:${shades[k]}"></i>Lap ${k + 1}</span>`).join('');
  } else {
    for (let i = s.i0; i <= s.i1; i += step) { const x = D(R.d[i] - d0), h = at(i); ve.push(h === null ? null : [x, H(h)]); if (alt) { dev.push([x, H(alt[i])]); gap.push(h === null ? null : [x, H(h - alt[i])]); } }
    lines = [...(alt ? [{ pts: dev, stroke: GREY, width: 2 }] : []), { pts: ve, stroke: K, width: 3, animate: first }]; end = D(R.d[s.i1] - d0);
    $('veKey').innerHTML = `<span><i class="k1"></i>Virtual elevation</span>${alt ? `<span><i class="k2"></i>${r.elev === 'online' && r.terrain ? 'Terrain data' : 'Device altitude'}</span>` : ''}`;
  }
  const ys = lines.flatMap((l) => l.pts.filter(Boolean).map((p) => p[1])), base = (alt && !stack ? dev : lines[0].pts.filter(Boolean)).map((p) => p[1]); const span = Math.max(H(8), Math.max(...base) - Math.min(...base)); let lo = Math.max(Math.min(...ys), Math.min(...base) - span * 2), hi = Math.min(Math.max(...ys), Math.max(...base) + span * 2); const pad = (hi - lo) * 0.07; lo -= pad; hi += pad;
  const g = Math.max(H(3), Math.min(H(15), Math.max(...gap.filter(Boolean).map((p) => Math.abs(p[1])), 0) * 1.1));
  plot($('ve'), (svg, w, tip) => { const h = w < 700 ? Math.max(240, w * 0.5) : stack ? 640 : 480, lap = s.kind === 'laps' && !stack && w > 480;
    panels(svg, w, tip, { x: [0, end], xFmt: (v) => `${+v.toFixed(2)}${v === 0 ? ` ${U.dist.t()}` : ''}`, xTicks: lap ? s.lapStarts.slice(0, -1).map((q, k) => [D((R.d[q] + R.d[s.lapStarts[k + 1]]) / 2 - d0), `Lap ${k + 1}`]) : undefined, label: 'Virtual elevation compared with recorded height', panels: [{ h, lo, hi, n: 5, lines }, ...(!stack && alt ? [{ h: w < 700 ? 84 : 120, title: `Gap between the two, ${U.high.t()}`, lo: -g, hi: g, n: 4, zero: true, lines: [{ pts: gap, stroke: K, width: 1.8 }] }] : [])],
      hover: stack ? (v) => ({ x: v, html: `<b>${v.toFixed(2)} ${U.dist.t()}</b><br>${lines.map((l, k) => { const p = l.pts.filter(Boolean).reduce((a, b) => (Math.abs(b[0] - v) < Math.abs(a[0] - v) ? b : a), [1e9, 0]); return `${s.kind === 'laps' ? `Lap ${k + 1}` : ['Outward', 'Return'][k]} ${p[1].toFixed(1)}`; }).join('<br>')}` }) : (v) => { const k = Math.max(0, Math.min(ve.length - 1, ve.findIndex((_, i) => D(R.d[Math.min(s.i1, s.i0 + i * step)] - d0) >= v))), p = ve[k]; if (!p) return null; return { x: p[0], html: `<b>${p[0].toFixed(2)} ${U.dist.t()}</b><br>Virtual ${p[1].toFixed(1)} ${U.high.t()}${alt ? `<br>Recorded ${dev[k][1].toFixed(1)} ${U.high.t()}` : ''}` }; } });
    if (!stack) for (const [a, b] of [[s.i0, S.tune.from], [S.tune.to, s.i1]]) if (b > a) svg.insertAdjacentHTML('beforeend', `<rect x="${44 + (D(R.d[a] - d0) / end) * (w - 54)}" y="8" width="${((D(R.d[b] - R.d[a])) / end) * (w - 54)}" height="${h}" fill="#030606" opacity=".7" pointer-events="none"/>`); });
}
function drawParts(res) {
  const { s } = A, p = res.parts; $('lapTitle').textContent = { laps: 'Each lap on its own', back: 'Each part of the road on its own', road: 'Each part of the road on its own' }[s.kind];
  $('lapSay').textContent = p.length < 2 ? 'There is not enough data in this trim to split it up.' : `${word(p.length)} separate answers. The closer they sit, the more you can trust the result.`;
  plot($('lapPlot'), (svg, w, tip) => {
    const h = 200, v = [...p.map((q) => q.cda), res.cda], mid = (Math.max(...v) + Math.min(...v)) / 2, half = Math.max(0.025, (Math.max(...v) - Math.min(...v)) * 0.7), lo = mid - half, hi = mid + half, Y = (c) => 10 + h - ((c - lo) / (hi - lo)) * h, X = (k) => 60 + ((k + 0.5) / p.length) * (w - 70);
    svg.setAttribute('viewBox', `0 0 ${w} ${h + 40}`); svg.setAttribute('height', h + 40); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', p.map((q) => `${q.name} ${q.cda.toFixed(3)}`).join(', '));
    svg.innerHTML = ticks(lo, hi, 4).map((t) => `<path d="M52 ${Y(t)}H${w}" stroke="#1B2B2B"/><text x="44" y="${Y(t) + 4}" text-anchor="end">${t.toFixed(2)}</text>`).join('') + `<rect x="52" y="${Y(Math.min(hi, res.cda + res.margin))}" width="${w - 52}" height="${Math.max(2, Y(Math.max(lo, res.cda - res.margin)) - Y(Math.min(hi, res.cda + res.margin)))}" fill="${K}" opacity=".1"/><path d="M52 ${Y(res.cda)}H${w}" stroke="#A3B8B7" stroke-width="1.5" stroke-dasharray="6 4"/>` + p.map((q, k) => { const up = q.cda >= res.cda; return `<g data-tip="${q.name}: ${q.cda.toFixed(4)}"><circle cx="${X(k)}" cy="${Y(q.cda)}" r="20" fill="transparent"/><circle cx="${X(k)}" cy="${Y(q.cda)}" r="7" fill="${K}" stroke="#030606" stroke-width="2"/></g>${w / p.length > 46 ? `<text class="ink" x="${X(k)}" y="${Y(q.cda) + (up ? -14 : 24)}" text-anchor="middle">${q.cda.toFixed(3)}</text>` : ''}${w / p.length > 46 || k % 2 === 0 ? `<text x="${X(k)}" y="${h + 34}" text-anchor="middle">${q.name}</text>` : ''}`; }).join(''); markTips(svg, tip);
  });
}
function drawCrr(e, opt) {
  const { s, r, res } = A, pts = []; for (let c = 0.002; c <= 0.00901; c += 0.0007) { const f = fitCda(r.ride, s, { ...e, crr: c }, opt); if (f) pts.push([c, f.cda]); }
  const v = pts.map((p) => p[1]), at = [S.tune.crr, res.cda];
  plot($('crrPlot'), (svg, w, tip) => { const ps = [{ h: 200, lo: Math.min(...v) - 0.005, hi: Math.max(...v) + 0.005, n: 4, fmt: (q) => q.toFixed(3), lines: [{ pts, stroke: '#C9D6D8', width: 2 }] }]; const X = panels(svg, w, tip, { x: [0.002, 0.009], xTicks: [0.002, 0.004, 0.006, 0.008].map((t) => [t, `${t === 0.002 ? 'Crr ' : ''}${t}`]), label: 'Best CdA falls as the assumed rolling resistance rises', panels: ps, hover: (c) => { const q = pts.reduce((a, b) => (Math.abs(b[0] - c) < Math.abs(a[0] - c) ? b : a)); return { x: q[0], html: `Crr ${q[0].toFixed(4)}<br><b>CdA ${q[1].toFixed(3)}</b>` }; } }); svg.insertAdjacentHTML('beforeend', `<circle cx="${X(at[0])}" cy="${ps[0].Y(at[1])}" r="7" fill="${K}" stroke="#030606" stroke-width="2"/><text class="ink" x="${X(at[0])}" y="${ps[0].Y(at[1]) - 14}" text-anchor="middle">${at[1].toFixed(3)}</text>`); });
}
function drawBudget(res) {
  const L = [[A.s.kind === 'laps' ? 'Laps that disagree' : 'Parts that disagree', res.scatter], ['Wind speed or direction being off', res.windErr], ['Wind changing between the two legs', res.gustErr], ['Altimeter drift', res.heightErr]].filter((q) => q[1] > 0), top = Math.max(...L.map((q) => q[1]), res.shared);
  $('budget').innerHTML = L.map(([n, v]) => `<div>${n}<div class="b"><i style="width:${(v / top) * 70}%"></i><b>±${v.toFixed(4)}</b></div></div>`).join('');
  $('budgetSay').textContent = `Together these make ±${res.margin.toFixed(3)}. Not included: a power meter that reads 1.5% off, or a Crr that is 0.0005 off, would move every answer by about ${res.shared.toFixed(3)} in the same direction. That cancels when you compare setups with the same meter and tyres.`;
}
$('sliders').addEventListener('input', (e) => { const k = e.target.id.slice(2); S.tune[k] = +e.target.value; tuned(); });
$('bFit').addEventListener('click', () => { if (A.res) { glide(A.res.cda); } });
function glide(to) { const from = S.tune.cda, t0 = performance.now(); if (still()) { S.tune.cda = to; return tuned(); } const go = (t) => { const u = Math.min(1, (t - t0) / 450); S.tune.cda = u < 1 ? from + (to - from) * (1 - (1 - u) ** 3) : to; tuned(); if (u < 1) requestAnimationFrame(go); }; requestAnimationFrame(go); }
$('bWind').addEventListener('click', () => { const w = fitWind(cur().ride, A.s, tuneEnv(), { from: S.tune.from, to: S.tune.to, alt: altOf(cur()) }); if (!w) return; const was = S.tune.wind; S.tune.wind = w.wind; tuned(); glide(A.res.cda); toast(Math.abs(was - w.wind) < 0.25 ? `The stretch agrees with your wind: about ${say('wind', w.wind)} at the rider.` : `The heights fit best with ${say('wind', w.wind)} at the rider, keeping your wind direction. This is an estimate, so check it makes sense.`); });
$('bReset').addEventListener('click', () => { S.tune = null; renderAnalysis(); });
$('veMode').addEventListener('click', (e) => { const m = e.target.dataset.m; if (m) { S.mode = m; A.first = true; tuned(); } });
$('saveForm').addEventListener('submit', (e) => {
  e.preventDefault(); if (!A?.res) return; const name = $('saveAs').value.trim() || 'My setup', t = S.tune, r = cur(), mine = Math.abs(t.cda - A.res.cda) > 0.0016;
  save(r, A.s, A.res, name, t); if (mine) toast('Saved with the best fit, not the slider position.'); show('compare');
});
function save(r, s, res, name, t) { const key = `${r.id}/${s.id}/${t?.from ?? s.i0}/${t?.to ?? s.i1}`; S.saved = S.saved.filter((q) => q.key !== key); S.saved.push({ key, name, cda: res.cda, margin: res.margin, ride: r.ride.name, rideId: r.id, kind: s.kind, where: `${s.info.name}, ${say('dist', r.ride.d[t?.to ?? s.i1] - r.ride.d[t?.from ?? s.i0])}`, wind: res.windErr > res.scatter }); }

/* ---------- compare ---------- */
function groups() {
  const m = new Map(); for (const q of S.saved) (m.get(q.name.toLowerCase()) ?? m.set(q.name.toLowerCase(), { name: q.name, items: [] }).get(q.name.toLowerCase())).items.push(q);
  return [...m.values()].map((g) => { const W = g.items.reduce((a, q) => a + 1 / q.margin ** 2, 0); g.cda = g.items.reduce((a, q) => a + q.cda / q.margin ** 2, 0) / W; const chi = g.items.length > 1 ? Math.sqrt(g.items.reduce((a, q) => a + ((q.cda - g.cda) / q.margin) ** 2, 0) / (g.items.length - 1)) : 1; g.margin = Math.sqrt(1 / W) * Math.max(1, chi); g.rides = new Set(g.items.map((q) => q.rideId)).size; return g; }).sort((a, b) => a.cda - b.cda);
}
const flat = () => { const r = cur(), e = envOf(r); return { mass: e.mass, crr: S.crr, eff: e.eff, rho: e.rho }; };
let G0 = [];
function renderCompare() {
  const g = (G0 = groups()), e = flat(), a = g[0], b = g[1];
  $('cBody').hidden = !g.length; all('#v-compare .unit').forEach((u) => (u.dataset.t = U[u.dataset.u].t()));
  let title = 'Save a stretch to compare it', lead = 'Tune a stretch on the Analysis page, name the setup and save it. Do the same for another setup, from this ride or a different one.';
  if (g.length === 1) { title = `${a.name}: ${a.cda.toFixed(3)}`; lead = 'Save a stretch from another position, helmet or wheel to see whether it is really faster.'; }
  if (g.length > 1) { const d = b.cda - a.cda, m = Math.hypot(a.margin, b.margin), sure = d > m; title = sure ? `${a.name} is your fastest setup` : `${a.name} leads, but it is not proven`; lead = sure ? `It tested ${d.toFixed(3)} ± ${m.toFixed(3)} lower than ${b.name}, so the gap is bigger than the margin of error.` : `It tested ${d.toFixed(3)} lower than ${b.name}, but the margins overlap. ${d > 0.0015 ? `It takes about ${Math.min(20, Math.ceil((m / d) ** 2))} times as much riding to tell them apart.` : 'They are as good as equal.'}`; }
  $('cTitle').textContent = title; $('cLead').textContent = lead;
  const acts = []; if (S.rides.length && !S.saved.length) acts.push(`<button class="cta" id="aBest">Save the best stretch of ${S.rides.length > 1 ? 'each ride' : 'this ride'}</button>`); if (S.rides.some((r) => r.sample) && S.rides.length === 1) acts.push('<button class="btn" id="aMore">Add three sample setups</button>'); acts.push('<button class="link" data-pick>Add more FIT files</button>'); $('cActions').innerHTML = acts.join('');
  $('aBest')?.addEventListener('click', () => { saveBest(); renderCompare(); });
  $('aMore')?.addEventListener('click', async () => { toast('Simulating three more rides'); await nap(); for (const [c, n, seed] of [[0.312, 'Hoods', 11], [0.291, 'Drops', 12], [0.269, 'Aero bars, second helmet', 13]]) sampleRide(c, n, seed); saveBest(); renderCompare(); });
  for (const [id, k, u] of [['c-speed', 'cSpeed', 'speed'], ['c-watt', 'cWatt', 'watt'], ['c-dist', 'cDist', 'dist']]) if (document.activeElement !== $(id)) $(id).value = raw(u, S[k]);
  if (g.length) {
    plot($('cPlot'), (svg, w, tip) => {
      const lo = Math.min(...g.map((q) => q.cda - q.margin)) - 0.006, hi = Math.max(...g.map((q) => q.cda + q.margin)) + 0.006, X = (c) => 6 + ((c - lo) / (hi - lo)) * (w - 70), row = 66, h = g.length * row; svg.setAttribute('viewBox', `0 0 ${w} ${h + 26}`); svg.setAttribute('height', h + 26); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', g.map((q) => `${q.name} ${q.cda.toFixed(3)} plus or minus ${q.margin.toFixed(3)}`).join(', '));
      svg.innerHTML = ticks(lo, hi, w < 520 ? 4 : 6).map((t) => `<path d="M${X(t)} 0V${h}" stroke="#1B2B2B"/><text x="${X(t)}" y="${h + 20}" text-anchor="middle">${+t.toFixed(3)}</text>`).join('') + g.map((q, k) => { const y = k * row + 44, c = k ? '#C9D6D8' : K; return `<g data-tip="${esc(q.name)}: ${(q.cda - q.margin).toFixed(3)} to ${(q.cda + q.margin).toFixed(3)}"><rect x="0" y="${k * row}" width="${w}" height="${row}" fill="transparent"/><text class="ink" x="6" y="${y - 20}" style="font-size:16px;font-weight:600">${esc(q.name)}</text><path class="draw" pathLength="1" d="M${X(q.cda - q.margin)} ${y}H${X(q.cda + q.margin)}" stroke="${c}" stroke-width="4" stroke-linecap="round"/><circle cx="${X(q.cda)}" cy="${y}" r="8" fill="${c}" stroke="#030606" stroke-width="2"/><text class="ink" x="${X(q.cda + q.margin) + 12}" y="${y + 5}" style="font-size:16px">${q.cda.toFixed(3)}</text></g>`; }).join(''); markTips(svg, tip);
    });
    $('cSaved').innerHTML = S.saved.map((q) => `<div><span><b>${esc(q.name)}</b> ${q.cda.toFixed(3)} ± ${q.margin.toFixed(3)}. ${esc(q.where)}, ${esc(q.ride)}</span><button class="link" data-del="${esc(q.key)}">Remove</button></div>`).join('');
  }
  worth(); tips(g, e);
}
function saveBest() { for (const r of S.rides) { const b = ready(r).best; if (b && !S.saved.some((q) => q.rideId === r.id)) save(r, b, b.result, r.setup.trim() || 'My setup'); } if (!S.saved.length) toast('No ride here has a stretch that can be solved.'); }
$('cSaved').addEventListener('click', (e) => { const k = e.target.dataset.del; if (k) { S.saved = S.saved.filter((q) => q.key !== k); renderCompare(); } });
function worth() {
  const e = flat(), g = G0, base = g[0]?.cda ?? cur()?.scan?.best?.result.cda ?? 0.3, P = (c) => flatPower(c, S.cSpeed, e), T = (c) => S.cDist / flatSpeed(c, S.cWatt, e), spd = `${raw('speed', S.cSpeed)} ${U.speed.t()}`, dst = `${raw('dist', S.cDist)} ${U.dist.t()}`;
  $('cTable').innerHTML = `<thead><tr><th scope="col">Setup</th><th scope="col">Measured on</th><th scope="col">CdA</th><th scope="col">Power for ${spd}</th><th scope="col">${dst} at ${S.cWatt.toFixed(0)} W</th></tr></thead><tbody>${g.map((q) => `<tr><th scope="row">${esc(q.name)}</th><td>${q.rides} ${q.rides === 1 ? 'ride' : 'rides'}, ${q.items.length} ${q.items.length === 1 ? 'stretch' : 'stretches'}</td><td>${q.cda.toFixed(3)} ± ${q.margin.toFixed(3)}</td><td>${P(q.cda).toFixed(0)} W</td><td>${clock(T(q.cda))}</td></tr>`).join('')}</tbody>`;
  $('cNote').textContent = `Power and time assume a flat road, no wind, ${say('mass', e.mass)}, a Crr of ${S.crr.toFixed(4)} and an air density of ${e.rho.toFixed(3)} kg/m³.`;
  const c = $('cut'); railOf(c); $('cutOut').textContent = `${S.cut.toFixed(3)} m²`; $('wW').textContent = (P(base) - P(base - S.cut)).toFixed(0); $('wWs').textContent = `watts saved at ${spd}`; $('wT').textContent = clock(T(base) - T(base - S.cut)); $('wTs').textContent = `faster over ${dst} at ${S.cWatt.toFixed(0)} W`;
}
$('cut').addEventListener('input', (e) => { S.cut = +e.target.value; worth(); });
for (const [id, k, u, lo, hi] of [['c-speed', 'cSpeed', 'speed', 3, 30], ['c-watt', 'cWatt', 'watt', 30, 1500], ['c-dist', 'cDist', 'dist', 500, 1e6]]) $(id).addEventListener('input', (e) => { const v = U[u].in(parseFloat(e.target.value)), ok = v >= lo && v <= hi; e.target.classList.toggle('bad', !ok); if (ok) { S[k] = v; worth(); } });
function tips(g, e) {
  const base = g[0]?.cda ?? 0.3, w = (d) => Math.round(flatPower(base, S.cSpeed, e) - flatPower(base - d, S.cSpeed, e)), T = [], best = S.rides.map((r) => r.scan?.best).filter(Boolean), at = `${raw('speed', S.cSpeed)} ${U.speed.t()}`;
  if (g.length > 1 && g[1].cda - g[0].cda < Math.hypot(g[0].margin, g[1].margin)) T.push([`Finish testing ${g[0].name} against ${g[1].name}`, 'Alternate between them every two laps for 16 laps on the same day. Swapping back and forth stops changing wind from picking the winner.']);
  if (best.length && !best.some((s) => s.kind === 'laps')) T.push(['Ride laps for a sharper number', 'Pick a quiet loop of 1 to 3 km that you can ride without braking. Five or more laps at a steady effort will beat anything a normal ride can give.']);
  if (S.saved.some((q) => q.wind)) T.push(['Test on a calmer day', 'Doubt about the wind is the biggest part of your margin. Early morning is often the stillest time, and a loop with trees around it helps.']);
  T.push(['Drop your head between your arms', `Costs nothing and often shrinks the area the air hits. Every 0.010 off your CdA is worth about ${w(0.01)} W at ${at}. Check you can still see the road.`]);
  if (base > 0.29) T.push(['Get lower and longer at the front', `At ${base.toFixed(3)} there is usually room in your position. Forearms level on the hoods, or clip-on bars, are the changes to test first.`]); else T.push(['Bring your elbows closer', 'Move the pads in by 1 cm at a time. Some riders get slower when they go too narrow, so test every step.']);
  T.push(['Wear the tightest top you own', 'Loose fabric flaps and adds drag. Compare it with what you wore on this ride.'], ['Clear the front of the bike', 'Bottles, bags, lights and loose cables in the wind all count. Take them off, test again, and keep only what the race needs.']);
  $('tips').innerHTML = T.slice(0, Math.min(6, T.length - (T.length % 2))).map(([h, p]) => `<div><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`).join('');
}

/* ---------- files and start ---------- */
$('files').addEventListener('change', (e) => { openFiles(e.target.files); e.target.value = ''; });
let depth = 0; const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
addEventListener('dragenter', (e) => { if (hasFiles(e)) { depth++; $('drop').classList.add('on'); } }); addEventListener('dragleave', (e) => { if (hasFiles(e) && --depth <= 0) { depth = 0; $('drop').classList.remove('on'); } });
addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); }); addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth = 0; $('drop').classList.remove('on'); openFiles(e.dataTransfer.files); });
addEventListener('hashchange', route); let wide = innerWidth; addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; if (view === 'home') drawGuess(); } });
route();
