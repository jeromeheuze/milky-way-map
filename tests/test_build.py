"""Tests on small made-up inputs. The numbers are not real astronomy."""

import csv
import gzip
import json
import tempfile
import unittest
from pathlib import Path

from pipeline.build import build, system_filename
from pipeline.fetch import HORIZONS_BODIES

STAR_COLUMNS = ["id", "hip", "hd", "gl", "bf", "proper", "dist", "mag", "ci", "spect", "lum", "x", "y", "z", "bayer", "flam", "con"]
PLANET_COLUMNS = [
    "pl_name", "hostname", "hip_name", "hd_name", "sy_dist", "disc_year",
    "pl_orbper", "pl_orbperlim", "pl_orbper_reflink",
    "pl_orbsmax", "pl_orbsmaxlim", "pl_orbsmax_reflink",
    "pl_orbeccen", "pl_orbeccenlim", "pl_orbeccen_reflink",
    "pl_rade", "pl_radelim", "pl_rade_reflink",
    "pl_bmasse", "pl_bmasselim", "pl_bmasse_reflink", "pl_bmassprov",
]
HORIZONS_TEXT = """ Vol. Mean Radius (km) = 6371.0084
 Mass x10^24 (kg)      = 5.9722+-0.0006
 JDTDB, Calendar Date (TDB), EC, QR, IN, OM, W, Tp, N, MA, TA, A, AD, PR,
$$SOE
2461041.5, A.D. 2026-Jan-01, 0.0167, 0.98, 0, 0, 0, 0, 0.98, 0, 0, 1.0, 1.01, 365.25,
$$EOE
"""


def star(identifier, **values):
    row = {"id": identifier, "dist": "1.3", "mag": "5", "x": "1.3", "y": "0", "z": "0"}
    return {**row, **values}


def planet(name, hostname, **values):
    return {"pl_name": name, "hostname": hostname, "sy_dist": "1.3", **values}


class BuildTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.raw = self.root / "raw"
        self.raw.mkdir()
        self.stars = [
            star("0", proper="Sol", dist="0", x="0", y="0", z="0"),
            star("1", hip="70890", gl="Gl 551", proper="Proxima Centauri"),
            star("2", hd="1000", dist="100000"),
            star("3", gl="Gl 876"),
        ]
        self.planets = [
            planet("Proxima Cen b", "Proxima Cen", hip_name="HIP 70890", pl_orbper="11.2",
                   pl_rade="1.1", pl_rade_reflink="<a>Calculated Value</a>",
                   pl_bmasse="1.07", pl_bmassprov="Msini",
                   pl_orbeccen="0.3", pl_orbeccenlim="1"),
            planet("GJ 876 b", "GJ 876", pl_orbper="61"),
            planet("TRAPPIST-1 b", "TRAPPIST-1"),
        ]

    def run_build(self):
        with gzip.open(self.raw / "hyg_v44.csv.gz", "wt", encoding="utf-8", newline="") as handle:
            writer = csv.DictWriter(handle, STAR_COLUMNS)
            writer.writeheader()
            writer.writerows(self.stars)
        with (self.raw / "pscomppars.csv").open("w", encoding="utf-8", newline="") as handle:
            writer = csv.DictWriter(handle, PLANET_COLUMNS)
            writer.writeheader()
            writer.writerows(self.planets)
        for body in HORIZONS_BODIES:
            (self.raw / f"horizons_{body}.json").write_text(json.dumps({"result": HORIZONS_TEXT}), encoding="utf-8")
        return build(self.raw, self.root / "data", self.root / "ids.json")

    def system(self, star_id):
        return json.loads((self.root / "data" / "systems" / system_filename(star_id)).read_text(encoding="utf-8"))

    def test_stars_without_a_known_distance_are_left_out(self):
        self.assertEqual(self.run_build()["stars"], 3)

    def test_planets_are_matched_by_catalogue_id_and_other_hosts_are_reported(self):
        report = self.run_build()

        self.assertEqual(self.system("star:hip-70890")["planets"][0]["name"], "Proxima Cen b")
        self.assertEqual(self.system("star:gl-876")["planets"][0]["name"], "GJ 876 b")
        self.assertEqual(report["unmatched_hosts"], ["TRAPPIST-1"])

    def test_only_the_primary_matches_with_or_without_its_component_letter(self):
        self.stars.append(star("4", gl="GJ 3473A"))
        self.stars.append(star("5", hip="64797"))
        self.planets = [
            planet("GJ 3473 b", "GJ 3473"),
            planet("HD 115404 A b", "HD 115404 A", hip_name="HIP 64797 A"),
            planet("HD 115404 B b", "HD 115404 B", hip_name="HIP 64797 B"),
        ]
        report = self.run_build()

        self.assertEqual(report["planets"] - 8, 2)
        self.assertEqual(report["unmatched_hosts"], ["HD 115404 B"])

    def test_designations_are_spelled_out_with_the_component_letter(self):
        self.stars.append(star("4", hip="71683", proper="Rigil Kentaurus", gl="Gl 559A", bayer="Alp-1", con="Cen"))
        self.run_build()

        found = self.system("star:hip-71683")["aliases"]
        self.assertIn("Alpha Centauri", found)
        self.assertIn("Alpha Centauri A", found)
        self.assertEqual(self.system("star:sol")["aliases"], ["Sun"])

    def test_a_star_without_a_proper_name_gets_a_readable_one(self):
        self.stars.append(star("4", gl="Gl 820A", bf="61    Cyg", flam="61", con="Cyg"))
        self.run_build()

        self.assertEqual(self.system("star:gl-820a")["name"], "61 Cygni A")

    def test_calculated_values_are_estimates_and_limits_are_dropped(self):
        self.run_build()
        proxima_b = self.system("star:hip-70890")["planets"][0]

        self.assertEqual(proxima_b["orbital_period_days"]["provenance"], "measured")
        self.assertEqual(proxima_b["radius_earth"]["provenance"], "estimated")
        self.assertIsNone(proxima_b["eccentricity"])
        self.assertIsNone(proxima_b["semi_major_axis_au"])

    def test_the_sun_has_eight_planets(self):
        self.run_build()
        planets = self.system("star:sol")["planets"]

        self.assertEqual(len(planets), 8)
        self.assertEqual(planets[2]["radius_earth"]["value"], 1.0)
        self.assertEqual(planets[2]["semi_major_axis_au"]["value"], 1.0)
        self.assertEqual(planets[2]["mass_earth"]["value"], 1.0)

    def test_every_id_is_unique(self):
        self.stars.append(star("4", hd="2000"))
        self.stars.append(star("5", hd="2000"))
        self.run_build()
        index = json.loads((self.root / "data" / "index.json").read_text(encoding="utf-8"))
        identifiers = [entry["id"] for entry in index]

        self.assertEqual(len(identifiers), len(set(identifiers)))

    def test_an_id_survives_the_source_gaining_a_new_catalogue_number(self):
        self.run_build()
        self.stars[3]["hip"] = "113020"
        self.run_build()

        self.assertEqual(self.system("star:gl-876")["cross_references"], ["hip:113020", "gl:876"])


if __name__ == "__main__":
    unittest.main()
