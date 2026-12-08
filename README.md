# ROC Star Chart

Real stars and planets for games and education, from [Spaceship Adventures](https://spaceshipadventures.com).

**[Try the live demo](https://jeromeheuze.github.io/roc-star-chart/demo/)**

A map of the stars within 100 light years, their known planets and our solar system, built from public astronomy data, with the origin of every value recorded.

Every value is tagged `measured` or `estimated` and names its source. (`generated` is reserved for invented content; there is none yet.) Missing values stay `null`.

**Early work.** The built data is in `data/` (sources downloaded 2026-12-06), so you can use it without building anything. See [its license](data/LICENSE.md) and [credits](data/CREDITS.md).

## Build and view

Python 3.11 or newer, no extra packages.

To view the included data:

```
python -m http.server 8020 --bind 127.0.0.1
```

Then open http://127.0.0.1:8020/demo/

To rebuild it from the original sources (downloads about 14 MB):

```
python -m pipeline all
```

The viewer loads three.js from jsDelivr, so it needs a connection.

## What it does

- Zooms from the solar neighbourhood to a star system to a planet.
- Searches by name or catalogue number.
- Draws only what the data supports, and says when a picture is an illustration.

## Limits

- Not a complete census. Faint stars are missing.
- Planets whose host star has no match in HYG are left out and listed in `data/report.json`.
- Orbit tilt, direction and current position are not in the data.
- Values have not been checked against a second source.

## Tests

```
python -m unittest
node --test demo/*.test.mjs
```

## Folders

| Path | Contents |
|---|---|
| `pipeline/` | Fetch and build scripts |
| `demo/` | Web viewer |
| `schema/` | JSON Schema for a system file (not yet checked automatically) |
| `data/` | Built data: `index.json`, one file per star in `systems/`, a build report |
| `id-registry.json` | Keeps IDs stable across rebuilds |
| `raw/` | Downloads made by the pipeline, not in git |

## Data sources and their terms

The MIT license in `LICENSE` covers the code only. The data keeps its sources' terms, set out in [data/LICENSE.md](data/LICENSE.md). This includes `id-registry.json`, which is built from the same catalogues.

- **[HYG 4.4](https://codeberg.org/astronexus/hyg)**, David Nash: CC BY-SA 4.0. Credit it, and share adapted data the same way.
- **[NASA Exoplanet Archive](https://exoplanetarchive.ipac.caltech.edu/docs/acknowledge.html)**: its acknowledgement is all it requires to use the data in this dataset. The acknowledgement and citation are in [data/CREDITS.md](data/CREDITS.md).
- **[JPL Horizons](https://ssd-api.jpl.nasa.gov/doc/horizons.html)**: credit NASA/JPL.

Gaia data is not used. It is licensed for non-commercial use.
