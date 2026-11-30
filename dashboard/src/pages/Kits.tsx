import { useState } from "react";
import { SCHOOL } from "../data";
import { useStore } from "../lib/store";
import { Card, Meter, PageHead, Slider, Stat } from "../components/ui";
import { DistrictMap } from "../charts/DistrictMap";
import { Gantt } from "../charts/Gantt";
import { compact, int, pct, shortSchool, usd } from "../lib/format";

const CIRCUIT_COLORS = ["#1590C4", "#6A9800", "#001011", "#0B6E99", "#757780", "#4FBDE9", "#98CE00", "#3a4647"];

export function Kits() {
  const { kits, transition, kitParams, setKitParams } = useStore();
  const [hl, setHl] = useState<string | null>(null);
  const colors = Object.fromEntries(kits.circuits.map((c, i) => [c.kit, CIRCUIT_COLORS[i % CIRCUIT_COLORS.length]]));
  const circuitOf = new Map(kits.circuits.flatMap((c) => c.schools.map((s) => [s, c.kit] as const)));
  const s = kits.summary;

  return (
    <>
      <PageHead eyebrow="Capability 4 · Sustainability learning" title="SDG 12 kits" />

      <div className="kpi-row">
        <Stat label="Schools with an SDG 12 gap" value={s.candidate_schools} icon="school" note={`coverage < ${pct(kitParams.coverage_threshold)}`} />
        <Stat label="Kits needed on rotation" value={s.kits_needed} unit={`vs ${s.kits_naive}`} icon="recycle" fill="lime"
          delta={{ text: `${s.kits_avoided} kits avoided`, good: true }} />
        <Stat label="Year-one cost" value={usd(s.cost, { compact: true })} icon="coins" tone="lake"
          delta={{ text: `−${pct(1 - s.cost / s.cost_naive)}`, good: true }} note={`vs ${usd(s.cost_naive, { compact: true })}`} />
        <Stat label="Learners reached" value={compact(s.learners_reached)} icon="users" fill="ink" note={`${s.km_per_term.toFixed(0)} km of rotation per term`} />
      </div>

      <div className="grid mt-20">
        <Card className="span-7" title="Rotation circuits" sub="One kit per loop">
          <DistrictMap transition={transition} mode="kits" highlight={hl}
            loops={kits.circuits.map((c) => ({ id: c.kit, schools: c.schools, color: colors[c.kit] }))} />
        </Card>

        <div className="span-5 stack gap-20">
          <Card title="Planner settings">
            <div className="stack gap-16">
              <Slider label="Coverage threshold (schools below are targeted)" value={kitParams.coverage_threshold} min={0.2} max={0.8} step={0.01}
                fmt={(v) => pct(v)} fill="var(--lime-600)" onChange={(v) => setKitParams((k) => ({ ...k, coverage_threshold: v }))} />
              <Slider label="Maximum circuit radius" value={kitParams.max_circuit_km} min={4} max={30} step={1}
                fmt={(v) => `${v} km`} fill="var(--lake-600)" onChange={(v) => setKitParams((k) => ({ ...k, max_circuit_km: v }))} />
              <Slider label="Schools per kit (slots per term)" value={kitParams.slots_per_term} min={2} max={6} step={1}
                fmt={(v) => `${v} schools · ${v * kitParams.slot_weeks} wks`} onChange={(v) => setKitParams((k) => ({ ...k, slots_per_term: v }))} />
            </div>
          </Card>
          <Card title="Circuits">
            <div className="stack gap-8">
              {kits.circuits.map((c) => (
                <div key={c.kit} className="list-row" style={{ gridTemplateColumns: "12px 74px 1fr auto", cursor: "default" }}
                  onPointerEnter={() => setHl(c.kit)} onPointerLeave={() => setHl(null)}>
                  <i className="swatch" style={{ background: colors[c.kit], width: 12, height: 12, borderRadius: 4 }} />
                  <span className="mono small strong">{c.kit}</span>
                  <span className="small muted" style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {c.schools.map((id) => shortSchool(SCHOOL.get(id)?.name ?? id)).join(" → ")}
                  </span>
                  <span className="small num">{int(c.learners)}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <Card className="span-12" title="Rotation timetable" sub={`${kitParams.slot_weeks}-week slots · order rotates each term`}>
          <Gantt plan={kits} colors={colors} highlight={hl} onHover={setHl} />
        </Card>

        <Card className="span-12" title="Targeting evidence" sub="need = (1 − coverage) × log₁₀(learners) × (0.5 + 0.5 × teacher readiness)">
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>School</th><th>Type</th><th style={{ width: 160 }}>SDG 12 coverage</th><th style={{ width: 160 }}>Teacher readiness</th><th className="r">Learners</th><th className="r">Need score</th><th>Circuit</th></tr></thead>
              <tbody>
                {kits.candidates.map((c) => (
                  <tr key={c.id} onPointerEnter={() => setHl(circuitOf.get(c.id) ?? null)} onPointerLeave={() => setHl(null)}>
                    <td className="strong">{c.name}</td>
                    <td className="muted small">{c.type}</td>
                    <td><div className="row gap-8"><div style={{ flex: 1 }}><Meter value={c.coverage} color="#98CE00" /></div><span className="small num">{pct(c.coverage)}</span></div></td>
                    <td><div className="row gap-8"><div style={{ flex: 1 }}><Meter value={c.readiness} color="#1590C4" /></div><span className="small num">{pct(c.readiness)}</span></div></td>
                    <td className="r">{int(c.learners)}</td>
                    <td className="r strong">{c.need.toFixed(2)}</td>
                    <td>{circuitOf.get(c.id) && <span className="dchip"><i style={{ background: colors[circuitOf.get(c.id)!] }} />{circuitOf.get(c.id)}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </>
  );
}
