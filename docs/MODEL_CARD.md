# BridgeLoop model card

Version 1.0.0 · assumptions `2026.11-a`

## Intended use

Decision support for education planners and implementation partners:

1. **Where to look**: prioritise countries/regions for investigation (Priority Index).
2. **What is coming**: anticipate enrolment pressure to 2030 (transition forecast).
3. **What to do locally**: decide BUY / MOVE / REPAIR / SHARE for verified needs, and plan SDG 12 kit rotations.

**Out of scope:** predicting individual learners' dropout risk; attributing causes from correlations; operational use of the illustrative district without pilot data.

## 1. Data panel

- Four challenge files, joined on (ISO3, year). Aggregates (`OWID_*`, regional rows) are excluded from country rankings and used only for world trend lines.
- World Bank supplements fill indicators the challenge files lack (progression, completion, out-of-school *rates*, pupil-teacher ratios, spending, learning poverty, GDP).
- Derived indicators: mean NER, primary − secondary gap (**a cross-cohort pressure signal, not a dropout rate**), gender gaps and GPI, log out-of-school count.

## 2. Transition forecast

| | |
|---|---|
| Algorithm | `HistGradientBoostingRegressor`, quantile loss, q ∈ {0.1, 0.5, 0.9} |
| Targets | female/male primary and secondary NER (4 targets → 12 models) |
| Learning task | Δy = y[t+h] − y[t], h = 1…13 years, from every observed (t, t+h) pair |
| Features | current level, headroom, 8-year slope, horizon, origin year, region, other enrolment rates at t, as-of (forward-filled ≤ 6 yrs, never future) covariates: log GDP pc PPP, education spend, PTRs, completion, progression, out-of-school, LAYS, formal-education share |
| Validation | out-of-time: train on target years ≤ 2012; test on forecasts from ≤ 2012 to later years (4,192 secondary pairs, 131 countries) |
| Uncertainty | split-conformal (CQR) margin per horizon, made monotone in h; calibrated on an earlier window during the backtest, then on the out-of-time set for production |
| Post-processing | clip to [0, 100], sort quantiles (no crossing), 3-point smoothing along the horizon |

Results (secondary NER, female / male): MAE 3.50 / 3.74 pp vs persistence 6.63 / 6.30 and damped trend 6.18 / 6.00. Calibrated 80% coverage is 84% / 81% (raw quantiles 52% / 51%).

Strongest drivers (permutation importance): current level, horizon, headroom, region, GDP per capita, recent trend.

**Limitations.** Country coverage is uneven, and some countries (e.g. Nigeria) have no recent secondary NER. Forecasts extrapolate historical relationships and cannot anticipate shocks such as conflict or COVID-era disruption. Countries whose last observation is old reach a shorter horizon, which is reported as `forecast_year`.

## 3. Education Priority Index

- 13 indicators across 6 domains (access, progression, gender equity, learning quality, out-of-school burden, momentum), each converted to a 0–100 percentile need score oriented so higher = more need.
- Composite = weighted mean over the domains a country has evidence for; ≥ 3 domains required, otherwise "Data gap".
- Robustness: 2,000 draws from Dirichlet(40 · w); P5–P95 rank interval reported.
- Evidence strength = 0.6 × completeness + 0.4 × recency (e^(−age/12)).

## 4. Cohort-flow simulation

Sequential attribution per community: affordability (poverty × elasticity × income-group scale × (1 − bursary)) → gender (calibrated female penalty × (1 − programme)) → distance (0.6 · (1 − e^(−(d − threshold)/8)) beyond the travel threshold) → capacity (Huff allocation with weight e^(−d/3 km), 8 re-routing rounds). The calibration comes from the selected country's progression-by-sex data, falling back to secondary NER by sex and then to the regional aggregate. Provenance and staleness are shown.

## 5. Decision engine (Learning Yield)

```
quality = edition_fit × grade_fit × condition_factor
LY      = quality × e^(−km/70) × (0.6 + 0.4·min(1, weeks_to_term/lead)) × utilisation
reject  if quality × reach < 0.60, distance > 40 km, or unit cost ≥ new price
rank    by LY / unit cost;  serve needs by priority (shortfall, learning need, transition grade, equity)
BUY     only for verified needs; otherwise VERIFY (hold + verification visit)
```

Deterministic and mirrored in TypeScript. `tests/parity.test.ts` checks the TypeScript engine against Python allocation for allocation.

## 6. SDG 12 kit planner

need = (1 − coverage) × log₁₀(learners) × (0.5 + 0.5 × readiness); greedy circuits from the highest-need seed within a radius, up to N schools per kit; nearest-neighbour route; 3-week slots per term with the order rotating each term.

## 7. Nigeria: state evidence and MOVE vs BUY

| | |
|---|---|
| Data | 2024/25 Annual School Census (Federal Ministry of Education DNEMIS), all 37 states and 751 LGAs; UNICEF MICS-EAGLE out-of-school rates by state and sex (2021 MICS) |
| Reconciliation | State totals equal the portal's national figures; per-level LGA tables equal the national per-level figures exactly; learners by level and sex add up to each state's total |
| State Priority Index | Same method as §3 over 4 domains: capacity (learners per teacher and per classroom, public primary and JSS), progression (JSS learners per 100 primary), girls (change in girls' share primary to JSS; out-of-school gap), out of school (MICS rates). States with < 25% of schools reporting are shown but not ranked |
| MOVE vs BUY | Per state and level (public primary, JSS): each LGA's teacher gap against the UBE standard of 35 learners per teacher. MOVE = min(sum of surpluses, sum of deficits); BUY = the rest. Equalisation = teachers that would move if every LGA were brought to the state's own ratio |
| Calibration | The demo district's female transition penalty comes from the demo state's MICS lower-secondary out-of-school rates by sex (Kano: 27% girls vs 24% boys gives 4%) |

**Limitations.** Census reporting is 53.7% of schools nationally and varies widely by state. The LGA level view reconciles with public schools. Same-year ratios between levels compare different cohorts and are not transition rates. MOVE is a ceiling on what redeployment could cover; real transfers face costs and limits. Some LGA ratios are extreme because of partial reporting, so best/worst lists only use LGAs with at least 1,000 learners.

## Safeguards

See README. All district inputs are illustrative. Costs and footprint factors are planning assumptions, editable in the dashboard and recorded in the ledger.
