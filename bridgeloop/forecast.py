"""Transition intelligence: probabilistic enrolment forecasting.

Model
-----
For each target (female/male primary and secondary net enrolment) we learn the
*change* in the rate between an origin year t and a target year t+h:

    y[t+h] - y[t] = f(state at t, recent trend, structural covariates, h)

using histogram gradient boosting with quantile loss (P10 / P50 / P90). Training
pairs are formed from every observed (t, t+h) combination with h <= max_horizon.
Covariates are taken *as of* the origin year (forward-filled, never from the
future), so the model cannot peek.

Validation
----------
Out-of-time backtest: fit on pairs whose target year <= cutoff, evaluate on pairs
whose origin <= cutoff and whose target year > cutoff — i.e. genuine forecasts of
years the model never saw. Compared against two honest baselines: persistence
and damped linear-trend extrapolation.
"""
from __future__ import annotations

import warnings

import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, RegressorMixin
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.inspection import permutation_importance

from . import config

warnings.filterwarnings("ignore", category=UserWarning)

STATE_COLS = ["pri_f", "pri_m", "sec_f", "sec_m", "ter_f", "ter_m"]
ASOF_COLS = ["wb_gdp_pc_ppp", "wb_edu_spend_gdp", "wb_ptr_primary", "wb_ptr_secondary",
             "wb_primary_completion", "wb_progression", "wb_lower_sec_completion",
             "oos_total_log", "oos_female_share", "lays", "some_formal_edu"]
FEATURE_LABELS = {
    "y0": "Current level of target", "slope": "Recent trend (8-yr slope)", "h": "Forecast horizon",
    "origin": "Origin year", "pri_f": "Primary NER (female)", "pri_m": "Primary NER (male)",
    "sec_f": "Secondary NER (female)", "sec_m": "Secondary NER (male)", "ter_f": "Tertiary GER (female)",
    "ter_m": "Tertiary GER (male)", "wb_gdp_pc_ppp": "GDP per capita (log, PPP)",
    "wb_edu_spend_gdp": "Education spending (% GDP)", "wb_ptr_primary": "Pupil-teacher ratio (primary)",
    "wb_ptr_secondary": "Pupil-teacher ratio (secondary)", "wb_primary_completion": "Primary completion rate",
    "wb_progression": "Progression to secondary", "wb_lower_sec_completion": "Lower-secondary completion",
    "oos_total_log": "Out-of-school children (log)", "oos_female_share": "Female share of out-of-school",
    "lays": "Learning-adjusted years", "some_formal_edu": "Population with formal education",
    "region": "World region", "headroom": "Headroom to 100%",
}
TARGET_LABELS = {"sec_f": "Secondary NER, female", "sec_m": "Secondary NER, male",
                 "pri_f": "Primary NER, female", "pri_m": "Primary NER, male"}


def _asof_frame(panel: pd.DataFrame) -> pd.DataFrame:
    """Country-year grid with covariates forward-filled up to 6 years."""
    years = range(config.FORECAST["min_year"] - 10, config.FORECAST["horizon_year"] + 1)
    grid = pd.MultiIndex.from_product([panel.iso3.unique(), years], names=["iso3", "year"]).to_frame(index=False)
    cols = [c for c in STATE_COLS + ASOF_COLS if c in panel]
    g = grid.merge(panel[["iso3", "year"] + cols], on=["iso3", "year"], how="left")
    g = g.sort_values(["iso3", "year"])
    g["wb_gdp_pc_ppp"] = np.log10(g["wb_gdp_pc_ppp"])
    g[ASOF_COLS] = g.groupby("iso3")[ASOF_COLS].ffill(limit=6)
    return g


def _slope(years: np.ndarray, vals: np.ndarray) -> float:
    if len(years) < 2 or np.ptp(years) == 0:
        return np.nan
    return float(np.polyfit(years, vals, 1)[0])


def make_pairs(panel: pd.DataFrame, target: str, region_codes: dict) -> pd.DataFrame:
    asof = _asof_frame(panel).set_index(["iso3", "year"])
    obs = panel[["iso3", "year", target]].dropna()
    obs = obs[obs.year >= config.FORECAST["min_year"] - 5]
    H = config.FORECAST["max_horizon"]
    region = panel.drop_duplicates("iso3").set_index("iso3")["region"].map(region_codes)
    rows = []
    for iso, d in obs.groupby("iso3"):
        yrs, vals = d.year.to_numpy(), d[target].to_numpy()
        for i, (t, y0) in enumerate(zip(yrs, vals)):
            win = (yrs <= t) & (yrs >= t - 8)
            slope = _slope(yrs[win], vals[win])
            base = {"iso3": iso, "origin": int(t), "y0": y0, "slope": slope, "headroom": 100 - y0,
                    "region": region.get(iso, np.nan)}
            try:
                st = asof.loc[(iso, t)]
            except KeyError:
                continue
            for c in STATE_COLS + ASOF_COLS:
                base[c] = st.get(c, np.nan)
            for j in range(i + 1, len(yrs)):
                h = int(yrs[j] - t)
                if h > H:
                    break
                r = dict(base)
                r.update({"h": h, "target_year": int(yrs[j]), "y": vals[j], "delta": vals[j] - y0})
                rows.append(r)
    return pd.DataFrame(rows)


def feature_cols() -> list:
    return ["y0", "slope", "headroom", "h", "origin", "region"] + STATE_COLS + ASOF_COLS


class _QuantileGBM(RegressorMixin, BaseEstimator):
    """HistGradientBoosting quantile model that ignores columns with no observed
    values in its training window.

    Some covariates only exist in recent years (e.g. `some_formal_edu` is 2015/2020
    only, `lays` starts ~2010), so they are entirely empty in the out-of-time
    backtest windows. scikit-learn >= 1.6 refuses to bin an all-NaN column, and the
    column carries no information there anyway, so it is dropped for that fit and
    the same subset is used at predict time."""

    def __init__(self, quantile: float = 0.5):
        self.quantile = quantile

    def fit(self, X: pd.DataFrame, y):
        self.columns_ = [c for c in X.columns if X[c].notna().any()]
        self.dropped_ = [c for c in X.columns if c not in self.columns_]
        cat = [c == "region" for c in self.columns_]
        self.model_ = HistGradientBoostingRegressor(loss="quantile", quantile=self.quantile,
                                                    categorical_features=cat, random_state=config.SEED,
                                                    **config.FORECAST["gbm"])
        self.model_.fit(X[self.columns_], y)
        return self

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        return self.model_.predict(X[self.columns_])


def _fit(X: pd.DataFrame, y: pd.Series, q: float) -> _QuantileGBM:
    return _QuantileGBM(quantile=q).fit(X, y)


def _predict(models: dict, X: pd.DataFrame, y0: np.ndarray) -> dict:
    preds = {q: np.clip(y0 + models[q].predict(X), 0, 100) for q in models}
    stacked = np.sort(np.vstack([preds[q] for q in sorted(preds)]), axis=0)  # no quantile crossing
    return {q: stacked[i] for i, q in enumerate(sorted(preds))}


def baseline_trend(df: pd.DataFrame) -> np.ndarray:
    slope = df.slope.fillna(0).to_numpy()
    damp = 1 - np.exp(-df.h.to_numpy() / 6.0)  # damped: trends flatten out
    return np.clip(df.y0.to_numpy() + slope * 6.0 * damp, 0, 100)


def conformal_margins(lo: np.ndarray, hi: np.ndarray, y: np.ndarray, h: np.ndarray, level: float = 0.8) -> dict:
    """Split-conformal (CQR) widening per horizon: the margin that makes the
    [lo, hi] band reach the nominal coverage on held-out, out-of-time data."""
    E = np.maximum(lo - y, y - hi)
    out = {}
    H = config.FORECAST["max_horizon"]
    for k in range(1, H + 1):
        # pool neighbouring horizons so sparse long horizons stay stable
        m = np.abs(h - k) <= 1
        if m.sum() < 30:
            m = h >= min(k, int(h.max()))
        n = m.sum()
        qlev = min(1.0, np.ceil((n + 1) * level) / n)
        out[k] = max(0.0, float(np.quantile(E[m], qlev)))
    # margins must not shrink as the horizon grows
    run = 0.0
    for k in range(1, H + 1):
        run = max(run, out[k])
        out[k] = run
    return out


def apply_margins(lo, hi, h, margins):
    m = np.array([margins.get(int(k), margins[max(margins)]) for k in h])
    return np.clip(lo - m, 0, 100), np.clip(hi + m, 0, 100)


def backtest(pairs: pd.DataFrame) -> dict:
    cut = config.FORECAST["backtest_cutoff"]
    train = pairs[pairs.target_year <= cut]
    test = pairs[(pairs.origin <= cut) & (pairs.target_year > cut)]
    feats = feature_cols()
    models = {q: _fit(train[feats], train.delta, q) for q in config.FORECAST["quantiles"]}
    p = _predict(models, test[feats], test.y0.to_numpy())
    y = test.y.to_numpy()
    lo, med, hi = p[0.1], p[0.5], p[0.9]
    raw_cov = float(np.mean((y >= lo) & (y <= hi)))

    # temporal split-conformal calibration: an earlier model, calibrated on the
    # years just before the cutoff, sets the margins we then test after it
    ccut = cut - 5
    fit_c = train[train.target_year <= ccut]
    cal = train[(train.origin <= ccut) & (train.target_year > ccut)]
    mc = {q: _fit(fit_c[feats], fit_c.delta, q) for q in (0.1, 0.9)}
    pc = _predict(mc, cal[feats], cal.y0.to_numpy())
    cal_margins = conformal_margins(pc[0.1], pc[0.9], cal.y.to_numpy(), cal.h.to_numpy())
    lo, hi = apply_margins(lo, hi, test.h.to_numpy(), cal_margins)
    # margins for the production model come from the out-of-time test set itself
    final_margins = conformal_margins(p[0.1], p[0.9], y, test.h.to_numpy())
    persist = test.y0.to_numpy()
    trend = baseline_trend(test)

    def mae(a):
        return float(np.mean(np.abs(a - y)))

    def rmse(a):
        return float(np.sqrt(np.mean((a - y) ** 2)))

    by_h = []
    for lo_h, hi_h, lab in [(1, 3, "1-3 yrs"), (4, 6, "4-6 yrs"), (7, 9, "7-9 yrs"), (10, 13, "10-13 yrs")]:
        m = (test.h >= lo_h) & (test.h <= hi_h)
        if m.sum() == 0:
            continue
        yy = y[m]
        by_h.append({"bucket": lab, "n": int(m.sum()),
                     "model": float(np.mean(np.abs(med[m] - yy))),
                     "persistence": float(np.mean(np.abs(persist[m] - yy))),
                     "trend": float(np.mean(np.abs(trend[m] - yy)))})

    imp = permutation_importance(models[0.5], test[feats], test.delta, n_repeats=5,
                                 random_state=config.SEED, scoring="neg_mean_absolute_error")
    importance = sorted(
        [{"feature": f, "label": FEATURE_LABELS.get(f, f), "importance": float(v)}
         for f, v in zip(feats, imp.importances_mean)],
        key=lambda r: -r["importance"])
    # sample of actual vs predicted for a calibration scatter
    rng = np.random.default_rng(config.SEED)
    idx = rng.choice(len(test), size=min(400, len(test)), replace=False)
    scatter = [{"actual": round(float(y[i]), 2), "pred": round(float(med[i]), 2), "h": int(test.h.iloc[i])}
               for i in idx]
    return {
        "train_pairs": int(len(train)), "test_pairs": int(len(test)),
        "test_countries": int(test.iso3.nunique()), "cutoff": cut,
        "mae": {"model": mae(med), "persistence": mae(persist), "trend": mae(trend)},
        "rmse": {"model": rmse(med), "persistence": rmse(persist), "trend": rmse(trend)},
        "coverage_80_raw": raw_cov,
        "coverage_80": float(np.mean((y >= lo) & (y <= hi))),
        "margins": {int(k): round(v, 3) for k, v in final_margins.items()},
        "interval_width": float(np.mean(hi - lo)),
        "by_horizon": by_h, "importance": importance[:12], "scatter": scatter,
    }


def run(panel: pd.DataFrame) -> dict:
    regions = sorted(panel.region.dropna().unique())
    region_codes = {r: i for i, r in enumerate(regions)}
    feats = feature_cols()
    asof = _asof_frame(panel).set_index(["iso3", "year"])
    region = panel.drop_duplicates("iso3").set_index("iso3")["region"].map(region_codes)
    horizon_year = config.FORECAST["horizon_year"]
    H = config.FORECAST["max_horizon"]

    results = {"targets": {}, "countries": {}}
    for target in config.FORECAST["targets"]:
        pairs = make_pairs(panel, target, region_codes)
        bt = backtest(pairs)
        models = {q: _fit(pairs[feats], pairs.delta, q) for q in config.FORECAST["quantiles"]}
        results["targets"][target] = {"label": TARGET_LABELS[target], "pairs": int(len(pairs)), "backtest": bt}

        # project each country from its latest observation (>= 2005) toward 2030
        obs = panel[["iso3", "year", target]].dropna()
        for iso, d in obs.groupby("iso3"):
            d = d.sort_values("year")
            t0, y0 = int(d.year.iloc[-1]), float(d[target].iloc[-1])
            if t0 < 2005:
                continue
            win = d[d.year >= t0 - 8]
            slope = _slope(win.year.to_numpy(), win[target].to_numpy())
            try:
                st = asof.loc[(iso, t0)]
            except KeyError:
                continue
            base = {"y0": y0, "slope": slope, "headroom": 100 - y0, "origin": t0, "region": region.get(iso, np.nan)}
            for c in STATE_COLS + ASOF_COLS:
                base[c] = st.get(c, np.nan)
            years = [y for y in range(t0 + 1, horizon_year + 1) if y - t0 <= H]
            if not years:
                continue
            X = pd.DataFrame([dict(base, h=y - t0) for y in years])[feats]
            p = _predict(models, X, np.full(len(years), y0))
            p[0.1], p[0.9] = apply_margins(p[0.1], p[0.9], np.array(years) - t0, bt["margins"])
            # light smoothing along the horizon so independent per-h fits read as one path
            for q in p:
                p[q] = pd.Series(p[q]).rolling(3, center=True, min_periods=1).mean().to_numpy()
            c = results["countries"].setdefault(iso, {})
            c[target] = {
                "origin": t0, "y0": round(y0, 2),
                "history": [{"year": int(a), "value": round(float(b), 2)} for a, b in
                            d[d.year >= 1995][["year", target]].itertuples(index=False)],
                "path": [{"year": y, "p10": round(float(p[0.1][i]), 2), "p50": round(float(p[0.5][i]), 2),
                          "p90": round(float(p[0.9][i]), 2)} for i, y in enumerate(years)],
            }
    return results


def summarise_country(fc: dict) -> dict:
    """Derived horizon indicators used by the priority index."""
    out = {}
    for iso, c in fc["countries"].items():
        def end(t):
            if t not in c:
                return None, None
            pth = c[t]["path"]
            return pth[-1]["p50"], pth[-1]["year"]
        sf, yf = end("sec_f")
        sm, _ = end("sec_m")
        pf, _ = end("pri_f")
        pm, _ = end("pri_m")
        rec = {}
        if sf is not None and sm is not None:
            rec["sec_ner_2030"] = (sf + sm) / 2
            rec["sec_ner_delta_2030"] = rec["sec_ner_2030"] - (c["sec_f"]["y0"] + c["sec_m"]["y0"]) / 2
            rec["forecast_year"] = yf
            rec["gender_gap_sec_2030"] = sf - sm
        if pf is not None and pm is not None and "sec_ner_2030" in rec:
            rec["transition_gap_2030"] = (pf + pm) / 2 - rec["sec_ner_2030"]
        out[iso] = rec
    return out
