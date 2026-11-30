"""Harmonised country-year panel.

Joins the four challenge datasets with the World Bank supplement on
(iso3, year) and derives the indicators the rest of the framework reasons with.
Caveats are attached to derived fields, because several of them are easy to
misread (e.g. the primary-secondary enrolment gap is NOT a dropout rate)."""
from __future__ import annotations

import numpy as np
import pandas as pd

from . import sources

DERIVED_CAVEATS = {
    "transition_gap": "Difference between primary and secondary net enrolment in the same year. It compares "
                      "different cohorts and is a pressure signal, not a measured dropout rate.",
    "gender_gap_sec": "Female minus male secondary net enrolment (pp). Positive = girls ahead.",
    "oos_total": "Out-of-school children, adolescents and youth of primary + secondary age (count).",
    "wb_progression": "Share of final-grade primary pupils enrolled in secondary the next year (World Bank).",
}


def build_panel() -> tuple[pd.DataFrame, dict]:
    frames, reports = sources.load_challenge()
    wb, meta, manifest = sources.load_wb()

    gender = sources.country_rows(frames["gender_edu_gap.csv"])
    oos = sources.country_rows(frames["out_of_school_children.csv"])
    lays = sources.country_rows(frames["learning_adjusted_years.csv"])
    basic = sources.country_rows(frames["basic_edu_share.csv"])

    key = ["iso3", "year"]
    panel = gender.drop(columns="entity")
    for f in (oos, lays, basic):
        panel = panel.merge(f.drop(columns="entity"), on=key, how="outer")

    countries = set(meta.iso3)
    wb_c = wb[wb.iso3.isin(countries)]
    panel = panel.merge(wb_c, on=key, how="outer")
    panel = panel[panel.iso3.isin(countries)]

    # names: prefer the challenge-data entity names, fall back to World Bank
    names = {}
    for f in (frames["gender_edu_gap.csv"], frames["out_of_school_children.csv"],
              frames["learning_adjusted_years.csv"], frames["basic_edu_share.csv"]):
        for iso, ent in f[["iso3", "entity"]].dropna().itertuples(index=False):
            names.setdefault(iso, ent)
    for iso, nm in meta[["iso3", "name"]].itertuples(index=False):
        names.setdefault(iso, nm)

    panel = derive(panel)
    panel["name"] = panel.iso3.map(names)
    panel = panel.merge(meta[["iso3", "region", "income", "lat", "lon"]], on="iso3", how="left")
    panel = panel.sort_values(key).reset_index(drop=True)

    world = build_world(frames, wb)
    ctx = {"reports": reports, "meta": meta, "manifest": manifest, "world": world, "names": names}
    return panel, ctx


def derive(p: pd.DataFrame) -> pd.DataFrame:
    p = p.copy()
    p["pri_ner"] = p[["pri_f", "pri_m"]].mean(axis=1, skipna=False)
    p["sec_ner"] = p[["sec_f", "sec_m"]].mean(axis=1, skipna=False)
    p["transition_gap"] = p.pri_ner - p.sec_ner
    p["gender_gap_sec"] = p.sec_f - p.sec_m
    p["gender_gap_pri"] = p.pri_f - p.pri_m
    p["gender_gap_sec_abs"] = p.gender_gap_sec.abs()
    p["gender_gap_pri_abs"] = p.gender_gap_pri.abs()
    p["gpi_sec"] = p.sec_f / p.sec_m.replace(0, np.nan)
    p["oos_total"] = p.oos_f + p.oos_m
    p["oos_female_share"] = p.oos_f / p.oos_total.replace(0, np.nan)
    p["oos_total_log"] = np.log10(p.oos_total.clip(lower=1))
    p["oos_per_child_0_14"] = p.oos_total / p.wb_pop_0_14.replace(0, np.nan)
    return p


def build_world(frames: dict, wb: pd.DataFrame) -> dict:
    """Global trend series for the evidence view."""
    g = sources.world_rows(frames["gender_edu_gap.csv"]).sort_values("year")
    o = sources.world_rows(frames["out_of_school_children.csv"]).sort_values("year")
    b = sources.world_rows(frames["basic_edu_share.csv"]).sort_values("year")
    w = wb[wb.iso3 == "WLD"].sort_values("year")

    def series(df, col, digits=2):
        d = df[["year", col]].dropna()
        return [{"year": int(y), "value": round(float(v), digits)} for y, v in d.itertuples(index=False)]

    return {
        "enrolment": {k: series(g, k) for k in ("pri_f", "pri_m", "sec_f", "sec_m", "ter_f", "ter_m")},
        "oos": {"female": series(o, "oos_f", 0), "male": series(o, "oos_m", 0)},
        "formal_edu": series(b, "some_formal_edu", 1),
        "wb": {k: series(w, k) for k in ("wb_progression", "wb_primary_completion", "wb_lower_sec_completion",
                                          "wb_oos_primary_rate", "wb_oos_lowersec_rate") if k in w},
    }


def latest(panel: pd.DataFrame, cols: list, since: int = 2010) -> pd.DataFrame:
    """Latest non-null value per country for each column, with its year."""
    recent = panel[panel.year >= since]
    out = {}
    for c in cols:
        d = recent[["iso3", "year", c]].dropna().sort_values("year").groupby("iso3").tail(1)
        out[c] = d.set_index("iso3")[c]
        out[c + "__year"] = d.set_index("iso3")["year"]
    return pd.DataFrame(out)
