// Port of bridgeloop/transition.py — capacity-constrained Huff cohort flow
// with sequential barrier attribution. Keep in lock-step with the Python.
import type { Community, School, TransitionParams, TransitionResult } from "./types.ts";
import { hypot } from "./util.ts";

const ROUNDS = 8;
const SUBSIDY_EXTRA_KM = 7.0;
const MAX_REACH_EXTRA_KM = 12.0;

interface WorkingCommunity {
  id: string; name: string; completers: number; female: number; male: number; nearest_km: number;
  aff: number; gender: number; distance: number; rem_f: number; rem_m: number;
  placed_f: number; placed_m: number; flows: Map<string, number>; src: School;
}

export function simulate(schools: School[], params: TransitionParams): TransitionResult {
  const prim = schools.filter((s) => s.type === "primary");
  const sec = schools.filter((s) => s.type === "secondary");
  const thr = params.walk_threshold_km + (params.transport_subsidy ? SUBSIDY_EXTRA_KM : 0);
  const reach = thr + MAX_REACH_EXTRA_KM;
  const decay = params.distance_decay_km;
  const cap: Record<string, number> = {};
  for (const s of sec) cap[s.id] = (s.capacity ?? 0) + (params.capacity_add[s.id] ?? 0);
  const spare: Record<string, number> = { ...cap };

  const comm: WorkingCommunity[] = prim.map((s) => {
    const c = s.completers ?? 0;
    const fs = s.female_share ?? 0.5;
    let f = c * fs;
    let m = c * (1 - fs);
    const aff = Math.min(0.9, Math.max(0, params.affordability_elasticity * params.affordability_scale
      * (s.poverty ?? 0) * (1 - params.bursary)));
    const laF = f * aff;
    const laM = m * aff;
    f -= laF;
    m -= laM;
    const gpen = Math.min(0.9, Math.max(0, params.female_penalty * (1 - params.girls_programme)));
    const lg = f * gpen;
    f -= lg;
    const dmin = Math.min(...sec.map((j) => hypot(s, j)));
    const dl = dmin <= thr ? 0 : 0.6 * (1 - Math.exp(-(dmin - thr) / 8.0));
    const ldF = f * dl;
    const ldM = m * dl;
    f -= ldF;
    m -= ldM;
    return {
      id: s.id, name: s.name, completers: c, female: c * fs, male: c * (1 - fs), nearest_km: dmin,
      aff: laF + laM, gender: lg, distance: ldF + ldM, rem_f: f, rem_m: m, placed_f: 0, placed_m: 0,
      flows: new Map(), src: s,
    };
  });

  let firstPref: Record<string, number> = Object.fromEntries(sec.map((j) => [j.id, 0]));
  for (let rnd = 0; rnd < ROUNDS; rnd++) {
    const req: Record<string, number> = Object.fromEntries(sec.map((j) => [j.id, 0]));
    const alloc: [number, string, number][] = [];
    comm.forEach((c, ci) => {
      const tot = c.rem_f + c.rem_m;
      if (tot <= 1e-9) return;
      const cands: [string, number][] = [];
      for (const j of sec) {
        const d = hypot(c.src, j);
        if (spare[j.id] > 1e-9 && d <= reach) cands.push([j.id, Math.exp(-d / decay)]);
      }
      if (!cands.length) return;
      let ws = 0;
      for (const [, w] of cands) ws += w;
      for (const [jid, w] of cands) {
        const a = (tot * w) / ws;
        alloc.push([ci, jid, a]);
        req[jid] += a;
      }
    });
    if (!alloc.length) break;
    if (rnd === 0) firstPref = { ...req };
    const ratio: Record<string, number> = {};
    for (const jid of Object.keys(req)) ratio[jid] = req[jid] > 0 ? Math.min(1, spare[jid] / req[jid]) : 0;
    const taken = new Map<number, [string, number][]>();
    for (const [ci, jid, a] of alloc) {
      const take = a * ratio[jid];
      if (!taken.has(ci)) taken.set(ci, []);
      taken.get(ci)!.push([jid, take]);
    }
    for (const [ci, items] of taken) {
      const c = comm[ci];
      const tot = c.rem_f + c.rem_m;
      const sf = tot > 0 ? c.rem_f / tot : 0;
      let got = 0;
      for (const [jid, take] of items) {
        spare[jid] -= take;
        c.flows.set(jid, (c.flows.get(jid) ?? 0) + take);
        got += take;
      }
      c.placed_f += got * sf;
      c.placed_m += got * (1 - sf);
      c.rem_f -= got * sf;
      c.rem_m -= got * (1 - sf);
    }
  }

  const communities: Community[] = comm.map((c) => {
    const capacityLoss = c.rem_f + c.rem_m;
    const placed = c.placed_f + c.placed_m;
    return {
      id: c.id, name: c.name, completers: c.completers, female: c.female, male: c.male,
      nearest_km: c.nearest_km,
      losses: { affordability: c.aff, gender: c.gender, distance: c.distance, capacity: capacityLoss },
      placed, placed_f: c.placed_f, placed_m: c.placed_m,
      transition_rate: c.completers ? placed / c.completers : 0,
      flows: [...c.flows.entries()].filter(([, v]) => v > 1e-9).sort((a, b) => (a[0] < b[0] ? -1 : 1))
        .map(([to, learners]) => ({ to, learners })),
    };
  });
  const secondaries = sec.map((j) => {
    const intake = cap[j.id] - spare[j.id];
    return {
      id: j.id, name: j.name, capacity: cap[j.id], base_capacity: j.capacity ?? 0, intake,
      first_preference_demand: firstPref[j.id] ?? 0,
      utilisation: cap[j.id] ? intake / cap[j.id] : 0,
    };
  });
  const sum = (f: (c: Community) => number) => communities.reduce((a, c) => a + f(c), 0);
  const comp = sum((c) => c.completers);
  const placed = sum((c) => c.placed);
  const fem = sum((c) => c.female);
  const pf = sum((c) => c.placed_f);
  const totalCap = Object.values(cap).reduce((a, b) => a + b, 0);
  return {
    params,
    threshold_km: thr,
    communities,
    secondaries,
    totals: {
      completers: comp, capacity: totalCap, planning_gap: comp - totalCap, placed,
      not_transitioning: comp - placed,
      transition_rate: comp ? placed / comp : 0,
      transition_rate_f: fem ? pf / fem : 0,
      transition_rate_m: comp - fem ? (placed - pf) / (comp - fem) : 0,
      losses: {
        affordability: sum((c) => c.losses.affordability), gender: sum((c) => c.losses.gender),
        distance: sum((c) => c.losses.distance), capacity: sum((c) => c.losses.capacity),
      },
      seats_unfilled: Object.values(spare).reduce((a, b) => a + b, 0),
    },
  };
}
