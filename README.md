# Milky Way map

A map of the stars within 100 light years, their known planets and our solar system, built from public astronomy data, with the origin of every value recorded. Meant for games and education.

Every value is tagged `measured` or `estimated` and names its source. (`generated` is reserved for invented content; there is none yet.) Missing values stay `null`.

**Early work.** This repository holds code only. No astronomy data is included: you build it on your own machine from the original sources.

## Build and view

Python 3.11 or newer, no extra packages.

```
python -m pipeline all
python -m http.server 8020 --bind 127.0.0.1
```

Then open http://127.0.0.1:8020/demo/

The first command downloads about 14 MB. The viewer loads three.js from jsDelivr, so it needs a connection.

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
| `raw/`, `data/` | Created by the pipeline, not in git |
| `id-registry.json` | Created by the pipeline to keep IDs stable on your machine; not in git yet |

## Data sources and their terms

The MIT license in `LICENSE` covers the code only. The data you build keeps its sources' terms.

- **[HYG 4.4](https://codeberg.org/astronexus/hyg)**, David Nash: CC BY-SA 4.0. Credit it, and share adapted data the same way.
- **[NASA Exoplanet Archive](https://exoplanetarchive.ipac.caltech.edu/docs/acknowledge.html)**: asks for its acknowledgement and a citation. Permission to redistribute has been asked and not yet answered.
- **[JPL Horizons](https://ssd-api.jpl.nasa.gov/doc/horizons.html)**: credit NASA/JPL.

Gaia data is not used. It is licensed for non-commercial use.
