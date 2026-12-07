"""python -m pipeline [fetch | build | all]"""

import sys
from pathlib import Path

from .build import build
from .fetch import fetch

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "raw"
DATA = ROOT / "data"
REGISTRY = ROOT / "id-registry.json"


def main(command: str) -> None:
    if command not in ("fetch", "build", "all"):
        sys.exit(__doc__)
    if command in ("fetch", "all"):
        fetch(RAW)
    if command in ("build", "all"):
        report = build(RAW, DATA, REGISTRY)
        print(
            f"{report['stars']:,} stars, {report['planets']} planets in {report['systems_with_planets']} systems, "
            f"{len(report['unmatched_hosts'])} planet hosts unmatched (see data/report.json)"
        )


main(sys.argv[1] if len(sys.argv) > 1 else "all")
