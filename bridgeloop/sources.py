"""Loaders for the four challenge datasets and the cached World Bank extracts.

Every frame returned here is long-form keyed by (iso3, year) and carries only
real country rows — regional aggregates are split out separately so they can be
used for global trend lines without contaminating cross-country rankings."""
from __future__ import annotations

import json
from dataclasses import dataclass

import pandas as pd

from . import config


@dataclass
class SourceReport:
    file: str
    label: str
    rows: int
    countries: int
    year_min: int
    year_max: int
    fields: list


def _read_challenge(name: str) -> pd.DataFrame:
    spec = config.CHALLENGE_FILES[name]
    df = pd.read_csv(config.RAW / name).rename(columns={"Entity": "entity", "Code": "iso3", "Year": "year"})
    df = df.rename(columns=spec["columns"])
    return df


def load_challenge() -> tuple[dict[str, pd.DataFrame], list[SourceReport]]:
    frames, reports = {}, []
    for name, spec in config.CHALLENGE_FILES.items():
        df = _read_challenge(name)
        countries = df[df.iso3.notna() & (df.iso3.str.len() == 3) & ~df.iso3.fillna("").str.startswith("OWID")]
        frames[name] = df
        reports.append(SourceReport(
            file=name, label=spec["label"], rows=len(df), countries=countries.iso3.nunique(),
            year_min=int(df.year.min()), year_max=int(df.year.max()), fields=list(spec["columns"].values()),
        ))
    return frames, reports


def country_rows(df: pd.DataFrame) -> pd.DataFrame:
    mask = df.iso3.notna() & (df.iso3.str.len() == 3) & ~df.iso3.fillna("").str.startswith("OWID")
    return df[mask].copy()


def world_rows(df: pd.DataFrame) -> pd.DataFrame:
    return df[df.entity == "World"].copy()


def load_wb() -> tuple[pd.DataFrame, pd.DataFrame, dict]:
    """Returns (wide indicator panel incl. aggregates, country metadata, manifest)."""
    recs = json.loads((config.EXTERNAL / "wb_indicators.json").read_text())
    long = pd.DataFrame(recs)
    wide = long.pivot_table(index=["iso3", "year"], columns="key", values="value").reset_index()
    wide.columns.name = None
    meta = pd.DataFrame(json.loads((config.EXTERNAL / "wb_countries.json").read_text()))
    # the World Bank API returns some region names with trailing spaces
    for col in ("name", "region", "income"):
        meta[col] = meta[col].str.strip()
    manifest = json.loads((config.EXTERNAL / "manifest.json").read_text())
    return wide, meta, manifest
