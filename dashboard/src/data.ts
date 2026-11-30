// Data bundle produced by `python3 scripts/run_pipeline.py`. Loaded as raw
// strings (fast type-checking) and parsed once.
import globalRaw from "./data/global.json?raw";
import forecastRaw from "./data/forecast.json?raw";
import districtRaw from "./data/district.json?raw";
import metaRaw from "./data/meta.json?raw";
import worldRaw from "./data/world.json?raw";
import type {
  Assumptions, District, EngineResult, KitParams, KitPlan, TransitionParams, TransitionResult,
} from "./model/types";

export type Pt = { year: number; value: number };

export interface PriorityRow {
  domains: Record<string, number | null>;
  composite: number | null;
  rank: number | null;
  rank_p5: number | null;
  rank_p95: number | null;
  rank_median: number | null;
  percentile: number | null;
  tier: "Critical" | "High" | "Elevated" | "Watch" | "Data gap";
  domains_covered: number;
  evidence: number;
  driver: string | null;
  lens: string | null;
  indicators: Record<string, { value: number; year: number | null; score: number }>;
}

export interface Country {
  iso3: string;
  name: string;
  region: string;
  income: string;
  lat: number | null;
  lon: number | null;
  latest?: Record<string, number | null>;
  forecast?: { sec_ner_2030?: number; sec_ner_delta_2030?: number; forecast_year?: number; gender_gap_sec_2030?: number; transition_gap_2030?: number };
  priority?: PriorityRow;
}

export interface DomainSpec {
  label: string; question: string; weight: number; lens: string;
  indicators: { key: string; label: string; direction: number }[];
}

export interface GlobalBundle {
  world: {
    enrolment: Record<"pri_f" | "pri_m" | "sec_f" | "sec_m" | "ter_f" | "ter_m", Pt[]>;
    oos: { female: Pt[]; male: Pt[] };
    formal_edu: Pt[];
    wb: Record<string, Pt[]>;
  };
  countries: Country[];
  priority: { weights: Record<string, number>; domains: Record<string, DomainSpec>; n_ranked: number; n_data_gap: number; sensitivity: { draws: number; concentration: number } };
  series: Record<string, Partial<Record<"oos" | "lays" | "prog" | "comp" | "spend", number[][]>>>;
}

export interface PathPt { year: number; p10: number; p50: number; p90: number }
export interface TargetForecast { origin: number; y0: number; history: Pt[]; path: PathPt[] }
export interface Backtest {
  train_pairs: number; test_pairs: number; test_countries: number; cutoff: number;
  mae: { model: number; persistence: number; trend: number };
  rmse: { model: number; persistence: number; trend: number };
  coverage_80: number; coverage_80_raw: number; interval_width: number;
  by_horizon: { bucket: string; n: number; model: number; persistence: number; trend: number }[];
  importance: { feature: string; label: string; importance: number }[];
  scatter: { actual: number; pred: number; h: number }[];
  margins: Record<string, number>;
}
export interface ForecastBundle {
  targets: Record<string, { label: string; pairs: number; backtest: Backtest }>;
  countries: Record<string, Partial<Record<"sec_f" | "sec_m" | "pri_f" | "pri_m", TargetForecast>>>;
}

export interface Calibration {
  female_penalty: number; female_rate: number; male_rate: number; affordability_scale: number;
  income: string | null; region: string | null; source: string; year: number;
  /** set for Nigerian state calibrations (keys like "NGA-Kano") */
  state?: string;
}

export interface FrameworkRow {
  area: string; indicator: string; value: number; format: "pct" | "int" | "usd" | "ratio";
  status: string; detail: string; interpretation: string;
}
export interface LedgerRow {
  id: string; need: string; school: string; school_name: string; item: string; decision: string; qty: number;
  source: string | null; source_name: string; unit_cost: number; cost: number; ly: number; rule: string;
  assumptions: string; inputs: string;
}

export interface DistrictBundle {
  district: District;
  calibration: Record<string, Calibration>;
  calibration_country: string;
  transition_params: TransitionParams;
  transition: TransitionResult;
  engine: EngineResult;
  kits: KitPlan;
  framework: FrameworkRow[];
  ledger: LedgerRow[];
  assumptions: Assumptions;
  kit_params: KitParams;
}

export interface Meta {
  version: string;
  assumptions_version: string;
  generated: string;
  challenge_sources: { file: string; label: string; rows: number; countries: number; year_min: number; year_max: number; fields: string[] }[];
  external: { fetched: string; provider: string; licence: string; indicators: Record<string, { code: string; label: string; observations: number; url: string }> };
  config: Record<string, unknown>;
  panel: { country_years: number; countries: number; year_min: number; year_max: number };
  log: string[];
}

export const GLOBAL: GlobalBundle = JSON.parse(globalRaw);
export const FORECAST: ForecastBundle = JSON.parse(forecastRaw);
export const DISTRICT: DistrictBundle = JSON.parse(districtRaw);
export const META: Meta = JSON.parse(metaRaw);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const WORLD: any = JSON.parse(worldRaw);

export const COUNTRY = new Map(GLOBAL.countries.map((c) => [c.iso3, c]));
export const SCHOOL = new Map<string, { id: string; name: string; x: number; y: number; type: string }>(
  [...DISTRICT.district.schools.map((s) => [s.id, s] as const), [DISTRICT.district.depot.id, DISTRICT.district.depot] as const],
);
