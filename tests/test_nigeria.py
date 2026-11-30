"""Checks on the Nigeria data layer: the census reconciles, the index behaves,
and the redistribution numbers can't promise more than the data allows."""
import json
import unittest

import pandas as pd

from bridgeloop import config, nigeria as NG

PROC = config.NIGERIA_DIR / "processed"


class TestNigeriaData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = NG.load()
        cls.ind = NG.state_indicators(cls.data)
        cls.bundle = NG.build()

    def test_raw_files_have_expected_columns(self):
        expect = {
            "emis_state.csv": {"state", "ownership", "learners", "teachers", "classrooms", "completeness_pct"},
            "emis_state_level_sex.csv": {"state", "ownership", "level", "sex", "learners"},
            "emis_lga.csv": {"state", "lga", "lga_id", "learners", "learner_teacher", "learner_classroom"},
            "emis_lga_level.csv": {"state", "level", "lga", "learners", "learner_teacher", "teachers_implied"},
            "mics_state.csv": {"state", "oos_primary", "oos_lowersec", "oos_lowersec_female", "oos_lowersec_male"},
        }
        for f, cols in expect.items():
            df = pd.read_csv(PROC / f)
            self.assertTrue(cols <= set(df.columns), f"{f} missing {cols - set(df.columns)}")

    def test_all_37_states_everywhere(self):
        geo = {f["properties"]["state"] for f in self.data["geo"]["features"]}
        self.assertEqual(len(self.ind), 37)
        self.assertEqual(set(self.ind.index), geo)
        self.assertEqual(set(self.data["mics"].state), geo)

    def test_census_reconciles_with_national_headline(self):
        # figures shown on https://emis.education.gov.ng/portal/ for 2024/2025
        n = self.bundle["national"]
        self.assertEqual(n["learners"], 39_825_932)
        self.assertEqual(n["teachers"], 1_185_610)
        self.assertEqual(n["classrooms"], 725_778)
        self.assertEqual(n["schools_expected"], 230_844)
        self.assertEqual(n["schools_submitted"], 124_066)

    def test_level_sex_adds_up_to_state_learners(self):
        ls = self.data["level_sex"]
        st = self.data["state"].set_index(["state", "ownership"]).learners
        sums = ls.groupby(["state", "ownership"]).learners.sum()
        for key, v in sums.items():
            self.assertAlmostEqual(v, st[key], delta=1, msg=str(key))

    def test_shares_and_rates_in_range(self):
        for c in ("female_share_primary", "female_share_jss", "oos_primary", "oos_lowersec", "completeness_pct"):
            v = self.ind[c].dropna()
            self.assertTrue(((v >= 0) & (v <= 100)).all(), c)

    def test_low_reporting_states_are_not_ranked(self):
        floor = config.NIGERIA["min_completeness"]
        for s in self.bundle["states"]:
            if s["priority"]["rank"] is not None:
                self.assertGreaterEqual(s["completeness_pct"], floor, s["state"])
        rivers = next(s for s in self.bundle["states"] if s["state"] == "Rivers")
        self.assertIsNone(rivers["priority"]["rank"])

    def test_ranks_are_a_permutation(self):
        ranks = sorted(s["priority"]["rank"] for s in self.bundle["states"] if s["priority"]["rank"])
        self.assertEqual(ranks, list(range(1, len(ranks) + 1)))
        for s in self.bundle["states"]:
            p = s["priority"]
            if p["rank"]:
                self.assertLessEqual(p["rank_p5"], p["rank_p95"])

    def test_redistribution_never_promises_more_than_exists(self):
        for r in self.bundle["redistribution"]["states"]:
            self.assertLessEqual(r["teachers_movable"], r["teacher_deficit"])
            self.assertLessEqual(r["teachers_movable"], r["teacher_surplus"])
            self.assertEqual(r["teachers_movable"] + r["teachers_to_hire"], r["teacher_deficit"])
            self.assertGreaterEqual(r["equalise_teachers_to_move"], 0)
            self.assertLessEqual(r["equalise_teachers_to_move"], r["teachers"])

    def test_demo_state_calibration_uses_state_survey(self):
        cal = self.bundle["calibration"][config.NIGERIA["demo_state"]]
        self.assertIn("MICS 2021", cal["source"])
        self.assertGreaterEqual(cal["female_penalty"], 0)
        self.assertLessEqual(cal["female_penalty"], 0.35)

    def test_exported_bundle_matches(self):
        p = config.OUTPUT / "nigeria.json"
        if not p.exists():
            self.skipTest("run the pipeline first")
        b = json.loads(p.read_text())
        self.assertEqual(len(b["states"]), 37)
        self.assertEqual(b["national"]["learners"], 39_825_932)


if __name__ == "__main__":
    unittest.main()
