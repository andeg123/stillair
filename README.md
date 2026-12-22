# Stillair

Works out a cyclist's CdA from FIT ride files, in the browser, with the Chung (virtual elevation) method. Files are never uploaded.

Run it locally with `npm start`. Test it with `npm install && npm test`. There is no build step, so GitHub Pages can serve the `main` branch as it is.

Weather and terrain data by [Open-Meteo](https://open-meteo.com/), CC BY 4.0. Weather lookup sends the ride date and a position rounded to about 1 km. Terrain lookup, if chosen, sends points along the route.
