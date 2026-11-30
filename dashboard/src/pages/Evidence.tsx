import { useMemo, useState } from "react";
import * as d3 from "d3";
import { COUNTRY, GLOBAL, META } from "../data";
import { useStore } from "../lib/store";
import { Card, Legend, PageHead, Select, TTRow } from "../components/ui";
import { WorldMap, RampLegend } from "../charts/WorldMap";
import { LineChart } from "../charts/LineChart";
import { Scatter } from "../charts/Scatter";
import { HBars } from "../charts/Bars";
import { colorFor, INDICATORS } from "../lib/indicators";
import { compact, pp } from "../lib/format";

const TIER_COLOR: Record<string, string> = { Critical: "#001011", High: "#0B6E99", Elevated: "#4FBDE9", Watch: "#c9cac4", "Data gap": "#e4e5df" };

export function Evidence() {
  const { go, setCountry } = useStore();
  const [indKey, setIndKey] = useState("transition_gap");
  const [region, setRegion] = useState("all");
  const [sel, setSel] = useState<string | null>(null);
  const ind = INDICATORS.find((i) => i.key === indKey)!;
  const scale = useMemo(() => colorFor(ind), [ind]);
  const regions = useMemo(() => Array.from(new Set(GLOBAL.countries.map((c) => c.region).filter(Boolean))).sort(), []);
  const inRegion = (iso: string) => region === "all" || COUNTRY.get(iso)?.region === region;

  const ranked = GLOBAL.countries
    .filter((c) => inRegion(c.iso3))
    .map((c) => ({ c, v: ind.get(c) }))
    .filter((r): r is { c: typeof r.c; v: number } => r.v != null && !Number.isNaN(r.v))
    .sort((a, b) => (ind.diverging ? Math.abs(b.v) - Math.abs(a.v) : ind.need === 1 ? b.v - a.v : a.v - b.v))
    .slice(0, 12);

  const w = GLOBAL.world;
  const scatter = GLOBAL.countries
    .filter((c) => c.latest?.lays != null && c.latest?.sec_ner != null && inRegion(c.iso3))
    .map((c) => ({
      id: c.iso3, x: c.latest!.sec_ner as number, y: c.latest!.lays as number,
      r: 3 + Math.sqrt((c.latest!.oos_total ?? 0) / 1e6) * 4.2, color: TIER_COLOR[c.priority?.tier ?? "Data gap"], label: c.name,
    }));
  const labelIds = [...scatter].sort((a, b) => (b.r ?? 0) - (a.r ?? 0)).slice(0, 5).map((d) => d.id);
  const yrs = d3.extent(META.challenge_sources.flatMap((s) => [s.year_min, s.year_max])) as [number, number];

  return (
    <>
      <PageHead eyebrow="Capability 1 · Equity & trends" title="Global evidence"
        actions={<span className="badge outline mono">{META.panel.countries} countries · {META.panel.country_years.toLocaleString()} country-years · {yrs[0]}–{yrs[1]}</span>} />

      <div className="controls">
        <Select label="Indicator" value={indKey} onChange={setIndKey}>
          {INDICATORS.map((i) => <option key={i.key} value={i.key}>{i.short}</option>)}
        </Select>
        <Select label="Region" value={region} onChange={setRegion}>
          <option value="all">All regions</option>
          {regions.map((r) => <option key={r} value={r}>{r}</option>)}
        </Select>
        <span className="source">{ind.source}</span>
      </div>

      <div className="grid">
        <Card className="span-8" title={ind.label} sub={ind.caveat}
          foot={<RampLegend colors={scale.colors} min={scale.domain[0]} max={scale.domain[1]} fmt={ind.fmt}
            label={ind.diverging ? "Boys ahead ← → girls ahead" : "Darker = more need"} />}>
          <WorldMap value={(iso) => (inRegion(iso) ? ind.get(COUNTRY.get(iso) ?? ({} as never)) : null)} color={scale.color} selected={sel}
            onSelect={(iso) => { if (COUNTRY.has(iso)) { setSel(iso); } }}
            tip={(iso, name) => {
              const c = COUNTRY.get(iso);
              const v = c ? ind.get(c) : null;
              const yr = c?.latest?.[`${ind.key}__year`];
              return <><div className="tt-title">{c?.name ?? name}</div>
                <TTRow k={ind.short} v={v != null ? ind.fmt(v) : "No data"} />
                {yr && <div className="tt-dim">Observed {yr}</div>}
                {c?.priority?.tier && <TTRow k="Priority tier" v={c.priority.tier} />}</>;
            }} />
          {sel && COUNTRY.get(sel) && (
            <div className="row between mt-12" style={{ padding: "10px 14px", borderRadius: 14, background: "var(--surface-2)" }}>
              <span><b>{COUNTRY.get(sel)!.name}</b> <span className="muted small">· {COUNTRY.get(sel)!.region} · {COUNTRY.get(sel)!.income}</span></span>
              <button className="btn sm primary" onClick={() => { setCountry(sel); go("priority", { country: sel }); }}>Open profile</button>
            </div>
          )}
        </Card>

        <Card className="span-4" title={ind.diverging ? "Largest gender gaps" : "Highest need"} sub={`${ind.short}${region !== "all" ? ` · ${region}` : ""}`}>
          <HBars rows={ranked.map((r) => ({ key: r.c.iso3, label: r.c.name, value: ind.diverging ? Math.abs(r.v) : r.v, color: scale.color(r.v), sub: ind.short }))}
            fmt={(v) => (ind.diverging ? `${v.toFixed(1)} pp` : ind.fmt(v))} />
        </Card>

        <Card className="span-8" title="World net enrolment by sex" 
          right={<Legend items={[{ label: "Girls", color: "var(--c-female)", line: true }, { label: "Boys", color: "var(--c-male)", line: true }]} />}>
          <div className="grid" style={{ gap: 16 }}>
            {[["Primary", "pri"], ["Secondary", "sec"]].map(([lab, k]) => (
              <div key={k} className="span-6">
                <div className="small strong" style={{ marginBottom: 4 }}>{lab}</div>
                <LineChart height={210} yDomain={k === "pri" ? [75, 95] : [40, 70]} yFmt={(v) => `${v.toFixed(0)}%`}
                  series={[
                    { key: "f", label: "Girls", color: "#6A9800", points: w.enrolment[`${k}_f` as "pri_f"].filter((p) => p.year >= 1990) },
                    { key: "m", label: "Boys", color: "#1590C4", points: w.enrolment[`${k}_m` as "pri_m"].filter((p) => p.year >= 1990) },
                  ]} />
              </div>
            ))}
          </div>
          <div className="source mt-8">gender_edu_gap.csv</div>
        </Card>

        <Card className="span-4" title="Out-of-school, world" sub="Primary + secondary age"
          right={<Legend items={[{ label: "Girls", color: "#6A9800", line: true }, { label: "Boys", color: "#1590C4", line: true }]} />}>
          <LineChart height={238} area yFmt={(v) => compact(v, 0)}
            series={[
              { key: "f", label: "Girls", color: "#6A9800", points: w.oos.female.filter((p) => p.year >= 1998) },
              { key: "m", label: "Boys", color: "#1590C4", points: w.oos.male.filter((p) => p.year >= 1998) },
            ]} />
          <div className="source mt-8">out_of_school_children.csv</div>
        </Card>

        <Card className="span-6" title="Population with formal education" sub="World, 1820–2020">
          <LineChart height={240} area yDomain={[0, 100]} yFmt={(v) => `${v.toFixed(0)}%`}
            series={[{ key: "w", label: "Some formal education", color: "#001011", points: w.formal_edu }]} />
          <div className="source mt-8">basic_edu_share.csv</div>
        </Card>

        <Card className="span-6" title="Enrolment is not learning" sub="Bubble = out of school · colour = tier"
          right={<Legend items={Object.entries(TIER_COLOR).slice(0, 4).map(([k, c]) => ({ label: k, color: c }))} />}>
          <Scatter dots={scatter} height={268} xLabel="Secondary NER (%)" yLabel="LAYS" xFmt={(v) => `${v}`} yFmt={(v) => `${v}`}
            labelIds={labelIds} selected={sel} onSelect={(id) => setSel(id)}
            tip={(d) => {
              const c = COUNTRY.get(d.id)!;
              return <><div className="tt-title">{c.name}</div><TTRow k="Secondary NER" v={pp(d.x, 0)} /><TTRow k="LAYS" v={d.y.toFixed(1)} />
                <TTRow k="Out of school" v={compact(c.latest?.oos_total ?? null)} /><TTRow k="Tier" v={c.priority?.tier ?? "—"} /></>;
            }} />
        </Card>

      </div>
    </>
  );
}
