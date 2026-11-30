"""District transition scenario — cohort-flow simulation.

Projects how a cohort of primary completers flows into secondary places and
*separates the barriers* that stop them, in a fixed attribution order:

  1. affordability  — household cost barrier (poverty x elasticity, reduced by bursaries)
  2. gender         — female-specific penalty calibrated from national evidence
  3. distance       — no secondary school within the effective travel threshold
  4. capacity       — reachable schools are full after allocation

Allocation is a capacity-constrained Huff model: each community's remaining
learners are split across reachable schools by exp(-distance/decay); requests
above a school's spare capacity are scaled back and the overflow re-routed in
further rounds to schools that still have room.

The output is a *planning* estimate. A capacity gap is not a prediction that a
given number of children will drop out (concept note §5).

The TypeScript port (dashboard/src/model/transition.ts) mirrors this exactly
and is checked against it by tests/parity.
"""
from __future__ import annotations

import math

from . import config

ROUNDS = 8
SUBSIDY_EXTRA_KM = 7.0
MAX_REACH_EXTRA_KM = 12.0


def default_params(calibration: dict | None = None) -> dict:
    cal = calibration or {}
    return {
        "walk_threshold_km": config.DISTRICT["walk_threshold_km"],
        "distance_decay_km": config.DISTRICT["distance_decay_km"],
        "affordability_elasticity": config.DISTRICT["affordability_elasticity"],
        "affordability_scale": cal.get("affordability_scale", 0.75),
        "female_penalty": cal.get("female_penalty", 0.05),
        "transport_subsidy": False,
        "bursary": 0.0,
        "girls_programme": 0.0,
        "capacity_add": {},
    }


def dist(a: dict, b: dict) -> float:
    return math.hypot(a["x"] - b["x"], a["y"] - b["y"])


def simulate(schools: list, params: dict) -> dict:
    prim = [s for s in schools if s["type"] == "primary"]
    sec = [s for s in schools if s["type"] == "secondary"]
    thr = params["walk_threshold_km"] + (SUBSIDY_EXTRA_KM if params["transport_subsidy"] else 0.0)
    reach = thr + MAX_REACH_EXTRA_KM
    decay = params["distance_decay_km"]
    cap = {s["id"]: float(s["capacity"] + params["capacity_add"].get(s["id"], 0)) for s in sec}
    spare = dict(cap)

    comm = []
    for s in prim:
        c = float(s["completers"])
        f, m = c * s["female_share"], c * (1 - s["female_share"])
        aff = min(0.9, max(0.0, params["affordability_elasticity"] * params["affordability_scale"]
                           * s["poverty"] * (1 - params["bursary"])))
        la_f, la_m = f * aff, m * aff
        f, m = f - la_f, m - la_m
        gpen = min(0.9, max(0.0, params["female_penalty"] * (1 - params["girls_programme"])))
        lg = f * gpen
        f -= lg
        dmin = min(dist(s, j) for j in sec)
        dl = 0.0 if dmin <= thr else 0.6 * (1 - math.exp(-(dmin - thr) / 8.0))
        ld_f, ld_m = f * dl, m * dl
        f, m = f - ld_f, m - ld_m
        comm.append({"id": s["id"], "name": s["name"], "completers": c,
                     "female": c * s["female_share"], "male": c * (1 - s["female_share"]),
                     "nearest_km": dmin, "aff": la_f + la_m, "gender": lg, "distance": ld_f + ld_m,
                     "rem_f": f, "rem_m": m, "placed_f": 0.0, "placed_m": 0.0, "flows": {},
                     "_src": s})

    first_pref = {j["id"]: 0.0 for j in sec}
    for rnd in range(ROUNDS):
        req = {j["id"]: 0.0 for j in sec}
        alloc = []
        for c in comm:
            tot = c["rem_f"] + c["rem_m"]
            if tot <= 1e-9:
                continue
            cands = []
            for j in sec:
                d = dist(c["_src"], j)
                if spare[j["id"]] > 1e-9 and d <= reach:
                    cands.append((j["id"], math.exp(-d / decay)))
            if not cands:
                continue
            ws = sum(w for _, w in cands)
            for jid, w in cands:
                a = tot * w / ws
                alloc.append((c, jid, a))
                req[jid] += a
        if not alloc:
            break
        if rnd == 0:
            first_pref = dict(req)
        ratio = {jid: (min(1.0, spare[jid] / req[jid]) if req[jid] > 0 else 0.0) for jid in req}
        taken = {}
        for c, jid, a in alloc:
            take = a * ratio[jid]
            taken.setdefault(id(c), (c, []))[1].append((jid, take))
        for c, items in taken.values():
            tot = c["rem_f"] + c["rem_m"]
            sf = c["rem_f"] / tot if tot > 0 else 0.0
            got = 0.0
            for jid, take in items:
                spare[jid] -= take
                c["flows"][jid] = c["flows"].get(jid, 0.0) + take
                got += take
            c["placed_f"] += got * sf
            c["placed_m"] += got * (1 - sf)
            c["rem_f"] -= got * sf
            c["rem_m"] -= got * (1 - sf)

    communities = []
    for c in comm:
        capacity_loss = c["rem_f"] + c["rem_m"]
        placed = c["placed_f"] + c["placed_m"]
        communities.append({
            "id": c["id"], "name": c["name"], "completers": c["completers"],
            "female": c["female"], "male": c["male"], "nearest_km": c["nearest_km"],
            "losses": {"affordability": c["aff"], "gender": c["gender"], "distance": c["distance"],
                       "capacity": capacity_loss},
            "placed": placed, "placed_f": c["placed_f"], "placed_m": c["placed_m"],
            "transition_rate": placed / c["completers"] if c["completers"] else 0.0,
            "flows": [{"to": k, "learners": v} for k, v in sorted(c["flows"].items()) if v > 1e-9],
        })
    secondaries = []
    for j in sec:
        intake = cap[j["id"]] - spare[j["id"]]
        secondaries.append({"id": j["id"], "name": j["name"], "capacity": cap[j["id"]],
                            "base_capacity": float(j["capacity"]), "intake": intake,
                            "first_preference_demand": first_pref.get(j["id"], 0.0),
                            "utilisation": intake / cap[j["id"]] if cap[j["id"]] else 0.0})
    comp = sum(c["completers"] for c in communities)
    placed = sum(c["placed"] for c in communities)
    fem = sum(c["female"] for c in communities)
    pf = sum(c["placed_f"] for c in communities)
    losses = {k: sum(c["losses"][k] for c in communities) for k in ("affordability", "gender", "distance", "capacity")}
    total_cap = sum(cap.values())
    return {
        "params": {k: v for k, v in params.items()},
        "threshold_km": thr,
        "communities": communities,
        "secondaries": secondaries,
        "totals": {
            "completers": comp, "capacity": total_cap, "planning_gap": comp - total_cap,
            "placed": placed, "not_transitioning": comp - placed,
            "transition_rate": placed / comp if comp else 0.0,
            "transition_rate_f": pf / fem if fem else 0.0,
            "transition_rate_m": (placed - pf) / (comp - fem) if comp - fem else 0.0,
            "losses": losses,
            "seats_unfilled": sum(spare.values()),
        },
    }
