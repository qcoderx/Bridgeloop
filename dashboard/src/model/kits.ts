// Port of bridgeloop/kits.py — SDG 12 kit rotation planner.
import type { Assumptions, Circuit, District, KitCandidate, KitParams, KitPlan, KitSlot, School, TransitionResult } from "./types.ts";
import { cmpTuple, hypot, pyRound } from "./util.ts";

export function learnersOf(s: School, intake: Record<string, number>): number {
  let t = 0;
  for (const [g, v] of Object.entries(s.enrolment)) t += g === "JSS1" ? (intake[s.id] ?? v) : v;
  return pyRound(t);
}

export function plan(district: District, tr: TransitionResult, P: KitParams, A: Assumptions): KitPlan {
  const intake: Record<string, number> = Object.fromEntries(tr.secondaries.map((s) => [s.id, s.intake]));
  const cands: KitCandidate[] = [];
  for (const s of district.schools) {
    if (s.sdg12_coverage >= P.coverage_threshold) continue;
    const L = learnersOf(s, intake);
    const score = (1 - s.sdg12_coverage) * Math.log10(Math.max(L, 10)) * (0.5 + 0.5 * s.teacher_readiness);
    cands.push({ id: s.id, name: s.name, type: s.type, x: s.x, y: s.y, learners: L, coverage: s.sdg12_coverage,
      readiness: s.teacher_readiness, need: score });
  }
  cands.sort((a, b) => cmpTuple([-a.need, a.id], [-b.need, b.id]));
  const unassigned = cands.map((c) => c.id);
  const byId = new Map(cands.map((c) => [c.id, c]));
  const size = P.slots_per_term;
  const circuits: Circuit[] = [];
  while (unassigned.length) {
    const seed = byId.get(unassigned.shift()!)!;
    const members = [seed];
    const near = unassigned.filter((i) => hypot(seed, byId.get(i)!) <= P.max_circuit_km)
      .sort((a, b) => cmpTuple([hypot(seed, byId.get(a)!), a], [hypot(seed, byId.get(b)!), b]));
    for (const i of near.slice(0, size - 1)) {
      members.push(byId.get(i)!);
      unassigned.splice(unassigned.indexOf(i), 1);
    }
    const route = [members[0]];
    const rest = members.slice(1);
    while (rest.length) {
      const last = route[route.length - 1];
      let best = rest[0];
      for (const c of rest) if (cmpTuple([hypot(last, c), c.id], [hypot(last, best), best.id]) < 0) best = c;
      route.push(best);
      rest.splice(rest.indexOf(best), 1);
    }
    let km = 0;
    for (let i = 0; i < route.length - 1; i++) km += hypot(route[i], route[i + 1]);
    if (route.length > 1) km += hypot(route[route.length - 1], route[0]);
    circuits.push({ kit: `SDG12-${String(circuits.length + 1).padStart(2, "0")}`, schools: route.map((c) => c.id),
      route_km_per_term: km, learners: route.reduce((a, c) => a + c.learners, 0),
      avg_need: route.reduce((a, c) => a + c.need, 0) / route.length });
  }
  const schedule: KitSlot[] = [];
  for (const c of circuits) {
    const n = c.schools.length;
    P.terms.forEach((term, t) => {
      const order = [...c.schools.slice(t % n), ...c.schools.slice(0, t % n)];
      order.forEach((sid, slot) => {
        const start = slot * P.slot_weeks + 1;
        schedule.push({ kit: c.kit, school: sid, term, slot: slot + 1, weeks: [start, start + P.slot_weeks - 1] });
      });
    });
  }
  const C = A.costs;
  const FP = A.footprint;
  const kitsNeeded = circuits.length;
  const naive = cands.length;
  const moves = circuits.reduce((a, c) => a + Math.max(c.schools.length - 1, 0) + (c.schools.length > 1 ? 1 : 0), 0) * P.terms.length;
  const rot = moves * C.share_rotation_per_move;
  return {
    params: P, candidates: cands, circuits, schedule,
    summary: {
      candidate_schools: naive, kits_needed: kitsNeeded, kits_naive: naive, kits_avoided: naive - kitsNeeded,
      cost: kitsNeeded * C.new_kit + rot, cost_naive: naive * C.new_kit, rotation_cost: rot,
      learners_reached: cands.reduce((a, c) => a + c.learners, 0),
      co2e_avoided_kg: (naive - kitsNeeded) * FP.kg_co2e_per_new_kit,
      km_per_term: circuits.reduce((a, c) => a + c.route_km_per_term, 0),
    },
  };
}
