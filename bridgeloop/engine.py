"""BUY / MOVE / REPAIR / SHARE decision engine with Learning Yield Intelligence.

For every identified need, the engine compares feasible responses instead of
defaulting to procurement:

  MOVE    transfer usable surplus (condition A/B) of the same subject and grade
  REPAIR  restore screened, repairable (condition C) copies, locally or nearby
  SHARE   rotate an intermittent-use resource (kits, atlas sets) between schools
  BUY     purchase new, curriculum-aligned stock — only for a VERIFIED need
  VERIFY  if a need is unverified, the unmet remainder is held for verification

Learning Yield (LY) per delivered unit — the expected usefulness of an allocation:

    quality = edition_fit x grade_fit x condition_factor
    LY      = quality x reach x timeliness x utilisation

  reach       = exp(-distance / reach_decay)          (transport burden and loss)
  timeliness  = 0.6 + 0.4 x min(1, weeks_to_term / lead_time)
  utilisation = the receiving school's reported usage rate (resource passports)

Quality before reuse: any option with quality x reach below the threshold is
rejected and recorded with its reason — unsuitable material is never counted as
a circularity success.

Options are ranked by cost-effectiveness (LY per dollar). Needs are served in
priority order (shortfall, learning need, transition grade, equity), so the
most urgent needs get first claim on the best surplus. The whole procedure is
deterministic and mirrored in dashboard/src/model/engine.ts.
"""
from __future__ import annotations

import math

from . import config
from .district import PRIMARY_GRADES, SECONDARY_GRADES

GRADE_ORDER = PRIMARY_GRADES + SECONDARY_GRADES
KIT_SUBJECT = {"Science practical kit": ("Basic Science", "secondary"),
               "Atlas & map set": ("Social Studies", "primary")}


def default_assumptions() -> dict:
    return {"costs": dict(config.COSTS), "engine": {k: (dict(v) if isinstance(v, dict) else v)
                                                    for k, v in config.ENGINE.items()},
            "footprint": dict(config.FOOTPRINT)}


def _d(a, b):
    return math.hypot(a["x"] - b["x"], a["y"] - b["y"])


def _timeliness(eng, lead):
    return 0.6 + 0.4 * min(1.0, eng["weeks_to_term_start"] / lead)


def build_needs(district: dict, transition: dict) -> list:
    """Derive textbook and kit needs from enrolment and the projected intake."""
    intake = {s["id"]: s["intake"] for s in transition["secondaries"]}
    pov = {c["id"]: c["_poverty"] for c in _with_poverty(district, transition)}
    by_key = {(b["school"], b["grade"], b["subject"]): b for b in district["batches"]}
    needs = []
    for s in district["schools"]:
        grades = PRIMARY_GRADES if s["type"] == "primary" else SECONDARY_GRADES
        equity = s.get("poverty", pov.get(s["id"], 0.3))
        for grade in grades:
            learners = intake[s["id"]] if grade == "JSS1" else s["enrolment"][grade]
            learners = int(round(learners))
            for subject in district["subjects"]:
                b = by_key.get((s["id"], grade, subject))
                usable = (b["condition"]["A"] + b["condition"]["B"]) if b else 0
                qty = max(0, learners - usable)
                if qty <= 0:
                    continue
                transition_grade = 1.0 if grade in ("P6", "JSS1") else 0.0
                pr = 100 * (0.40 * min(1.0, qty / max(learners, 1)) + 0.30 * s["learning_need"]
                            + 0.15 * transition_grade + 0.15 * equity)
                needs.append({"id": "", "school": s["id"], "kind": "textbook", "subject": subject, "grade": grade,
                              "qty": qty, "learners": learners, "priority": pr,
                              "verified": s.get("stock_verified", True), "batch": b["id"] if b else None})
        # intermittent-use kits
        for kind, (subject, level) in KIT_SUBJECT.items():
            if s["type"] != level:
                continue
            if any(k["owner"] == s["id"] and k["kind"] == kind for k in district["kits"]):
                continue
            learners = sum(int(round(intake[s["id"]] if g == "JSS1" else s["enrolment"][g]))
                           for g in (PRIMARY_GRADES if level == "primary" else SECONDARY_GRADES))
            pr = 100 * (0.40 * 0.3 + 0.30 * s["learning_need"] + 0.15 * 0.5 + 0.15 * equity)
            needs.append({"id": "", "school": s["id"], "kind": "kit", "subject": subject, "grade": kind,
                          "qty": 1, "learners": learners, "priority": pr,
                          "verified": s.get("stock_verified", True), "batch": None, "kit_kind": kind})
    needs.sort(key=lambda n: (-n["priority"], n["school"], n["grade"], n["subject"]))
    for i, n in enumerate(needs):
        n["id"] = f"N-{i + 1:03d}"
    return needs


def _with_poverty(district, transition):
    """Secondary-school equity = inflow-weighted poverty of feeder communities."""
    pov = {s["id"]: s.get("poverty", 0.3) for s in district["schools"] if s["type"] == "primary"}
    inflow = {}
    for c in transition["communities"]:
        for f in c["flows"]:
            a = inflow.setdefault(f["to"], [0.0, 0.0])
            a[0] += f["learners"] * pov[c["id"]]
            a[1] += f["learners"]
    out = []
    for s in district["schools"]:
        if s["type"] == "secondary":
            a = inflow.get(s["id"], [0.0, 0.0])
            out.append({"id": s["id"], "_poverty": a[0] / a[1] if a[1] else 0.3})
    return out


def run(district: dict, transition: dict, assumptions: dict | None = None) -> dict:
    A = assumptions or default_assumptions()
    C, E, FP = A["costs"], A["engine"], A["footprint"]
    nodes = {s["id"]: s for s in district["schools"]}
    nodes[district["depot"]["id"]] = district["depot"]
    needs = build_needs(district, transition)

    # learners per (school, grade) to derive surplus
    intake = {s["id"]: s["intake"] for s in transition["secondaries"]}
    learners = {}
    for s in district["schools"]:
        for g, v in s["enrolment"].items():
            learners[(s["id"], g)] = int(round(intake[s["id"]] if g == "JSS1" else v))

    # supply pools (mutated during allocation)
    pool = {}
    for b in district["batches"]:
        demand = learners.get((b["school"], b["grade"]), 0)
        a, bb = b["condition"]["A"], b["condition"]["B"]
        keep_a = min(a, demand)
        keep_b = min(bb, max(0, demand - keep_a))
        pool[b["id"]] = {"A": a - keep_a, "B": bb - keep_b, "C": b["condition"]["C"], "batch": b}
    kit_slots = {k["id"]: k["slots_per_term"] - k["owner_slots"] for k in district["kits"]}

    results = []
    verify_visits = set()
    for n in needs:
        s = nodes[n["school"]]
        util = s["utilisation"]
        cands, rejected = [], []
        if n["kind"] == "textbook":
            for pid, p in pool.items():
                b = p["batch"]
                if b["subject"] != n["subject"]:
                    continue
                if b["grade"] == n["grade"]:
                    gfit = E["grade_fit"]["exact"]
                elif abs(GRADE_ORDER.index(b["grade"]) - GRADE_ORDER.index(n["grade"])) == 1:
                    gfit = E["grade_fit"]["adjacent"]
                else:
                    continue
                src = nodes[b["school"]]
                d = _d(s, src)
                efit = E["edition_fit"][b["edition"]]
                local = b["school"] == n["school"]
                for cond in ("A", "B", "C"):
                    avail = p[cond]
                    if avail <= 0:
                        continue
                    if cond in ("A", "B") and local:
                        continue  # own usable stock already counted in the need
                    decision = "REPAIR" if cond == "C" else "MOVE"
                    quality = efit * gfit * E["condition_factor"][cond]
                    reach = math.exp(-d / E["reach_decay_km"])
                    lead = E["repair_lead_time_weeks"] if decision == "REPAIR" else E["move_lead_time_weeks"]
                    ly = quality * reach * _timeliness(E, lead) * util
                    cid = f"{decision}:{pid}:{cond}"
                    if d > E["max_move_km"]:
                        rejected.append(_rej(cid, decision, b, cond, d, ly, f"{d:.1f} km exceeds the {E['max_move_km']:.0f} km transfer limit"))
                        continue
                    if quality * reach < E["min_learning_yield"]:
                        why = []
                        if gfit < 1:
                            why.append(f"grade mismatch ({b['grade']} for {n['grade']})")
                        if efit < 1:
                            why.append("legacy edition")
                        if reach < 0.8:
                            why.append(f"{d:.0f} km away")
                        if cond == "C":
                            why.append("repaired condition")
                        rejected.append(_rej(cid, decision, b, cond, d, ly,
                                             f"fit {quality * reach:.2f} below {E['min_learning_yield']:.2f} threshold — "
                                             + ", ".join(why)))
                        continue
                    k = min(n["qty"], avail)
                    unit = _unit_cost(decision, k, d, local, C)
                    if unit >= C["new_textbook"]:
                        rejected.append(_rej(cid, decision, b, cond, d, ly,
                                             f"not economical — ${unit:.2f}/book for {k} copies vs ${C['new_textbook']:.2f} new"))
                        continue
                    cands.append({"cid": cid, "decision": decision, "pid": pid, "cond": cond, "source": b["school"],
                                  "distance_km": d, "quality": quality, "reach": reach, "ly": ly,
                                  "unit_cost": unit, "ce": ly / unit, "edition": b["edition"],
                                  "grade": b["grade"], "local": local})
        else:
            for k in district["kits"]:
                if k["kind"] != n["kit_kind"] or kit_slots[k["id"]] <= 0:
                    continue
                src = nodes[k["owner"]]
                d = _d(s, src)
                quality = E["condition_factor"][k["condition"]]
                reach = math.exp(-d / E["reach_decay_km"])
                ly = quality * reach * _timeliness(E, E["share_lead_time_weeks"]) * util
                cid = f"SHARE:{k['id']}"
                if d > config.KITS["max_circuit_km"]:
                    rejected.append({"cid": cid, "decision": "SHARE", "source": k["owner"], "distance_km": d, "ly": ly,
                                     "reason": f"{k['id']} is {d:.1f} km away — beyond the {config.KITS['max_circuit_km']:.0f} km rotation radius"})
                    continue
                unit = C["share_rotation_per_move"] * 2 * len(config.KITS["terms"])
                cands.append({"cid": cid, "decision": "SHARE", "pid": k["id"], "cond": k["condition"],
                              "source": k["owner"], "distance_km": d, "quality": quality, "reach": reach,
                              "ly": ly, "unit_cost": unit, "ce": ly / unit, "edition": "current", "grade": n["grade"],
                              "local": False})

        buy_unit = C["new_textbook"] if n["kind"] == "textbook" else C["new_kit"]
        buy_ly = 1.0 * 1.0 * _timeliness(E, E["buy_lead_time_weeks"]) * util
        cands.sort(key=lambda c: (-c["ce"], -c["ly"], c["cid"]))

        remaining = n["qty"]
        allocs = []
        for c in cands:
            if remaining <= 0:
                break
            if c["decision"] == "SHARE":
                avail = kit_slots[c["pid"]]
            else:
                avail = pool[c["pid"]][c["cond"]]
            take = min(remaining, avail)
            if take <= 0:
                continue
            if c["decision"] == "SHARE":
                kit_slots[c["pid"]] -= take
                cost = c["unit_cost"] * take
            else:
                unit_now = _unit_cost(c["decision"], take, c["distance_km"], c["local"], C)
                if unit_now >= buy_unit:
                    rejected.append({"cid": c["cid"], "decision": c["decision"], "source": c["source"],
                                     "distance_km": c["distance_km"], "ly": c["ly"], "edition": c["edition"],
                                     "grade": c["grade"], "condition": c["cond"],
                                     "reason": f"not economical for the last {take} copies — ${unit_now:.2f}/book vs ${buy_unit:.2f} new"})
                    continue
                pool[c["pid"]][c["cond"]] -= take
                cost = unit_now * take
            remaining -= take
            allocs.append(_alloc(c, take, cost, n, nodes, FP))
        if remaining > 0:
            if n["verified"]:
                allocs.append({"decision": "BUY", "source": None, "source_name": "New procurement", "qty": remaining,
                               "unit_cost": buy_unit, "cost": buy_unit * remaining, "ly": buy_ly, "quality": 1.0,
                               "reach": 1.0, "distance_km": 0.0, "condition": "new", "edition": "current",
                               "co2e_kg": remaining * (FP["kg_co2e_per_new_textbook"] if n["kind"] == "textbook"
                                                       else FP["kg_co2e_per_new_kit"]),
                               "reason": ("No compatible stock left in the reachable network; need is verified — "
                                          f"purchase {remaining} new at ${buy_unit:.2f} each")})
            else:
                first = n["school"] not in verify_visits
                verify_visits.add(n["school"])
                allocs.append({"decision": "VERIFY", "source": None, "source_name": "Verification visit",
                               "qty": remaining, "unit_cost": 0.0,
                               "cost": C["verification_visit"] if first else 0.0, "ly": 0.0, "quality": 0.0,
                               "reach": 0.0, "distance_km": 0.0, "condition": None, "edition": None, "co2e_kg": 0.0,
                               "reason": (f"{remaining} still unmet but the school's stock count is unverified — "
                                          "verify before any purchase")})

        # trade-off table: best option of each type (feasible or not)
        options = {}
        for dec in ("MOVE", "REPAIR", "SHARE"):
            best = next((c for c in cands if c["decision"] == dec), None)
            if best:
                options[dec] = {"feasible": True, "ly": best["ly"], "unit_cost": best["unit_cost"],
                                "distance_km": best["distance_km"], "source": best["source"],
                                "note": _opt_note(best, nodes)}
            else:
                rej = next((r for r in rejected if r["decision"] == dec), None)
                options[dec] = {"feasible": False, "ly": rej["ly"] if rej else None, "unit_cost": None,
                                "distance_km": rej["distance_km"] if rej else None,
                                "source": rej["source"] if rej else None,
                                "note": rej["reason"] if rej else _none_note(dec, n)}
        options["BUY"] = {"feasible": bool(n["verified"]), "ly": buy_ly, "unit_cost": buy_unit, "distance_km": 0.0,
                          "source": None, "note": (f"New stock, {E['buy_lead_time_weeks']}-week lead time"
                                                   if n["verified"] else "Blocked until the need is verified")}

        met = sum(a["qty"] for a in allocs if a["decision"] != "VERIFY")
        circ = sum(a["qty"] for a in allocs if a["decision"] in ("MOVE", "REPAIR", "SHARE"))
        cost = sum(a["cost"] for a in allocs)
        primary = max(allocs, key=lambda a: a["qty"])["decision"] if allocs else None
        rejected.sort(key=lambda r: -r["ly"])
        results.append({**{k: v for k, v in n.items()}, "allocations": allocs, "rejected": rejected[:5],
                        "rejected_count": len(rejected), "options": options, "met": met, "circular": circ,
                        "cost": cost, "decision": primary,
                        "baseline_cost": buy_unit * n["qty"],
                        "ly": (sum(a["ly"] * a["qty"] for a in allocs if a["decision"] != "VERIFY") / met) if met else 0.0})
    return {"needs": results, "summary": summarise(results, district, A)}


def _unit_cost(decision, k, d, local, C):
    transport = 0.0
    if not local and k > 0:
        trips = math.ceil(k / C["books_per_trip"])
        transport = trips * (C["transport_per_trip"] + C["transport_per_km"] * d) / k
    if decision == "REPAIR":
        return C["repair_textbook"] / config.ENGINE["repair_success_rate"] + transport
    return max(transport, 0.01)


def _rej(cid, decision, b, cond, d, ly, reason):
    return {"cid": cid, "decision": decision, "source": b["school"], "distance_km": d, "ly": ly,
            "edition": b["edition"], "grade": b["grade"], "condition": cond, "reason": reason}


def _alloc(c, take, cost, n, nodes, FP):
    src = nodes[c["source"]]
    if c["decision"] == "SHARE":
        reason = (f"Rotate {c['pid']} from {src['name']} ({c['distance_km']:.1f} km) — intermittent use, "
                  f"yield {c['ly']:.2f}, ${c['unit_cost']:.0f}/yr vs ${config.COSTS['new_kit']:.0f} new")
        co2 = 0.02 * c["distance_km"] * 6
    elif c["decision"] == "MOVE":
        reason = (f"Transfer {take} × {n['subject']} {c['grade']} ({c['edition']} ed., condition {c['cond']}) from "
                  f"{src['name']}, {c['distance_km']:.1f} km — yield {c['ly']:.2f} at ${cost / take:.2f}/book")
        co2 = take * FP["kg_paper_per_textbook"] / 1000 * c["distance_km"] * FP["kg_co2e_per_tonne_km"]
    else:
        where = "on site" if c["local"] else f"from {src['name']}, {c['distance_km']:.1f} km"
        reason = (f"Repair {take} screened condition-C copies {where} — yield {c['ly']:.2f} "
                  f"at ${cost / take:.2f}/book vs ${config.COSTS['new_textbook']:.2f} new")
        co2 = take * 0.15
    return {"decision": c["decision"], "source": c["source"], "source_name": src["name"], "qty": take,
            "unit_cost": cost / take, "cost": cost, "ly": c["ly"], "quality": c["quality"], "reach": c["reach"],
            "distance_km": c["distance_km"], "condition": c["cond"], "edition": c["edition"], "co2e_kg": co2,
            "reason": reason, "resource": c["pid"]}


def _opt_note(c, nodes):
    src = nodes[c["source"]]["name"]
    if c["decision"] == "SHARE":
        return f"{c['pid']} at {src}, {c['distance_km']:.1f} km"
    if c["decision"] == "REPAIR" and c["local"]:
        return "Repairable copies on site"
    return f"{c['edition'].title()} ed., cond. {c['cond']} at {src}, {c['distance_km']:.1f} km"


def _none_note(dec, n):
    if n["kind"] == "kit" and dec in ("MOVE", "REPAIR"):
        return "Not applicable — kits rotate between schools rather than transfer"
    if dec == "SHARE":
        return "Continuous-use resource — sharing would starve the owner" if n["kind"] == "textbook" else "No kit with free rotation slots"
    if dec == "MOVE":
        return "No compatible usable surplus left in the network"
    return "No repairable copies of this title in reach"


def summarise(results: list, district: dict, A: dict) -> dict:
    C, FP = A["costs"], A["footprint"]
    by = {d: {"qty": 0, "cost": 0.0, "needs": 0} for d in ("MOVE", "REPAIR", "SHARE", "BUY", "VERIFY")}
    co2_actual = 0.0
    for r in results:
        seen = set()
        for a in r["allocations"]:
            by[a["decision"]]["qty"] += a["qty"]
            by[a["decision"]]["cost"] += a["cost"]
            if a["decision"] not in seen:
                by[a["decision"]]["needs"] += 1
                seen.add(a["decision"])
            co2_actual += a["co2e_kg"]
    tb = [r for r in results if r["kind"] == "textbook"]
    kt = [r for r in results if r["kind"] == "kit"]
    total_need = sum(r["qty"] for r in results)
    met = sum(r["met"] for r in results)
    circ = sum(r["circular"] for r in results)
    cost = sum(r["cost"] for r in results)
    # baseline = buying new for the units actually met (held/unverified units are not "saved")
    baseline = sum(r["baseline_cost"] * r["met"] / r["qty"] for r in results if r["qty"])
    books_new_avoided = sum(a["qty"] for r in tb for a in r["allocations"] if a["decision"] in ("MOVE", "REPAIR"))
    kits_avoided = sum(a["qty"] for r in kt for a in r["allocations"] if a["decision"] == "SHARE")
    co2_baseline = (sum(r["met"] for r in tb) * FP["kg_co2e_per_new_textbook"]
                    + sum(r["met"] for r in kt) * FP["kg_co2e_per_new_kit"])
    reached = {}
    for r in results:
        if r["met"] > 0:
            key = (r["school"], r["grade"] if r["kind"] == "textbook" else "kit")
            reached[key] = max(reached.get(key, 0), r["learners"])
    learners_served = sum(v for (sch, g), v in reached.items() if g != "kit")
    return {
        "needs": len(results), "textbook_needs": len(tb), "kit_needs": len(kt),
        "units_needed": total_need, "units_met": met, "units_circular": circ,
        "circular_share": circ / met if met else 0.0,
        "needs_met_circular": sum(1 for r in results if r["circular"] > 0),
        "by_decision": by,
        "cost": cost, "baseline_cost": baseline, "savings": baseline - cost,
        "books_reused": books_new_avoided, "kits_avoided": kits_avoided,
        "purchases_avoided_value": books_new_avoided * C["new_textbook"] + kits_avoided * C["new_kit"],
        "co2e_kg": co2_actual, "co2e_baseline_kg": co2_baseline, "co2e_avoided_kg": co2_baseline - co2_actual,
        "paper_avoided_kg": books_new_avoided * FP["kg_paper_per_textbook"],
        "learners_served": learners_served,
        "cost_per_learner": cost / learners_served if learners_served else 0.0,
        "pending_verification": by["VERIFY"]["qty"],
        "avg_learning_yield": (sum(r["ly"] * r["met"] for r in results) / met) if met else 0.0,
    }
