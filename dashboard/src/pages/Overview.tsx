import { useMemo, useState } from "react";
import { GLOBAL } from "../data";
import { useStore } from "../lib/store";
import { Card, DECISION_COLOR, DECISION_TEXT, Legend, PageHead, Seg, SegBar, Stat, tooltip, TTRow } from "../components/ui";
import { Icon } from "../components/Icon";
import { RampLegend } from "../charts/WorldMap";
import { Globe } from "../charts/Globe";
import { Waterfall } from "../charts/Waterfall";
import { colorFor, INDICATORS } from "../lib/indicators";
import { compact, int, pct, usd } from "../lib/format";
import { rerank } from "../lib/priority";

export function Overview() {
  const { go, engine, transition, kits, weights } = useStore();
  const w = GLOBAL.world;
  const last = <T extends { year: number; value: number }>(a: T[]) => a[a.length - 1];
  const oosF = last(w.oos.female);
  const oosM = last(w.oos.male);
  const priF = last(w.enrolment.pri_f);
  const priM = last(w.enrolment.pri_m);
  const secF = last(w.enrolment.sec_f);
  const secM = last(w.enrolment.sec_m);
  const gap = (priF.value + priM.value) / 2 - (secF.value + secM.value) / 2;
  const { ranked } = useMemo(() => rerank(weights), [weights]);
  const critical = ranked.filter((r) => r.tier === "Critical").length;
  const s = engine.summary;
  const t = transition.totals;
  const ind = INDICATORS[0];
  const scale = colorFor(ind);
  const rankMap = new Map(ranked.map((r) => [r.c.iso3, r]));
  const [focus, setFocus] = useState<string>("Africa");
  const spikes = useMemo(() => ranked.filter((r) => r.tier === "Critical" || r.tier === "High")
    .map((r) => ({ iso: r.c.iso3, value: r.composite, color: r.tier === "Critical" ? "#98CE00" : "#6CCFF6" })), [ranked]);
  const mix = (["MOVE", "REPAIR", "SHARE", "BUY", "VERIFY"] as const).map((d) => ({
    key: d, label: d, value: s.by_decision[d].qty, color: DECISION_COLOR[d], text: DECISION_TEXT[d],
  }));

  return (
    <>
      <PageHead eyebrow="SDG 4 × SDG 12" title="Overview"
        actions={<button className="btn primary" onClick={() => go("engine")}>Decision engine<Icon name="arrow" size={16} /></button>} />

      <div className="grid">
        <section className="card lime span-12" style={{ padding: "34px 36px" }}>
          <div className="grid" style={{ alignItems: "center" }}>
            <div className="span-6">
              <span className="badge" style={{ fontSize: 13, padding: "4px 12px" }}>Core decision</span>
              <h2 style={{ fontSize: "clamp(34px, 4vw, 54px)", fontWeight: 800, letterSpacing: "-0.05em", lineHeight: 1, margin: "18px 0 0" }}>
                Keep learners moving. Keep resources in circulation.
              </h2>
              <div className="row wrap gap-8 mt-20">
                {(["BUY", "MOVE", "REPAIR", "SHARE"] as const).map((d) => (
                  <span key={d} className="dchip" style={{ fontSize: 12, padding: "4px 10px 4px 8px" }}><i style={{ background: DECISION_COLOR[d] }} />{d}</span>
                ))}
              </div>
            </div>
            <div className="span-6">
              <div className="card" style={{ padding: 24 }}>
                <div className="row between">
                  <span className="strong">Illustrative district</span>
                  <span className="badge ok">Live</span>
                </div>
                <div className="hero-figure mt-12">{pct(s.circular_share)}</div>
                <div className="muted">of need met without buying new</div>
                <div className="mt-16"><SegBar parts={mix} /></div>
                <div className="mt-8"><Legend items={mix.filter((m) => m.value > 0).map((m) => ({ label: m.label, color: m.color }))} /></div>
                <div className="row between mt-16" style={{ borderTop: "1.5px solid var(--line)", paddingTop: 14 }}>
                  {[
                    { k: "Saved", v: usd(s.savings, { compact: true }) },
                    { k: "Books reused", v: compact(s.books_reused) },
                    { k: "CO₂e avoided", v: `${(s.co2e_avoided_kg / 1000).toFixed(1)} t` },
                  ].map((x) => (
                    <div key={x.k}>
                      <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.03em" }}>{x.v}</div>
                      <div className="small muted">{x.k}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="span-12 kpi-row">
          <Stat label="Out of school, world" value={compact(oosF.value + oosM.value)} icon="users" fill="lake" note={`${oosF.year}`} />
          <Stat label="Primary → secondary gap" value={gap.toFixed(1)} unit="pp" icon="route" note={`${priF.year}, world NER`} />
          <Stat label="Critical-tier countries" value={critical} unit={`/ ${ranked.length}`} icon="target" fill="ink" />
          <Stat label="District transition" value={pct(t.transition_rate)} icon="school" fill="lime" note={`${int(t.placed)} / ${int(t.completers)} placed`} />
        </div>

        <Card className="span-7" title="Education Priority Index" sub="Drag to rotate · spike height = priority score"
          right={<>
            <Seg value={focus} onChange={setFocus} label="Focus region" options={["Africa", "Asia", "Americas", "Europe"].map((r) => ({ value: r, label: r }))} />
          </>}
          foot={<>
            <RampLegend colors={scale.colors} min={scale.domain[0]} max={scale.domain[1]} fmt={ind.fmt} label="Need" />
            <Legend items={[{ label: "Critical spike", color: "#98CE00" }, { label: "High spike", color: "#6CCFF6" }]} />
          </>}>
          <Globe focus={focus} height={590} spikes={spikes}
            value={(iso) => rankMap.get(iso)?.composite ?? null} color={scale.color}
            onSelect={(iso) => rankMap.has(iso) && go("priority", { country: iso })}
            tip={(iso, name) => {
              const r = rankMap.get(iso);
              return r ? <><div className="tt-title">{r.c.name}</div><TTRow k="Rank" v={`#${r.rank}`} /><TTRow k="Score" v={r.composite.toFixed(1)} /><TTRow k="Tier" v={r.tier} /></>
                : <><div className="tt-title">{name}</div><div className="tt-dim">Not ranked</div></>;
            }} />
        </Card>

        <Card className="span-5" title="Highest need" sub="Score · rank range across 2,000 weightings"
          right={<button className="btn sm" onClick={() => go("priority")}>All<Icon name="arrow" size={14} /></button>}>
          <div className="stack gap-4">
            {ranked.slice(0, 10).map((r) => (
              <button key={r.c.iso3} className="list-row" style={{ gridTemplateColumns: "28px minmax(0,1fr) 92px 40px", padding: "8px 10px" }} onClick={() => go("priority", { country: r.c.iso3 })}>
                <span className={`rank-num ${r.rank <= 3 ? "top" : ""}`}>{r.rank}</span>
                <span style={{ minWidth: 0 }}>
                  <div className="strong" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.c.name}</div>
                  <div className="small muted num">#{r.c.priority?.rank_p5}–{r.c.priority?.rank_p95}</div>
                </span>
                <span className="meter"><i style={{ width: `${r.composite}%`, background: r.tier === "Critical" ? "#98CE00" : "#6CCFF6" }} /></span>
                <span className="num strong" style={{ textAlign: "right" }}>{r.composite.toFixed(0)}</span>
              </button>
            ))}
          </div>
        </Card>

        <div className="span-12 step-flow">
          {[
            { n: "01", t: "Evidence", d: "4 datasets + World Bank", p: "evidence" as const, i: "globe" },
            { n: "02", t: "Forecast", d: "Enrolment to 2030", p: "forecast" as const, i: "trend" },
            { n: "03", t: "Decide", d: "BUY · MOVE · REPAIR · SHARE", p: "engine" as const, i: "loop" },
            { n: "04", t: "Measure", d: "Ledger + outcome indicators", p: "impact" as const, i: "shield" },
          ].map((x) => (
            <button key={x.n} className="step" onClick={() => go(x.p)}>
              <span className="row between"><span className="n">{x.n}</span><span className="icon-badge" style={{ width: 30, height: 30 }}><Icon name={x.i} size={15} /></span></span>
              <span className="t">{x.t}</span>
              <span className="d">{x.d}</span>
            </button>
          ))}
        </div>

        <Card className="span-7" title="Where the next cohort is lost"
          right={<button className="btn sm" onClick={() => go("transition")}>Scenario<Icon name="arrow" size={14} /></button>}>
          <Waterfall height={250} steps={[
            { key: "c", label: "Primary completers", value: t.completers, color: "#001011", kind: "total" },
            { key: "a", label: "Affordability", value: t.losses.affordability, color: "var(--c-afford)", kind: "loss" },
            { key: "g", label: "Gender", value: t.losses.gender, color: "var(--c-gender)", kind: "loss" },
            { key: "d", label: "Distance", value: t.losses.distance, color: "var(--c-distance)", kind: "loss" },
            { key: "k", label: "Capacity", value: t.losses.capacity, color: "var(--c-capacity)", kind: "loss" },
            { key: "p", label: "Projected transitions", value: t.placed, color: "var(--c-placed)", kind: "result" },
          ]} />
        </Card>

        <Card className="span-5" title="SDG 12 kits on rotation"
          right={<button className="btn sm" onClick={() => go("kits")}>Timetable<Icon name="arrow" size={14} /></button>}>
          <div className="row gap-20" style={{ alignItems: "flex-end" }}>
            <div className="stat"><span className="stat-label">Kits</span><span className="stat-value">{kits.summary.kits_needed}</span></div>
            <div className="stat"><span className="stat-label">Instead of</span><span className="stat-value muted" style={{ textDecoration: "line-through", textDecorationThickness: 2 }}>{kits.summary.kits_naive}</span></div>
            <div className="stat"><span className="stat-label">Learners</span><span className="stat-value">{compact(kits.summary.learners_reached)}</span></div>
          </div>
          <div className="mt-20 stack gap-8">
            {kits.circuits.map((c) => (
              <div key={c.kit} className="row gap-12" onPointerMove={(e) => tooltip.show(e, <><div className="tt-title">{c.kit}</div><TTRow k="Schools" v={c.schools.length} /><TTRow k="Route / term" v={`${c.route_km_per_term.toFixed(0)} km`} /></>)} onPointerLeave={() => tooltip.hide()}>
                <span className="mono small" style={{ width: 70 }}>{c.kit}</span>
                <div style={{ flex: 1, display: "flex", gap: 3 }}>
                  {c.schools.map((sid) => <span key={sid} style={{ flex: 1, height: 12, borderRadius: 4, border: "1.5px solid #001011", background: sid.startsWith("S") ? "#001011" : "#98CE00" }} />)}
                  {Array.from({ length: Math.max(0, kits.params.slots_per_term - c.schools.length) }, (_, i) => <span key={i} style={{ flex: 1, height: 12, borderRadius: 4, border: "1.5px dashed #a4a6ad" }} />)}
                </div>
                <span className="small muted num" style={{ width: 54, textAlign: "right" }}>{int(c.learners)}</span>
              </div>
            ))}
            <Legend items={[{ label: "Primary", color: "#98CE00" }, { label: "Secondary", color: "#001011" }]} />
          </div>
        </Card>
      </div>
    </>
  );
}
