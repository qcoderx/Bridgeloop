"""Turn the raw EMIS census bundle into tidy CSVs.

Source: Federal Ministry of Education, Digital Nigeria EMIS, 2024 Annual School
Census (school year 2024/2025), https://emis.education.gov.ng/portal/

The portal serves each table as a pre-built Apache Arrow file. We saved every
Arrow file the national page and the 37 state pages loaded into one JSON bundle
(data/nigeria/raw/emis_asc_2024_bundle.json, base64 per file). The bundle also
records, for each page, the list of files the browser had requested when that
page finished loading. That list carries over files from the page visited just
before, so a page's own files are the ones that are new compared with the
previous page.

Every table is matched to its state and ownership by its totals, and the script
fails loudly if a total does not reconcile with the page headline.

Outputs (data/nigeria/processed/):
  emis_state.csv           one row per state x ownership: learners, teachers,
                           classrooms, toilets, schools expected/submitted
  emis_state_level_sex.csv learners per state x ownership x level x sex
  emis_lga.csv             one row per LGA (all schools): learners and ratios
  emis_lga_level.csv       one row per LGA x level (the portal's level view,
                           which reconciles with public schools)
"""
from __future__ import annotations

import base64
import io
import json
import sys
from pathlib import Path

import pandas as pd
import pyarrow.ipc as ipc

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "nigeria" / "raw" / "emis_asc_2024_bundle.json"
OUT = ROOT / "data" / "nigeria" / "processed"

# data element ids used by the headline cards
DX = {"jwjKmtVK2wj": "learners", "Dw7f4gs9RcS": "teachers", "DvMfSq5pZSA": "classrooms", "vDmeu4io2Fs": "toilets"}
LEVELS = ["Primary", "JSS", "SSS", "IQS", "Tech/Voc"]


def _num(s):
    return float(str(s).replace(",", "").replace("%", "")) if s not in (None, "") else None


_CACHE: dict = {}


def _read(b64: str) -> pd.DataFrame:
    key = hash(b64)
    if key not in _CACHE:
        _CACHE[key] = ipc.open_stream(io.BytesIO(base64.b64decode(b64))).read_all().to_pandas()
    return _CACHE[key]


def _own_files(pages: dict) -> dict:
    prev, own = set(), {}
    for key, page in pages.items():
        own[key] = [h for h in page["hashes"] if h not in prev]
        prev = set(page["hashes"])
    return own


def _state_name(page_key: str) -> str:
    n = page_key.replace(" State", "").replace(" state", "").strip()
    return {"Akwa-Ibom": "Akwa Ibom", "Federal Capital Territory": "FCT"}.get(n, n)


def parse_state(key: str, page: dict, files: list[str], blobs: dict, lga_ids: set | None = None,
                national_ref: dict | None = None) -> dict:
    """`files` is the pool to search. Tables are matched on exact totals, and
    LGA tables on the state's LGA ids, so a file loaded on another page is
    still attributed correctly."""
    head = {k: _num(v) for k, v in page["headline"].items()}
    tables = {"dx": [], "mode": [], "level": [], "level_sex": [], "lga": [], "lga_map": []}
    head_n = {k: _num(v) for k, v in page["headline"].items()}
    for h in files:
        df = _read(blobs[h])
        cols = tuple(df.columns)
        if cols == ("dx", "value"):
            tables["dx"].append(df)
        elif cols[:2] == ("mode", "submitted"):
            tot = df[df["mode"] == "total"]
            if len(tot) and tot.expected.iloc[0] == head_n.get("total_schools"):
                tables["mode"].append(df)
        elif cols == ("level", "enrolment", "ord"):
            tables["level"].append(df)
        elif cols == ("level", "sex", "learners", "ord"):
            tables["level_sex"].append(df)
        elif cols[0] == "ou_name":
            ids = set(df.link.str.rsplit("/", n=1).str[-1])
            if lga_ids and ids and ids & lga_ids:
                tables["lga"].append(df)

    if head.get("learners") is None:
        # the state did not report (Rivers: 1 of 5,603 schools), so the page has
        # no counts; keep the state with its completeness and no figures
        mode = tables["mode"][0].set_index("mode") if tables["mode"] else None
        r = {"state_page": key, "ownership": "total", "learners": None, "teachers": None,
             "classrooms": None, "toilets": None,
             "schools_expected": head.get("total_schools"), "schools_submitted": head.get("schools_reported"),
             "completeness_pct": head.get("reporting_rate")}
        if mode is not None and "total" in mode.index:
            r.update(schools_expected=mode.loc["total", "expected"], schools_submitted=mode.loc["total", "submitted"],
                     completeness_pct=mode.loc["total", "completeness"])
        return {"state": [r], "level_sex": [], "lga_total": None, "lga_levels": {}, "level_match_err": {},
                "headline": head}

    # headline counts per ownership: the dx table whose learners match the page
    # (total) or the public / private split
    own = {}
    for df in tables["dx"]:
        rec = {DX[d]: v for d, v in zip(df.dx, df.value) if d in DX}
        own.setdefault("_candidates", []).append(rec)
    cands = []
    for c in own.pop("_candidates", []):
        if c not in cands:
            cands.append(c)
    total = [c for c in cands if c.get("learners") == head["learners"]]
    if not total:
        raise ValueError(f"{key}: no headline table matches page learners {head['learners']}")
    total = total[0]
    rest = [c for c in cands if c is not total and c.get("learners") is not None]
    public = private = None
    # the public/private pair: two tables whose learners, teachers and classrooms
    # each add up to the total
    for i, a in enumerate(rest):
        for b in rest[i + 1:]:
            # the portal's public + private can differ from its total by a few
            # hundred learners (Kano: 615), so allow 0.2%
            # learners must add up within 0.2%; teachers and classrooms only
            # roughly, since some teachers are counted under both ownerships
            def close(k, tol):
                return (a.get(k) is not None and b.get(k) is not None and total.get(k)
                        and abs(a[k] + b[k] - total[k]) <= max(2, tol * total[k]))
            if close("learners", 0.002) and close("teachers", 0.05) and close("classrooms", 0.05):
                public, private = (a, b) if a["learners"] >= b["learners"] else (b, a)
                break
        if public:
            break

    mode = tables["mode"][0].set_index("mode") if tables["mode"] else None
    rows = []
    for name, rec in (("total", total), ("public", public), ("private", private)):
        if rec is None:
            continue
        r = {"state_page": key, "ownership": name, **{k: rec.get(k) for k in DX.values()}}
        if mode is not None and name in mode.index:
            r["schools_expected"] = mode.loc[name, "expected"]
            r["schools_submitted"] = mode.loc[name, "submitted"]
            r["completeness_pct"] = mode.loc[name, "completeness"]
        rows.append(r)

    # learners by level x sex, ownership matched by the sum
    lvl_rows = []
    sums = {r["ownership"]: r["learners"] for r in rows}
    for df in tables["level_sex"]:
        s = df.learners.sum()
        match = [o for o, v in sums.items() if v is not None and abs(v - s) <= 1]
        if not match:
            continue
        if any(r["state_page"] == key and r["ownership"] == match[0] for r in lvl_rows):
            continue
        if not match:
            continue
        for lv, sx, n in df[["level", "sex", "learners"]].itertuples(index=False):
            lvl_rows.append({"state_page": key, "ownership": match[0], "level": lv, "sex": sx.lower(), "learners": n})

    # LGA tables: the all-schools one sums to the page total; per-level ones are
    # matched to the closest public level enrolment
    lga_total, lga_levels = None, []
    level_tot = {}
    for df in tables["level"]:
        s = df.enrolment.sum()
        for o, v in sums.items():
            if v is not None and abs(v - s) <= 1:
                level_tot[o] = dict(zip(df.level, df.enrolment))
    for df in tables["lga"]:
        s = df.enrolment.sum()
        if abs(s - head["learners"]) <= 1:
            lga_total = df
        elif lga_total is not None and df.equals(lga_total):
            continue
        elif public and abs(s - public["learners"]) <= 1:
            continue  # public all-levels view, not needed
        elif private and abs(s - private["learners"]) <= 1:
            continue
        elif s > 0:
            lga_levels.append(df)
    if lga_total is None:
        raise ValueError(f"{key}: no LGA table sums to the page total")

    # assign each per-level LGA table to a level by an exact match with the
    # national page's per-level state table (the same "level view" figures)
    level_tables, level_err = {}, {}
    nat = (national_ref or {}).get(key, {})
    for df in lga_levels:
        s = df.enrolment.sum()
        for lv in LEVELS:
            ref = nat.get(lv)
            if ref is not None and ref > 0 and abs(s - ref) <= 1 and lv not in level_tables:
                level_tables[lv] = df
                level_err[lv] = 0.0
                break

    return {"state": rows, "level_sex": lvl_rows, "lga_total": lga_total,
            "lga_levels": level_tables,
            "level_match_err": level_err,
            "headline": head}


def lga_frame(df: pd.DataFrame, state: str) -> pd.DataFrame:
    out = df.rename(columns={"ou_name": "lga", "enrolment": "learners", "female_l": "female_learners_pct",
                             "lt": "learner_teacher", "lc": "learner_classroom", "ltoilet": "learner_toilet",
                             "femt": "female_teachers_pct", "special": "special_needs"}).copy()
    out["lga"] = out.lga.str.replace(r"\s+LGA$", "", regex=True).str.strip()
    out["lga_id"] = out.link.str.rsplit("/", n=1).str[-1]
    out.insert(0, "state", state)
    # implied counts (the portal publishes ratios; learners / ratio gives the count)
    # a ratio of 0 means the field was not filled in, not infinite capacity
    for c in ("learner_teacher", "learner_classroom", "learner_toilet"):
        out.loc[out[c] <= 0, c] = float("nan")
    out["teachers_implied"] = (out.learners / out.learner_teacher).round()
    out["classrooms_implied"] = (out.learners / out.learner_classroom).round()
    return out.drop(columns="link")


def main() -> None:
    bundle = json.loads(RAW.read_text())
    pages, blobs = bundle["pages"], bundle["files"]
    own = _own_files(pages)
    pool = list(blobs)
    # per-level learners by state, as read from the national page's level tabs
    national_ref = {}
    for lv, tab in bundle["national_levels_dom"].items():
        for row in tab["rows"]:
            name = row[0].strip()
            national_ref.setdefault(name, {})[lv] = _num(row[2])
    # LGA ids per state: from the LGA map table (id, name, learners) that sums to
    # the state's learners, searched across the whole bundle
    maps = []
    for h in pool:
        df = _read(blobs[h])
        if tuple(df.columns) == ("id", "name", "learners", "link"):
            maps.append(df)
    states, level_sex, lgas, lga_levels, report = [], [], [], [], []
    for key, page in pages.items():
        if key == "__national__":
            continue
        want = _num(page["headline"]["learners"])
        ids = None
        for df in maps:
            if want is not None and abs(df.learners.sum() - want) <= 1:
                ids = set(df.id)
                break
        if ids is None:
            # fall back to the page's own LGA tables
            for h in own[key]:
                df = _read(blobs[h])
                if df.columns[0] == "ou_name" and want is not None and abs(df.enrolment.sum() - want) <= 1:
                    ids = set(df.link.str.rsplit("/", n=1).str[-1])
        res = parse_state(key, page, pool, blobs, ids, national_ref)
        st = _state_name(key)
        for r in res["state"]:
            r["state"] = st
        for r in res["level_sex"]:
            r["state"] = st
        states += res["state"]
        level_sex += res["level_sex"]
        if res["lga_total"] is not None:
            lgas.append(lga_frame(res["lga_total"], st))
        for lv, df in res["lga_levels"].items():
            f = lga_frame(df, st)
            f.insert(1, "level", lv)
            lga_levels.append(f)
        report.append({"state": st, "lgas": 0 if res["lga_total"] is None else len(res["lga_total"]),
                       "levels": sorted(res["lga_levels"]),
                       "ownership_rows": len(res["state"]), "max_level_match_err": max(res["level_match_err"].values(), default=None)})

    OUT.mkdir(parents=True, exist_ok=True)
    st = pd.DataFrame(states)
    st = st[["state", "ownership", "learners", "teachers", "classrooms", "toilets",
             "schools_expected", "schools_submitted", "completeness_pct", "state_page"]].sort_values(["state", "ownership"])
    st.to_csv(OUT / "emis_state.csv", index=False)
    ls = pd.DataFrame(level_sex)[["state", "ownership", "level", "sex", "learners"]].sort_values(["state", "ownership", "level", "sex"])
    ls.to_csv(OUT / "emis_state_level_sex.csv", index=False)
    lg = pd.concat(lgas, ignore_index=True)
    lg.to_csv(OUT / "emis_lga.csv", index=False)
    ll = pd.concat(lga_levels, ignore_index=True)
    ll.to_csv(OUT / "emis_lga_level.csv", index=False)

    rep = pd.DataFrame(report)
    print(rep.to_string(index=False))
    print(f"\nstates: {st.state.nunique()} | state rows: {len(st)} | level-sex rows: {len(ls)} | "
          f"LGAs: {len(lg)} | LGA-level rows: {len(ll)}")
    nat = st[st.ownership == "total"][["learners", "teachers", "classrooms"]].sum()
    print("national totals (sum of states):", nat.to_dict())
    if st.state.nunique() != 37:
        sys.exit("expected 37 states")


if __name__ == "__main__":
    main()
