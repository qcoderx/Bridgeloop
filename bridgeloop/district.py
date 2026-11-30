"""Illustrative district generator and country calibration.

ILLUSTRATIVE ONLY. The district reproduces the concept note's §5 scenario
(1,800 expected primary completers, 1,250 secondary places, 3,400 usable surplus
textbooks) so the decision logic can be demonstrated end to end. School names
and locations are fictional. Replace with pilot data before operational use.

The district *is* calibrated to real country evidence: the female transition
penalty and the affordability sensitivity are taken from the selected country's
indicators (or its regional aggregate when country data is missing or stale).
"""
from __future__ import annotations

import hashlib
import json

import numpy as np
import pandas as pd

from . import config

SUBJECTS = ["Mathematics", "English", "Basic Science", "Social Studies"]
PRIMARY_GRADES = ["P4", "P5", "P6"]
SECONDARY_GRADES = ["JSS1", "JSS2", "JSS3"]

# (id, name, x km, y km, completers, female share, poverty index, sdg12 coverage, teacher readiness)
PRIMARY = [
    ("P01", "Riverbend Primary", 12, 10, 200, 0.48, 0.35, 0.62, 0.70),
    ("P02", "Hilltop Primary", 37, 27, 130, 0.47, 0.30, 0.40, 0.55),
    ("P03", "Kora Market Primary", 21, 15, 250, 0.49, 0.22, 0.71, 0.80),
    ("P04", "Eastgate Primary", 33, 12, 180, 0.49, 0.25, 0.50, 0.65),
    ("P05", "Palm Grove Primary", 27, 20, 160, 0.48, 0.28, 0.35, 0.60),
    ("P06", "Stonebridge Primary", 16, 22, 140, 0.46, 0.40, 0.30, 0.50),
    ("P07", "Mile Twelve Primary", 5, 27, 120, 0.44, 0.58, 0.18, 0.45),
    ("P08", "Lakeshore Primary", 42, 8, 110, 0.45, 0.45, 0.25, 0.40),
    ("P09", "Old Mission Primary", 8, 5, 130, 0.45, 0.52, 0.22, 0.55),
    ("P10", "Greenfield Primary", 28, 30, 180, 0.48, 0.33, 0.45, 0.75),
    ("P11", "Sandy Ford Primary", 40, 18, 95, 0.46, 0.42, 0.28, 0.50),
    ("P12", "Cedar Hill Primary", 18, 31, 105, 0.45, 0.47, 0.33, 0.60),
]
# (id, name, x, y, intake capacity, enrolled JSS2, enrolled JSS3, sdg12 coverage, readiness)
SECONDARY = [
    ("S01", "Central Junior Secondary", 22, 17, 340, 318, 296, 0.66, 0.80),
    ("S02", "Eastgate Junior Secondary", 31, 14, 250, 236, 214, 0.48, 0.65),
    ("S03", "Northfield Junior Secondary", 24, 26, 220, 198, 181, 0.38, 0.70),
    ("S04", "Riverside Junior Secondary", 14, 13, 180, 171, 150, 0.29, 0.55),
    ("S05", "Hilltop Community Secondary", 35, 24, 150, 139, 122, 0.42, 0.50),
    ("S06", "Southport Junior Secondary", 25, 7, 110, 96, 88, 0.20, 0.45),
]
DEPOT = ("D01", "District Resource Store", 20, 19)
UNVERIFIED = {"P07", "P11", "S05"}  # schools whose last stock count is unverified

REGION_AGGREGATE = {
    "Sub-Saharan Africa": "SSF", "South Asia": "SAS", "East Asia & Pacific": "EAS",
    "Europe & Central Asia": "ECS", "Latin America & Caribbean": "LCN",
    "Middle East, North Africa, Afghanistan & Pakistan": "MEA", "Middle East & North Africa": "MEA",
    "North America": "NAC",
}
INCOME_AFFORDABILITY = {"Low income": 1.0, "Lower middle income": 0.75, "Upper middle income": 0.45,
                        "High income": 0.2}


# ------------------------------------------------------------------ calibration
def calibrate_all(panel: pd.DataFrame, wb_wide: pd.DataFrame) -> dict:
    """Per-country transition calibration with transparent provenance."""
    out = {}
    meta = panel.drop_duplicates("iso3").set_index("iso3")
    agg = wb_wide.set_index(["iso3", "year"])
    for iso, row in meta.iterrows():
        d = panel[(panel.iso3 == iso) & (panel.year >= 2008)]
        pf = d[["year", "wb_progression_f"]].dropna().tail(1)
        pm = d[["year", "wb_progression_m"]].dropna().tail(1)
        sf = d[["year", "sec_f", "sec_m"]].dropna().tail(1)
        source, year = None, None
        if len(pf) and len(pm):
            f, m = float(pf.iloc[0, 1]), float(pm.iloc[0, 1])
            source, year = "Country progression to secondary, by sex (World Bank)", int(pf.iloc[0, 0])
        elif len(sf):
            f, m = float(sf.iloc[0, 1]), float(sf.iloc[0, 2])
            source, year = "Country secondary NER by sex (challenge dataset)", int(sf.iloc[0, 0])
        else:
            code = REGION_AGGREGATE.get(row.region)
            f = m = None
            if code:
                try:
                    r = agg.loc[code].dropna(subset=["wb_progression_f", "wb_progression_m"]).tail(1)
                    if len(r):
                        f, m = float(r.wb_progression_f.iloc[0]), float(r.wb_progression_m.iloc[0])
                        source, year = f"Regional aggregate ({row.region}) — country data missing", int(r.index[0])
                except KeyError:
                    pass
            if f is None:
                continue
        penalty = max(0.0, 1 - f / m) if m else 0.0
        out[iso] = {
            "female_penalty": round(min(penalty, 0.35), 4),
            "female_rate": round(f, 2), "male_rate": round(m, 2),
            "affordability_scale": INCOME_AFFORDABILITY.get(row.income, 0.75),
            "income": row.income if isinstance(row.income, str) else None,
            "region": row.region if isinstance(row.region, str) else None,
            "source": source, "year": year,
        }
    return out


# ------------------------------------------------------------------ district
def build_district() -> dict:
    rng = np.random.default_rng(config.SEED)
    schools = []
    for sid, name, x, y, comp, fs, pov, cov, ready in PRIMARY:
        schools.append({
            "id": sid, "name": name, "type": "primary", "x": x, "y": y,
            "completers": comp, "female_share": fs, "poverty": pov,
            "enrolment": {"P4": int(comp * 1.12), "P5": int(comp * 1.06), "P6": comp},
            "sdg12_coverage": cov, "teacher_readiness": ready, "stock_verified": sid not in UNVERIFIED,
            "learning_need": round(float(np.clip(0.25 + pov * 0.9 + rng.normal(0, 0.05), 0.1, 0.95)), 3),
            "utilisation": round(float(np.clip(0.93 - pov * 0.35 + rng.normal(0, 0.03), 0.6, 0.97)), 3),
        })
    for sid, name, x, y, cap, e2, e3, cov, ready in SECONDARY:
        schools.append({
            "id": sid, "name": name, "type": "secondary", "x": x, "y": y, "capacity": cap,
            "enrolment": {"JSS1": cap, "JSS2": e2, "JSS3": e3},
            "sdg12_coverage": cov, "teacher_readiness": ready, "stock_verified": sid not in UNVERIFIED,
            "learning_need": round(float(np.clip(0.35 + (1 - cov) * 0.4 + rng.normal(0, 0.05), 0.1, 0.95)), 3),
            "utilisation": round(float(np.clip(0.88 + rng.normal(0, 0.04), 0.6, 0.97)), 3),
        })
    depot = {"id": DEPOT[0], "name": DEPOT[1], "type": "depot", "x": DEPOT[2], "y": DEPOT[3]}

    batches = _inventory(schools, rng)
    kits = _shared_kits()
    district = {
        "name": config.DISTRICT["name"], "illustrative": True,
        "extent_km": list(config.DISTRICT["extent_km"]),
        "schools": schools, "depot": depot, "batches": batches, "kits": kits,
        "subjects": SUBJECTS,
    }
    district["inputs_hash"] = hashlib.sha256(json.dumps(district, sort_keys=True).encode()).hexdigest()[:12]
    return district


def _grades(s):
    return PRIMARY_GRADES if s["type"] == "primary" else SECONDARY_GRADES


def _inventory(schools: list, rng) -> list:
    """Textbook batches with resource passports.

    Stock ratios are drawn so some schools hold surplus and others shortages;
    the depot holds older stock. Total usable surplus is then calibrated to the
    concept-note figure (3,400) by scaling the depot."""
    batches = []
    n = 0
    year_now = 2026

    def passport(bid, school, subject, grade, qty, cond, edition, acquired, moved_from=None):
        hist = [{"date": f"{acquired}-01", "event": "Procured", "detail": f"{edition.title()} edition, {qty} copies",
                 "location": school}]
        cycles = year_now - acquired
        if moved_from:
            hist.append({"date": f"{acquired + 2}-09", "event": "Transferred", "detail": f"Received from {moved_from}",
                         "location": school})
        if cond["C"] > 0 and acquired < 2022:
            hist.append({"date": f"{acquired + 3}-04", "event": "Condition audit",
                         "detail": f"{cond['C']} copies flagged repairable", "location": school})
        hist.append({"date": "2026-09", "event": "Stock count",
                     "detail": f"A {cond['A']} · B {cond['B']} · C {cond['C']} · D {cond['D']}", "location": school})
        return hist, int(cycles)

    for s in schools:
        for grade in _grades(s):
            demand = s["enrolment"][grade]
            for subject in SUBJECTS:
                ratio = float(np.clip(rng.lognormal(mean=np.log(1.04), sigma=0.24), 0.5, 1.7))
                total = int(round(demand * ratio))
                p = rng.dirichlet([14, 6, 2.2, 0.8])
                cond = dict(zip("ABCD", np.floor(p * total).astype(int).tolist()))
                cond["A"] += total - sum(cond.values())
                edition = "legacy" if rng.random() < 0.14 else "current"
                acquired = int(rng.integers(2017, 2025))
                n += 1
                bid = f"BL-{s['id']}-{subject[:3].upper()}-{grade}-{n:04d}"
                moved = None
                if rng.random() < 0.18:
                    moved = rng.choice([o["name"] for o in schools if o["id"] != s["id"]])
                hist, cycles = passport(bid, s["name"], subject, grade, total, cond, edition, acquired, moved)
                batches.append({"id": bid, "school": s["id"], "subject": subject, "grade": grade,
                                "edition": edition, "condition": cond, "in_use": min(demand, cond["A"] + cond["B"]),
                                "acquired": acquired, "reuse_cycles": cycles, "history": hist})

    # depot stock: older, mixed editions, all secondary + P6 grades
    depot_seed = []
    for grade in SECONDARY_GRADES + ["P5", "P6"]:
        for subject in SUBJECTS:
            edition = "current" if rng.random() < 0.6 else "legacy"
            depot_seed.append((grade, subject, edition, float(rng.uniform(0.5, 1.5))))
    current_surplus = _usable_surplus(batches, schools)
    target = config.DISTRICT["usable_surplus_textbooks"]
    remaining = max(target - current_surplus, 0)
    wsum = sum(w for *_, w in depot_seed)
    depot_qty = [int(round(remaining * w / wsum)) for *_, w in depot_seed]
    depot_qty[-1] += remaining - sum(depot_qty)
    for (grade, subject, edition, _), usable in zip(depot_seed, depot_qty):
        a = int(round(usable * 0.55))
        b = usable - a
        c = int(round(usable * 0.22))
        d = int(round(usable * 0.08))
        n += 1
        cond = {"A": a, "B": b, "C": c, "D": d}
        bid = f"BL-D01-{subject[:3].upper()}-{grade}-{n:04d}"
        acquired = int(rng.integers(2016, 2023))
        hist, cycles = passport(bid, DEPOT[1], subject, grade, a + b + c + d, cond, edition, acquired)
        batches.append({"id": bid, "school": "D01", "subject": subject, "grade": grade, "edition": edition,
                        "condition": cond, "in_use": 0, "acquired": acquired, "reuse_cycles": cycles,
                        "history": hist})
    return batches


def _usable_surplus(batches: list, schools: list) -> int:
    dem = {(s["id"], g): s["enrolment"][g] for s in schools for g in _grades(s)}
    tot = 0
    for b in batches:
        usable = b["condition"]["A"] + b["condition"]["B"]
        d = dem.get((b["school"], b["grade"]), 0)
        tot += max(0, usable - d)
    return tot


def _shared_kits() -> list:
    """Intermittent-use resources that can be SHAREd on rotation."""
    kits = []
    for i, (owner, kind) in enumerate([("S01", "Science practical kit"), ("S01", "Science practical kit"),
                                       ("S02", "Science practical kit"), ("D01", "Atlas & map set"),
                                       ("D01", "Atlas & map set"), ("P03", "Atlas & map set")]):
        kits.append({"id": f"KIT-{i + 1:02d}", "kind": kind, "owner": owner, "slots_per_term": 4,
                     "owner_slots": 0 if owner == "D01" else 1, "condition": "A" if i % 3 else "B"})
    return kits
