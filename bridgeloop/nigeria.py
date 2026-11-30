"""Nigeria: state and LGA evidence from the 2024/25 Annual School Census.

What this module answers
------------------------
1. Where is the pressure? A State Priority Index built the same way as the
   country index (percentile need scores, weighted domains, Dirichlet robustness).
2. How much of the shortfall is a distribution problem? Teachers in public
   basic education (primary and JSS) are posted by the state, so between LGAs
   they can be moved. For each state and level we compare every LGA with the
   UBE standard (35 learners per teacher, 35 per classroom). Surplus teachers
   in some LGAs can cover deficits in others (MOVE); whatever is left has to be
   hired (BUY). Classrooms cannot move, so a classroom deficit is a build need.

What it does not claim
----------------------
* Enrolment ratios between levels compare different cohorts in the same year.
  They are capacity signals, not transition or dropout rates.
* Census reporting is incomplete (53.7% of schools nationally). States below
  NIGERIA["min_completeness"] are shown but not ranked.
* Moving teachers between LGAs is a planning option with real costs and limits
  (transfers, housing, security, subject fit). The MOVE share is the ceiling of
  what redeployment could cover, not a forecast of what will happen.
"""
from __future__ import annotations

import json

import numpy as np
import pandas as pd

from . import config

BASIC_LEVELS = ("Primary", "JSS")


def load() -> dict:
    d = config.NIGERIA_DIR / "processed"
    return {
        "state": pd.read_csv(d / "emis_state.csv"),
        "level_sex": pd.read_csv(d / "emis_state_level_sex.csv"),
        "lga": pd.read_csv(d / "emis_lga.csv"),
        "lga_level": pd.read_csv(d / "emis_lga_level.csv"),
        "mics": _load_optional(d / "mics_state.csv"),
        "geo": json.loads((config.NIGERIA_DIR / "raw" / "ng_states_geoboundaries_adm1.geojson").read_text()),
        "manifest": json.loads((config.NIGERIA_DIR / "manifest.json").read_text()),
    }


def _load_optional(path) -> pd.DataFrame | None:
    return pd.read_csv(path) if path.exists() else None


# ------------------------------------------------------------------ indicators
def state_indicators(data: dict) -> pd.DataFrame:
    st = data["state"]
    tot = st[st.ownership == "total"].set_index("state")
    pub = st[st.ownership == "public"].set_index("state")
    out = pd.DataFrame(index=sorted(tot.index))
    out["zone"] = out.index.map(config.NIGERIA["zones"])
    out["completeness_pct"] = tot.completeness_pct
    out["schools_expected"] = tot.schools_expected
    out["schools_submitted"] = tot.schools_submitted
    out["learners"] = tot.learners
    out["teachers"] = tot.teachers
    out["classrooms"] = tot.classrooms
    out["learners_public"] = pub.learners
    out["teachers_public"] = pub.teachers
    out["classrooms_public"] = pub.classrooms
    out["learner_teacher"] = tot.learners / tot.teachers
    out["learner_classroom"] = tot.learners / tot.classrooms
    out["learner_teacher_public"] = pub.learners / pub.teachers
    out["learner_classroom_public"] = pub.learners / pub.classrooms

    # learners by level and sex, all schools
    ls = data["level_sex"]
    ls = ls[ls.ownership == "total"].pivot_table(index="state", columns=["level", "sex"], values="learners",
                                                 aggfunc="sum")

    def lv(level, sex=None):
        if level not in ls.columns.get_level_values(0):
            return pd.Series(np.nan, index=ls.index)
        if sex:
            return ls[(level, sex)] if (level, sex) in ls.columns else pd.Series(np.nan, index=ls.index)
        return ls[level].sum(axis=1, min_count=1)

    pri, jss, sss = lv("Primary"), lv("JSS"), lv("SSS")
    out["primary_learners"] = pri
    out["jss_learners"] = jss
    out["sss_learners"] = sss
    # JSS learners per 100 primary learners: a same-year capacity signal (six
    # primary grades vs three JSS grades, so ~50 is the no-loss benchmark)
    out["jss_per_100_primary"] = 100 * jss / pri.replace(0, np.nan)
    out["female_share_primary"] = 100 * lv("Primary", "female") / pri.replace(0, np.nan)
    out["female_share_jss"] = 100 * lv("JSS", "female") / jss.replace(0, np.nan)
    out["female_share_change_jss"] = out.female_share_jss - out.female_share_primary

    # public basic-education load by level, from the LGA level view
    ll = data["lga_level"]
    for level in BASIC_LEVELS:
        g = ll[ll.level == level].groupby("state").agg(learners=("learners", "sum"),
                                                       teachers=("teachers_implied", "sum"),
                                                       classrooms=("classrooms_implied", "sum"))
        key = level.lower()
        out[f"{key}_learner_teacher"] = g.learners / g.teachers.replace(0, np.nan)
        out[f"{key}_learner_classroom"] = g.learners / g.classrooms.replace(0, np.nan)

    mics = data.get("mics")
    if mics is not None:
        m = mics.set_index("state")
        for c in m.columns:
            out[c] = m[c]

    out["reliable"] = (out.completeness_pct >= config.NIGERIA["min_completeness"]) & out.learners.notna()
    out.index.name = "state"
    return out


# ------------------------------------------------------------------ priority
def priority(ind: pd.DataFrame, weights: dict | None = None) -> dict:
    domains = config.NIGERIA_PRIORITY
    weights = weights or {k: v["weight"] for k, v in domains.items()}
    used = {k: {i: s for i, s in d["indicators"].items() if i in ind.columns and ind[i].notna().any()}
            for k, d in domains.items()}
    ok = ind[ind.reliable]

    scores = pd.DataFrame(index=ind.index, dtype=float)
    for d in used.values():
        for i, sign in d.items():
            v = ok[i]
            r = v.rank(pct=True) * 100
            s = r if sign > 0 else (100 - r + 100 / max(v.notna().sum(), 1))
            scores[i] = s.reindex(ind.index)
    scores = scores.clip(0, 100)

    keys = [k for k in domains if used[k]]
    dom = pd.DataFrame({k: scores[list(used[k])].mean(axis=1, skipna=True) for k in keys}, index=ind.index)
    D = dom.to_numpy()
    mask = ~np.isnan(D)
    ranked = (mask.sum(axis=1) >= config.NIGERIA["min_domains"]) & ind.reliable.to_numpy()
    w = np.array([weights[k] for k in keys])
    comp = _composite(D, mask, w[None, :])[:, 0]

    rng = np.random.default_rng(config.SEED)
    W = rng.dirichlet(w * config.PRIORITY_DIRICHLET_CONCENTRATION, size=config.PRIORITY_SENSITIVITY_DRAWS)
    R = np.where(ranked[:, None], _composite(D, mask, W), np.nan)
    ranks = pd.DataFrame(R).rank(ascending=False, axis=0).to_numpy()
    safe = np.where(ranked[:, None], ranks, 0.0)
    p5, p95 = np.percentile(safe, 5, axis=1), np.percentile(safe, 95, axis=1)
    order = pd.Series(np.where(ranked, comp, np.nan), index=ind.index).rank(ascending=False)

    rows = []
    for i, st in enumerate(ind.index):
        ds = {k: (None if np.isnan(D[i, j]) else round(float(D[i, j]), 1)) for j, k in enumerate(keys)}
        avail = {k: v for k, v in ds.items() if v is not None}
        driver = max(avail, key=lambda k: (avail[k], weights[k])) if avail else None
        rows.append({
            "state": st, "domains": ds,
            "composite": round(float(comp[i]), 2) if ranked[i] else None,
            "rank": int(order[st]) if ranked[i] else None,
            "rank_p5": int(p5[i]) if ranked[i] else None, "rank_p95": int(p95[i]) if ranked[i] else None,
            "status": "ranked" if ranked[i] else ("low reporting" if not ind.reliable.iloc[i] else "data gap"),
            "driver": driver,
            "indicator_scores": {c: round(float(scores.at[st, c]), 1) for c in scores.columns
                                 if pd.notna(scores.at[st, c])},
        })
    rows.sort(key=lambda r: (r["rank"] is None, r["rank"] or 0))
    return {
        "weights": weights,
        "domains": {k: {"label": domains[k]["label"], "question": domains[k]["question"], "weight": weights[k],
                        "indicators": [{"key": i, "label": config.NIGERIA_LABELS[i], "direction": s}
                                       for i, s in used[k].items()]} for k in keys},
        "n_ranked": int(ranked.sum()), "states": rows,
        "min_completeness": config.NIGERIA["min_completeness"],
    }


def _composite(D, mask, W):
    num = np.einsum("nd,kd->nk", np.nan_to_num(D), W)
    den = np.einsum("nd,kd->nk", mask.astype(float), W)
    with np.errstate(invalid="ignore", divide="ignore"):
        return num / den


# ------------------------------------------------------------------ redistribution
def redistribution(data: dict, ind: pd.DataFrame) -> dict:
    """Within-state MOVE vs BUY for public basic-education teachers and
    classrooms, by level, against the UBE standards."""
    std_t = config.NIGERIA["ube_learners_per_teacher"]
    std_c = config.NIGERIA["ube_learners_per_classroom"]
    ll = data["lga_level"]
    ll = ll[ll.level.isin(BASIC_LEVELS) & (ll.learners > 0)].copy()
    ll["teachers_needed"] = np.ceil(ll.learners / std_t)
    ll["classrooms_needed"] = np.ceil(ll.learners / std_c)
    ll["teacher_gap"] = ll.teachers_needed - ll.teachers_implied          # + deficit, - surplus
    ll["classroom_gap"] = ll.classrooms_needed - ll.classrooms_implied

    states, lgas = [], []
    for (st, level), g in ll.groupby(["state", "level"]):
        g = g.dropna(subset=["teachers_implied"])
        if g.empty:
            continue
        deficit = g.teacher_gap.clip(lower=0).sum()
        surplus = (-g.teacher_gap).clip(lower=0).sum()
        movable = min(deficit, surplus)
        # equalisation: spread the state's existing teachers in proportion to
        # learners, so every LGA sits at the state's own ratio (no hires)
        state_ratio = g.learners.sum() / g.teachers_implied.sum()
        fair = g.learners / state_ratio
        to_move_eq = (fair - g.teachers_implied).clip(lower=0).sum()
        c = g.dropna(subset=["classrooms_implied"])
        rec = {
            "state": st, "level": level, "lgas": int(len(g)),
            "learners": int(g.learners.sum()), "teachers": int(g.teachers_implied.sum()),
            "learner_teacher": round(float(g.learners.sum() / g.teachers_implied.sum()), 1),
            "teacher_deficit": int(deficit), "teacher_surplus": int(surplus),
            "teachers_movable": int(movable), "teachers_to_hire": int(deficit - movable),
            "move_share_of_deficit": round(float(movable / deficit), 3) if deficit else None,
            "lgas_in_deficit": int((g.teacher_gap > 0).sum()),
            "equalise_teachers_to_move": int(round(to_move_eq)),
            "equalise_share_of_teachers": round(float(to_move_eq / g.teachers_implied.sum()), 3),
            "equalised_learner_teacher": round(float(state_ratio), 1),
            "spread_ratio": _spread(g),
            "classroom_deficit": int(c.classroom_gap.clip(lower=0).sum()) if len(c) else None,
            # extremes only among LGAs big enough not to be a reporting artefact
            **_extremes(g),
            "completeness_pct": float(ind.at[st, "completeness_pct"]) if st in ind.index else None,
            "reliable": bool(ind.at[st, "reliable"]) if st in ind.index else False,
        }
        states.append(rec)
        for r in g.itertuples(index=False):
            lgas.append({"state": st, "level": level, "lga": r.lga, "lga_id": r.lga_id,
                         "learners": int(r.learners),
                         "learner_teacher": None if pd.isna(r.learner_teacher) else float(r.learner_teacher),
                         "learner_classroom": None if pd.isna(r.learner_classroom) else float(r.learner_classroom),
                         "female_learners_pct": None if pd.isna(r.female_learners_pct) else float(r.female_learners_pct),
                         "teacher_gap": int(r.teacher_gap),
                         "classroom_gap": None if pd.isna(r.classroom_gap) else int(r.classroom_gap),
                         "role": "deficit" if r.teacher_gap > 0 else "surplus"})

    S = pd.DataFrame(states)
    rel = S[S.reliable]
    nat = {}
    for level in BASIC_LEVELS:
        s = rel[rel.level == level]
        d, m = s.teacher_deficit.sum(), s.teachers_movable.sum()
        nat[level] = {"states": int(len(s)), "teacher_deficit": int(d), "teachers_movable": int(m),
                      "equalise_teachers_to_move": int(s.equalise_teachers_to_move.sum()),
                      "teachers": int(s.teachers.sum()),
                      "teachers_to_hire": int(d - m), "move_share_of_deficit": round(float(m / d), 3) if d else None,
                      "classroom_deficit": int(s.classroom_deficit.fillna(0).sum())}
    return {"standards": {"learners_per_teacher": std_t, "learners_per_classroom": std_c},
            "scope": "Public schools, primary and JSS, LGA level view of the 2024/25 Annual School Census",
            "national": nat, "states": states, "lgas": lgas}


def _big(g: pd.DataFrame) -> pd.DataFrame:
    b = g[(g.learners >= config.NIGERIA["min_lga_learners"]) & g.learner_teacher.notna()]
    return b if len(b) else g[g.learner_teacher.notna()]


def _extremes(g: pd.DataFrame) -> dict:
    b = _big(g).sort_values("learner_teacher")
    if b.empty:
        return {"worst_lga": None, "worst_lga_learner_teacher": None, "best_lga": None, "best_lga_learner_teacher": None}
    return {"worst_lga": b.lga.iloc[-1], "worst_lga_learner_teacher": round(float(b.learner_teacher.iloc[-1]), 1),
            "best_lga": b.lga.iloc[0], "best_lga_learner_teacher": round(float(b.learner_teacher.iloc[0]), 1)}


def _spread(g: pd.DataFrame):
    b = _big(g)
    lo, hi = b.learner_teacher.min(), b.learner_teacher.max()
    return round(float(hi / lo), 2) if lo and lo > 0 else None


# ------------------------------------------------------------------ calibration
def calibration(ind: pd.DataFrame, state: str) -> dict:
    """Transition-model calibration for one state from its own data.

    Female penalty: from MICS out-of-school rates by sex when available
    (lower-secondary age), otherwise from the change in girls' share of
    enrolment between primary and JSS in the census. Both are recent
    (2021 survey, 2024/25 census) and state-specific, unlike the national
    2009 World Bank progression figure."""
    r = ind.loc[state]
    if "oos_lowersec_female" in ind and pd.notna(r.get("oos_lowersec_female")) and pd.notna(r.get("oos_lowersec_male")):
        f_in, m_in = 100 - r.oos_lowersec_female, 100 - r.oos_lowersec_male
        source = "MICS 2021 out-of-school rate, lower-secondary age, by sex (UNICEF MICS-EAGLE)"
        year = 2021
    else:
        # girls' share at JSS vs primary: a falling share means girls are lost
        f_in = r.female_share_jss / max(r.female_share_primary, 1e-9) * 100
        m_in = (100 - r.female_share_jss) / max(100 - r.female_share_primary, 1e-9) * 100
        source = "Girls' share of enrolment, primary vs JSS (2024/25 Annual School Census)"
        year = 2024
    penalty = max(0.0, 1 - f_in / m_in) if m_in else 0.0
    return {"female_penalty": round(float(min(penalty, 0.35)), 4), "female_rate": round(float(f_in), 2),
            "male_rate": round(float(m_in), 2), "affordability_scale": config.NIGERIA["affordability_scale"],
            "income": "Lower middle income", "region": "Sub-Saharan Africa",
            "source": f"{state} State: {source}", "year": year, "state": state}


# ------------------------------------------------------------------ bundle
def build() -> dict:
    data = load()
    ind = state_indicators(data)
    pr = priority(ind)
    rd = redistribution(data, ind)
    cal = {st: calibration(ind, st) for st in ind.index if ind.at[st, "reliable"]}

    def clean(v):
        if isinstance(v, (float, np.floating)):
            return None if np.isnan(v) else round(float(v), 3)
        if isinstance(v, (np.integer,)):
            return int(v)
        if isinstance(v, (np.bool_,)):
            return bool(v)
        return v

    states = []
    pri = {r["state"]: r for r in pr["states"]}
    for st, row in ind.iterrows():
        states.append({"state": st, **{k: clean(v) for k, v in row.items()}, "priority": pri.get(st)})
    return {
        "school_year": "2024/2025",
        "source": data["manifest"]["sources"]["emis_asc_2024"]["publisher"],
        "caveats": data["manifest"]["sources"]["emis_asc_2024"]["caveats"],
        "national": {"learners": int(ind.learners.sum()), "teachers": int(ind.teachers.sum()),
                     "classrooms": int(ind.classrooms.sum()),
                     "schools_expected": int(ind.schools_expected.sum()),
                     "schools_submitted": int(ind.schools_submitted.sum())},
        "states": states, "priority": {k: v for k, v in pr.items() if k != "states"},
        "redistribution": rd, "calibration": cal,
        "demo_state": config.NIGERIA["demo_state"],
        "geo": data["geo"],
        "has_mics": data["mics"] is not None,
    }
