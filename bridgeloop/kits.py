"""Sustainability learning targeting — SDG 12 kit rotation planner.

Instead of buying a separate sustainability kit for every school, BridgeLoop
targets schools with documented curriculum gaps and groups them into rotation
circuits. Each circuit shares one kit, which visits each member school for a
fixed slot every term.

  need score = (1 - SDG 12 coverage) x log10(learners) x (0.5 + 0.5 x teacher readiness)

Teacher readiness enters as a *multiplier*, not a filter: a kit that arrives at
a school with no prepared teacher is less likely to be used, so the kit goes to
where it will be taught first. Circuits are built greedily from the highest-need
unassigned school, adding the nearest candidates within the circuit radius.
Mirrored in dashboard/src/model/kits.ts.
"""
from __future__ import annotations

import math

from . import config


def _d(a, b):
    return math.hypot(a["x"] - b["x"], a["y"] - b["y"])


def learners_of(s: dict, intake: dict) -> int:
    return int(round(sum(intake.get(s["id"], v) if g == "JSS1" else v for g, v in s["enrolment"].items())))


def plan(district: dict, transition: dict, params: dict | None = None) -> dict:
    P = dict(config.KITS)
    if params:
        P.update(params)
    intake = {s["id"]: s["intake"] for s in transition["secondaries"]}
    cands = []
    for s in district["schools"]:
        if s["sdg12_coverage"] >= P["coverage_threshold"]:
            continue
        L = learners_of(s, intake)
        score = (1 - s["sdg12_coverage"]) * math.log10(max(L, 10)) * (0.5 + 0.5 * s["teacher_readiness"])
        cands.append({"id": s["id"], "name": s["name"], "type": s["type"], "x": s["x"], "y": s["y"],
                      "learners": L, "coverage": s["sdg12_coverage"], "readiness": s["teacher_readiness"],
                      "need": score})
    cands.sort(key=lambda c: (-c["need"], c["id"]))
    unassigned = [c["id"] for c in cands]
    by_id = {c["id"]: c for c in cands}
    size = P["slots_per_term"]
    circuits = []
    while unassigned:
        seed = by_id[unassigned.pop(0)]
        members = [seed]
        near = sorted((i for i in unassigned if _d(seed, by_id[i]) <= P["max_circuit_km"]),
                      key=lambda i: (_d(seed, by_id[i]), i))
        for i in near[: size - 1]:
            members.append(by_id[i])
            unassigned.remove(i)
        # nearest-neighbour route from the seed
        route, rest = [members[0]], members[1:]
        while rest:
            nxt = min(rest, key=lambda c: (_d(route[-1], c), c["id"]))
            route.append(nxt)
            rest.remove(nxt)
        km = sum(_d(route[i], route[i + 1]) for i in range(len(route) - 1))
        if len(route) > 1:
            km += _d(route[-1], route[0])
        circuits.append({"kit": f"SDG12-{len(circuits) + 1:02d}", "schools": [c["id"] for c in route],
                         "route_km_per_term": km, "learners": sum(c["learners"] for c in route),
                         "avg_need": sum(c["need"] for c in route) / len(route)})

    schedule = []
    for c in circuits:
        n = len(c["schools"])
        for t, term in enumerate(P["terms"]):
            order = c["schools"][t % n:] + c["schools"][: t % n]  # rotate who goes first each term
            for slot, sid in enumerate(order):
                start = slot * P["slot_weeks"] + 1
                schedule.append({"kit": c["kit"], "school": sid, "term": term, "slot": slot + 1,
                                 "weeks": [start, start + P["slot_weeks"] - 1]})

    C, FP = config.COSTS, config.FOOTPRINT
    kits_needed = len(circuits)
    naive = len(cands)
    moves = sum(max(len(c["schools"]) - 1, 0) + (1 if len(c["schools"]) > 1 else 0) for c in circuits) * len(P["terms"])
    rot_cost = moves * C["share_rotation_per_move"]
    return {
        "params": P, "candidates": cands, "circuits": circuits, "schedule": schedule,
        "summary": {
            "candidate_schools": naive, "kits_needed": kits_needed, "kits_naive": naive,
            "kits_avoided": naive - kits_needed,
            "cost": kits_needed * C["new_kit"] + rot_cost, "cost_naive": naive * C["new_kit"],
            "rotation_cost": rot_cost,
            "learners_reached": sum(c["learners"] for c in cands),
            "co2e_avoided_kg": (naive - kits_needed) * FP["kg_co2e_per_new_kit"],
            "km_per_term": sum(c["route_km_per_term"] for c in circuits),
        },
    }
