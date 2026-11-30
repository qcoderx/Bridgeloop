"""Impact & audit view: the measurement framework (concept note §8) populated
from model outputs, plus an append-only decision ledger.

Every recommendation is written to the ledger with the rule that fired, the
assumptions version and a hash of the inputs, so any figure in the dashboard
can be traced back to the decision that produced it."""
from __future__ import annotations

from . import config


def measurement_framework(transition: dict, engine: dict, kits: dict) -> list:
    t, s, k = transition["totals"], engine["summary"], kits["summary"]
    accessible = t["placed"] / t["completers"] if t["completers"] else 0
    return [
        {"area": "Progression", "indicator": "Projected primary-to-secondary transition rate",
         "value": t["transition_rate"], "format": "pct", "status": "Projected",
         "detail": f"Girls {t['transition_rate_f']:.0%} · Boys {t['transition_rate_m']:.0%}",
         "interpretation": "Whether more learners make the transition and whether gaps narrow."},
        {"area": "Access & capacity", "indicator": "Planning seat gap",
         "value": t["planning_gap"], "format": "int", "status": "Projected",
         "detail": f"{accessible:.0%} of completers projected to hold an accessible place",
         "interpretation": "Whether capacity planning is aligned to learner demand. A gap is not a dropout count."},
        {"area": "Circularity", "indicator": "Share of met need served by MOVE / REPAIR / SHARE",
         "value": s["circular_share"], "format": "pct", "status": "Projected",
         "detail": f"{s['needs_met_circular']} of {s['needs']} needs used circular options",
         "interpretation": "Whether existing resources are used more effectively and remain fit for purpose."},
        {"area": "Procurement efficiency", "indicator": "Cost versus buy-everything baseline",
         "value": s["savings"], "format": "usd", "status": "Projected",
         "detail": f"${s['cost']:,.0f} recommended vs ${s['baseline_cost']:,.0f} baseline",
         "interpretation": "Whether unnecessary purchases and lifecycle costs are reduced. Requires verified invoices."},
        {"area": "Learning & SDG 12", "indicator": "Learners reached by rotating SDG 12 kits",
         "value": k["learners_reached"], "format": "int", "status": "Projected",
         "detail": f"{k['kits_needed']} kits instead of {k['kits_naive']}",
         "interpretation": "Whether sustainability learning reaches priority learners. Needs pre/post measures."},
        {"area": "Learning yield", "indicator": "Average learning yield of allocations",
         "value": s["avg_learning_yield"], "format": "ratio", "status": "Requires pilot data",
         "detail": "Utilisation priors from resource passports; replace with observed use",
         "interpretation": "Whether resources reach learners and are actually used."},
    ]


def ledger(engine: dict, district: dict) -> list:
    rows = []
    names = {s["id"]: s["name"] for s in district["schools"]}
    names[district["depot"]["id"]] = district["depot"]["name"]
    i = 0
    for n in engine["needs"]:
        for a in n["allocations"]:
            i += 1
            rows.append({
                "id": f"BL-26-{i:04d}", "need": n["id"], "school": n["school"], "school_name": names[n["school"]],
                "item": f"{n['subject']} {n['grade']}" if n["kind"] == "textbook" else n["grade"],
                "decision": a["decision"], "qty": a["qty"], "source": a["source"],
                "source_name": a["source_name"], "unit_cost": round(a["unit_cost"], 3), "cost": round(a["cost"], 2),
                "ly": round(a["ly"], 3), "rule": a["reason"],
                "assumptions": config.ASSUMPTIONS_VERSION, "inputs": district["inputs_hash"],
            })
    return rows
