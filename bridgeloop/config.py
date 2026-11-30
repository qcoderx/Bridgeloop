"""Central configuration: paths, model hyper-parameters and every planning
assumption the framework uses. Nothing numeric is hidden inside the modules —
if a figure drives a recommendation, it lives here and is exported to the
dashboard's audit view."""
from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
EXTERNAL = ROOT / "data" / "external"
OUTPUT = ROOT / "dashboard" / "src" / "data"
ARTIFACTS = ROOT / "artifacts"

SEED = 20261130
ASSUMPTIONS_VERSION = "2026.11-a"

# ---------------------------------------------------------------- challenge data
CHALLENGE_FILES = {
    "basic_edu_share.csv": {
        "label": "Share of population with/without formal education",
        "columns": {
            "Share of population with no formal education, 1820-2020": "no_formal_edu",
            "Share of population with some formal education, 1820-2020": "some_formal_edu",
        },
    },
    "gender_edu_gap.csv": {
        "label": "Gender-disaggregated enrolment (primary/secondary NER, tertiary GER)",
        "columns": {
            "Combined gross enrolment ratio for tertiary education, female": "ter_f",
            "Combined gross enrolment ratio for tertiary education, male": "ter_m",
            "Combined total net enrolment rate, secondary, male": "sec_m",
            "Combined total net enrolment rate, secondary, female": "sec_f",
            "Combined total net enrolment rate, primary, female": "pri_f",
            "Combined total net enrolment rate, primary, male": "pri_m",
        },
    },
    "learning_adjusted_years.csv": {
        "label": "Learning-Adjusted Years of School (LAYS)",
        "columns": {"Learning-Adjusted Years of School": "lays"},
    },
    "out_of_school_children.csv": {
        "label": "Out-of-school children, adolescents and youth (primary + secondary age)",
        "columns": {
            "Out-of-school children, adolescents and youth of primary and secondary school age, male (number)": "oos_m",
            "Out-of-school children, adolescents and youth of primary and secondary school age, female (number)": "oos_f",
        },
    },
}

# ---------------------------------------------------------------- forecasting
FORECAST = {
    "targets": ["sec_f", "sec_m", "pri_f", "pri_m"],
    "quantiles": [0.1, 0.5, 0.9],
    "max_horizon": 13,          # years ahead the model is trained to project
    "horizon_year": 2030,       # SDG 4 deadline
    "backtest_cutoff": 2012,    # train on target years <= cutoff, test on later years
    "min_year": 1995,
    "gbm": {"max_iter": 400, "learning_rate": 0.045, "max_leaf_nodes": 15,
            "min_samples_leaf": 25, "l2_regularization": 1.0},
}

# ---------------------------------------------------------------- priority index
# Six domains; weights sum to 1. Each indicator is converted to a 0-100 "need"
# score by percentile rank across countries (higher = more need).
PRIORITY_DOMAINS = {
    "access": {
        "label": "Access",
        "weight": 0.15,
        "question": "Are children reaching school at all?",
        "indicators": {"no_formal_edu": +1, "pri_ner": -1, "wb_oos_primary_rate": +1},
    },
    "progression": {
        "label": "Progression",
        "weight": 0.25,
        "question": "Are learners lost between primary and secondary?",
        "indicators": {"transition_gap": +1, "wb_progression": -1, "sec_ner_2030": -1},
    },
    "equity": {
        "label": "Gender equity",
        "weight": 0.15,
        "question": "Is one sex systematically left behind?",
        "indicators": {"gender_gap_sec_abs": +1, "gender_gap_pri_abs": +1},
    },
    "learning": {
        "label": "Learning quality",
        "weight": 0.20,
        "question": "Does time in school translate into learning?",
        "indicators": {"lays": -1, "wb_learning_poverty": +1},
    },
    "out_of_school": {
        "label": "Out-of-school burden",
        "weight": 0.15,
        "question": "How many children are outside the system?",
        "indicators": {"oos_total_log": +1, "wb_oos_lowersec_rate": +1},
    },
    "momentum": {
        "label": "Momentum",
        "weight": 0.10,
        "question": "Is the secondary trajectory stalling?",
        "indicators": {"sec_ner_delta_2030": -1},
    },
}
PRIORITY_MIN_DOMAINS = 3            # countries need evidence in >= 3 domains to be ranked
PRIORITY_SENSITIVITY_DRAWS = 2000   # Dirichlet weight perturbations
PRIORITY_DIRICHLET_CONCENTRATION = 40.0
PRIORITY_TIERS = [(90, "Critical"), (75, "High"), (50, "Elevated"), (0, "Watch")]  # percentile cut-offs

# ---------------------------------------------------------------- district + engine
# All district-level figures are ILLUSTRATIVE (concept note §5) and must be
# replaced with pilot data before any operational use.
DISTRICT = {
    "name": "Illustrative District (Kano State calibration)",
    "expected_completers": 1800,
    "secondary_places": 1250,
    "usable_surplus_textbooks": 3400,
    "n_primary": 12,
    "n_secondary": 6,
    "extent_km": (46, 34),
    "walk_threshold_km": 5.0,       # beyond this, distance is treated as a barrier
    "distance_decay_km": 3.0,       # Huff-model decay for school choice
    "affordability_elasticity": 0.32,
    "calibration_country": "NGA",
}

COSTS = {  # USD, illustrative planning prices
    "currency": "USD",
    "new_textbook": 4.80,
    "new_kit": 420.0,
    "repair_textbook": 0.95,
    "transport_per_trip": 18.0,
    "transport_per_km": 0.65,
    "books_per_trip": 400,
    "share_rotation_per_move": 22.0,
    "verification_visit": 35.0,
}

ENGINE = {
    "min_learning_yield": 0.60,         # quality-before-reuse threshold
    "condition_factor": {"A": 1.00, "B": 0.90, "C": 0.85, "D": 0.0},  # C = after repair
    "repair_success_rate": 0.86,
    "edition_fit": {"current": 1.00, "legacy": 0.72},
    "grade_fit": {"exact": 1.00, "adjacent": 0.55},
    "reach_decay_km": 70.0,
    "buy_lead_time_weeks": 9,
    "move_lead_time_weeks": 2,
    "repair_lead_time_weeks": 3,
    "share_lead_time_weeks": 1,
    "weeks_to_term_start": 6,
    "max_move_km": 40.0,
}

KITS = {
    "slot_weeks": 3,
    "terms": ["Term 1", "Term 2", "Term 3"],
    "slots_per_term": 4,
    "max_circuit_km": 16.0,
    "coverage_threshold": 0.55,     # schools below this SDG 12 coverage are kit candidates
}

# conservative lifecycle factors used only for the impact view, labelled as assumptions
FOOTPRINT = {
    "kg_paper_per_textbook": 0.85,
    "kg_co2e_per_new_textbook": 1.9,
    "kg_co2e_per_tonne_km": 0.19,
    "kg_co2e_per_new_kit": 38.0,
}

# ---------------------------------------------------------------- Nigeria (real data)
# State and LGA evidence from the 2024/25 Annual School Census (Federal Ministry
# of Education, DNEMIS). See data/nigeria/manifest.json for sources and caveats.
NIGERIA_DIR = ROOT / "data" / "nigeria"
NIGERIA = {
    "demo_state": "Kano",
    "min_completeness": 25.0,        # % of schools reporting; below this a state is shown but not ranked
    "min_domains": 2,
    "min_lga_learners": 1000,        # smaller LGA rows are too thin to quote as best/worst
    "ube_learners_per_teacher": 35,  # UBE minimum standards, as shown on the EMIS portal
    "ube_learners_per_classroom": 35,
    "affordability_scale": 0.75,     # lower-middle income
    "zones": {
        "Benue": "North Central", "FCT": "North Central", "Kogi": "North Central", "Kwara": "North Central",
        "Nasarawa": "North Central", "Niger": "North Central", "Plateau": "North Central",
        "Adamawa": "North East", "Bauchi": "North East", "Borno": "North East", "Gombe": "North East",
        "Taraba": "North East", "Yobe": "North East",
        "Jigawa": "North West", "Kaduna": "North West", "Kano": "North West", "Katsina": "North West",
        "Kebbi": "North West", "Sokoto": "North West", "Zamfara": "North West",
        "Abia": "South East", "Anambra": "South East", "Ebonyi": "South East", "Enugu": "South East",
        "Imo": "South East",
        "Akwa Ibom": "South South", "Bayelsa": "South South", "Cross River": "South South", "Delta": "South South",
        "Edo": "South South", "Rivers": "South South",
        "Ekiti": "South West", "Lagos": "South West", "Ogun": "South West", "Ondo": "South West",
        "Osun": "South West", "Oyo": "South West",
    },
}
NIGERIA_PRIORITY = {
    "capacity": {
        "label": "Teachers & classrooms", "weight": 0.35,
        "question": "Are public schools carrying more learners than staff and rooms allow?",
        "indicators": {"primary_learner_teacher": +1, "jss_learner_teacher": +1,
                       "primary_learner_classroom": +1, "jss_learner_classroom": +1},
    },
    "progression": {
        "label": "Progression", "weight": 0.25,
        "question": "Is junior secondary enrolment far below primary?",
        "indicators": {"jss_per_100_primary": -1, "completion_lowersec": -1},
    },
    "equity": {
        "label": "Girls", "weight": 0.15,
        "question": "Are girls lost between primary and JSS?",
        "indicators": {"female_share_change_jss": -1, "oos_gap_female_lowersec": +1},
    },
    "out_of_school": {
        "label": "Out of school", "weight": 0.25,
        "question": "How many children are outside school?",
        "indicators": {"oos_primary": +1, "oos_lowersec": +1},
    },
}
NIGERIA_LABELS = {
    "primary_learner_teacher": "Learners per teacher, public primary",
    "jss_learner_teacher": "Learners per teacher, public JSS",
    "primary_learner_classroom": "Learners per classroom, public primary",
    "jss_learner_classroom": "Learners per classroom, public JSS",
    "jss_per_100_primary": "JSS learners per 100 primary learners",
    "completion_lowersec": "Lower-secondary completion rate (%)",
    "female_share_change_jss": "Change in girls' share, primary to JSS (pp)",
    "oos_gap_female_lowersec": "Out-of-school gap, girls minus boys, lower-secondary age (pp)",
    "oos_primary": "Out-of-school rate, primary age (%)",
    "oos_lowersec": "Out-of-school rate, lower-secondary age (%)",
}
