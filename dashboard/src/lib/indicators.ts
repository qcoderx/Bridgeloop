import * as d3 from "d3";
import { GLOBAL, type Country } from "../data";
import { compact, pp } from "./format";

// Discrete classes only (no continuous ramps).
export const SEQ = ["#DAF3FD", "#6CCFF6", "#1590C4", "#0B5675", "#001011"];
export const DIV = ["#1590C4", "#6CCFF6", "#ECEDE7", "#98CE00", "#6A9800"]; // boys ahead ← parity → girls ahead

export interface Indicator {
  key: string;
  label: string;
  short: string;
  get: (c: Country) => number | null | undefined;
  fmt: (v: number) => string;
  need: 1 | -1; // +1 = higher value means more need
  diverging?: boolean;
  log?: boolean;
  source: string;
  caveat?: string;
}

const L = (k: string) => (c: Country) => c.latest?.[k] ?? null;

export const INDICATORS: Indicator[] = [
  { key: "priority", label: "Education Priority Index", short: "Priority index", get: (c) => c.priority?.composite ?? null,
    fmt: (v) => v.toFixed(0), need: 1, source: "BridgeLoop composite of all four challenge datasets + World Bank" },
  { key: "sec_ner", label: "Secondary net enrolment rate (%)", short: "Secondary NER", get: L("sec_ner"), fmt: (v) => pp(v, 0), need: -1,
    source: "gender_edu_gap.csv (mean of female/male)" },
  { key: "transition_gap", label: "Primary − secondary NER gap (pp)", short: "Transition gap", get: L("transition_gap"), fmt: (v) => `${v.toFixed(0)} pp`, need: 1,
    source: "gender_edu_gap.csv", caveat: "Compares different cohorts in the same year — a pressure signal, not a dropout rate." },
  { key: "gender_gap_sec", label: "Gender gap in secondary NER (girls − boys, pp)", short: "Gender gap", get: L("gender_gap_sec"),
    fmt: (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)} pp`, need: 1, diverging: true, source: "gender_edu_gap.csv" },
  { key: "lays", label: "Learning-adjusted years of school", short: "LAYS", get: L("lays"), fmt: (v) => v.toFixed(1), need: -1,
    source: "learning_adjusted_years.csv", caveat: "Combines quantity and quality of schooling into one measure." },
  { key: "oos_total", label: "Out-of-school children, adolescents & youth", short: "Out of school", get: L("oos_total"), fmt: (v) => compact(v), need: 1, log: true,
    source: "out_of_school_children.csv (female + male)" },
  { key: "some_formal_edu", label: "Population with some formal education (%)", short: "Formal education", get: L("some_formal_edu"), fmt: (v) => pp(v, 0), need: -1,
    source: "basic_edu_share.csv", caveat: "A population-stock measure; not current enrolment." },
  { key: "wb_progression", label: "Progression to secondary school (%)", short: "Progression", get: L("wb_progression"), fmt: (v) => pp(v, 0), need: -1,
    source: "World Bank SE.SEC.PROG.ZS (supplementary)" },
  { key: "wb_learning_poverty", label: "Learning poverty (%)", short: "Learning poverty", get: L("wb_learning_poverty"), fmt: (v) => pp(v, 0), need: 1,
    source: "World Bank SE.LPV.PRIM (supplementary)" },
  { key: "sec_ner_2030", label: "Projected secondary NER at horizon (%)", short: "Secondary NER 2030 (forecast)", get: (c) => c.forecast?.sec_ner_2030 ?? null,
    fmt: (v) => pp(v, 0), need: -1, source: "BridgeLoop quantile GBM forecast (P50)" },
];

export function colorFor(ind: Indicator): { color: (v: number) => string; domain: [number, number]; colors: string[] } {
  const vals = GLOBAL.countries.map(ind.get).filter((v): v is number => v != null && !Number.isNaN(v));
  if (ind.diverging) {
    const m = Math.max(5, d3.quantile(vals.map(Math.abs).sort(d3.ascending), 0.95) ?? 10);
    const s = d3.scaleQuantize<string>().domain([-m, m]).range(DIV);
    return { color: (v) => s(Math.max(-m, Math.min(m, v))), domain: [-m, m], colors: DIV };
  }
  const sorted = vals.sort(d3.ascending);
  const lo = d3.quantile(sorted, 0.03) ?? sorted[0];
  const hi = d3.quantile(sorted, 0.97) ?? sorted[sorted.length - 1];
  const t = ind.log
    ? d3.scaleLog().domain([Math.max(1, lo), Math.max(2, hi)]).range([0, 1]).clamp(true)
    : d3.scaleLinear().domain([lo, hi]).range([0, 1]).clamp(true);
  const pick = (u: number) => SEQ[Math.min(SEQ.length - 1, Math.floor(u * SEQ.length))];
  const colors = ind.need === 1 ? SEQ : [...SEQ].reverse();
  return { color: (v) => pick(ind.need === 1 ? t(v) : 1 - t(v)), domain: [lo, hi], colors };
}
