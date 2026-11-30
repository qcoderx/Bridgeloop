"""Out-of-school rates by state and sex, from UNICEF's MICS-EAGLE fact sheets.

Source: UNICEF Nigeria, "Nigeria Education Fact Sheets 2023: Analyses for
learning and equity using MICS data" (MICS-EAGLE), based on the 2021 Nigeria
Multiple Indicator Cluster Survey (NBS / UNICEF).
https://www.unicef.org/nigeria/media/9211/file/Nigeria%20Education%20Fact%20Sheets.pdf

Table: "Out-of-school rate by state and socio-economic and demographic
characteristics" (page 31). We read it with pdfplumber's table extraction so
blank cells keep their column, and keep total / male / female for primary and
lower-secondary age.

Output: data/nigeria/processed/mics_state.csv
"""
from __future__ import annotations

from pathlib import Path

import pandas as pd
import pdfplumber

ROOT = Path(__file__).resolve().parents[1]
PDF = ROOT / "data" / "nigeria" / "raw" / "unicef_nigeria_mics_eagle_2023.pdf"
OUT = ROOT / "data" / "nigeria" / "processed" / "mics_state.csv"
PAGE = 31  # 1-based, as printed in the report

COLS = ["state", "_", "oos_primary", "oos_primary_male", "oos_primary_female", "oos_primary_urban",
        "oos_primary_rural", "oos_primary_poorest", "oos_primary_richest",
        "oos_lowersec", "oos_lowersec_male", "oos_lowersec_female", "oos_lowersec_urban",
        "oos_lowersec_rural", "oos_lowersec_poorest", "oos_lowersec_richest"]
KEEP = ["oos_primary", "oos_primary_male", "oos_primary_female",
        "oos_lowersec", "oos_lowersec_male", "oos_lowersec_female"]
NAMES = {"Fct": "FCT"}


def main() -> None:
    with pdfplumber.open(PDF) as pdf:
        page = pdf.pages[PAGE - 1]
        assert "Out-of-school rate by state" in page.extract_text()
        table = page.extract_tables()[0]
    rows = [r for r in table if r and r[0] and r[0] not in ("STATE", "")]
    df = pd.DataFrame(rows, columns=COLS).drop(columns="_")
    df["state"] = df.state.str.strip().replace(NAMES)
    for c in df.columns[1:]:
        df[c] = pd.to_numeric(df[c].replace("", None), errors="coerce")
    df = df[["state"] + KEEP]
    df["oos_gap_female_lowersec"] = df.oos_lowersec_female - df.oos_lowersec_male
    df["oos_gap_female_primary"] = df.oos_primary_female - df.oos_primary_male
    assert len(df) == 37, f"expected 37 states, got {len(df)}"
    assert df.oos_primary.notna().all() and df.oos_lowersec.notna().all()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    df.sort_values("state").to_csv(OUT, index=False)
    print(df.sort_values("oos_lowersec", ascending=False).to_string(index=False))


if __name__ == "__main__":
    main()
