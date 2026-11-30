"""Run the BridgeLoop framework end to end and write the dashboard data bundle.

    python3 scripts/run_pipeline.py              # full run (trains the forecast models)
    python3 scripts/run_pipeline.py --reuse      # reuse cached forecast outputs
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from bridgeloop import export  # noqa: E402

if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--reuse", action="store_true", help="reuse artifacts/forecast.json if present")
    args = ap.parse_args()
    export.run(reuse_forecast=args.reuse)
