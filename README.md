# Sled Report

Snowmobile go/no-go scores for western riding areas.

- `index.html`, `app.js`, `score.js` — the website (plain HTML/JS, no build step)
- `areas.json` — the riding areas and their SNOTEL stations (add areas here)
- `data.json` — generated snow data (don't edit by hand)
- `scripts/update.mjs` — pulls USDA SNOTEL snowpack and National Weather Service snow forecasts, writes `data.json`
- `.github/workflows/update.yml` — runs the updater every 6 hours on GitHub Actions

## Add an area
Add a line to `areas.json`: an id, name, state, a short description, one or more SNOTEL stations as
`["ID:ST:SNTL", weight]`, and an avalanche center key (see `AVY` in `app.js`) or `null`.
The forecast point and map coordinates come from the highest-weighted station automatically.

## Tip jar
Set `TIP_URL` at the top of `app.js`.

## Test offline
    node test/make-fixtures.mjs
    MOCK_DIR=test/fixtures node scripts/update.mjs

Data: USDA NRCS SNOTEL (public domain), NOAA National Weather Service (public domain). Town search uses OpenStreetMap Nominatim.
