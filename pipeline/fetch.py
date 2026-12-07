"""Download the raw source files and record where each one came from."""

import hashlib
import json
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

HYG_URL = "https://codeberg.org/astronexus/hyg/media/branch/main/data/hyg/CURRENT/hyg_v44.csv.gz"
HYG_SHA256 = "00b349893b9a53106dd488d8371e8d2fa586043e500bb3cdb8bff3931682197d"

# A little beyond 100 light years, so nothing on the boundary is lost before matching.
EXOPLANET_QUERY = (
    "select pl_name,hostname,hip_name,hd_name,sy_dist,disc_year,"
    "pl_orbper,pl_orbperlim,pl_orbper_reflink,"
    "pl_orbsmax,pl_orbsmaxlim,pl_orbsmax_reflink,"
    "pl_orbeccen,pl_orbeccenlim,pl_orbeccen_reflink,"
    "pl_rade,pl_radelim,pl_rade_reflink,"
    "pl_bmasse,pl_bmasselim,pl_bmasse_reflink,pl_bmassprov "
    "from pscomppars where sy_dist <= 31.5"
)
EXOPLANET_URL = "https://exoplanetarchive.ipac.caltech.edu/TAP/sync?" + urllib.parse.urlencode(
    {"query": EXOPLANET_QUERY, "format": "csv"}
)

HORIZONS_BODIES = {
    "199": "Mercury",
    "299": "Venus",
    "399": "Earth",
    "499": "Mars",
    "599": "Jupiter",
    "699": "Saturn",
    "799": "Uranus",
    "899": "Neptune",
}
HORIZONS_EPOCH = ("2026-01-01", "2026-01-02")


def horizons_url(body: str) -> str:
    """Orbital elements of one planet around the Sun, at a fixed date."""
    parameters = {
        "format": "json",
        "COMMAND": f"'{body}'",
        "OBJ_DATA": "YES",
        "MAKE_EPHEM": "YES",
        "EPHEM_TYPE": "ELEMENTS",
        "CENTER": "'500@10'",
        "START_TIME": f"'{HORIZONS_EPOCH[0]}'",
        "STOP_TIME": f"'{HORIZONS_EPOCH[1]}'",
        "STEP_SIZE": "'2 d'",
        "OUT_UNITS": "'AU-D'",
        "CSV_FORMAT": "YES",
    }
    return "https://ssd.jpl.nasa.gov/api/horizons.api?" + urllib.parse.urlencode(parameters)


def sources() -> list[dict]:
    listed = [
        {"file": "hyg_v44.csv.gz", "url": HYG_URL, "version": "4.4", "sha256": HYG_SHA256},
        {"file": "pscomppars.csv", "url": EXOPLANET_URL, "version": "live"},
    ]
    for body in HORIZONS_BODIES:
        listed.append({"file": f"horizons_{body}.json", "url": horizons_url(body), "version": "api"})
    return listed


def fetch(raw_directory: Path) -> None:
    raw_directory.mkdir(parents=True, exist_ok=True)
    manifest = []
    for source in sources():
        request = urllib.request.Request(source["url"], headers={"User-Agent": "star-map-pipeline"})
        with urllib.request.urlopen(request, timeout=120) as response:
            content = response.read()
        checksum = hashlib.sha256(content).hexdigest()
        if "sha256" in source and checksum != source["sha256"]:
            raise RuntimeError(f"{source['file']}: checksum does not match, nothing was saved for it")
        (raw_directory / source["file"]).write_bytes(content)
        manifest.append(
            {
                **source,
                "sha256": checksum,
                "bytes": len(content),
                "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            }
        )
        print(f"fetched {source['file']} ({len(content):,} bytes)")
    (raw_directory / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
