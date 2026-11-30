// Shared types for the in-browser BridgeLoop models (mirrors bridgeloop/*.py).

export type Condition = { A: number; B: number; C: number; D: number };

export interface School {
  id: string;
  name: string;
  type: "primary" | "secondary";
  x: number;
  y: number;
  completers?: number;
  female_share?: number;
  poverty?: number;
  capacity?: number;
  enrolment: Record<string, number>;
  sdg12_coverage: number;
  teacher_readiness: number;
  stock_verified: boolean;
  learning_need: number;
  utilisation: number;
}

export interface Depot { id: string; name: string; type: "depot"; x: number; y: number }

export interface PassportEvent { date: string; event: string; detail: string; location: string }

export interface Batch {
  id: string;
  school: string;
  subject: string;
  grade: string;
  edition: "current" | "legacy";
  condition: Condition;
  in_use: number;
  acquired: number;
  reuse_cycles: number;
  history: PassportEvent[];
}

export interface Kit {
  id: string;
  kind: string;
  owner: string;
  slots_per_term: number;
  owner_slots: number;
  condition: "A" | "B";
}

export interface District {
  name: string;
  illustrative: boolean;
  extent_km: [number, number];
  schools: School[];
  depot: Depot;
  batches: Batch[];
  kits: Kit[];
  subjects: string[];
  inputs_hash: string;
}

export interface TransitionParams {
  walk_threshold_km: number;
  distance_decay_km: number;
  affordability_elasticity: number;
  affordability_scale: number;
  female_penalty: number;
  transport_subsidy: boolean;
  bursary: number;
  girls_programme: number;
  capacity_add: Record<string, number>;
}

export type Barrier = "affordability" | "gender" | "distance" | "capacity";

export interface Community {
  id: string;
  name: string;
  completers: number;
  female: number;
  male: number;
  nearest_km: number;
  losses: Record<Barrier, number>;
  placed: number;
  placed_f: number;
  placed_m: number;
  transition_rate: number;
  flows: { to: string; learners: number }[];
}

export interface SecondaryOutcome {
  id: string;
  name: string;
  capacity: number;
  base_capacity: number;
  intake: number;
  first_preference_demand: number;
  utilisation: number;
}

export interface TransitionResult {
  params: TransitionParams;
  threshold_km: number;
  communities: Community[];
  secondaries: SecondaryOutcome[];
  totals: {
    completers: number;
    capacity: number;
    planning_gap: number;
    placed: number;
    not_transitioning: number;
    transition_rate: number;
    transition_rate_f: number;
    transition_rate_m: number;
    losses: Record<Barrier, number>;
    seats_unfilled: number;
  };
}

export type Decision = "MOVE" | "REPAIR" | "SHARE" | "BUY" | "VERIFY";

export interface Assumptions {
  costs: {
    currency: string;
    new_textbook: number;
    new_kit: number;
    repair_textbook: number;
    transport_per_trip: number;
    transport_per_km: number;
    books_per_trip: number;
    share_rotation_per_move: number;
    verification_visit: number;
  };
  engine: {
    min_learning_yield: number;
    condition_factor: Record<string, number>;
    repair_success_rate: number;
    edition_fit: Record<string, number>;
    grade_fit: { exact: number; adjacent: number };
    reach_decay_km: number;
    buy_lead_time_weeks: number;
    move_lead_time_weeks: number;
    repair_lead_time_weeks: number;
    share_lead_time_weeks: number;
    weeks_to_term_start: number;
    max_move_km: number;
  };
  footprint: {
    kg_paper_per_textbook: number;
    kg_co2e_per_new_textbook: number;
    kg_co2e_per_tonne_km: number;
    kg_co2e_per_new_kit: number;
  };
}

export interface KitParams {
  slot_weeks: number;
  terms: string[];
  slots_per_term: number;
  max_circuit_km: number;
  coverage_threshold: number;
}

export interface Need {
  id: string;
  school: string;
  kind: "textbook" | "kit";
  subject: string;
  grade: string;
  qty: number;
  learners: number;
  priority: number;
  verified: boolean;
  batch: string | null;
  kit_kind?: string;
}

export interface Allocation {
  decision: Decision;
  source: string | null;
  source_name: string;
  qty: number;
  unit_cost: number;
  cost: number;
  ly: number;
  quality: number;
  reach: number;
  distance_km: number;
  condition: string | null;
  edition: string | null;
  co2e_kg: number;
  reason: string;
  resource?: string;
}

export interface Rejected {
  cid: string;
  decision: Decision;
  source: string;
  distance_km: number;
  ly: number;
  reason: string;
  edition?: string;
  grade?: string;
  condition?: string;
}

export interface OptionView {
  feasible: boolean;
  ly: number | null;
  unit_cost: number | null;
  distance_km: number | null;
  source: string | null;
  note: string;
}

export interface NeedResult extends Need {
  allocations: Allocation[];
  rejected: Rejected[];
  rejected_count: number;
  options: Record<"MOVE" | "REPAIR" | "SHARE" | "BUY", OptionView>;
  met: number;
  circular: number;
  cost: number;
  decision: Decision | null;
  baseline_cost: number;
  ly: number;
}

export interface EngineSummary {
  needs: number;
  textbook_needs: number;
  kit_needs: number;
  units_needed: number;
  units_met: number;
  units_circular: number;
  circular_share: number;
  needs_met_circular: number;
  by_decision: Record<Decision, { qty: number; cost: number; needs: number }>;
  cost: number;
  baseline_cost: number;
  savings: number;
  books_reused: number;
  kits_avoided: number;
  purchases_avoided_value: number;
  co2e_kg: number;
  co2e_baseline_kg: number;
  co2e_avoided_kg: number;
  paper_avoided_kg: number;
  learners_served: number;
  cost_per_learner: number;
  pending_verification: number;
  avg_learning_yield: number;
}

export interface EngineResult { needs: NeedResult[]; summary: EngineSummary }

export interface KitCandidate {
  id: string; name: string; type: string; x: number; y: number;
  learners: number; coverage: number; readiness: number; need: number;
}
export interface Circuit { kit: string; schools: string[]; route_km_per_term: number; learners: number; avg_need: number }
export interface KitSlot { kit: string; school: string; term: string; slot: number; weeks: [number, number] }
export interface KitPlan {
  params: KitParams;
  candidates: KitCandidate[];
  circuits: Circuit[];
  schedule: KitSlot[];
  summary: {
    candidate_schools: number; kits_needed: number; kits_naive: number; kits_avoided: number;
    cost: number; cost_naive: number; rotation_cost: number; learners_reached: number;
    co2e_avoided_kg: number; km_per_term: number;
  };
}
