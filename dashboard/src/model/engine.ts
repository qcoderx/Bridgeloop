// Port of bridgeloop/engine.py — BUY / MOVE / REPAIR / SHARE decision engine
// with Learning Yield Intelligence. Keep in lock-step with the Python.
import type {
  Allocation, Assumptions, Batch, Decision, District, EngineResult, EngineSummary, KitParams, Need,
  NeedResult, OptionView, Rejected, School, TransitionResult,
} from "./types.ts";
import { cmpTuple, hypot, pyRound } from "./util.ts";

export const PRIMARY_GRADES = ["P4", "P5", "P6"];
export const SECONDARY_GRADES = ["JSS1", "JSS2", "JSS3"];
const GRADE_ORDER = [...PRIMARY_GRADES, ...SECONDARY_GRADES];
const KIT_SUBJECT: Record<string, [string, "primary" | "secondary"]> = {
  "Science practical kit": ["Basic Science", "secondary"],
  "Atlas & map set": ["Social Studies", "primary"],
};

type Node = { id: string; name: string; x: number; y: number };

interface Cand {
  cid: string; decision: Decision; pid: string; cond: string; source: string; distance_km: number;
  quality: number; reach: number; ly: number; unit_cost: number; ce: number; edition: string;
  grade: string; local: boolean;
}

const timeliness = (E: Assumptions["engine"], lead: number) => 0.6 + 0.4 * Math.min(1, E.weeks_to_term_start / lead);

function secondaryPoverty(district: District, tr: TransitionResult): Record<string, number> {
  const pov: Record<string, number> = {};
  for (const s of district.schools) if (s.type === "primary") pov[s.id] = s.poverty ?? 0.3;
  const inflow: Record<string, [number, number]> = {};
  for (const c of tr.communities) {
    for (const f of c.flows) {
      const a = (inflow[f.to] ??= [0, 0]);
      a[0] += f.learners * pov[c.id];
      a[1] += f.learners;
    }
  }
  const out: Record<string, number> = {};
  for (const s of district.schools) {
    if (s.type === "secondary") {
      const a = inflow[s.id] ?? [0, 0];
      out[s.id] = a[1] ? a[0] / a[1] : 0.3;
    }
  }
  return out;
}

export function buildNeeds(district: District, tr: TransitionResult): Need[] {
  const intake: Record<string, number> = Object.fromEntries(tr.secondaries.map((s) => [s.id, s.intake]));
  const pov = secondaryPoverty(district, tr);
  const byKey = new Map<string, Batch>();
  for (const b of district.batches) byKey.set(`${b.school}|${b.grade}|${b.subject}`, b);
  const needs: Need[] = [];
  for (const s of district.schools) {
    const grades = s.type === "primary" ? PRIMARY_GRADES : SECONDARY_GRADES;
    const equity = s.poverty ?? pov[s.id] ?? 0.3;
    for (const grade of grades) {
      const learners = pyRound(grade === "JSS1" ? intake[s.id] : s.enrolment[grade]);
      for (const subject of district.subjects) {
        const b = byKey.get(`${s.id}|${grade}|${subject}`);
        const usable = b ? b.condition.A + b.condition.B : 0;
        const qty = Math.max(0, learners - usable);
        if (qty <= 0) continue;
        const tg = grade === "P6" || grade === "JSS1" ? 1 : 0;
        const pr = 100 * (0.4 * Math.min(1, qty / Math.max(learners, 1)) + 0.3 * s.learning_need + 0.15 * tg + 0.15 * equity);
        needs.push({ id: "", school: s.id, kind: "textbook", subject, grade, qty, learners, priority: pr,
          verified: s.stock_verified ?? true, batch: b ? b.id : null });
      }
    }
    for (const [kind, [subject, level]] of Object.entries(KIT_SUBJECT)) {
      if (s.type !== level) continue;
      if (district.kits.some((k) => k.owner === s.id && k.kind === kind)) continue;
      const lg = level === "primary" ? PRIMARY_GRADES : SECONDARY_GRADES;
      let learners = 0;
      for (const g of lg) learners += pyRound(g === "JSS1" ? intake[s.id] : s.enrolment[g]);
      const pr = 100 * (0.4 * 0.3 + 0.3 * s.learning_need + 0.15 * 0.5 + 0.15 * equity);
      needs.push({ id: "", school: s.id, kind: "kit", subject, grade: kind, qty: 1, learners, priority: pr,
        verified: s.stock_verified ?? true, batch: null, kit_kind: kind });
    }
  }
  needs.sort((a, b) => cmpTuple([-a.priority, a.school, a.grade, a.subject], [-b.priority, b.school, b.grade, b.subject]));
  needs.forEach((n, i) => (n.id = `N-${String(i + 1).padStart(3, "0")}`));
  return needs;
}

function unitCost(decision: Decision, k: number, d: number, local: boolean, A: Assumptions): number {
  const C = A.costs;
  let transport = 0;
  if (!local && k > 0) {
    const trips = Math.ceil(k / C.books_per_trip);
    transport = (trips * (C.transport_per_trip + C.transport_per_km * d)) / k;
  }
  if (decision === "REPAIR") return C.repair_textbook / A.engine.repair_success_rate + transport;
  return Math.max(transport, 0.01);
}

export function run(district: District, tr: TransitionResult, A: Assumptions, K: KitParams): EngineResult {
  const C = A.costs;
  const E = A.engine;
  const FP = A.footprint;
  const nodes = new Map<string, Node>();
  for (const s of district.schools) nodes.set(s.id, s);
  nodes.set(district.depot.id, district.depot);
  const needs = buildNeeds(district, tr);

  const intake: Record<string, number> = Object.fromEntries(tr.secondaries.map((s) => [s.id, s.intake]));
  const learners = new Map<string, number>();
  for (const s of district.schools) {
    for (const [g, v] of Object.entries(s.enrolment)) learners.set(`${s.id}|${g}`, pyRound(g === "JSS1" ? intake[s.id] : v));
  }
  const pool = new Map<string, { A: number; B: number; C: number; batch: Batch }>();
  for (const b of district.batches) {
    const demand = learners.get(`${b.school}|${b.grade}`) ?? 0;
    const a = b.condition.A;
    const bb = b.condition.B;
    const keepA = Math.min(a, demand);
    const keepB = Math.min(bb, Math.max(0, demand - keepA));
    pool.set(b.id, { A: a - keepA, B: bb - keepB, C: b.condition.C, batch: b });
  }
  const kitSlots: Record<string, number> = {};
  for (const k of district.kits) kitSlots[k.id] = k.slots_per_term - k.owner_slots;

  const results: NeedResult[] = [];
  const verifyVisits = new Set<string>();
  for (const n of needs) {
    const s = nodes.get(n.school)! as School;
    const util = s.utilisation;
    const cands: Cand[] = [];
    const rejected: Rejected[] = [];
    if (n.kind === "textbook") {
      for (const [pid, p] of pool) {
        const b = p.batch;
        if (b.subject !== n.subject) continue;
        let gfit: number;
        if (b.grade === n.grade) gfit = E.grade_fit.exact;
        else if (Math.abs(GRADE_ORDER.indexOf(b.grade) - GRADE_ORDER.indexOf(n.grade)) === 1) gfit = E.grade_fit.adjacent;
        else continue;
        const src = nodes.get(b.school)!;
        const d = hypot(s, src);
        const efit = E.edition_fit[b.edition];
        const local = b.school === n.school;
        for (const cond of ["A", "B", "C"] as const) {
          const avail = p[cond];
          if (avail <= 0) continue;
          if ((cond === "A" || cond === "B") && local) continue;
          const decision: Decision = cond === "C" ? "REPAIR" : "MOVE";
          const quality = efit * gfit * E.condition_factor[cond];
          const reach = Math.exp(-d / E.reach_decay_km);
          const lead = decision === "REPAIR" ? E.repair_lead_time_weeks : E.move_lead_time_weeks;
          const ly = quality * reach * timeliness(E, lead) * util;
          const cid = `${decision}:${pid}:${cond}`;
          const rej = (reason: string) => rejected.push({ cid, decision, source: b.school, distance_km: d, ly,
            edition: b.edition, grade: b.grade, condition: cond, reason });
          if (d > E.max_move_km) {
            rej(`${d.toFixed(1)} km exceeds the ${E.max_move_km.toFixed(0)} km transfer limit`);
            continue;
          }
          if (quality * reach < E.min_learning_yield) {
            const why: string[] = [];
            if (gfit < 1) why.push(`grade mismatch (${b.grade} for ${n.grade})`);
            if (efit < 1) why.push("legacy edition");
            if (reach < 0.8) why.push(`${d.toFixed(0)} km away`);
            if (cond === "C") why.push("repaired condition");
            rej(`fit ${(quality * reach).toFixed(2)} below ${E.min_learning_yield.toFixed(2)} threshold — ${why.join(", ")}`);
            continue;
          }
          const k = Math.min(n.qty, avail);
          const unit = unitCost(decision, k, d, local, A);
          if (unit >= C.new_textbook) {
            rej(`not economical — $${unit.toFixed(2)}/book for ${k} copies vs $${C.new_textbook.toFixed(2)} new`);
            continue;
          }
          cands.push({ cid, decision, pid, cond, source: b.school, distance_km: d, quality, reach, ly,
            unit_cost: unit, ce: ly / unit, edition: b.edition, grade: b.grade, local });
        }
      }
    } else {
      for (const k of district.kits) {
        if (k.kind !== n.kit_kind || kitSlots[k.id] <= 0) continue;
        const src = nodes.get(k.owner)!;
        const d = hypot(s, src);
        const quality = E.condition_factor[k.condition];
        const reach = Math.exp(-d / E.reach_decay_km);
        const ly = quality * reach * timeliness(E, E.share_lead_time_weeks) * util;
        const cid = `SHARE:${k.id}`;
        if (d > K.max_circuit_km) {
          rejected.push({ cid, decision: "SHARE", source: k.owner, distance_km: d, ly,
            reason: `${k.id} is ${d.toFixed(1)} km away — beyond the ${K.max_circuit_km.toFixed(0)} km rotation radius` });
          continue;
        }
        const unit = C.share_rotation_per_move * 2 * K.terms.length;
        cands.push({ cid, decision: "SHARE", pid: k.id, cond: k.condition, source: k.owner, distance_km: d, quality,
          reach, ly, unit_cost: unit, ce: ly / unit, edition: "current", grade: n.grade, local: false });
      }
    }

    const buyUnit = n.kind === "textbook" ? C.new_textbook : C.new_kit;
    const buyLy = timeliness(E, E.buy_lead_time_weeks) * util;
    cands.sort((a, b) => cmpTuple([-a.ce, -a.ly, a.cid], [-b.ce, -b.ly, b.cid]));

    let remaining = n.qty;
    const allocs: Allocation[] = [];
    for (const c of cands) {
      if (remaining <= 0) break;
      const avail = c.decision === "SHARE" ? kitSlots[c.pid] : pool.get(c.pid)![c.cond as "A" | "B" | "C"];
      const take = Math.min(remaining, avail);
      if (take <= 0) continue;
      let cost: number;
      if (c.decision === "SHARE") {
        kitSlots[c.pid] -= take;
        cost = c.unit_cost * take;
      } else {
        const unitNow = unitCost(c.decision, take, c.distance_km, c.local, A);
        if (unitNow >= buyUnit) {
          rejected.push({ cid: c.cid, decision: c.decision, source: c.source, distance_km: c.distance_km, ly: c.ly,
            edition: c.edition, grade: c.grade, condition: c.cond,
            reason: `not economical for the last ${take} copies — $${unitNow.toFixed(2)}/book vs $${buyUnit.toFixed(2)} new` });
          continue;
        }
        pool.get(c.pid)![c.cond as "A" | "B" | "C"] -= take;
        cost = unitNow * take;
      }
      remaining -= take;
      allocs.push(makeAlloc(c, take, cost, n, nodes, A));
    }
    if (remaining > 0) {
      if (n.verified) {
        allocs.push({ decision: "BUY", source: null, source_name: "New procurement", qty: remaining, unit_cost: buyUnit,
          cost: buyUnit * remaining, ly: buyLy, quality: 1, reach: 1, distance_km: 0, condition: "new", edition: "current",
          co2e_kg: remaining * (n.kind === "textbook" ? FP.kg_co2e_per_new_textbook : FP.kg_co2e_per_new_kit),
          reason: `No compatible stock left in the reachable network; need is verified — purchase ${remaining} new at $${buyUnit.toFixed(2)} each` });
      } else {
        const first = !verifyVisits.has(n.school);
        verifyVisits.add(n.school);
        allocs.push({ decision: "VERIFY", source: null, source_name: "Verification visit", qty: remaining, unit_cost: 0,
          cost: first ? C.verification_visit : 0, ly: 0, quality: 0, reach: 0, distance_km: 0, condition: null,
          edition: null, co2e_kg: 0,
          reason: `${remaining} still unmet but the school's stock count is unverified — verify before any purchase` });
      }
    }

    const options = {} as NeedResult["options"];
    for (const dec of ["MOVE", "REPAIR", "SHARE"] as const) {
      const best = cands.find((c) => c.decision === dec);
      if (best) {
        options[dec] = { feasible: true, ly: best.ly, unit_cost: best.unit_cost, distance_km: best.distance_km,
          source: best.source, note: optNote(best, nodes) };
      } else {
        const rj = rejected.find((r) => r.decision === dec);
        options[dec] = { feasible: false, ly: rj ? rj.ly : null, unit_cost: null, distance_km: rj ? rj.distance_km : null,
          source: rj ? rj.source : null, note: rj ? rj.reason : noneNote(dec, n) } as OptionView;
      }
    }
    options.BUY = { feasible: n.verified, ly: buyLy, unit_cost: buyUnit, distance_km: 0, source: null,
      note: n.verified ? `New stock, ${E.buy_lead_time_weeks}-week lead time` : "Blocked until the need is verified" };

    const met = allocs.filter((a) => a.decision !== "VERIFY").reduce((x, a) => x + a.qty, 0);
    const circ = allocs.filter((a) => a.decision === "MOVE" || a.decision === "REPAIR" || a.decision === "SHARE")
      .reduce((x, a) => x + a.qty, 0);
    const cost = allocs.reduce((x, a) => x + a.cost, 0);
    let primary: Decision | null = null;
    let bestQ = -1;
    for (const a of allocs) if (a.qty > bestQ) { bestQ = a.qty; primary = a.decision; }
    rejected.sort((a, b) => b.ly - a.ly);
    results.push({ ...n, allocations: allocs, rejected: rejected.slice(0, 5), rejected_count: rejected.length, options,
      met, circular: circ, cost, decision: primary, baseline_cost: buyUnit * n.qty,
      ly: met ? allocs.filter((a) => a.decision !== "VERIFY").reduce((x, a) => x + a.ly * a.qty, 0) / met : 0 });
  }
  return { needs: results, summary: summarise(results, A) };
}

function makeAlloc(c: Cand, take: number, cost: number, n: Need, nodes: Map<string, Node>, A: Assumptions): Allocation {
  const src = nodes.get(c.source)!;
  const FP = A.footprint;
  let reason: string;
  let co2: number;
  if (c.decision === "SHARE") {
    reason = `Rotate ${c.pid} from ${src.name} (${c.distance_km.toFixed(1)} km) — intermittent use, yield ${c.ly.toFixed(2)}, $${c.unit_cost.toFixed(0)}/yr vs $${A.costs.new_kit.toFixed(0)} new`;
    co2 = 0.02 * c.distance_km * 6;
  } else if (c.decision === "MOVE") {
    reason = `Transfer ${take} × ${n.subject} ${c.grade} (${c.edition} ed., condition ${c.cond}) from ${src.name}, ${c.distance_km.toFixed(1)} km — yield ${c.ly.toFixed(2)} at $${(cost / take).toFixed(2)}/book`;
    co2 = ((take * FP.kg_paper_per_textbook) / 1000) * c.distance_km * FP.kg_co2e_per_tonne_km;
  } else {
    const where = c.local ? "on site" : `from ${src.name}, ${c.distance_km.toFixed(1)} km`;
    reason = `Repair ${take} screened condition-C copies ${where} — yield ${c.ly.toFixed(2)} at $${(cost / take).toFixed(2)}/book vs $${A.costs.new_textbook.toFixed(2)} new`;
    co2 = take * 0.15;
  }
  return { decision: c.decision, source: c.source, source_name: src.name, qty: take, unit_cost: cost / take, cost,
    ly: c.ly, quality: c.quality, reach: c.reach, distance_km: c.distance_km, condition: c.cond, edition: c.edition,
    co2e_kg: co2, reason, resource: c.pid };
}

function optNote(c: Cand, nodes: Map<string, Node>): string {
  const src = nodes.get(c.source)!.name;
  if (c.decision === "SHARE") return `${c.pid} at ${src}, ${c.distance_km.toFixed(1)} km`;
  if (c.decision === "REPAIR" && c.local) return "Repairable copies on site";
  return `${c.edition[0].toUpperCase()}${c.edition.slice(1)} ed., cond. ${c.cond} at ${src}, ${c.distance_km.toFixed(1)} km`;
}

function noneNote(dec: string, n: Need): string {
  if (n.kind === "kit" && (dec === "MOVE" || dec === "REPAIR")) return "Not applicable — kits rotate between schools rather than transfer";
  if (dec === "SHARE") return n.kind === "textbook" ? "Continuous-use resource — sharing would starve the owner" : "No kit with free rotation slots";
  if (dec === "MOVE") return "No compatible usable surplus left in the network";
  return "No repairable copies of this title in reach";
}

export function summarise(results: NeedResult[], A: Assumptions): EngineSummary {
  const C = A.costs;
  const FP = A.footprint;
  const by = Object.fromEntries((["MOVE", "REPAIR", "SHARE", "BUY", "VERIFY"] as Decision[])
    .map((d) => [d, { qty: 0, cost: 0, needs: 0 }])) as EngineSummary["by_decision"];
  let co2 = 0;
  for (const r of results) {
    const seen = new Set<Decision>();
    for (const a of r.allocations) {
      by[a.decision].qty += a.qty;
      by[a.decision].cost += a.cost;
      if (!seen.has(a.decision)) { by[a.decision].needs += 1; seen.add(a.decision); }
      co2 += a.co2e_kg;
    }
  }
  const tb = results.filter((r) => r.kind === "textbook");
  const kt = results.filter((r) => r.kind === "kit");
  const sum = (xs: NeedResult[], f: (r: NeedResult) => number) => xs.reduce((a, r) => a + f(r), 0);
  const totalNeed = sum(results, (r) => r.qty);
  const met = sum(results, (r) => r.met);
  const circ = sum(results, (r) => r.circular);
  const cost = sum(results, (r) => r.cost);
  // baseline = buying new for the units actually met (held/unverified units are not "saved")
  const baseline = sum(results, (r) => (r.qty ? (r.baseline_cost * r.met) / r.qty : 0));
  const booksAvoided = sum(tb, (r) => r.allocations.filter((a) => a.decision === "MOVE" || a.decision === "REPAIR").reduce((x, a) => x + a.qty, 0));
  const kitsAvoided = sum(kt, (r) => r.allocations.filter((a) => a.decision === "SHARE").reduce((x, a) => x + a.qty, 0));
  const co2Base = sum(tb, (r) => r.met) * FP.kg_co2e_per_new_textbook + sum(kt, (r) => r.met) * FP.kg_co2e_per_new_kit;
  const reached = new Map<string, number>();
  for (const r of results) {
    if (r.met > 0) {
      const key = `${r.school}|${r.kind === "textbook" ? r.grade : "kit"}`;
      reached.set(key, Math.max(reached.get(key) ?? 0, r.learners));
    }
  }
  let learnersServed = 0;
  for (const [k, v] of reached) if (!k.endsWith("|kit")) learnersServed += v;
  return {
    needs: results.length, textbook_needs: tb.length, kit_needs: kt.length,
    units_needed: totalNeed, units_met: met, units_circular: circ, circular_share: met ? circ / met : 0,
    needs_met_circular: results.filter((r) => r.circular > 0).length,
    by_decision: by, cost, baseline_cost: baseline, savings: baseline - cost,
    books_reused: booksAvoided, kits_avoided: kitsAvoided,
    purchases_avoided_value: booksAvoided * C.new_textbook + kitsAvoided * C.new_kit,
    co2e_kg: co2, co2e_baseline_kg: co2Base, co2e_avoided_kg: co2Base - co2,
    paper_avoided_kg: booksAvoided * FP.kg_paper_per_textbook,
    learners_served: learnersServed, cost_per_learner: learnersServed ? cost / learnersServed : 0,
    pending_verification: by.VERIFY.qty,
    avg_learning_yield: met ? sum(results, (r) => r.ly * r.met) / met : 0,
  };
}
