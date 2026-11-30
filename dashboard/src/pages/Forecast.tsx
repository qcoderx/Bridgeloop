import { useMemo, useState } from "react";
import { COUNTRY, FORECAST, GLOBAL } from "../data";
import { useStore } from "../lib/store";
import { Card, Legend, PageHead, Seg, Select, Stat, TTRow } from "../components/ui";
import { LineChart } from "../charts/LineChart";
import { GroupedColumns, HBars } from "../charts/Bars";
import { Scatter } from "../charts/Scatter";
import { forecastSeries } from "./CountryDrawer";
import { pct, pp } from "../lib/format";

export function Forecast() {
  const { country, setCountry } = useStore();
  const [target, setTarget] = useState<"sec_f" | "sec_m" | "pri_f" | "pri_m">("sec_f");
  const [level, setLevel] = useState<"sec" | "pri">("sec");
  const options = useMemo(() => Object.keys(FORECAST.countries).filter((i) => COUNTRY.has(i) && FORECAST.countries[i].sec_f)
    .sort((a, b) => COUNTRY.get(a)!.name.localeCompare(COUNTRY.get(b)!.name)), []);
  const iso = country && options.includes(country) ? country : "NER";
  const bt = FORECAST.targets[target].backtest;
  const secF = FORECAST.targets.sec_f.backtest;
  const secM = FORECAST.targets.sec_m.backtest;
  const avg = (f: (b: typeof bt) => number) => (f(secF) + f(secM)) / 2;
  const improvement = 1 - avg((b) => b.mae.model) / avg((b) => b.mae.persistence);
  const series = forecastSeries(iso, level);
  const f = FORECAST.countries[iso];
  const end = (t: "sec_f" | "sec_m" | "pri_f" | "pri_m") => f?.[t]?.path[f[t]!.path.length - 1];

  // countries projected furthest from universal secondary
  const lagging = GLOBAL.countries.filter((c) => c.forecast?.sec_ner_2030 != null)
    .sort((a, b) => a.forecast!.sec_ner_2030! - b.forecast!.sec_ner_2030!).slice(0, 10);

  return (
    <>
      <PageHead eyebrow="Capability 2 · Transition intelligence" title="Transition forecast" />

      <div className="kpi-row">
        <Stat label="Out-of-time accuracy gain vs persistence" value={pct(improvement)} icon="trend" tone="lime"
          note={`Secondary NER MAE ${avg((b) => b.mae.model).toFixed(2)} vs ${avg((b) => b.mae.persistence).toFixed(2)} pp`} />
        <Stat label="80% interval coverage (calibrated)" value={pct(avg((b) => b.coverage_80))} icon="target" tone="lake"
          delta={{ text: `raw ${pct(avg((b) => b.coverage_80_raw))}`, good: null }} note="target 80%" />
        <Stat label="Backtest forecasts scored" value={(secF.test_pairs + secM.test_pairs).toLocaleString()} icon="layers"
          note={`${secF.test_countries} countries · trained ≤ ${secF.cutoff}, tested after`} />
        <Stat label="Quantile models trained" value="12" icon="spark" tone="ink" note="4 targets × P10 / P50 / P90" />
      </div>

      <div className="grid mt-20">
        <Card className="span-8" title={`${COUNTRY.get(iso)?.name} · ${level === "sec" ? "secondary" : "primary"} net enrolment`}
          
          right={<>
            <Seg value={level} onChange={setLevel} label="Level" options={[{ value: "sec", label: "Secondary" }, { value: "pri", label: "Primary" }]} />
            <Select label="Country" value={iso} onChange={(v) => setCountry(v)} style={{ maxWidth: 220 }}>
              {options.map((o) => <option key={o} value={o}>{COUNTRY.get(o)!.name}</option>)}
            </Select>
          </>}>
          {series.length ? (
            <LineChart series={series} height={300} yFmt={(v) => `${v.toFixed(0)}%`} endLabels markYear={f?.[`${level}_f` as "sec_f"]?.origin} />
          ) : <div className="empty">No observations for this level.</div>}
          <div className="row between wrap mt-12 gap-12">
            <Legend items={[{ label: "Girls", color: "#6A9800", line: true }, { label: "Boys", color: "#1590C4", line: true }, { label: "Forecast P50", color: "#757780", line: true, dashed: true }, { label: "80% interval", color: "rgba(117,119,128,.25)" }]} />
            <div className="row gap-16 small">
              {(["f", "m"] as const).map((s) => {
                const e = end(`${level}_${s}` as "sec_f");
                return e ? <span key={s}><span className="muted">{s === "f" ? "Girls" : "Boys"} {e.year}:</span> <b>{pp(e.p50, 0)}</b> <span className="muted">({pp(e.p10, 0)}–{pp(e.p90, 0)})</span></span> : null;
              })}
            </div>
          </div>
        </Card>

        <Card className="span-4" title="Lowest projected secondary NER" sub="At forecast horizon">
          <HBars rows={lagging.map((c) => ({ key: c.iso3, label: c.name, value: c.forecast!.sec_ner_2030!, color: "#0B6E99", sub: `Secondary NER ${c.forecast!.forecast_year}` }))}
            fmt={(v) => pp(v, 0)} max={100} />
        </Card>

        <Card className="span-6" title="Error by horizon" sub="MAE (pp), out-of-time"
          right={<>
            <Select label="Target" value={target} onChange={(v) => setTarget(v as typeof target)}>
              {Object.entries(FORECAST.targets).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>
          </>}>
          <GroupedColumns groups={bt.by_horizon.map((b) => b.bucket)} height={230}
            series={[
              { key: "model", label: "BridgeLoop GBM", color: "#001011", values: bt.by_horizon.map((b) => b.model) },
              { key: "trend", label: "Damped trend", color: "#6CCFF6", values: bt.by_horizon.map((b) => b.trend) },
              { key: "persistence", label: "Persistence", color: "#b4b5bc", values: bt.by_horizon.map((b) => b.persistence) },
            ]} />
          <div className="mt-8"><Legend items={[{ label: "BridgeLoop GBM", color: "#001011" }, { label: "Damped trend", color: "#6CCFF6" }, { label: "Persistence", color: "#b4b5bc" }]} /></div>
        </Card>

        <Card className="span-6" title="What drives the forecast" sub="Permutation importance">
          <HBars rows={bt.importance.slice(0, 8).map((r) => ({ key: r.feature, label: r.label, value: Math.max(0, r.importance), color: "#1590C4", sub: "Δ MAE when shuffled" }))}
            fmt={(v) => v.toFixed(2)} />
        </Card>

        <Card className="span-6" title="Forecast vs actual" sub="Out-of-time sample">
          <Scatter dots={bt.scatter.map((d, i) => ({ id: String(i), x: d.pred, y: d.actual, r: 3.2, color: d.h > 6 ? "#0B6E99" : "#6CCFF6" }))}
            height={260} xLabel="Forecast (%)" yLabel="Actual (%)" diagonal
            tip={(d) => <><TTRow k="Forecast" v={pp(d.x, 1)} /><TTRow k="Actual" v={pp(d.y, 1)} /><TTRow k="Error" v={`${(d.y - d.x).toFixed(1)} pp`} /></>} />
          <div className="mt-8"><Legend items={[{ label: "Horizon ≤ 6 yrs", color: "#6CCFF6" }, { label: "Horizon > 6 yrs", color: "#0B6E99" }]} /></div>
        </Card>

        <Card className="span-6" title="Model specification">
          <div className="formula">
            <span className="c"># learn the change, not the level</span>{"\n"}
            <span className="k">y</span>[t+h] − <span className="k">y</span>[t] = f(<span className="g">state</span>ₜ, <span className="g">trend</span>ₜ, <span className="g">covariates</span>ₜ, h){"\n"}
            <span className="c"># HistGradientBoosting · quantile loss · P10 / P50 / P90</span>{"\n"}
            <span className="c"># covariates as-of t (no look-ahead): GDP pc, spending,</span>{"\n"}
            <span className="c"># pupil-teacher ratios, completion, OOS, LAYS, region</span>{"\n"}
            interval = [P10 − q̂ₕ, P90 + q̂ₕ]  <span className="c"># split-conformal margin per horizon</span>
          </div>
          <div className="small muted mt-12">{FORECAST.targets.sec_f.pairs.toLocaleString()} training pairs · tested on years after {secF.cutoff}</div>
        </Card>
      </div>
    </>
  );
}
