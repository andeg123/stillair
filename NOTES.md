# Stillair

A browser-only site: load FIT files, enter rider details, get CdA from stretches that suit the Chung (virtual elevation) method. "Stillair" is a placeholder name.

Run: `npm start`, open http://localhost:5173. Tests: `npm install && npm test`. There is no build step. To host it, upload `index.html`, `css/` and `js/` to any static host.

## Decisions made by the owner
Processing in the browser. No history kept. For keen amateurs. Metric with an imperial toggle. Any normal ride. Weather looked up, then editable. Crr presets with override. Device altitude or online terrain. Stretches graded by confidence: laps, out-and-backs, one-way roads, climbs. Compare within and across rides. Full manual tuning. Dark wind tunnel look in black and turquoise. Drawn route only, no map tiles. Simulated rides for testing. Rich animation and texture throughout.

## Files
- `js/fit.js` FIT reader and writer. `js/ride.js` one-second ride. `js/physics.js` force balance.
- `js/scan.js` finds stretches. `js/solve.js` CdA, margins, wind estimate. `js/simulate.js` rides with a known CdA.
- `js/weather.js` Open-Meteo. `js/tunnel.js` 3D rider. `js/scenes.js` route and airflow. `js/chart.js`, `js/app.js` interface.

## How CdA is solved
Laps and out-and-backs: the same place must have the same virtual height on every pass, so no altimeter is needed. One-way roads: fitted to the height data. The margin adds up scatter between laps, wind doubt, wind change between legs and altimeter drift. Power meter and Crr errors are reported apart, because they cancel between setups.

## Open points
- Never tried on a real FIT file. The simulator and the solver share one drag formula, so tests cannot reveal an error in that formula.
- Open-Meteo was tested with mocked replies only.
- The rider follows the proportions of the owner's reference photo (position, bike, deep front wheel, disc with arcs). Sponsor logos and likeness are left out on purpose.
- Not tried on a real phone.
