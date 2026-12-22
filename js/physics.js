// Road cycling force balance and virtual elevation.
export const G = 9.80665;

export function airDensity(tempC, hPa, humidity = 0.6) {
  const es = 6.1078 * 10 ** ((7.5 * tempC) / (tempC + 237.3)) * humidity; // vapour pressure, hPa
  const K = tempC + 273.15;
  return ((hPa - es) * 100) / (287.058 * K) + (es * 100) / (461.495 * K);
}

/** Pressure at a given altitude from sea level pressure. */
export const stationPressure = (seaHpa, altM, tempC = 15) => seaHpa * Math.exp((-G * 0.0289644 * altM) / (8.31447 * (tempC + 273.15 + 0.00325 * altM)));

// How much of the 10 m forecast wind reaches a rider at about 1 m.
export const SHELTER = { open: 0.65, mixed: 0.5, sheltered: 0.3 };

/** Air speed along the road, and the drag force per unit CdA. windFrom in degrees; wind at rider height. */
export function dragPerCdA(v, heading, wind, windFrom, rho) {
  const rel = ((windFrom - heading) * Math.PI) / 180;
  const along = v + wind * Math.cos(rel), across = wind * Math.sin(rel);
  return 0.5 * rho * Math.hypot(along, across) * along;
}

/** Watts at the pedals to hold v m/s on a flat, still road. */
export function flatPower(cda, v, { mass, crr, rho, eff }) {
  return (v * (0.5 * rho * cda * v * v + crr * mass * G)) / eff;
}

export function flatSpeed(cda, watts, env) {
  let a = 0.5, b = 40;
  for (let i = 0; i < 60; i++) { const v = (a + b) / 2; if (flatPower(cda, v, env) < watts) a = v; else b = v; }
  return a;
}

/**
 * Cumulative virtual elevation over samples i0..i1 of a ride, split so that
 * height = A - CdA * B. env: { mass, crr, rho, eff, wind, windFrom }
 */
export function veParts(ride, i0, i1, env) {
  const n = i1 - i0 + 1, A = new Float64Array(n), B = new Float64Array(n);
  const W = env.mass * G, rot = 1 + 1.4 / env.mass; // spinning wheels add about 1.4 kg of apparent mass
  for (let k = 1; k < n; k++) {
    const i = i0 + k, v0 = ride.v[i - 1], v1 = ride.v[i], ds = ride.d[i] - ride.d[i - 1], dt = ride.t[i] - ride.t[i - 1];
    const work = env.eff * ride.p[i] * dt;
    const kinetic = 0.5 * env.mass * rot * (v1 * v1 - v0 * v0);
    A[k] = A[k - 1] + (work - kinetic - env.crr * W * ds) / W;
    B[k] = B[k - 1] + (dragPerCdA((v0 + v1) / 2, ride.h[i], env.wind, env.windFrom, env.rho) * ds) / W;
  }
  return { A, B };
}
