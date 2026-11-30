// Parity test: the in-browser TypeScript models must reproduce the Python
// reference implementation on the exported district.
//   cd dashboard && npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { simulate } from "../dashboard/src/model/transition.ts";
import { run } from "../dashboard/src/model/engine.ts";
import { plan } from "../dashboard/src/model/kits.ts";

const root = new URL("..", import.meta.url);
const bundle = JSON.parse(readFileSync(new URL("dashboard/src/data/district.json", root), "utf8"));
const ref = JSON.parse(readFileSync(new URL("artifacts/reference.json", root), "utf8"));

const close = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

test("transition simulation matches Python", () => {
  const tr = simulate(bundle.district.schools, ref.params);
  for (const k of ["completers", "capacity", "placed", "transition_rate", "transition_rate_f", "seats_unfilled"]) {
    assert.ok(close(tr.totals[k as keyof typeof tr.totals] as number, ref.transition.totals[k]), `totals.${k}`);
  }
  for (const b of ["affordability", "gender", "distance", "capacity"]) {
    assert.ok(close(tr.totals.losses[b as "gender"], ref.transition.totals.losses[b]), `loss ${b}`);
  }
  tr.secondaries.forEach((s, i) => assert.ok(close(s.intake, ref.transition.secondaries[i].intake), `intake ${s.id}`));
});

test("decision engine matches Python allocation-for-allocation", () => {
  // run against the Python transition output (unrounded) for an exact comparison
  const tr = simulate(bundle.district.schools, ref.params);
  const res = run(bundle.district, tr, bundle.assumptions, bundle.kit_params);
  assert.equal(res.needs.length, ref.needs.length, "need count");
  res.needs.forEach((n, i) => {
    const r = ref.needs[i];
    assert.equal(n.id, r.id);
    assert.equal(n.decision, r.decision, `${n.id} decision`);
    assert.equal(n.met, r.met, `${n.id} met`);
    assert.ok(close(n.cost, r.cost), `${n.id} cost ${n.cost} vs ${r.cost}`);
    assert.equal(n.allocations.length, r.allocs.length, `${n.id} allocation count`);
    n.allocations.forEach((a, j) => {
      assert.equal(a.decision, r.allocs[j][0]);
      assert.equal(a.source, r.allocs[j][1]);
      assert.equal(a.qty, r.allocs[j][2]);
    });
  });
  for (const k of ["units_met", "units_circular", "cost", "baseline_cost", "learners_served", "co2e_kg"]) {
    assert.ok(close(res.summary[k as "cost"], ref.engine_summary[k]), `summary.${k}`);
  }
});

test("kit planner matches Python", () => {
  const tr = simulate(bundle.district.schools, ref.params);
  const kp = plan(bundle.district, tr, bundle.kit_params, bundle.assumptions);
  assert.deepEqual(kp.circuits.map((c) => c.schools), ref.circuits);
  assert.equal(kp.summary.kits_needed, ref.kits.kits_needed);
  assert.ok(close(kp.summary.cost, ref.kits.cost));
});
