"""Turn the raw source files into index.json, one file per system, and a report."""

import csv
import gzip
import json
import math
import re
import shutil
from pathlib import Path

from .fetch import HORIZONS_BODIES, HORIZONS_EPOCH
from .names import aliases, display_name

LIGHT_YEARS_PER_PARSEC = 3.261563777
EARTH_MASS_KG = 5.9722e24
RADIUS_PC = 100 / LIGHT_YEARS_PER_PARSEC

HYG = "hyg-4.4"
ARCHIVE = "nasa-exoplanet-archive-pscomppars"
HORIZONS = "jpl-horizons"

CREDITS = {
    HYG: "HYG database v4.4, David Nash (astronexus), CC BY-SA 4.0. https://codeberg.org/astronexus/hyg",
    ARCHIVE: (
        "This research has made use of the NASA Exoplanet Archive, which is operated by the California "
        "Institute of Technology, under contract with the National Aeronautics and Space Administration "
        "under the Exoplanet Exploration Program. Citation: Christiansen et al. (2025), Planetary Science "
        "Journal, https://iopscience.iop.org/article/10.3847/PSJ/ade3c2"
    ),
    HORIZONS: "NASA/JPL Solar System Dynamics Group, Horizons On-Line Ephemeris System.",
}

DATA_LICENSE = """# Data license

The MIT license at the top of the repository covers the code, not these files. Each value names its source.

- `hyg-4.4` (stars, including `index.json`): adapted from the HYG database v4.4 by David Nash, licensed
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Changes: limited to 100 light years,
  converted to JSON, names spelled out, values tagged. Share adaptations under the same license.
- `nasa-exoplanet-archive-pscomppars` (exoplanets): from the NASA Exoplanet Archive, which told this project
  that its acknowledgement is all it requires. Keep the acknowledgement and citation in `CREDITS.md` with any copy.
- `jpl-horizons` (solar system planets): from NASA/JPL Horizons. We found no stated terms. Credit NASA/JPL.

No source endorses this project. Values have not been checked against a second source and come with no warranty.
"""


def tagged(value, provenance: str, source: str) -> dict | None:
    """A value with its origin. Missing stays null."""
    if value is None or value == "":
        return None
    return {"value": value, "provenance": provenance, "source": source}


def number(text: str | None) -> float | None:
    try:
        value = float(text)
    except (TypeError, ValueError):
        return None
    return value if math.isfinite(value) else None


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower().replace("+", "-plus-")).strip("-")


def catalogue_key(catalogue: str, identifier: str | None) -> str | None:
    """'HIP 70890', '70890' and 'hip70890' all become 'hip:70890'. Component letters are kept."""
    if not identifier:
        return None
    compact = re.sub(r"\s+", "", identifier).lower()
    compact = re.sub(r"^(hip|hd|gliese|gl|gj)", "", compact)
    return f"{catalogue}:{compact}" if compact else None


class IdRegistry:
    """Our own IDs. Once a catalogue key has an ID, rebuilds reuse it."""

    def __init__(self, path: Path):
        self.path = path
        self.ids: dict[str, str] = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        self.taken: set[str] = set()

    def assign(self, keys: list[str], preferred: str) -> str:
        known = [self.ids[key] for key in keys if key in self.ids and self.ids[key] not in self.taken]
        identifier = known[0] if known else preferred
        suffix = 2
        while identifier in self.taken or (not known and identifier in self.ids.values()):
            identifier = f"{preferred}-{suffix}"
            suffix += 1
        self.taken.add(identifier)
        for key in keys:
            self.ids.setdefault(key, identifier)
        return identifier

    def save(self) -> None:
        self.path.write_text(json.dumps(self.ids, indent=1, sort_keys=True), encoding="utf-8")


def load_stars(path: Path, registry: IdRegistry) -> list[dict]:
    stars = []
    with gzip.open(path, "rt", encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            distance = number(row["dist"])
            position = [number(row[axis]) for axis in ("x", "y", "z")]
            # HYG writes 100000 parsecs when the distance is unknown, which the radius also excludes.
            if distance is None or distance > RADIUS_PC or None in position:
                continue

            cross_references = [
                key
                for key in (
                    catalogue_key("hip", row.get("hip")),
                    catalogue_key("hd", row.get("hd")),
                    catalogue_key("gl", row.get("gl")),
                )
                if key
            ]
            is_sun = row.get("proper") == "Sol"
            if is_sun:
                preferred = "star:sol"
            elif cross_references:
                preferred = "star:" + slug(cross_references[0])
            else:
                preferred = f"star:hyg-{row['id']}"
            keys = [preferred] if is_sun else cross_references or [f"hyg:{row['id']}"]

            name = display_name(row)
            stars.append(
                {
                    "id": registry.assign(keys, preferred),
                    "name": name,
                    "aliases": aliases(row, name),
                    "cross_references": cross_references,
                    "position_pc": tagged([round(axis, 6) for axis in position], "measured", HYG),
                    "distance_ly": tagged(round(distance * LIGHT_YEARS_PER_PARSEC, 3), "estimated", HYG),
                    "apparent_magnitude": tagged(number(row.get("mag")), "measured", HYG),
                    "colour_index": tagged(number(row.get("ci")), "measured", HYG),
                    "spectral_type": tagged(row.get("spect"), "measured", HYG),
                    "luminosity_solar": tagged(number(row.get("lum")), "estimated", HYG),
                    "planets": [],
                }
            )
    return stars


def archive_value(row: dict, column: str) -> dict | None:
    """Limits are not measurements, so they are dropped. Calculated values are marked estimated."""
    value = number(row.get(column))
    if value is None or (number(row.get(f"{column}lim")) or 0) != 0:
        return None
    calculated = "calculated" in (row.get(f"{column}_reflink") or "").lower()
    if column == "pl_bmasse" and "relationship" in (row.get("pl_bmassprov") or "").lower():
        calculated = True
    return tagged(value, "estimated" if calculated else "measured", ARCHIVE)


def find_star(by_key: dict[str, dict], key: str | None) -> dict | None:
    """Exact match first. The primary is written both with and without 'A', so those two are the same star.
    Other component letters never fall back."""
    if key is None:
        return None
    alternative = key[:-1] if re.search(r"\da$", key) else f"{key}a" if key[-1].isdigit() else None
    return by_key.get(key) or by_key.get(alternative)


def load_exoplanets(path: Path, stars: list[dict], registry: IdRegistry) -> list[str]:
    """Attach planets to stars by catalogue ID only. Returns the hosts that matched nothing."""
    by_key: dict[str, dict] = {}
    for star in stars:
        for key in star["cross_references"]:
            by_key.setdefault(key, star)

    unmatched: set[str] = set()
    with path.open(encoding="utf-8", newline="") as handle:
        for row in sorted(csv.DictReader(handle), key=lambda item: item["pl_name"]):
            distance = number(row.get("sy_dist"))
            if distance is None or distance > RADIUS_PC:
                continue
            hostname = row["hostname"]
            gliese = hostname if re.match(r"^(GJ|Gl|Gliese)\s*\d", hostname) else None
            keys = (
                catalogue_key("hip", row.get("hip_name")),
                catalogue_key("hd", row.get("hd_name")),
                catalogue_key("gl", gliese),
            )
            star = next((found for key in keys if (found := find_star(by_key, key))), None)
            if star is None:
                unmatched.add(hostname)
                continue

            name_key = "planet-name:" + row["pl_name"]
            mass = archive_value(row, "pl_bmasse")
            discovered = number(row.get("disc_year"))
            star["planets"].append(
                {
                    "id": registry.assign([name_key], "planet:" + slug(row["pl_name"])),
                    "name": row["pl_name"],
                    "discovery_year": tagged(int(discovered) if discovered else None, "measured", ARCHIVE),
                    "orbital_period_days": archive_value(row, "pl_orbper"),
                    "semi_major_axis_au": archive_value(row, "pl_orbsmax"),
                    "eccentricity": archive_value(row, "pl_orbeccen"),
                    "radius_earth": archive_value(row, "pl_rade"),
                    "mass_earth": mass,
                    "mass_kind": (row.get("pl_bmassprov") or None) if mass else None,
                }
            )
    return sorted(unmatched)


def parse_horizons(result: str) -> dict:
    """Pull the first element set, mean radius and mass out of the Horizons text response."""
    lines = result.splitlines()
    start = lines.index("$$SOE")
    header = next(line for line in reversed(lines[:start]) if "JDTDB" in line)
    columns = [column.strip() for column in header.split(",")]
    values = dict(zip(columns, (value.strip() for value in lines[start + 1].split(","))))
    radius = re.search(r"mean\s+radius[^=\n]*=\s*([\d.]+)", result, re.IGNORECASE)
    # The power of ten differs between planets: "Mass x10^23 (kg) = 3.302", "Mass x 10^26 (kg) = 18.9819".
    mass = re.search(r"mass\s*x\s*10\^(\d+)\s*\(kg\)\s*=\s*([\d.]+)", result, re.IGNORECASE)
    return {
        "mass_kg": float(mass.group(2)) * 10 ** int(mass.group(1)) if mass else None,
        "eccentricity": float(values["EC"]),
        "semi_major_axis_au": float(values["A"]),
        "orbital_period_days": float(values["PR"]),
        "radius_km": float(radius.group(1)) if radius else None,
    }


def load_solar_system(raw_directory: Path, sun: dict, registry: IdRegistry) -> None:
    for body, name in HORIZONS_BODIES.items():
        response = json.loads((raw_directory / f"horizons_{body}.json").read_text(encoding="utf-8"))
        elements = parse_horizons(response["result"])
        radius_km = elements["radius_km"]
        mass_kg = elements["mass_kg"]
        sun["planets"].append(
            {
                "id": registry.assign([f"horizons:{body}"], "planet:" + slug(name)),
                "name": name,
                "elements_epoch": HORIZONS_EPOCH[0],
                "orbital_period_days": tagged(elements["orbital_period_days"], "estimated", HORIZONS),
                "semi_major_axis_au": tagged(elements["semi_major_axis_au"], "estimated", HORIZONS),
                "eccentricity": tagged(elements["eccentricity"], "estimated", HORIZONS),
                "radius_earth": tagged(round(radius_km / 6371.0084, 5) if radius_km else None, "measured", HORIZONS),
                "mass_earth": tagged(round(mass_kg / EARTH_MASS_KG, 5) if mass_kg else None, "measured", HORIZONS),
                "mass_kind": "Mass" if mass_kg else None,
            }
        )


def write_json(path: Path, content) -> None:
    path.write_text(json.dumps(content, ensure_ascii=False, indent=1), encoding="utf-8")


def system_filename(star_id: str) -> str:
    return star_id.replace(":", "-") + ".json"


def build(raw_directory: Path, output_directory: Path, registry_path: Path) -> dict:
    registry = IdRegistry(registry_path)
    stars = load_stars(raw_directory / "hyg_v44.csv.gz", registry)
    sun = next((star for star in stars if star["id"] == "star:sol"), None)
    if sun is None:
        raise RuntimeError("Sol is missing from the star list")
    unmatched = load_exoplanets(raw_directory / "pscomppars.csv", stars, registry)
    load_solar_system(raw_directory, sun, registry)
    stars.sort(key=lambda star: (star["distance_ly"]["value"], star["id"]))

    systems = output_directory / "systems"
    if systems.exists():
        shutil.rmtree(systems)
    systems.mkdir(parents=True)

    index = []
    for star in stars:
        planets = star["planets"]
        write_json(systems / system_filename(star["id"]), {**star, "planets": planets})
        index.append(
            {
                "id": star["id"],
                "name": star["name"],
                "aliases": star["aliases"],
                "position_pc": star["position_pc"],
                "apparent_magnitude": star["apparent_magnitude"],
                "colour_index": star["colour_index"],
                "planet_count": len(planets),
            }
        )
    write_json(output_directory / "index.json", index)

    report = {
        "stars": len(stars),
        "systems_with_planets": sum(1 for star in stars if star["planets"]),
        "planets": sum(len(star["planets"]) for star in stars),
        "unmatched_hosts": unmatched,
    }
    write_json(output_directory / "report.json", report)
    (output_directory / "CREDITS.md").write_text(
        "# Credits\n\n" + "".join(f"- {text}\n" for text in CREDITS.values()), encoding="utf-8"
    )
    (output_directory / "LICENSE.md").write_text(DATA_LICENSE, encoding="utf-8")
    registry.save()
    return report
