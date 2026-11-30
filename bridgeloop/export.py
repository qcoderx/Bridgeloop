"""Run the full framework and write the dashboard data bundle.

Outputs (dashboard/src/data/):
  meta.json      sources, lineage, assumptions, model card facts
  global.json    world trends, country snapshots, priority index, series
  forecast.json  backtest diagnostics and per-country probabilistic paths
  district.json  district inputs, calibration, transition, engine, kits, impact, ledger

artifacts/reference.json keeps unrounded district results — the TypeScript
port is tested against it (tests/parity.test.ts).
"""
from __future__ import annotations

import json
import math
import time
from dataclasses import asdict
from datetime import datetime, timezone

import pandas as pd

from . import __version__, config, district as D, engine as E, forecast as F, impact as I, kits as K
from . import nigeria as NG, panel as P, priority as PR, sources, transition as T


def _round(o, nd=4):
    if isinstance(o, float):
        if math.isnan(o) or math.isinf(o):
            return None
        return round(o, nd)
    if isinstance(o, dict):
        return {k: _round(v, nd) for k, v in o.items() if not str(k).startswith("_")}
    if isinstance(o, (list, tuple)):
        return [_round(v, nd) for v in o]
    return o


def _write(name: str, obj) -> int:
    config.OUTPUT.mkdir(parents=True, exist_ok=True)
    txt = json.dumps(_round(obj), separators=(",", ":"), ensure_ascii=False)
    (config.OUTPUT / name).write_text(txt)
    return len(txt)


def country_series(panel: pd.DataFrame) -> dict:
    out = {}
    cols = {"oos": ["oos_f", "oos_m"], "lays": ["lays"], "prog": ["wb_progression"],
            "comp": ["wb_primary_completion"], "spend": ["wb_edu_spend_gdp"]}
    for iso, d in panel[panel.year >= 1995].groupby("iso3"):
        rec = {}
        for k, cs in cols.items():
            dd = d[["year"] + cs].dropna()
            if len(dd):
                rec[k] = [[int(r[0])] + [round(float(x), 2) for x in r[1:]] for r in dd.itertuples(index=False)]
        if rec:
            out[iso] = rec
    return out


def run(reuse_forecast: bool = False) -> dict:
    t0 = time.time()
    log = []

    def step(msg):
        log.append(f"[{time.time() - t0:5.1f}s] {msg}")
        print(log[-1], flush=True)

    panel, ctx = P.build_panel()
    step(f"panel: {len(panel):,} country-years, {panel.iso3.nunique()} countries")

    cache = config.ARTIFACTS / "forecast.json"
    if reuse_forecast and cache.exists():
        fc = json.loads(cache.read_text())
        step("forecast: reused cached model outputs")
    else:
        fc = F.run(panel)
        config.ARTIFACTS.mkdir(exist_ok=True)
        cache.write_text(json.dumps(fc))
        step("forecast: trained 12 quantile models + backtests")
    fsum = F.summarise_country(fc)

    pr = PR.build(panel, fsum)
    step(f"priority: {pr['n_ranked']} ranked, {pr['n_data_gap']} data gaps")

    wb_wide, meta_df, manifest = sources.load_wb()
    cal = D.calibrate_all(panel, wb_wide)
    dist = D.build_district()
    cal_iso = config.DISTRICT["calibration_country"]
    # Nigeria: real state and LGA evidence; the demo district is calibrated to
    # the demo state's own survey data instead of 2009 national figures
    ng = NG.build()
    demo = config.NIGERIA["demo_state"]
    if cal_iso == "NGA" and demo in ng["calibration"]:
        cal[f"NGA-{demo}"] = ng["calibration"][demo]
        cal_iso = f"NGA-{demo}"
    tparams = T.default_params(cal.get(cal_iso))
    step(f"nigeria: {len(ng['states'])} states, {ng['priority']['n_ranked']} ranked, "
         f"{len(ng['redistribution']['lgas'])} LGA-level rows, calibration {cal_iso}")
    tr = T.simulate(dist["schools"], tparams)
    eng = E.run(dist, tr)
    kp = K.plan(dist, tr)
    mf = I.measurement_framework(tr, eng, kp)
    led = I.ledger(eng, dist)
    step(f"district: {len(eng['needs'])} needs, {eng['summary']['circular_share']:.0%} circular, "
         f"{kp['summary']['kits_needed']} SDG12 kits")

    # ------------------------------------------------------------------ bundle
    snap = P.latest(panel, ["pri_ner", "sec_ner", "transition_gap", "gender_gap_sec", "gpi_sec", "lays",
                            "oos_total", "oos_female_share", "some_formal_edu", "wb_progression",
                            "wb_learning_poverty", "wb_primary_completion", "wb_edu_spend_gdp"], since=2008)
    meta_c = meta_df.set_index("iso3")
    pri = {c["iso3"]: c for c in pr["countries"]}
    countries = []
    for iso in sorted(set(snap.index) | set(pri)):
        if iso not in meta_c.index:
            continue
        m = meta_c.loc[iso]
        rec = {"iso3": iso, "name": ctx["names"].get(iso, m["name"]), "region": (m["region"] or "").strip(),
               "income": m["income"], "lat": m["lat"], "lon": m["lon"]}
        if iso in snap.index:
            rec["latest"] = {k: (None if pd.isna(v) else (int(v) if k.endswith("__year") else float(v)))
                             for k, v in snap.loc[iso].items()}
        if iso in fsum:
            rec["forecast"] = fsum[iso]
        if iso in pri:
            rec["priority"] = {k: v for k, v in pri[iso].items() if k != "iso3"}
        countries.append(rec)

    world = ctx["world"]
    g = _write("global.json", {
        "world": world, "countries": countries, "priority": {k: v for k, v in pr.items() if k != "countries"},
        "series": country_series(panel),
    })
    f = _write("forecast.json", fc)
    n = _write("nigeria.json", ng)
    d = _write("district.json", {
        "district": dist, "calibration": cal, "calibration_country": cal_iso, "transition_params": tparams,
        "transition": tr, "engine": eng, "kits": kp, "framework": mf, "ledger": led,
        "assumptions": E.default_assumptions(), "kit_params": config.KITS,
    })

    reports = [asdict(r) for r in ctx["reports"]]
    meta = {
        "version": __version__, "assumptions_version": config.ASSUMPTIONS_VERSION,
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "challenge_sources": reports, "external": manifest,
        "config": {"forecast": config.FORECAST, "priority": {k: {"label": v["label"], "weight": v["weight"]}
                                                             for k, v in config.PRIORITY_DOMAINS.items()},
                   "district": config.DISTRICT, "costs": config.COSTS, "engine": config.ENGINE,
                   "kits": config.KITS, "footprint": config.FOOTPRINT},
        "panel": {"country_years": int(len(panel)), "countries": int(panel.iso3.nunique()),
                  "year_min": int(panel.year.min()), "year_max": int(panel.year.max())},
        "log": log,
    }
    m = _write("meta.json", meta)
    (config.ARTIFACTS / "reference.json").write_text(json.dumps(
        {"params": tparams, "transition": tr, "engine_summary": eng["summary"],
         "needs": [{"id": n["id"], "met": n["met"], "cost": n["cost"], "decision": n["decision"],
                    "allocs": [[a["decision"], a["source"], a["qty"], a["cost"]] for a in n["allocations"]]}
                   for n in eng["needs"]],
         "kits": kp["summary"], "circuits": [c["schools"] for c in kp["circuits"]]},
        default=lambda o: None))
    step(f"wrote bundle: global {g / 1e3:.0f} kB · forecast {f / 1e3:.0f} kB · district {d / 1e3:.0f} kB · "
         f"nigeria {n / 1e3:.0f} kB · meta {m / 1e3:.0f} kB")
    return meta
