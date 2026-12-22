import { simulate, sampleCourse } from '../js/simulate.js';
import { writeFit, parseFit } from '../js/fit.js';
import { buildRide } from '../js/ride.js';
import { airDensity } from '../js/physics.js';
import { scan } from '../js/scan.js';
import { fitWind } from '../js/solve.js';
const env = { mass: 82, crr: 0.0042, eff: 0.97, wind: 1.1, windFrom: 270, rho: airDensity(14, 1006) };
for (const o of [{}, { noise: 0, gust: 0 }, { cda: 0.312, seed: 9 }, { cda: 0.24, seed: 5, wind: 2.5 }]) {
  const pts = sampleCourse(), ride = buildRide(parseFit(writeFit(simulate(pts, o))));
  const t = Date.now(), e = { ...env, wind: o.wind ?? 1.1 }, r = scan(ride, e);
  console.log('\n', o, ride.km.toFixed(1), 'km', Date.now() - t, 'ms', ride.warnings, Object.entries(r.left).map(([k, v]) => k + ' ' + v.toFixed(1)).join(', '));
  for (const s of r.list) console.log(s.kind.padEnd(6), s.info.fromKm.toFixed(1), s.info.km.toFixed(1), 'legs', s.legs.length, 'n', s.count ?? '', s.result ? `${s.result.cda.toFixed(4)} ±${s.result.margin.toFixed(4)} sc ${s.result.scatter.toFixed(4)} w ${s.result.windErr.toFixed(4)} sh ${s.result.shared.toFixed(4)} ${s.result.mode} [${s.result.parts.map((p) => p.cda.toFixed(3))}]` : 'mass ' + s.mass.toFixed(1), s.grade.label, s.kind === 'laps' || s.kind === 'back' ? JSON.stringify(fitWind(ride, s, { ...e, wind: 0 })) : '');
}
