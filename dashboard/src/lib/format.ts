const nf0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 });

export const int = (x: number | null | undefined) => (x == null || Number.isNaN(x) ? "—" : nf0.format(Math.round(x)));
export const dec = (x: number | null | undefined, d = 1) =>
  x == null || Number.isNaN(x) ? "—" : d === 1 ? nf1.format(x) : x.toFixed(d);
export const pct = (x: number | null | undefined, d = 0) => (x == null || Number.isNaN(x) ? "—" : `${(x * 100).toFixed(d)}%`);
export const pp = (x: number | null | undefined, d = 1) => (x == null || Number.isNaN(x) ? "—" : `${x.toFixed(d)}%`);
export const signed = (x: number, d = 1, unit = "") => `${x > 0 ? "+" : x < 0 ? "−" : "±"}${Math.abs(x).toFixed(d)}${unit}`;

export function compact(x: number | null | undefined, d = 1): string {
  if (x == null || Number.isNaN(x)) return "—";
  const a = Math.abs(x);
  if (a >= 1e9) return `${(x / 1e9).toFixed(d)}B`;
  if (a >= 1e6) return `${(x / 1e6).toFixed(d)}M`;
  if (a >= 1e4) return `${(x / 1e3).toFixed(a >= 1e5 ? 0 : d)}K`;
  return nf0.format(Math.round(x));
}

export function usd(x: number | null | undefined, opts: { compact?: boolean; cents?: boolean } = {}): string {
  if (x == null || Number.isNaN(x)) return "—";
  if (opts.cents) return `$${x.toFixed(2)}`;
  if (opts.compact && Math.abs(x) >= 1e4) return `$${compact(x)}`;
  return `$${nf0.format(Math.round(x))}`;
}

export const km = (x: number) => `${x.toFixed(1)} km`;

export function tierClass(t: string): string {
  return { Critical: "critical", High: "high", Elevated: "elevated", Watch: "watch" }[t] ?? "gap";
}

/** Compact school name that stays unique: "Eastgate Primary" / "Eastgate JSS". */
export const shortSchool = (name: string) =>
  name.replace(" Junior Secondary", " JSS").replace(" Community Secondary", " CSS").replace("District Resource Store", "Resource Store");
