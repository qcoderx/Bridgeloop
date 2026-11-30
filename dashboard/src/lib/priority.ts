import { GLOBAL, type Country } from "../data";

export const DOMAIN_KEYS = Object.keys(GLOBAL.priority.domains);

export interface Ranked { c: Country; composite: number; rank: number; baseRank: number; tier: string; percentile: number }

const TIERS: [number, string][] = [[90, "Critical"], [75, "High"], [50, "Elevated"], [0, "Watch"]];

/** Recompute the composite + ranks under custom weights (mirrors priority.py). */
export function rerank(weights: Record<string, number>): { ranked: Ranked[]; gaps: Country[] } {
  const rows: { c: Country; composite: number }[] = [];
  const gaps: Country[] = [];
  for (const c of GLOBAL.countries) {
    const p = c.priority;
    if (!p) continue;
    if (p.rank == null) { gaps.push(c); continue; }
    let num = 0;
    let den = 0;
    for (const k of DOMAIN_KEYS) {
      const v = p.domains[k];
      if (v == null) continue;
      num += v * weights[k];
      den += weights[k];
    }
    rows.push({ c, composite: den > 0 ? num / den : 0 });
  }
  rows.sort((a, b) => b.composite - a.composite);
  const n = rows.length;
  const ranked = rows.map((r, i) => {
    const percentile = 100 * (1 - i / Math.max(n - 1, 1));
    const tier = TIERS.find(([cut]) => percentile >= cut)![1];
    return { c: r.c, composite: r.composite, rank: i + 1, baseRank: r.c.priority!.rank!, tier, percentile };
  });
  return { ranked, gaps };
}

export const scoreColor = (v: number | null) => {
  if (v == null) return "#ECEDE7";
  // need score 0-100 in five discrete classes
  return ["#DAF3FD", "#6CCFF6", "#1590C4", "#0B5675", "#001011"][Math.min(4, Math.floor(v / 20))];
};
export const scoreText = (v: number | null) => (v != null && v >= 40 ? "#fffffc" : "#001011");
