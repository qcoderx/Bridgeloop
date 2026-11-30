// Port of bridgeloop/impact.py so the framework and ledger follow the live scenario.
import { DISTRICT, SCHOOL, type FrameworkRow, type LedgerRow } from "../data";
import type { EngineResult, KitPlan, TransitionResult } from "../model/types";

export function measurementFramework(tr: TransitionResult, en: EngineResult, kp: KitPlan): FrameworkRow[] {
  const t = tr.totals;
  const s = en.summary;
  const k = kp.summary;
  const p = (x: number) => `${Math.round(x * 100)}%`;
  return [
    { area: "Progression", indicator: "Projected primary-to-secondary transition rate", value: t.transition_rate, format: "pct", status: "Projected",
      detail: `Girls ${p(t.transition_rate_f)} · Boys ${p(t.transition_rate_m)}`, interpretation: "Whether more learners make the transition and whether gaps narrow." },
    { area: "Access & capacity", indicator: "Planning seat gap", value: Math.max(0, t.planning_gap), format: "int", status: "Projected",
      detail: `${p(t.placed / t.completers)} of completers projected to hold an accessible place`, interpretation: "Whether capacity planning is aligned to learner demand. A gap is not a dropout count." },
    { area: "Circularity", indicator: "Share of met need served by MOVE / REPAIR / SHARE", value: s.circular_share, format: "pct", status: "Projected",
      detail: `${s.needs_met_circular} of ${s.needs} needs used circular options`, interpretation: "Whether existing resources are used more effectively and remain fit for purpose." },
    { area: "Procurement efficiency", indicator: "Cost versus buy-everything baseline", value: s.savings, format: "usd", status: "Projected",
      detail: `$${Math.round(s.cost).toLocaleString()} recommended vs $${Math.round(s.baseline_cost).toLocaleString()} baseline`, interpretation: "Whether unnecessary purchases and lifecycle costs are reduced. Requires verified invoices." },
    { area: "Learning & SDG 12", indicator: "Learners reached by rotating SDG 12 kits", value: k.learners_reached, format: "int", status: "Projected",
      detail: `${k.kits_needed} kits instead of ${k.kits_naive}`, interpretation: "Whether sustainability learning reaches priority learners. Needs pre/post measures." },
    { area: "Learning yield", indicator: "Average learning yield of allocations", value: s.avg_learning_yield, format: "ratio", status: "Requires pilot data",
      detail: "Utilisation priors from resource passports; replace with observed use", interpretation: "Whether resources reach learners and are actually used." },
  ];
}

export function ledger(en: EngineResult): LedgerRow[] {
  const rows: LedgerRow[] = [];
  let i = 0;
  for (const n of en.needs) {
    for (const a of n.allocations) {
      i += 1;
      rows.push({
        id: `BL-26-${String(i).padStart(4, "0")}`, need: n.id, school: n.school, school_name: SCHOOL.get(n.school)?.name ?? n.school,
        item: n.kind === "textbook" ? `${n.subject} ${n.grade}` : n.grade, decision: a.decision, qty: a.qty, source: a.source,
        source_name: a.source_name, unit_cost: a.unit_cost, cost: a.cost, ly: a.ly, rule: a.reason,
        assumptions: DISTRICT.ledger[0]?.assumptions ?? "", inputs: DISTRICT.district.inputs_hash,
      });
    }
  }
  return rows;
}
