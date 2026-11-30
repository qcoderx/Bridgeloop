import { useMemo, useState } from "react";
import { DISTRICT, NIGERIA, type NgLevel, type NgRedist } from "../data";
import { useStore } from "../lib/store";
import { Card, DECISION_COLOR, Legend, Meter, Note, PageHead, Seg, Stat, tooltip, TTRow } from "../components/ui";
import { Icon } from "../components/Icon";
import { StateMap } from "../charts/StateMap";
import { RampLegend } from "../charts/WorldMap";
import { scoreColor, scoreText } from "../lib/priority";
import { compact, int, pct } from "../lib/format";

const STATE = new Map(NIGERIA.states.map((s) => [s.state, s]));
const RANKED = NIGERIA.states.filter((s) => s.priority.rank != null).sort((a, b) => a.priority.rank! - b.priority.rank!);
const RED = new Map(NIGERIA.redistribution.states.map((r) => [`${r.state}|${r.level}`, r]));
const MOVE = DECISION_COLOR.MOVE;
const BUY = DECISION_COLOR.BUY;

export function Nigeria() {
  const { go, setCalIso } = useStore();
  const [sel, setSel] = useState(NIGERIA.demo_state);
  const [level, setLevel] = useState<NgLevel>("Primary");
  const [all, setAll] = useState(false);
  const nat = NIGERIA.national;
  const rn = NIGERIA.redistribution.national;
  const s = STATE.get(sel)!;
  const p = s.priority;
  const doms = NIGERIA.priority.domains;
  const calKey = `NGA-${sel}`;
  const hasCal = !!DISTRICT.calibration[calKey];

  const rows = useMemo(() => NIGERIA.redistribution.states
    .filter((r) => r.level === level && r.reliable && r.teacher_deficit > 0)
    .sort((a, b) => b.teacher_deficit - a.teacher_deficit), [level]);

  const lgas = useMemo(() => NIGERIA.redistribution.lgas
    .filter((l) => l.state === sel && l.level === level)
    .sort((a, b) => b.teacher_gap - a.teacher_gap), [sel, level]);

  const useInScenario = () => { setCalIso(calKey); go("transition"); };

  return (
    <>
      <PageHead eyebrow={`School census ${NIGERIA.school_year} · 37 states`} title="Nigeria"
        actions={hasCal && <button className="btn primary" onClick={useInScenario}>Run {sel} scenario<Icon name="arrow" size={16} /></button>} />

      <div className="kpi-row">
        <Stat label="Learners" value={compact(nat.learners)} icon="users" fill="lake" note={`${compact(nat.teachers)} teachers`} />
        <Stat label="Schools reporting" value={pct(nat.schools_submitted / nat.schools_expected, 1)} icon="alert"
          note={`${int(nat.schools_submitted)} / ${int(nat.schools_expected)}`} />
        <Stat label="Primary teacher gap" value={compact(rn.Primary.teacher_deficit)} icon="school" fill="ink"
          note={`${pct(rn.Primary.move_share_of_deficit)} coverable by MOVE`} />
        <Stat label="JSS teacher gap" value={compact(rn.JSS.teacher_deficit)} icon="route" fill="lime"
          note={`${pct(rn.JSS.move_share_of_deficit)} coverable by MOVE`} />
      </div>

      <div className="grid mt-20">
        <Card className="span-7" title="State Priority Index" sub={`${NIGERIA.priority.n_ranked} ranked · click a state`}
          foot={<RampLegend colors={["#DAF3FD", "#6CCFF6", "#1590C4", "#0B5675", "#001011"]} min={0} max={100} fmt={(v) => `${v}`} label="Need" />}>
          <StateMap height={580} selected={sel} onSelect={setSel}
            value={(st) => STATE.get(st)?.priority.composite} color={(v) => scoreColor(v)}
            labels={RANKED.slice(0, 5).map((r) => ({ state: r.state, text: String(r.priority.rank) }))}
            tip={(st) => {
              const x = STATE.get(st);
              if (!x) return <div className="tt-title">{st}</div>;
              return <><div className="tt-title">{st}</div>
                {x.priority.rank != null
                  ? <><TTRow k="Rank" v={`#${x.priority.rank}`} /><TTRow k="Score" v={x.priority.composite!.toFixed(1)} /></>
                  : <div className="tt-dim">Not ranked · {x.priority.status}</div>}
                <TTRow k="Reporting" v={`${x.completeness_pct.toFixed(0)}%`} /></>;
            }} />
        </Card>

        <Card className="span-5" title="Highest need" sub="Score · rank range">
          <div className="stack gap-4">
            {RANKED.slice(0, 10).map((r) => (
              <button key={r.state} className={`list-row ${r.state === sel ? "sel" : ""}`} style={{ gridTemplateColumns: "28px minmax(0,1fr) 92px 40px", padding: "8px 10px" }} onClick={() => setSel(r.state)}>
                <span className={`rank-num ${r.priority.rank! <= 3 ? "top" : ""}`}>{r.priority.rank}</span>
                <span style={{ minWidth: 0 }}>
                  <div className="strong" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.state}</div>
                  <div className="small muted num">{r.zone} · #{r.priority.rank_p5}–{r.priority.rank_p95}</div>
                </span>
                <span className="meter"><i style={{ width: `${r.priority.composite}%`, background: scoreColor(r.priority.composite) }} /></span>
                <span className="num strong" style={{ textAlign: "right" }}>{r.priority.composite!.toFixed(0)}</span>
              </button>
            ))}
          </div>
        </Card>

        <Card className="span-7" title="Teachers: MOVE or BUY" sub={`Shortfall vs ${NIGERIA.redistribution.standards.learners_per_teacher} learners per teacher, public schools`}
          right={<Seg value={level} onChange={setLevel} label="Level" options={[{ value: "Primary", label: "Primary" }, { value: "JSS", label: "JSS" }]} />}
          foot={<Legend items={[{ label: "MOVE between LGAs", color: MOVE }, { label: "BUY (hire)", color: BUY }]} />}>
          <MoveBuyBars rows={all ? rows : rows.slice(0, 12)} selected={sel} onSelect={setSel} />
          {rows.length > 12 && (
            <button className="btn sm mt-12" onClick={() => setAll((a) => !a)}>{all ? "Top 12" : `All ${rows.length} states`}</button>
          )}
        </Card>

        <Card className="span-5 lime" style={{ alignSelf: "start" }} title={sel} sub={`${s.zone} · ${s.completeness_pct.toFixed(0)}% of schools reporting`}
          right={p.rank != null ? <span className="badge" style={{ background: scoreColor(p.composite), color: scoreText(p.composite) }}>#{p.rank} · {p.composite!.toFixed(0)}</span>
            : <span className="badge warn">Not ranked</span>}>
          <div className="stack gap-16">
            <div className="card" style={{ padding: 16 }}>
              <div className="stack gap-8">
                {Object.entries(doms).map(([k, d]) => {
                  const v = p.domains[k];
                  return (
                    <div key={k} className="row gap-12">
                      <span style={{ width: 140 }} className="small">{d.label}</span>
                      <div style={{ flex: 1 }}><Meter value={(v ?? 0) / 100} color={v == null ? "transparent" : scoreColor(v)} /></div>
                      <span className="num small strong" style={{ width: 30, textAlign: "right" }}>{v == null ? "—" : v.toFixed(0)}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="card" style={{ padding: 16 }}>
              <div className="small strong">Out of school</div>
              <div className="row gap-20 mt-8">
                <div><div className="stat-value" style={{ fontSize: 28 }}>{s.oos_lowersec_female.toFixed(0)}%</div><div className="small muted">Girls · JSS age</div></div>
                <div><div className="stat-value" style={{ fontSize: 28 }}>{s.oos_lowersec_male.toFixed(0)}%</div><div className="small muted">Boys · JSS age</div></div>
                <div><div className="stat-value" style={{ fontSize: 28 }}>{s.oos_primary.toFixed(0)}%</div><div className="small muted">All · primary age</div></div>
              </div>
            </div>

            <div className="grid" style={{ gap: 12 }}>
              {(["Primary", "JSS"] as const).map((lv) => {
                const r = RED.get(`${sel}|${lv}`);
                return (
                  <div key={lv} className="card" style={{ gridColumn: "span 6", padding: 14 }}>
                    <div className="small strong">{lv}</div>
                    {r ? <>
                      <div className="stat-value mt-4" style={{ fontSize: 24 }}>{r.learner_teacher.toFixed(0)}<span className="small muted"> / teacher</span></div>
                      <div className="mt-8" style={{ display: "flex", gap: 2, height: 12 }}>
                        {r.teachers_movable > 0 && <span style={{ flex: r.teachers_movable, background: MOVE, border: "1.5px solid #001011", borderRadius: 3 }} />}
                        {r.teachers_to_hire > 0 && <span style={{ flex: r.teachers_to_hire, background: BUY, border: "1.5px solid #001011", borderRadius: 3 }} />}
                      </div>
                      <div className="small muted mt-4 num">{compact(r.teachers_movable)} move · {compact(r.teachers_to_hire)} hire</div>
                    </> : <div className="small muted mt-8">No data</div>}
                  </div>
                );
              })}
            </div>

            {hasCal && (
              <button className="btn" onClick={useInScenario} style={{ justifyContent: "space-between" }}>
                <span>Calibrate district to {sel} · girls' penalty {(DISTRICT.calibration[calKey].female_penalty * 100).toFixed(1)}%</span>
                <Icon name="arrow" size={15} />
              </button>
            )}
          </div>
        </Card>

        <Card className="span-12" title={`${sel} LGAs · ${level}`} sub="Teacher gap vs the standard (+ short, − above)">
          {lgas.length === 0 ? <div className="muted small">No LGA data for this state.</div> : (
            <div className="table-wrap scroll-y" style={{ maxHeight: 420 }}>
              <table className="t">
                <thead><tr><th>LGA</th><th className="r">Learners</th><th className="r">Per teacher</th><th className="r">Per classroom</th><th className="r">Girls</th><th className="r">Teacher gap</th><th>Role</th></tr></thead>
                <tbody>
                  {lgas.map((l) => (
                    <tr key={l.lga_id}>
                      <td className="strong">{l.lga}</td>
                      <td className="r">{int(l.learners)}</td>
                      <td className="r">{l.learner_teacher?.toFixed(0) ?? "—"}</td>
                      <td className="r">{l.learner_classroom?.toFixed(0) ?? "—"}</td>
                      <td className="r">{l.female_learners_pct != null ? `${l.female_learners_pct.toFixed(0)}%` : "—"}</td>
                      <td className="r strong num">{l.teacher_gap > 0 ? "+" : ""}{int(l.teacher_gap)}</td>
                      <td>{l.role === "surplus"
                        ? <span className="dchip"><i style={{ background: MOVE }} />Can send</span>
                        : <span className="dchip"><i style={{ background: BUY }} />Short</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="span-12">
          <Note tone="lake" icon="alert"><b>Only {pct(nat.schools_submitted / nat.schools_expected, 1)} of schools reported.</b> States under {NIGERIA.priority.min_completeness}% are not ranked. MOVE is the ceiling of what redeployment could cover.</Note>
        </div>
      </div>
    </>
  );
}

function MoveBuyBars({ rows, selected, onSelect }: { rows: NgRedist[]; selected: string; onSelect: (s: string) => void }) {
  const max = Math.max(...NIGERIA.redistribution.states.filter((r) => r.level === rows[0]?.level && r.reliable).map((r) => r.teacher_deficit), 1);
  return (
    <div className="stack" style={{ gap: 5 }}>
      {rows.map((r) => {
        const on = r.state === selected;
        return (
          <button key={r.state} onClick={() => onSelect(r.state)}
            className="mb-row" style={{ display: "grid", gridTemplateColumns: "96px minmax(0,1fr) 58px", alignItems: "center", gap: 10, padding: "2px 6px", borderRadius: 8, border: on ? "2px solid #001011" : "2px solid transparent", background: on ? "#98CE00" : "transparent", cursor: "pointer", font: "inherit", color: "inherit", textAlign: "left" }}
            onPointerMove={(e) => tooltip.show(e, <><div className="tt-title">{r.state} · {r.level}</div>
              <TTRow k="Shortfall" v={int(r.teacher_deficit)} />
              <TTRow k="MOVE" v={int(r.teachers_movable)} color={MOVE} />
              <TTRow k="BUY" v={int(r.teachers_to_hire)} color={BUY} />
              <TTRow k="LGAs short" v={`${r.lgas_in_deficit} / ${r.lgas}`} /></>)}
            onPointerLeave={() => tooltip.hide()}>
            <span className="small" style={{ fontWeight: on ? 800 : 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.state}</span>
            <span style={{ display: "flex", gap: 2, height: 14, width: `${(r.teacher_deficit / max) * 100}%`, minWidth: 6 }}>
              {r.teachers_movable > 0 && <span style={{ flex: r.teachers_movable, background: MOVE, border: "1.5px solid #001011", borderRadius: 3 }} />}
              {r.teachers_to_hire > 0 && <span style={{ flex: r.teachers_to_hire, background: BUY, border: "1.5px solid #001011", borderRadius: 3 }} />}
            </span>
            <span className="small num strong" style={{ textAlign: "right" }}>{compact(r.teacher_deficit)}</span>
          </button>
        );
      })}
    </div>
  );
}
