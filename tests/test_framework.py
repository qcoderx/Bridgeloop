"""Invariant tests for the BridgeLoop framework.

    python3 -m unittest discover tests

These check the properties the concept note commits to (quality before reuse,
BUY only for verified needs, a planning gap is conserved, nothing is allocated
twice) rather than specific numbers, so they survive data refreshes.
"""
from __future__ import annotations

import copy
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from bridgeloop import config, district as D, engine as E, kits as K, panel as P, priority as PR  # noqa: E402
from bridgeloop import forecast as F, sources, transition as T  # noqa: E402


class PanelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.panel, cls.ctx = P.build_panel()

    def test_all_four_challenge_datasets_loaded(self):
        files = {r.file for r in self.ctx["reports"]}
        self.assertEqual(files, set(config.CHALLENGE_FILES))
        for col in ("some_formal_edu", "sec_f", "lays", "oos_f"):
            self.assertGreater(self.panel[col].notna().sum(), 100, col)

    def test_no_aggregates_in_country_panel(self):
        self.assertFalse(self.panel.iso3.str.startswith("OWID").any())
        self.assertNotIn("WLD", set(self.panel.iso3))

    def test_derived_indicators(self):
        row = self.panel.dropna(subset=["sec_f", "sec_m", "pri_f", "pri_m"]).iloc[0]
        self.assertAlmostEqual(row.sec_ner, (row.sec_f + row.sec_m) / 2)
        self.assertAlmostEqual(row.transition_gap, row.pri_ner - row.sec_ner)


class ForecastTests(unittest.TestCase):
    """Uses the cached model outputs written by the pipeline (training takes ~1 min)."""

    @classmethod
    def setUpClass(cls):
        path = config.ARTIFACTS / "forecast.json"
        if not path.exists():
            raise unittest.SkipTest("run scripts/run_pipeline.py first")
        cls.fc = json.loads(path.read_text())

    def test_model_beats_baselines_out_of_time(self):
        for t, v in self.fc["targets"].items():
            m = v["backtest"]["mae"]
            self.assertLess(m["model"], m["persistence"], t)
            self.assertLess(m["model"], m["trend"], t)

    def test_conformal_coverage_near_nominal(self):
        for t, v in self.fc["targets"].items():
            self.assertGreaterEqual(v["backtest"]["coverage_80"], 0.75, t)

    def test_paths_are_ordered_and_bounded(self):
        for iso, c in self.fc["countries"].items():
            for t, f in c.items():
                for p in f["path"]:
                    self.assertTrue(0 <= p["p10"] <= p["p50"] + 1e-6 <= p["p90"] + 2e-6 <= 100 + 2e-6, (iso, t, p))


class PriorityTests(unittest.TestCase):
    def test_weights_sum_to_one(self):
        self.assertAlmostEqual(sum(d["weight"] for d in config.PRIORITY_DOMAINS.values()), 1.0)

    def test_ranks_are_a_permutation(self):
        panel, _ = P.build_panel()
        fc = json.loads((config.ARTIFACTS / "forecast.json").read_text())
        pr = PR.build(panel, F.summarise_country(fc))
        ranks = sorted(c["rank"] for c in pr["countries"] if c["rank"] is not None)
        self.assertEqual(ranks, list(range(1, len(ranks) + 1)))
        for c in pr["countries"]:
            if c["rank"] is not None:
                self.assertLessEqual(c["rank_p5"], c["rank_p95"])
                self.assertGreaterEqual(c["domains_covered"], config.PRIORITY_MIN_DOMAINS)


class DistrictTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d = D.build_district()
        cls.tr = T.simulate(cls.d["schools"], T.default_params())
        cls.en = E.run(cls.d, cls.tr)

    def test_concept_note_scenario_reproduced(self):
        self.assertEqual(self.tr["totals"]["completers"], config.DISTRICT["expected_completers"])
        self.assertEqual(self.tr["totals"]["capacity"], config.DISTRICT["secondary_places"])
        self.assertEqual(D._usable_surplus(self.d["batches"], self.d["schools"]), config.DISTRICT["usable_surplus_textbooks"])

    def test_cohort_is_conserved(self):
        for c in self.tr["communities"]:
            self.assertAlmostEqual(c["completers"], c["placed"] + sum(c["losses"].values()), places=6)

    def test_capacity_never_exceeded(self):
        for s in self.tr["secondaries"]:
            self.assertLessEqual(s["intake"], s["capacity"] + 1e-6)

    def test_levers_never_reduce_transitions(self):
        base = self.tr["totals"]["placed"]
        for change in ({"bursary": 1.0}, {"girls_programme": 1.0}, {"transport_subsidy": True},
                       {"capacity_add": {"S04": 100}}):
            p = T.default_params()
            p.update(change)
            self.assertGreaterEqual(T.simulate(self.d["schools"], p)["totals"]["placed"], base - 1e-6, change)

    def test_quality_before_reuse(self):
        thr = config.ENGINE["min_learning_yield"]
        for n in self.en["needs"]:
            for a in n["allocations"]:
                if a["decision"] in ("MOVE", "REPAIR", "SHARE"):
                    self.assertGreaterEqual(a["quality"] * a["reach"], thr - 1e-9, (n["id"], a))

    def test_buy_only_for_verified_needs(self):
        for n in self.en["needs"]:
            for a in n["allocations"]:
                if a["decision"] == "BUY":
                    self.assertTrue(n["verified"], n["id"])
                if a["decision"] == "VERIFY":
                    self.assertFalse(n["verified"], n["id"])

    def test_needs_fully_addressed(self):
        for n in self.en["needs"]:
            self.assertEqual(sum(a["qty"] for a in n["allocations"]), n["qty"], n["id"])

    def test_no_stock_allocated_twice(self):
        used = {}
        for n in self.en["needs"]:
            for a in n["allocations"]:
                if a["decision"] in ("MOVE", "REPAIR"):
                    key = (a["resource"], a["condition"])
                    used[key] = used.get(key, 0) + a["qty"]
        batches = {b["id"]: b for b in self.d["batches"]}
        for (bid, cond), q in used.items():
            self.assertLessEqual(q, batches[bid]["condition"][cond], (bid, cond))

    def test_circular_options_cheaper_than_new(self):
        for n in self.en["needs"]:
            buy = config.COSTS["new_textbook"] if n["kind"] == "textbook" else config.COSTS["new_kit"]
            for a in n["allocations"]:
                if a["decision"] in ("MOVE", "REPAIR", "SHARE"):
                    self.assertLess(a["unit_cost"], buy, (n["id"], a["decision"]))

    def test_higher_buy_price_never_reduces_circularity(self):
        A = E.default_assumptions()
        A["costs"]["new_textbook"] = 12.0
        hi = E.run(self.d, self.tr, A)["summary"]["units_circular"]
        self.assertGreaterEqual(hi, self.en["summary"]["units_circular"])

    def test_kit_plan_covers_each_candidate_once(self):
        kp = K.plan(self.d, self.tr)
        members = [s for c in kp["circuits"] for s in c["schools"]]
        self.assertEqual(sorted(members), sorted(c["id"] for c in kp["candidates"]))
        self.assertTrue(all(len(c["schools"]) <= config.KITS["slots_per_term"] for c in kp["circuits"]))
        self.assertLessEqual(kp["summary"]["kits_needed"], kp["summary"]["kits_naive"])

    def test_calibration_has_provenance(self):
        panel, _ = P.build_panel()
        wb, _, _ = sources.load_wb()
        cal = D.calibrate_all(panel, wb)
        self.assertGreater(len(cal), 100)
        for iso, c in cal.items():
            self.assertTrue(c["source"] and c["year"], iso)
            self.assertGreaterEqual(c["female_penalty"], 0)


if __name__ == "__main__":
    unittest.main()
