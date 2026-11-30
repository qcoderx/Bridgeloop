"""Attach ISO3 codes to the world-atlas 110m TopoJSON for the dashboard map.

    python3 scripts/build_world.py   (after `npm install` in dashboard/)
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NM = ROOT / "dashboard" / "node_modules"
codes = json.loads((NM / "i18n-iso-countries" / "codes.json").read_text())
num2a3 = {c[2]: c[1] for c in codes}
topo = json.loads((NM / "world-atlas" / "countries-110m.json").read_text())
NAME_FALLBACK = {"Kosovo": "XKX", "Somaliland": "SOM", "N. Cyprus": "CYP"}
geoms = topo["objects"]["countries"]["geometries"]
missing = []
for g in geoms:
    iso = num2a3.get(str(g.get("id", "")).zfill(3)) or NAME_FALLBACK.get(g["properties"].get("name"))
    if not iso:
        missing.append(g["properties"].get("name"))
    g["properties"] = {"iso3": iso, "name": g["properties"].get("name")}
    g.pop("id", None)
del topo["objects"]["land"]
(ROOT / "dashboard" / "src" / "data" / "world.json").write_text(json.dumps(topo, separators=(",", ":")))
print(f"{len(geoms)} geometries, unmapped: {missing}")
