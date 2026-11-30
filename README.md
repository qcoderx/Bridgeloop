# BridgeLoop

**The intelligence layer for circular education.**
*Keep learners moving. Keep learning resources in circulation.*

BridgeLoop is a predictive decision-intelligence framework for sustainable education planning (SDG 4 × SDG 12). It connects learner-transition forecasting with the lifecycle of learning resources. For every identified need it decides whether the best response is to **BUY, MOVE, REPAIR or SHARE**, and records why.

It is a framework, not an app. A reproducible Python pipeline builds the evidence, trains the models and makes the decisions. A single-file interactive dashboard lets planners and judges inspect, stress-test and audit every recommendation.

![palette](https://img.shields.io/badge/Porcelain-FFFFFC-FFFFFC) ![](https://img.shields.io/badge/Ink_Black-001011-001011) ![](https://img.shields.io/badge/Frozen_Lake-6CCFF6-6CCFF6) ![](https://img.shields.io/badge/Yellow_Green-98CE00-98CE00) ![](https://img.shields.io/badge/Grey-757780-757780)

---

## Open it

```bash
open dashboard/dist/index.html        # self-contained, no server needed
```

## Rebuild everything

```bash
pip install -r requirements.txt       # numpy, pandas, scikit-learn
python3 scripts/fetch_external.py     # documented World Bank supplements (cached in data/external)
python3 scripts/run_pipeline.py       # panel → forecasts → index → district models → data bundle (~1 min)
python3 -m unittest discover tests    # 30 invariant tests
cd dashboard && npm install && npm test && npm run build   # TS↔Python parity + single-file build
```

Or `make all`.

---

## What it does

| Capability (concept note §3) | Implementation | Dashboard view |
|---|---|---|
| **1. Equity & trend analysis** | All four challenge datasets merged with 15 World Bank indicators into one harmonised country-year panel (217 countries, 11,789 rows) | Global evidence |
| **Priority identification** | Education Priority Index: 6 domains, percentile need scores, live re-weighting, rank intervals from 2,000 Dirichlet weight draws | Priority index |
| **2. Transition intelligence** | Quantile gradient boosting (P10/P50/P90) on enrolment change, as-of covariates, split-conformal intervals, out-of-time backtest | Transition forecast |
| **Transition scenario** | Capacity-constrained Huff cohort-flow simulation with sequential barrier attribution (affordability → gender → distance → capacity), calibrated to any country | Transition scenario |
| **3. Circular resource intelligence** | BUY/MOVE/REPAIR/SHARE engine with **Learning Yield**, resource passports, quality-before-reuse threshold, verification gate | Decision engine |
| **4. Sustainability learning targeting** | SDG 12 kit rotation planner: need-scored targeting, greedy circuits, term timetable | SDG 12 kits |
| **Impact & audit** | Concept note §8 measurement framework, decision ledger (rule fired, assumptions version, input hash), CSV export | Impact & audit |
| **Nigeria, real data** | 2024/25 Annual School Census for all 37 states and 751 LGAs (Federal Ministry of Education) + UNICEF MICS out-of-school rates by state and sex. State Priority Index, MOVE vs BUY for public primary and JSS teachers by state, and the demo district calibrated to Kano's own data | `nigeria.json` (see docs/NIGERIA_DATA.md) |

## Headline results

**Forecast model.** Out-of-time backtest: trained on target years ≤ 2012, then scored on 4,192 later forecasts across 131 countries.

| Target | MAE (model) | Persistence | Damped trend | 80% interval coverage (raw → conformal) |
|---|---|---|---|---|
| Secondary NER, female | **3.50 pp** | 6.63 | 6.18 | 52% → **84%** |
| Secondary NER, male | **3.74 pp** | 6.30 | 6.00 | 51% → **81%** |
| Primary NER, female | **3.68 pp** | 5.83 | 6.37 | 56% → **83%** |
| Primary NER, male | **3.53 pp** | 5.25 | 6.13 | 53% → **81%** |

That is about **44% less error than persistence** on secondary enrolment, widening to 55% at 10–13-year horizons.

**Illustrative district** (reproduces concept note §5: 1,800 completers, 1,250 places, 550-place planning gap, 3,400 usable surplus books):

- 155 needs (4,507 units): **96% of met need served by MOVE / REPAIR / SHARE**
- **$9,311** recommended vs $26,940 to buy everything new (−65%); 4,301 books kept in circulation; ~8.2 t CO₂e avoided (assumed factors)
- 19 units **held for verification** instead of being bought: BUY is blocked for unverified needs
- SDG 12 kits: **5 kits on rotation instead of 15**, reaching 6,787 learners
- Barrier attribution of the 550-learner gap: capacity 209 · distance 186 · affordability 155 · gender 0 (Nigeria's latest data shows no national female progression penalty; switch the calibration to Niger or Chad to see one)

**Nigeria** (real data, 2024/25 census and MICS 2021; details in [docs/NIGERIA_DATA.md](docs/NIGERIA_DATA.md)):

- State totals reconcile exactly with the Federal Ministry's portal: 39,825,932 learners, 1,185,610 teachers, 725,778 classrooms.
- **MOVE or BUY depends on the state.** Against the UBE standard of 35 pupils per teacher, moving teachers between LGAs covers all of Lagos's (small) primary shortfall, but none of Kano's 84,401: no Kano LGA has teachers to spare. Within Kano, Bunkure has 235 pupils per teacher and Kano Municipal 45; spreading existing teachers evenly would bring every LGA to 116.
- Nationally, moving 54,019 of 327,037 public primary teachers (16.5%) within their own states would put every LGA at its state average.
- State Priority Index top 5: Katsina, Taraba, Zamfara, Kano, Kebbi (Katsina 1st or 2nd under every weighting). Six states are not ranked because under 25% of their schools reported.
- The demo district now uses Kano's 2021 survey data (female transition penalty 4%), not Nigeria's 2009 national figure (0%).

## Repository

```
bridgeloop/            Python framework (the model)
  config.py            every assumption and hyper-parameter, versioned
  sources.py, panel.py data loading + harmonised panel + derived indicators
  forecast.py          quantile GBM, backtest, conformal calibration
  priority.py          Education Priority Index + sensitivity analysis
  district.py          illustrative district, resource passports, country calibration
  transition.py        cohort-flow simulation + barrier attribution
  engine.py            BUY/MOVE/REPAIR/SHARE + Learning Yield
  kits.py              SDG 12 kit rotation planner
  nigeria.py           state priority, MOVE vs BUY by state and LGA, state calibration
  impact.py, export.py measurement framework, ledger, data bundle
scripts/               fetch_external.py · run_pipeline.py · build_world.py
                       build_nigeria_emis.py · build_nigeria_mics.py
data/raw/              the four challenge datasets
data/external/         cached World Bank extracts + manifest (CC BY 4.0)
data/nigeria/          census bundle, UNICEF PDF, boundaries (raw/), tidy CSVs (processed/), manifest
tests/                 Python invariants + TypeScript parity test
dashboard/             Vite + React + D3; src/model/ mirrors the Python district models
docs/MODEL_CARD.md     methods, validation, limitations, safeguards
```

## Safeguards (concept note §9, built in as behaviour)

- **Planning gaps are not dropout predictions.** This is stated wherever the 550 figure appears.
- **Country data shows where to look**, never individual risk. Countries with thin or stale evidence are flagged, and those with evidence in fewer than 3 domains are not ranked at all.
- **Quality before reuse.** Options below the quality × reach threshold, or costlier than new, are rejected with a stated reason and never counted as circular.
- **Barriers beyond materials.** The transition model separates capacity, distance, affordability and gender, and maps each to its own response.
- **Validate before claiming impact.** Every impact figure is labelled *Projected* or *Requires pilot data*.
- All district figures are **illustrative** and must be replaced with pilot data.

## Data

- Challenge datasets: `basic_edu_share.csv`, `gender_edu_gap.csv`, `out_of_school_children.csv`, `learning_adjusted_years.csv`
- Supplementary: World Bank Open Data (WDI / EdStats, CC BY 4.0). Indicators: progression to secondary (by sex), primary and lower-secondary completion, out-of-school rates, pupil-teacher ratios, education spending, learning poverty, GDP per capita, population 0–14, and country region/income metadata. Full list with codes in `data/external/manifest.json`.
- Nigeria: Federal Ministry of Education DNEMIS, 2024 Annual School Census (school year 2024/25); UNICEF Nigeria MICS-EAGLE fact sheets (2021 MICS); state boundaries from geoBoundaries (CC BY 4.0). Provenance and caveats in `data/nigeria/manifest.json`.
- Map geometry: Natural Earth via `world-atlas` (public domain).
