import { useMemo, useState } from "react";
import { COUNTRY, DISTRICT } from "../data";
import { useStore } from "../lib/store";
import { Card, Legend, Note, PageHead, SegBar, Select, Slider, Stat, Toggle } from "../components/ui";
import { Icon } from "../components/Icon";
import { DistrictMap } from "../charts/DistrictMap";
import { Waterfall } from "../charts/Waterfall";
import { int, pct, signed } from "../lib/format";
import type { Barrier } from "../model/types";

const BARRIERS: { key: Barrier; label: string; color: string; response: string }[] = [
  { key: "affordability", label: "Affordability", color: "var(--c-afford)", response: "Bursaries / cash transfers" },
  { key: "gender", label: "Gender", color: "var(--c-gender)", response: "Girls' retention programme" },
  { key: "distance", label: "Distance", color: "var(--c-distance)", response: "Transport or boarding support" },
  { key: "capacity", label: "Capacity", color: "var(--c-capacity)", response: "Add places / double shift" },
];

export function Transition() {
  const { transition, tparams, setTparams, calIso, setCalIso, scenarioDirty, resetScenario } = useStore();
  const [hl, setHl] = useState<string | null>(null);
  const base = DISTRICT.transition.totals;
  const t = transition.totals;
  const cal = DISTRICT.calibration[calIso];
  // Nigerian state calibrations ("NGA-Kano") first, then countries
  const calLabel = (i: string) => {
    const c = DISTRICT.calibration[i];
    return c?.state ? `${c.state} State, Nigeria` : COUNTRY.get(i)?.name ?? i;
  };
  const calOptions = useMemo(() => Object.keys(DISTRICT.calibration)
    .filter((i) => COUNTRY.has(i) || DISTRICT.calibration[i]?.state)
    .sort((a, b) => (a.startsWith("NGA-") ? 0 : 1) - (b.startsWith("NGA-") ? 0 : 1) || calLabel(a).localeCompare(calLabel(b))), []);
  const stale = cal && 2026 - cal.year > 10;
  const capAdd = Object.values(tparams.capacity_add).reduce((a, b) => a + b, 0);

  return (
    <>
      <PageHead eyebrow="Illustrative district" title="Transition scenario"
        actions={<>
          <Select label="Calibrate to country" value={calIso} onChange={setCalIso} style={{ maxWidth: 240 }}>
            {calOptions.map((i) => <option key={i} value={i}>Calibrated to {calLabel(i)}</option>)}
          </Select>
          {scenarioDirty && <button className="btn" onClick={resetScenario}><Icon name="reset" size={15} />Reset scenario</button>}
        </>} />

      {cal && (
        <div className="row wrap gap-8" style={{ marginTop: -8, marginBottom: 20 }}>
          <span className="badge outline">Female transition penalty {(cal.female_penalty * 100).toFixed(1)}%</span>
          <span className="badge outline">Affordability scale {cal.affordability_scale.toFixed(2)} ({cal.income})</span>
          <span className={`badge ${stale ? "warn" : "ok"}`}>{cal.source} · {cal.year}{stale ? " · stale" : ""}</span>
        </div>
      )}

      <div className="kpi-row">
        <Stat label="Primary completers" value={int(t.completers)} icon="users" fill="lake" />
        <Stat label="Secondary places" value={int(t.capacity)} icon="school" tone="lake"
          delta={capAdd ? { text: `+${capAdd} added`, good: true } : undefined} />
        <Stat label="Planning seat gap" value={int(Math.max(0, t.planning_gap))} icon="alert" fill="ink" />
        <Stat label="Projected to transition" value={pct(t.transition_rate)} icon="route" fill="lime"
          delta={Math.abs(t.placed - base.placed) > 0.5 ? { text: `${signed(t.placed - base.placed, 0)} learners`, good: t.placed > base.placed } : undefined}
          note={`Girls ${pct(t.transition_rate_f)} · Boys ${pct(t.transition_rate_m)}`} />
      </div>

      <div className="grid mt-20">
        <Card className="span-7" title="Cohort flows to secondary places"
          sub={`Halo = ${transition.threshold_km} km reach`}
          right={<Legend items={[{ label: "Low transition", color: "#001011" }, { label: "Mid", color: "#1590C4" }, { label: "High", color: "#98CE00" }]} />}>
          <DistrictMap transition={transition} mode="transition" highlight={hl} onSelect={(id) => setHl(hl === id ? null : id)} />
        </Card>

        <Card className="span-5" title="Policy levers">
          <div className="stack gap-20">
            <Toggle label={<span><b>Transport subsidy</b> <span className="muted small">· extends reach by 7 km</span></span>} checked={tparams.transport_subsidy}
              onChange={(v) => setTparams((p) => ({ ...p, transport_subsidy: v }))} />
            <Slider label="Bursary coverage (affordability barrier reduced)" value={tparams.bursary} min={0} max={1} step={0.05}
              fmt={(v) => pct(v)} fill="var(--grey)" onChange={(v) => setTparams((p) => ({ ...p, bursary: v }))} />
            <Slider label="Girls' retention programme (gender penalty reduced)" value={tparams.girls_programme} min={0} max={1} step={0.05}
              fmt={(v) => pct(v)} fill="var(--c-gender)" onChange={(v) => setTparams((p) => ({ ...p, girls_programme: v }))} />
            <div>
              <div className="field-label" style={{ marginBottom: 8 }}><span>Add secondary places by school</span><b>+{capAdd}</b></div>
              <div className="grid" style={{ gap: 12 }}>
                {transition.secondaries.map((s) => (
                  <div key={s.id} className="span-6" style={{ gridColumn: "span 6" }}>
                    <Slider label={s.name.replace(/ (Junior|Community) Secondary$/, "")} value={tparams.capacity_add[s.id] ?? 0} min={0} max={150} step={10}
                      fmt={(v) => `+${v}`} fill="var(--lake-600)"
                      onChange={(v) => setTparams((p) => ({ ...p, capacity_add: { ...p.capacity_add, [s.id]: v } }))} />
                  </div>
                ))}
              </div>
            </div>
            <div className="row wrap gap-8">
              <button className="btn sm" onClick={() => setTparams((p) => ({ ...p, transport_subsidy: true, bursary: 0.5 }))}>Preset: access package</button>
              <button className="btn sm" onClick={() => setTparams((p) => ({ ...p, capacity_add: { S04: 120, S03: 60, S05: 60 } }))}>Preset: targeted expansion</button>
            </div>
          </div>
        </Card>

        <Card className="span-7" title="Barrier attribution" sub="Expected learners, attributed in order">
          <Waterfall height={270} steps={[
            { key: "c", label: "Primary completers", value: t.completers, color: "#001011", kind: "total" },
            ...BARRIERS.map((b) => ({ key: b.key, label: b.label, value: t.losses[b.key], color: b.color, kind: "loss" as const })),
            { key: "p", label: "Projected transitions", value: t.placed, color: "var(--c-placed)", kind: "result" },
          ]} />
        </Card>

        <Card className="span-5" title="Receiving schools" sub="Intake / places · demand">
          <div className="stack gap-12">
            {transition.secondaries.map((s) => {
              const over = s.first_preference_demand / s.capacity;
              return (
                <div key={s.id} onPointerEnter={() => setHl(s.id)} onPointerLeave={() => setHl(null)}>
                  <div className="row between small"><span className="strong">{s.name}</span><span className="muted num">{int(s.intake)} / {int(s.capacity)} · demand {int(s.first_preference_demand)}</span></div>
                  <div style={{ position: "relative", height: 10, marginTop: 6, borderRadius: 6, background: "var(--surface-3)" }}>
                    <div style={{ position: "absolute", inset: 0, width: `${Math.min(1, s.utilisation) * 100}%`, borderRadius: 6, background: "#001011", transition: "width .4s" }} />
                    {over > 1 && <div style={{ position: "absolute", top: -3, bottom: -3, left: `${Math.min(100, 100 / over)}%`, width: 2, background: "#6CCFF6" }} />}
                  </div>
                  {over > 1.05 && <div className="small muted" style={{ marginTop: 4 }}>Oversubscribed ×{over.toFixed(2)}</div>}
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="span-12" title="Community diagnosis"
          right={<Legend items={[{ label: "Transitioning", color: "var(--c-placed)" }, ...BARRIERS.map((b) => ({ label: b.label, color: b.color }))]} />}>
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>Community</th><th className="r">Completers</th><th className="r">Nearest sec.</th><th style={{ minWidth: 260 }}>Outcome composition</th><th className="r">Transition</th><th>Dominant barrier → response</th></tr></thead>
              <tbody>
                {[...transition.communities].sort((a, b) => a.transition_rate - b.transition_rate).map((c) => {
                  const dom = BARRIERS.reduce((a, b) => (c.losses[b.key] > c.losses[a.key] ? b : a));
                  return (
                    <tr key={c.id} className={hl === c.id ? "sel" : ""} onPointerEnter={() => setHl(c.id)} onPointerLeave={() => setHl(null)}>
                      <td className="strong">{c.name}</td>
                      <td className="r">{int(c.completers)}</td>
                      <td className="r">{c.nearest_km.toFixed(1)} km</td>
                      <td><SegBar thin parts={[{ key: "p", label: "Transitioning", value: c.placed, color: "#98CE00" }, ...BARRIERS.map((b) => ({ key: b.key, label: b.label, value: c.losses[b.key], color: b.color }))]} height={10} /></td>
                      <td className="r strong">{pct(c.transition_rate)}</td>
                      <td>{c.losses[dom.key] < 1 ? <span className="muted small">None material</span> : <span className="row gap-8"><i className="swatch" style={{ background: dom.color }} /><span className="small"><b>{dom.label}</b> · {dom.response}</span></span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="span-12">
          <Note tone="lake" icon="alert"><b>{int(Math.max(0, t.planning_gap))} is a planning gap, not a dropout forecast.</b> District figures are illustrative.</Note>
        </div>
      </div>
    </>
  );
}
