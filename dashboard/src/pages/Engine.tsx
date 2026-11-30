import { useMemo, useState } from "react";
import { DISTRICT, SCHOOL } from "../data";
import { useStore } from "../lib/store";
import { Card, DChip, DECISION_COLOR, DECISION_TEXT, Legend, Meter, Note, PageHead, SegBar, Select, Slider, Stat } from "../components/ui";
import { Icon } from "../components/Icon";
import { DistrictMap, type Transfer } from "../charts/DistrictMap";
import { int, pct, signed, usd } from "../lib/format";
import type { NeedResult } from "../model/types";

const DECS = ["MOVE", "REPAIR", "SHARE", "BUY", "VERIFY"] as const;

export function Engine() {
  const { engine, transition, assumptions, setAssumptions, need, setNeed, scenarioDirty, resetScenario } = useStore();
  const [filter, setFilter] = useState<string>("all");
  const [school, setSchool] = useState("all");
  const [hl, setHl] = useState<string | null>(null);
  const s = engine.summary;
  const base = DISTRICT.engine.summary;
  const needs = engine.needs.filter((n) => (filter === "all" || n.allocations.some((a) => a.decision === filter)) && (school === "all" || n.school === school));
  const sel: NeedResult | undefined = engine.needs.find((n) => n.id === need) ?? needs[0];
  const transfers: Transfer[] = useMemo(() => {
    const agg = new Map<string, Transfer>();
    for (const n of engine.needs) for (const a of n.allocations) {
      if (!a.source || a.source === n.school || !["MOVE", "REPAIR", "SHARE"].includes(a.decision)) continue;
      const k = `${a.source}|${n.school}|${a.decision}`;
      const t = agg.get(k) ?? { from: a.source, to: n.school, qty: 0, decision: a.decision };
      t.qty += a.qty;
      agg.set(k, t);
    }
    return [...agg.values()];
  }, [engine]);
  const C = assumptions.costs;
  const E = assumptions.engine;
  const setC = (k: keyof typeof C, v: number) => setAssumptions((a) => ({ ...a, costs: { ...a.costs, [k]: v } }));
  const setE = (k: keyof typeof E, v: number) => setAssumptions((a) => ({ ...a, engine: { ...a.engine, [k]: v } }));
  const schools = DISTRICT.district.schools;

  return (
    <>
      <PageHead eyebrow="Capability 3 · Decision engine" title="BUY · MOVE · REPAIR · SHARE"
        actions={scenarioDirty && <button className="btn" onClick={resetScenario}><Icon name="reset" size={15} />Reset assumptions</button>} />

      <div className="kpi-row">
        <Stat label="Needs identified" value={s.needs} icon="layers" note={`${int(s.units_needed)} units`} />
        <Stat label="Met through circular options" value={pct(s.circular_share)} icon="recycle" fill="lime"
          delta={Math.abs(s.circular_share - base.circular_share) > 0.001 ? { text: `${signed((s.circular_share - base.circular_share) * 100, 1)} pts`, good: s.circular_share > base.circular_share } : undefined}
          note={`${int(s.units_circular)} of ${int(s.units_met)} units`} />
        <Stat label="Cost vs buy-everything" value={usd(s.cost, { compact: true })} icon="coins" fill="lake"
          delta={{ text: `−${pct(s.savings / s.baseline_cost)}`, good: true }} note={`baseline ${usd(s.baseline_cost, { compact: true })}`} />
        <Stat label="Held for verification" value={int(s.pending_verification)} unit="units" icon="shield" fill="ink" />
      </div>

      <div className="grid mt-20">
        <Card className="span-12" title="Decision mix">
          <SegBar parts={DECS.map((d) => ({ key: d, label: d, value: s.by_decision[d].qty, color: DECISION_COLOR[d], text: DECISION_TEXT[d] }))} />
          <div className="mt-16" style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
            {DECS.map((d) => (
              <button key={d} className={`step ${filter === d ? "on" : ""}`}
                onClick={() => setFilter(filter === d ? "all" : d)} aria-pressed={filter === d}>
                <span className="row between"><DChip d={d} /><span className="small muted num">{s.by_decision[d].needs} needs</span></span>
                <span className="row gap-8" style={{ alignItems: "baseline" }}><span style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.02em" }}>{int(s.by_decision[d].qty)}</span><span className="small muted">units · {usd(s.by_decision[d].cost)}</span></span>
              </button>
            ))}
          </div>
        </Card>

        <Card className="span-5 fill-card" title="Needs queue" sub="By priority"
          right={<Select label="School" value={school} onChange={setSchool} style={{ maxWidth: 190 }}>
            <option value="all">All schools</option>
            {schools.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>}>
          <div className="row between small muted" style={{ marginBottom: 8 }}>
            <span>{needs.length} needs{filter !== "all" && <> using <b>{filter}</b></>}</span>
            {filter !== "all" && <button className="btn ghost sm" onClick={() => setFilter("all")}>Clear filter</button>}
          </div>
          <div className="scroll-y stack gap-4 fill-list" style={{ margin: "0 -8px", padding: "0 8px" }}>
            {needs.map((n) => (
              <button key={n.id} className={`list-row ${sel?.id === n.id ? "sel" : ""}`} style={{ gridTemplateColumns: "48px 1fr auto" }}
                onClick={() => setNeed(n.id)} onPointerEnter={() => setHl(n.school)} onPointerLeave={() => setHl(null)}>
                <span className="mono small muted">{n.id}</span>
                <span style={{ minWidth: 0 }}>
                  <div className="strong" style={{ fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{n.kind === "kit" ? n.grade : `${n.subject} · ${n.grade}`}</div>
                  <div className="small muted" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{SCHOOL.get(n.school)?.name} · {int(n.qty)} {n.kind === "kit" ? "slot" : "books"}</div>
                  <div className="row gap-4 mt-4" style={{ marginTop: 5 }}>
                    {n.allocations.map((a, i) => <span key={i} title={`${a.decision} ${a.qty}`} style={{ height: 4, flex: a.qty, borderRadius: 2, background: DECISION_COLOR[a.decision] }} />)}
                  </div>
                </span>
                <span className="stack" style={{ alignItems: "flex-end", gap: 4 }}>
                  {n.decision && <DChip d={n.decision} />}
                  <span className="small muted num">P{n.priority.toFixed(0)}</span>
                </span>
              </button>
            ))}
            {!needs.length && <div className="empty">No needs match this filter.</div>}
          </div>
        </Card>

        <div className="span-7 stack gap-20">
          {sel && <NeedDetail n={sel} />}
          <Card title="Resource flows"
            right={<Legend items={[{ label: "MOVE", color: "#1590C4", line: true }, { label: "REPAIR (remote)", color: "#6A9800", line: true }, { label: "SHARE", color: "#001011", line: true, dashed: true }]} />}>
            <DistrictMap transition={transition} mode="engine" transfers={transfers} highlight={hl} height={420} />
          </Card>
        </div>

        <Card className="span-12" title="Assumptions" sub="Every need is re-decided live">
          <div className="grid" style={{ gap: 20 }}>
            <div className="span-4"><Slider label="New textbook price" value={C.new_textbook} min={2} max={10} step={0.1} fmt={(v) => usd(v, { cents: true })} onChange={(v) => setC("new_textbook", v)} /></div>
            <div className="span-4"><Slider label="Repair cost per book" value={C.repair_textbook} min={0.3} max={4} step={0.05} fmt={(v) => usd(v, { cents: true })} fill="var(--lime-600)" onChange={(v) => setC("repair_textbook", v)} /></div>
            <div className="span-4"><Slider label="Transport cost per km" value={C.transport_per_km} min={0.1} max={3} step={0.05} fmt={(v) => usd(v, { cents: true })} fill="var(--lake-600)" onChange={(v) => setC("transport_per_km", v)} /></div>
            <div className="span-4"><Slider label="Minimum quality × reach (reuse threshold)" value={E.min_learning_yield} min={0.3} max={0.95} step={0.01} fmt={(v) => v.toFixed(2)} onChange={(v) => setE("min_learning_yield", v)} /></div>
            <div className="span-4"><Slider label="Weeks until term starts" value={E.weeks_to_term_start} min={1} max={16} step={1} fmt={(v) => `${v} wks`} onChange={(v) => setE("weeks_to_term_start", v)} /></div>
            <div className="span-4"><Slider label="Maximum transfer distance" value={E.max_move_km} min={5} max={60} step={1} fmt={(v) => `${v} km`} fill="var(--lake-600)" onChange={(v) => setE("max_move_km", v)} /></div>
          </div>
        </Card>
      </div>
    </>
  );
}

function NeedDetail({ n }: { n: NeedResult }) {
  const school = SCHOOL.get(n.school)!;
  const top = n.allocations.find((a) => a.decision !== "VERIFY");
  return (
    <Card kicker={`${n.id} · priority ${n.priority.toFixed(0)}`} title={n.kind === "kit" ? `${n.grade} for ${school.name}` : `${n.subject} ${n.grade} at ${school.name}`}
      sub={`${int(n.qty)} ${n.kind === "kit" ? "rotation slot" : "books short"} for ${int(n.learners)} learners · stock count ${n.verified ? "verified" : "unverified"}`}
      right={<span className={`badge ${n.verified ? "ok" : "warn"}`}>{n.verified ? "Verified need" : "Unverified"}</span>}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
        {(["MOVE", "REPAIR", "SHARE", "BUY"] as const).map((d) => {
          const o = n.options[d];
          const used = n.allocations.some((a) => a.decision === d);
          return (
            <div key={d} style={{ padding: 14, borderRadius: 14, border: "2px solid #001011", background: used ? "#fff" : "var(--surface-2)", boxShadow: used ? `4px 4px 0 0 ${d === "SHARE" ? "#001011" : DECISION_COLOR[d] === "#757780" ? "#001011" : DECISION_COLOR[d]}` : "none", opacity: o.feasible ? 1 : 0.6 }}>
              <div className="row between"><DChip d={d} />{used ? <Icon name="check" size={16} className="" /> : !o.feasible ? <Icon name="x" size={14} /> : null}</div>
              <div className="mt-12" style={{ fontSize: 20, fontWeight: 600, letterSpacing: "-0.02em" }}>{o.unit_cost != null ? usd(o.unit_cost, { cents: true }) : "—"}<span className="small muted" style={{ fontWeight: 400 }}> /unit</span></div>
              <div className="small muted">Yield {o.ly != null ? o.ly.toFixed(2) : "—"}</div>
              {o.ly != null && <div className="mt-8"><Meter value={o.ly} color={o.feasible ? (d === "SHARE" ? "#001011" : DECISION_COLOR[d]) : "#d9dad4"} /></div>}
              <div className="small mt-8" style={{ color: "var(--ink-3)", lineHeight: 1.4 }}>{o.note}</div>
            </div>
          );
        })}
      </div>

      <div className="mt-20">
        <div className="small strong" style={{ marginBottom: 8 }}>Recommendation</div>
        <div className="stack gap-8">
          {n.allocations.map((a, i) => (
            <div key={i} className="row gap-12" style={{ padding: "10px 12px", borderRadius: 12, background: "var(--surface-2)", alignItems: "flex-start" }}>
              <DChip d={a.decision} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="small" style={{ lineHeight: 1.45 }}>{a.reason}</div>
              </div>
              <div className="stack" style={{ alignItems: "flex-end" }}>
                <span className="strong num">{int(a.qty)}</span>
                <span className="small muted num">{usd(a.cost)}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="row between small mt-12">
          <span className="muted">Total <b style={{ color: "var(--ink)" }}>{usd(n.cost)}</b> vs buying new <b style={{ color: "var(--ink)" }}>{usd(n.baseline_cost)}</b></span>
          {n.met < n.qty ? <span className="badge warn">{int(n.qty - n.met)} pending verification</span>
            : n.baseline_cost > n.cost && <span className="badge ok">Saves {usd(n.baseline_cost - n.cost)}</span>}
        </div>
      </div>

      {top && top.decision !== "BUY" && (
        <div className="mt-20">
          <div className="small strong" style={{ marginBottom: 8 }}>Learning Yield</div>
          <div className="formula" style={{ fontSize: 12 }}>
            LY = <span className="k">quality</span> {top.quality.toFixed(2)} × <span className="k">reach</span> {top.reach.toFixed(2)} × <span className="k">timeliness</span> × <span className="k">utilisation</span> = <span className="g">{top.ly.toFixed(2)}</span>{"\n"}
            <span className="c">reach = e^(−{top.distance_km.toFixed(1)} km / 70)</span>
          </div>
        </div>
      )}

      {n.rejected.length > 0 && (
        <div className="mt-20">
          <div className="small strong" style={{ marginBottom: 8 }}>Rejected <span className="muted" style={{ fontWeight: 400 }}>· {n.rejected_count}</span></div>
          <div className="stack gap-4">
            {n.rejected.map((r, i) => (
              <div key={i} className="row gap-12 small" style={{ padding: "6px 2px", borderBottom: "1px dashed var(--line)" }}>
                <Icon name="x" size={13} />
                <span className="mono" style={{ width: 62 }}>{r.decision}</span>
                <span className="muted" style={{ width: 150, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{SCHOOL.get(r.source)?.name}</span>
                <span style={{ flex: 1 }}>{r.reason}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {!n.verified && <div className="mt-16"><Note icon="alert">BUY blocked until the need is verified.</Note></div>}
    </Card>
  );
}
