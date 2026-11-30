# Nigeria data layer

Real state and LGA evidence for BridgeLoop's Nigeria view. Everything here comes
from public government and UNICEF sources, is rebuilt by scripts in this repo, and
is exported to `dashboard/src/data/nigeria.json` by `python3 scripts/run_pipeline.py`.

## Sources

| Source | What it gives | Year |
|---|---|---|
| Federal Ministry of Education, DNEMIS, Annual School Census ([portal](https://emis.education.gov.ng/portal/)) | Learners, teachers, classrooms, toilets per state (total / public / private); learners by level and sex; every LGA with its ratios, overall and by level | 2024/25 school year |
| UNICEF Nigeria, MICS-EAGLE fact sheets ([PDF](https://www.unicef.org/nigeria/media/9211/file/Nigeria%20Education%20Fact%20Sheets.pdf)) | Out-of-school rate by state and sex, primary and lower-secondary age | 2021 survey |
| geoBoundaries gbOpen, NGA ADM1 | State boundaries for the map (CC BY 4.0) | current |

Full provenance, checks and caveats: `data/nigeria/manifest.json`.

## Rebuild

```bash
python3 scripts/build_nigeria_emis.py   # raw census bundle -> data/nigeria/processed/emis_*.csv
python3 scripts/build_nigeria_mics.py   # UNICEF PDF -> data/nigeria/processed/mics_state.csv
python3 scripts/run_pipeline.py         # -> dashboard/src/data/nigeria.json
python3 -m unittest tests.test_nigeria
```

Checks that run every time: all 37 states present in every file and the map;
state totals add up to the portal's national figures (39,825,932 learners,
1,185,610 teachers, 725,778 classrooms); learners by level and sex add up to each
state's total; low-reporting states are never ranked; redistribution never
moves more teachers than exist.

## What the numbers say

**MOVE or BUY depends on the state.** For public primary and JSS teachers, which
the state posts, we compare every LGA with the UBE standard of 35 learners per
teacher. Teachers above the standard in some LGAs can cover shortfalls in others
(MOVE). What remains has to be hired (BUY).

| | Primary | JSS |
|---|---|---|
| Teacher shortfall vs UBE standard (31 ranked states) | 352,199 | 34,445 |
| Coverable by moving teachers within the state | 14,800 (4%) | 7,581 (22%) |
| Teachers to move so every LGA sits at its state's own average | 54,019 of 327,037 (16.5%) | 19,058 of 114,378 (16.7%) |

- **Lagos primary:** a small shortfall (286 teachers, all in a few LGAs such as Ojo) sits next to 1,945 teachers above the standard elsewhere in the state, so moving teachers covers all of it. A distribution problem.
- **Kano primary:** no LGA is above the standard, so the 84,401 shortfall is absolute (BUY). Distribution still matters: Bunkure has 235 pupils per teacher, Kano Municipal 45. Spreading Kano's existing teachers evenly would put every LGA at 116.
- **Taraba JSS:** moving teachers covers 71% of the shortfall.

**State Priority Index (31 ranked states).** Top 5: Katsina, Taraba, Zamfara, Kano,
Kebbi. Katsina is 1st or 2nd under every weighting tried (2,000 draws). Not ranked
because too few schools reported to the census: Rivers (0.0%), Cross River (0.9%),
Anambra, FCT, Nasarawa, Osun.

**Gender.** Kano girls are 27% out of school at lower-secondary age vs 24% for boys
(MICS 2021); Katsina 43% vs 32%. The demo district is calibrated to Kano, giving a
4% female transition penalty instead of the 0% that Nigeria's 2009 national figure
produced.

## Reading it honestly

- Census reporting is incomplete (53.7% of schools nationally). Every state carries `completeness_pct`; below 25% it is shown but not ranked.
- `jss_per_100_primary` compares different cohorts in the same year (six primary grades vs three JSS grades, so about 50 is the no-loss benchmark). It is a capacity signal, not a transition or dropout rate.
- The LGA level view reconciles with **public** schools, which is what a state can redistribute.
- MOVE figures are the ceiling of what redeployment could cover. Real transfers have costs and limits: housing, security, subject fit, unions.

## `nigeria.json` for the dashboard

```ts
interface NigeriaBundle {
  school_year: "2024/2025";
  source: string;                 // census publisher
  caveats: string[];              // show in a footnote or info popover
  national: { learners: number; teachers: number; classrooms: number;
              schools_expected: number; schools_submitted: number };
  states: NigeriaState[];         // 37 rows
  priority: { weights: Record<string, number>; n_ranked: number; min_completeness: number;
              domains: Record<string, { label: string; question: string; weight: number;
                                        indicators: { key: string; label: string; direction: 1 | -1 }[] }> };
  redistribution: {
    standards: { learners_per_teacher: 35; learners_per_classroom: 35 };
    scope: string;
    national: Record<"Primary" | "JSS", { states: number; teachers: number; teacher_deficit: number;
      teachers_movable: number; teachers_to_hire: number; move_share_of_deficit: number | null;
      equalise_teachers_to_move: number; classroom_deficit: number }>;
    states: RedistributionRow[];  // one per state x level (Primary, JSS)
    lgas: LgaRow[];               // one per LGA x level
  };
  calibration: Record<string, Calibration>;  // per reliable state; same shape as district calibration
  demo_state: string;             // "Kano"
  geo: GeoJSON.FeatureCollection; // properties: { state, iso }, joins on NigeriaState.state
  has_mics: boolean;
}

interface NigeriaState {
  state: string; zone: string;               // e.g. "Kano", "North West"
  completeness_pct: number; reliable: boolean;
  schools_expected: number; schools_submitted: number;
  learners: number | null; teachers: number | null; classrooms: number | null;
  learners_public: number | null; teachers_public: number | null; classrooms_public: number | null;
  learner_teacher: number | null; learner_classroom: number | null;
  learner_teacher_public: number | null; learner_classroom_public: number | null;
  primary_learners: number | null; jss_learners: number | null; sss_learners: number | null;
  jss_per_100_primary: number | null;
  female_share_primary: number | null; female_share_jss: number | null; female_share_change_jss: number | null;
  primary_learner_teacher: number | null; primary_learner_classroom: number | null;
  jss_learner_teacher: number | null; jss_learner_classroom: number | null;
  oos_primary: number; oos_primary_male: number; oos_primary_female: number;
  oos_lowersec: number; oos_lowersec_male: number; oos_lowersec_female: number;
  oos_gap_female_lowersec: number; oos_gap_female_primary: number;
  priority: { rank: number | null; rank_p5: number | null; rank_p95: number | null; composite: number | null;
              status: "ranked" | "low reporting" | "data gap"; driver: string | null;
              domains: Record<string, number | null>; indicator_scores: Record<string, number> };
}

interface RedistributionRow {
  state: string; level: "Primary" | "JSS"; lgas: number; learners: number; teachers: number;
  learner_teacher: number;
  teacher_deficit: number; teacher_surplus: number; teachers_movable: number; teachers_to_hire: number;
  move_share_of_deficit: number | null;      // MOVE share; 1 - this is the BUY share
  lgas_in_deficit: number; classroom_deficit: number | null;
  equalise_teachers_to_move: number; equalise_share_of_teachers: number; equalised_learner_teacher: number;
  spread_ratio: number | null;               // worst / best LGA learners per teacher (LGAs >= 1,000 learners)
  worst_lga: string | null; worst_lga_learner_teacher: number | null;
  best_lga: string | null; best_lga_learner_teacher: number | null;
  completeness_pct: number; reliable: boolean;
}

interface LgaRow {
  state: string; level: "Primary" | "JSS"; lga: string; lga_id: string; learners: number;
  learner_teacher: number | null; learner_classroom: number | null; female_learners_pct: number | null;
  teacher_gap: number;            // + teachers short of the standard, - teachers above it
  classroom_gap: number | null;
  role: "deficit" | "surplus";
}
```

Suggested Nigeria page:

1. **Map** of the 37 states coloured by priority composite; hatched or grey where `reliable` is false, with completeness in the tooltip.
2. **MOVE vs BUY bar** per state for the selected level: `teachers_movable` vs `teachers_to_hire`, sorted by `teacher_deficit`. This is the headline chart.
3. **State drawer**: indicators with their sources and years, the LGA table for that state (`lgas` filtered), and the spread between best and worst LGA.
4. **Kano** callout linking to the decision engine, which is calibrated to it.
