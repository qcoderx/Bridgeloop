"""Fetch the supplementary open datasets BridgeLoop uses alongside the four
challenge datasets, and cache them under data/external/ with a manifest.

Everything here is public, unauthenticated World Bank Open Data (WDI / EdStats).
Run once; the pipeline only reads the cached files, so results are reproducible
offline.

    python3 scripts/fetch_external.py
"""
from __future__ import annotations

import json
import sys
import time
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "external"
BASE = "https://api.worldbank.org/v2"

# indicator code -> (short key used in the panel, human label)
INDICATORS = {
    "SE.SEC.PROG.ZS": ("wb_progression", "Progression to secondary school (%)"),
    "SE.SEC.PROG.FE.ZS": ("wb_progression_f", "Progression to secondary school, female (%)"),
    "SE.SEC.PROG.MA.ZS": ("wb_progression_m", "Progression to secondary school, male (%)"),
    "SE.PRM.CMPT.ZS": ("wb_primary_completion", "Primary completion rate (% of relevant age group)"),
    "SE.PRM.CMPT.FE.ZS": ("wb_primary_completion_f", "Primary completion rate, female (%)"),
    "SE.PRM.CMPT.MA.ZS": ("wb_primary_completion_m", "Primary completion rate, male (%)"),
    "SE.SEC.CMPT.LO.ZS": ("wb_lower_sec_completion", "Lower secondary completion rate (%)"),
    "SE.PRM.UNER.ZS": ("wb_oos_primary_rate", "Children out of school (% of primary school age)"),
    "SE.SEC.UNER.LO.ZS": ("wb_oos_lowersec_rate", "Adolescents out of school (% of lower secondary school age)"),
    "SE.PRM.ENRL.TC.ZS": ("wb_ptr_primary", "Pupil-teacher ratio, primary"),
    "SE.SEC.ENRL.TC.ZS": ("wb_ptr_secondary", "Pupil-teacher ratio, secondary"),
    "SE.XPD.TOTL.GD.ZS": ("wb_edu_spend_gdp", "Government expenditure on education (% of GDP)"),
    "SE.LPV.PRIM": ("wb_learning_poverty", "Learning poverty (% of 10-year-olds unable to read)"),
    "NY.GDP.PCAP.PP.KD": ("wb_gdp_pc_ppp", "GDP per capita, PPP (constant 2021 intl $)"),
    "SP.POP.0014.TO": ("wb_pop_0_14", "Population ages 0-14, total"),
}


def get(url: str, retries: int = 3) -> object:
    last: Exception | None = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "bridgeloop-research/1.0"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:  # network hiccup: back off and retry
            last = e
            time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"failed to fetch {url}: {last}")


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = {"fetched": date.today().isoformat(), "provider": "World Bank Open Data (WDI / EdStats)",
                "licence": "CC BY 4.0", "indicators": {}, "files": []}

    # country metadata: region, income group, capital coordinates
    meta = get(f"{BASE}/country?format=json&per_page=400")
    rows = [
        {
            "iso3": c["id"], "name": c["name"], "region": c["region"]["value"].strip(),
            "income": c["incomeLevel"]["value"], "capital": c["capitalCity"],
            "lat": float(c["latitude"]) if c["latitude"] else None,
            "lon": float(c["longitude"]) if c["longitude"] else None,
        }
        for c in meta[1]
        if c["region"]["value"] != "Aggregates"
    ]
    (OUT / "wb_countries.json").write_text(json.dumps(rows, indent=1))
    manifest["files"].append({"file": "wb_countries.json", "rows": len(rows), "url": f"{BASE}/country"})
    print(f"countries: {len(rows)}")

    records = []
    for code, (key, label) in INDICATORS.items():
        url = f"{BASE}/country/all/indicator/{code}?format=json&per_page=20000&date=1990:2024"
        payload = get(url)
        n = 0
        for r in payload[1] or []:
            if r["value"] is None or not r["countryiso3code"]:
                continue
            records.append({"iso3": r["countryiso3code"], "year": int(r["date"]), "key": key, "value": float(r["value"])})
            n += 1
        manifest["indicators"][key] = {"code": code, "label": label, "observations": n,
                                       "url": f"https://data.worldbank.org/indicator/{code}"}
        print(f"{code:22s} {n:6d} obs")
    (OUT / "wb_indicators.json").write_text(json.dumps(records))
    manifest["files"].append({"file": "wb_indicators.json", "rows": len(records)})
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
