import { useMemo, useState } from "react";
import { DISTRICT, SCHOOL } from "../data";
import { useStore } from "../lib/store";
import { Card, DChip, DECISION_COLOR, Legend, PageHead, Select, Stat, tooltip, TTRow } from "../components/ui";
import { Icon } from "../components/Icon";
import { compact, int, pct, usd } from "../lib/format";
import { measurementFramework, ledger } from "../lib/impact";

const PAGE = 14;

export function Impact() {
  const { engine, transition, kits } = useStore();
  const s = engine.summary;
  const framework = measurementFramework(transition, engine, kits);
  const rows = useMemo(() => ledger(engine), [engine]);
  const [q, setQ] = useState("");
  const [dec, setDec] = useState("all");
  const [page, setPage] = useState(0);
  const filtered = rows.filter((r) => (dec === "all" || r.decision === dec) && (!q || `${r.id} ${r.school_name} ${r.item} ${r.source_name} ${r.rule}`.toLowerCase().includes(q.toLowerCase())));
  const batches = DISTRICT.district.batches;
  const [batchId, setBatchId] = useState(batches.find((b) => b.history.length > 3)?.id ?? batches[0].id);
  const batch = batches.find((b) => b.id === batchId)!;

  const download = () => {
    const head = ["id", "need", "school", "item", "decision", "qty", "source", "unit_cost", "cost", "learning_yield", "rule", "assumptions", "inputs"];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [head.join(","), ...rows.map((r) => [r.id, r.need, r.school_name, r.item, r.decision, r.qty, r.source_name, r.unit_cost.toFixed(3), r.cost.toFixed(2), r.ly.toFixed(3), r.rule, r.assumptions, r.inputs].map(esc).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "bridgeloop-decision-ledger.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const costRows = [
    { key: "base", label: "Buy everything new", parts: [{ d: "BUY", v: s.baseline_cost }] },
    { key: "rec", label: "BridgeLoop recommendation", parts: (["MOVE", "REPAIR", "SHARE", "BUY", "VERIFY"] as const).map((d) => ({ d, v: s.by_decision[d].cost })) },
  ];
  const maxCost = Math.max(s.baseline_cost, s.cost);

  return (
    <>
      <PageHead eyebrow="Accountability" title="Impact & audit"
        actions={<button className="btn primary" onClick={download}><Icon name="download" size={16} />Export ledger (CSV)</button>} />

      <div className="kpi-row">
        <Stat label="Procurement avoided" value={usd(s.purchases_avoided_value, { compact: true })} icon="coins" fill="lime" note={`net saving ${usd(s.savings, { compact: true })}`} />
        <Stat label="Books kept in circulation" value={int(s.books_reused)} icon="recycle" tone="lake" note={`${(s.paper_avoided_kg / 1000).toFixed(1)} t paper not re-printed`} />
        <Stat label="CO₂e avoided (est.)" value={(s.co2e_avoided_kg / 1000).toFixed(1)} unit="t" icon="co2" note={`vs ${(s.co2e_baseline_kg / 1000).toFixed(1)} t if bought new`} />
        <Stat label="Learners served" value={compact(s.learners_served)} icon="users" fill="ink" note={`${usd(s.cost_per_learner, { cents: true })} per learner`} />
      </div>

      <div className="grid mt-20">
        <Card className="span-12" title="Measurement framework" sub="Concept note §8">
          <div className="fw-grid">
            {framework.map((f) => (
              <div key={f.area} className="card sm lift">
                <div className="row between"><span className="card-kicker" style={{ margin: 0 }}>{f.area}</span><span className={`badge ${f.status === "Projected" ? "elevated" : "warn"}`}>{f.status}</span></div>
                <div className="mt-12" style={{ fontSize: 30, fontWeight: 600, letterSpacing: "-0.03em" }}>
                  {f.format === "pct" ? pct(f.value) : f.format === "usd" ? usd(f.value, { compact: true }) : f.format === "ratio" ? f.value.toFixed(2) : int(f.value)}
                </div>
                <div className="small strong">{f.indicator}</div>
                <div className="small muted mt-4">{f.detail}</div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="span-7" title="Where the money goes"
          right={<Legend items={(["MOVE", "REPAIR", "SHARE", "BUY", "VERIFY"] as const).map((d) => ({ label: d, color: DECISION_COLOR[d] }))} />}>
          <div className="stack gap-20">
            {costRows.map((r) => {
              const tot = r.parts.reduce((a, p) => a + p.v, 0);
              return (
                <div key={r.key}>
                  <div className="row between small"><span className="strong">{r.label}</span><span className="num strong">{usd(tot)}</span></div>
                  <div className="row mt-8" style={{ gap: 2, height: 26 }}>
                    {r.parts.filter((p) => p.v > 0).map((p) => (
                      <div key={p.d} style={{ width: `${(p.v / maxCost) * 100}%`, height: "100%", background: DECISION_COLOR[p.d], borderRadius: 4, transition: "width .4s" }}
                        onPointerMove={(e) => tooltip.show(e, <><div className="tt-title">{r.label}</div><TTRow k={p.d} v={usd(p.v)} color={DECISION_COLOR[p.d]} line={false} /></>)}
                        onPointerLeave={() => tooltip.hide()} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="divider" style={{ margin: "22px 0 18px" }} />
          <div className="row between"><span className="card-title">Carbon footprint (est.)</span><span className="small muted">kg CO₂e</span></div>
          <div className="stack gap-12 mt-12">
            {[{ k: "Buy everything new", v: s.co2e_baseline_kg, c: "#757780" }, { k: "BridgeLoop recommendation", v: s.co2e_kg, c: "#98CE00" }].map((r) => (
              <div key={r.k}>
                <div className="row between small"><span>{r.k}</span><span className="num strong">{int(r.v)}</span></div>
                <div className="meter mt-8" style={{ height: 10 }}><i style={{ width: `${(r.v / Math.max(s.co2e_baseline_kg, 1)) * 100}%`, background: r.c }} /></div>
              </div>
            ))}
          </div>
          <div className="mt-16 source">Illustrative unit prices and footprint factors · editable in the engine</div>
        </Card>

        <Card className="span-5" kicker="Resource passport" title={batch.id}
          right={<Select label="Batch" value={batchId} onChange={setBatchId} style={{ maxWidth: 200 }}>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.id}</option>)}
          </Select>}>
          <div className="row gap-16" style={{ alignItems: "flex-start" }}>
            <QR seed={batch.id} />
            <dl className="kv" style={{ flex: 1, margin: 0 }}>
              <dt>Title</dt><dd>{batch.subject} · {batch.grade}</dd>
              <dt>Location</dt><dd>{SCHOOL.get(batch.school)?.name}</dd>
              <dt>Edition</dt><dd style={{ textTransform: "capitalize" }}>{batch.edition}</dd>
              <dt>Condition</dt><dd className="mono" style={{ fontSize: 12 }}>A {batch.condition.A} · B {batch.condition.B} · C {batch.condition.C} · D {batch.condition.D}</dd>
              <dt>Reuse cycles</dt><dd>{batch.reuse_cycles}</dd>
            </dl>
          </div>
          <div className="timeline mt-20">
            {batch.history.map((h, i) => (
              <div key={i} className="tl-item">
                <div className="row between small"><span className="strong">{h.event}</span><span className="mono muted" style={{ fontSize: 11 }}>{h.date}</span></div>
                <div className="small muted">{h.detail}</div>
              </div>
            ))}
            {rows.filter((r) => r.source && batch.school === r.source && r.item.startsWith(`${batch.subject} ${batch.grade}`)).slice(0, 2).map((r) => (
              <div key={r.id} className="tl-item">
                <div className="row between small"><span className="strong">Recommended: {r.decision}</span><span className="mono muted" style={{ fontSize: 11 }}>{r.id}</span></div>
                <div className="small muted">{r.qty} → {r.school_name}</div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="span-12" title="Decision ledger" sub={`${filtered.length} of ${rows.length} recorded decisions · assumptions ${DISTRICT.ledger[0]?.assumptions ?? ""} · inputs #${DISTRICT.district.inputs_hash}`}
          right={<>
            <input className="input" placeholder="Search ledger…" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} aria-label="Search ledger" style={{ width: 200 }} />
            <Select label="Decision" value={dec} onChange={(v) => { setDec(v); setPage(0); }}>
              <option value="all">All decisions</option>
              {["MOVE", "REPAIR", "SHARE", "BUY", "VERIFY"].map((d) => <option key={d} value={d}>{d}</option>)}
            </Select>
          </>}>
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>Record</th><th>Need</th><th>School</th><th>Item</th><th>Decision</th><th className="r">Qty</th><th>From</th><th className="r">Cost</th><th className="r">Yield</th><th>Rule fired</th></tr></thead>
              <tbody>
                {filtered.slice(page * PAGE, page * PAGE + PAGE).map((r) => (
                  <tr key={r.id}>
                    <td className="mono small">{r.id}</td>
                    <td className="mono small muted">{r.need}</td>
                    <td className="small">{r.school_name}</td>
                    <td className="small">{r.item}</td>
                    <td><DChip d={r.decision} /></td>
                    <td className="r">{int(r.qty)}</td>
                    <td className="small muted">{r.source_name}</td>
                    <td className="r">{usd(r.cost)}</td>
                    <td className="r">{r.ly ? r.ly.toFixed(2) : "—"}</td>
                    <td className="small" style={{ maxWidth: 380, color: "var(--ink-3)" }}>{r.rule}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row between mt-16 small">
            <span className="muted">Page {page + 1} of {Math.max(1, Math.ceil(filtered.length / PAGE))}</span>
            <span className="row gap-8">
              <button className="btn sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
              <button className="btn sm" disabled={(page + 1) * PAGE >= filtered.length} onClick={() => setPage(page + 1)}>Next</button>
            </span>
          </div>
        </Card>

        <div className="span-12">

        </div>
      </div>
    </>
  );
}

function QR({ seed }: { seed: string }) {
  // deterministic glyph derived from the passport id (illustrative, not a scannable code)
  let h = 2166136261;
  const cells: boolean[] = [];
  for (let i = 0; i < 121; i++) {
    h ^= seed.charCodeAt(i % seed.length) + i;
    h = Math.imul(h, 16777619);
    cells.push(((h >>> 0) & 7) > 3);
  }
  const finder = (r: number, c: number) => (r < 3 && c < 3) || (r < 3 && c > 7) || (r > 7 && c < 3);
  return (
    <div className="qr" style={{ gridTemplateColumns: "repeat(11, 5px)" }} aria-label="Resource passport tag">
      {cells.map((on, i) => {
        const r = Math.floor(i / 11);
        const c = i % 11;
        const f = finder(r, c);
        return <i key={i} style={{ background: f ? ((r % 10 === 1 || r === 9) && (c % 10 === 1 || c === 9) ? "#fff" : "#001011") : on ? "#001011" : "transparent" }} />;
      })}
    </div>
  );
}
