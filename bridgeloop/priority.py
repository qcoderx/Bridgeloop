"""Education Priority Index (EPI) — transparent geographic prioritisation.

Method
------
1. Snapshot: latest observation per country per indicator (since 2008), with
   the observation year retained for an evidence-recency score.
2. Each indicator becomes a 0-100 need score via its percentile rank across
   countries, oriented so higher always means more need.
3. Domain score = mean of its available indicator scores.
4. Composite = weighted mean of available domain scores (weights re-normalised
   over the domains a country has evidence for; >= 3 domains required).
5. Robustness: 2,000 Dirichlet draws around the base weights; we report each
   country's rank interval (P5-P95). Ranks that hold across plausible weightings
   are decision-grade; volatile ones are flagged.

The index tells planners *where to look*. It does not identify schools,
individuals or causes — see the safeguards in the methodology view.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from . import config
from .panel import latest

LENS = {
    "access": "Basic access & enrolment drives",
    "progression": "Secondary capacity & transition support",
    "equity": "Gender-targeted retention",
    "learning": "Learning quality & materials",
    "out_of_school": "Re-entry & second-chance pathways",
    "momentum": "Stalling trajectory — investigate",
}

INDICATOR_LABELS = {
    "no_formal_edu": "Population with no formal education (%)",
    "pri_ner": "Primary net enrolment (%)",
    "wb_oos_primary_rate": "Out-of-school rate, primary age (%)",
    "transition_gap": "Primary - secondary NER gap (pp)",
    "wb_progression": "Progression to secondary (%)",
    "sec_ner_2030": "Projected secondary NER, 2030 (%)",
    "gender_gap_sec_abs": "Gender gap, secondary NER (|pp|)",
    "gender_gap_pri_abs": "Gender gap, primary NER (|pp|)",
    "lays": "Learning-adjusted years of school",
    "wb_learning_poverty": "Learning poverty (%)",
    "oos_total_log": "Out-of-school children (log10 count)",
    "wb_oos_lowersec_rate": "Out-of-school rate, lower-secondary age (%)",
    "sec_ner_delta_2030": "Projected change in secondary NER to 2030 (pp)",
}


def build(panel: pd.DataFrame, fc_summary: dict, weights: dict | None = None) -> dict:
    domains = config.PRIORITY_DOMAINS
    weights = weights or {k: v["weight"] for k, v in domains.items()}
    ind_cols = sorted({i for d in domains.values() for i in d["indicators"]})
    obs_cols = [c for c in ind_cols if c in panel.columns]
    snap = latest(panel, obs_cols, since=2008)

    fc = pd.DataFrame.from_dict(fc_summary, orient="index")
    for c in ("sec_ner_2030", "sec_ner_delta_2030"):
        snap[c] = fc[c] if c in fc else np.nan
        snap[c + "__year"] = fc.get("forecast_year")
    snap = snap.dropna(how="all", subset=ind_cols)

    # 0-100 need scores
    scores = pd.DataFrame(index=snap.index)
    for d in domains.values():
        for ind, sign in d["indicators"].items():
            v = snap[ind]
            r = v.rank(pct=True) * 100
            scores[ind] = r if sign > 0 else (100 - r + 100 / v.notna().sum())
    scores = scores.clip(0, 100)

    dom = pd.DataFrame(index=snap.index)
    for k, d in domains.items():
        dom[k] = scores[list(d["indicators"])].mean(axis=1, skipna=True)
    keys = list(domains)
    D = dom[keys].to_numpy()
    mask = ~np.isnan(D)
    n_dom = mask.sum(axis=1)
    ranked = n_dom >= config.PRIORITY_MIN_DOMAINS

    w = np.array([weights[k] for k in keys])
    composite = _composite(D, mask, w[None, :])[:, 0]

    # evidence strength: completeness x recency
    years = snap[[c + "__year" for c in ind_cols]].to_numpy(dtype=float)
    have = ~np.isnan(years)
    completeness = have.sum(axis=1) / len(ind_cols)
    recency = np.nanmean(np.where(have, np.exp(-(2024 - years) / 12.0), np.nan), axis=1)
    evidence = np.clip(0.6 * completeness + 0.4 * np.nan_to_num(recency), 0, 1)

    # robustness
    rng = np.random.default_rng(config.SEED)
    W = rng.dirichlet(w * config.PRIORITY_DIRICHLET_CONCENTRATION, size=config.PRIORITY_SENSITIVITY_DRAWS)
    R = np.where(ranked[:, None], _composite(D, mask, W), np.nan)
    ranks = pd.DataFrame(R).rank(ascending=False, axis=0).to_numpy()
    with np.errstate(all="ignore"):
        safe = np.where(ranked[:, None], ranks, 0.0)
        rank_p5, rank_p50, rank_p95 = (np.percentile(safe, q, axis=1) for q in (5, 50, 95))

    order = pd.Series(np.where(ranked, composite, np.nan), index=snap.index).rank(ascending=False)
    n_ranked = int(ranked.sum())
    pct = 100 * (1 - (order - 1) / max(n_ranked - 1, 1))

    def tier(p):
        if np.isnan(p):
            return "Data gap"
        for cut, name in config.PRIORITY_TIERS:
            if p >= cut:
                return name
        return "Watch"

    rows = []
    for i, iso in enumerate(snap.index):
        ds = {k: (None if np.isnan(D[i, j]) else round(float(D[i, j]), 1)) for j, k in enumerate(keys)}
        avail = {k: ds[k] for k in keys if ds[k] is not None and weights[k] > 0}
        driver = max(avail, key=lambda k: (avail[k], weights[k])) if avail else None
        ind = {}
        for c in ind_cols:
            v = snap.at[iso, c]
            if pd.notna(v):
                ind[c] = {"value": round(float(v), 2), "year": int(snap.at[iso, c + "__year"])
                          if pd.notna(snap.at[iso, c + "__year"]) else None,
                          "score": round(float(scores.at[iso, c]), 1)}
        rows.append({
            "iso3": iso,
            "domains": ds,
            "composite": None if not ranked[i] else round(float(composite[i]), 2),
            "rank": None if not ranked[i] else int(order[iso]),
            "rank_p5": None if not ranked[i] else int(rank_p5[i]),
            "rank_p95": None if not ranked[i] else int(rank_p95[i]),
            "rank_median": None if not ranked[i] else float(rank_p50[i]),
            "percentile": None if not ranked[i] else round(float(pct[iso]), 1),
            "tier": tier(pct[iso]) if ranked[i] else "Data gap",
            "domains_covered": int(n_dom[i]),
            "evidence": round(float(evidence[i]), 3),
            "driver": driver,
            "lens": LENS.get(driver) if driver else None,
            "indicators": ind,
        })
    rows.sort(key=lambda r: (r["rank"] is None, r["rank"] or 0))
    return {
        "weights": weights,
        "domains": {k: {"label": d["label"], "question": d["question"], "weight": weights[k],
                        "indicators": [{"key": i, "label": INDICATOR_LABELS[i], "direction": s}
                                       for i, s in d["indicators"].items()],
                        "lens": LENS[k]} for k, d in domains.items()},
        "n_ranked": n_ranked,
        "n_data_gap": int((~ranked).sum()),
        "countries": rows,
        "sensitivity": {"draws": config.PRIORITY_SENSITIVITY_DRAWS,
                        "concentration": config.PRIORITY_DIRICHLET_CONCENTRATION},
    }


def _composite(D: np.ndarray, mask: np.ndarray, W: np.ndarray) -> np.ndarray:
    """Weighted mean over available domains for each weight row. Returns (n, draws)."""
    Df = np.nan_to_num(D)
    num = np.einsum("nd,kd->nk", Df, W)
    den = np.einsum("nd,kd->nk", mask.astype(float), W)
    with np.errstate(invalid="ignore", divide="ignore"):
        return num / den
