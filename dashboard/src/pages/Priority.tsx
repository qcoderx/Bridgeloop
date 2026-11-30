import { useMemo, useState } from "react";
import { GLOBAL } from "../data";
import { useStore } from "../lib/store";
import { Card, PageHead, Select, Slider, TierBadge, tooltip, TTRow } from "../components/ui";
import { Icon } from "../components/Icon";
import { DOMAIN_KEYS, rerank, scoreColor, scoreText } from "../lib/priority";
import { CountryDrawer } from "./CountryDrawer";

export function Priority() {
  const { weights, setWeights, country, setCountry } = useStore();
  const [q, setQ] = useState("");
  const [region, setRegion] = useState("all");
  const [tier, setTier] = useState("all");
  const [limit, setLimit] = useState(40);
  const { ranked, gaps } = useMemo(() => rerank(weights), [weights]);
  const doms = GLOBAL.priority.domains;
  const total = Object.values(weights).reduce((a, b) => a + b, 0) || 1;
  const changed = DOMAIN_KEYS.some((k) => Math.abs(weights[k] - GLOBAL.priority.weights[k]) > 1e-9);
  const regions = Array.from(new Set(ranked.map((r) => r.c.region).filter(Boolean))).sort();
  const rows = ranked.filter((r) =>
    (region === "all" || r.c.region === region) && (tier === "all" || r.tier === tier)
    && (!q || r.c.name.toLowerCase().includes(q.toLowerCase())));
  const tierCounts = ["Critical", "High", "Elevated", "Watch"].map((t) => [t, ranked.filter((r) => r.tier === t).length] as const);
  const live = ranked.find((r) => r.c.iso3 === country);
  const maxRank = ranked.length;

  return (
    <>
      <PageHead eyebrow="Priority identification" title="Priority index" />

      <div className="grid">
        <div className="span-3 stack gap-20">
          <Card title="Domain weights"
            right={changed && <button className="btn sm" onClick={() => setWeights({ ...GLOBAL.priority.weights })}><Icon name="reset" size={14} />Reset</button>}>
            <div className="stack gap-16">
              {DOMAIN_KEYS.map((k) => (
                <div key={k}>
                  <Slider label={<span title={doms[k].question}>{doms[k].label}</span>} value={weights[k]} min={0} max={0.5} step={0.01}
                    fmt={(v) => `${Math.round((v / total) * 100)}%`} fill={k === "progression" ? "var(--lake-600)" : "var(--ink)"}
                    onChange={(v) => setWeights({ ...weights, [k]: v })} />
                </div>
              ))}
            </div>
          </Card>
          <Card title="Tiers" sub="Percentile ≥ 90 · 75 · 50">
            <div className="stack gap-8">
              {tierCounts.map(([t, n]) => (
                <button key={t} className="list-row" style={{ gridTemplateColumns: "92px 1fr 36px", padding: "6px 8px" }} onClick={() => setTier(tier === t ? "all" : t)}>
                  <TierBadge tier={t} />
                  <div className="meter"><i style={{ width: `${(n / ranked.length) * 100}%`, background: t === "Critical" ? "#001011" : t === "High" ? "#0B6E99" : t === "Elevated" ? "#6CCFF6" : "#c9cac4" }} /></div>
                  <span className="num strong small" style={{ textAlign: "right" }}>{n}</span>
                </button>
              ))}
              <div className="row gap-8 small muted mt-8"><span className="badge gap">Data gap</span>{gaps.length} not ranked</div>
            </div>
          </Card>
        </div>

        <Card className="span-9" title={`${rows.length} ranked countries`}
          right={<>
            <input className="input" placeholder="Search country…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search country" style={{ width: 170 }} />
            <Select label="Region" value={region} onChange={setRegion} style={{ maxWidth: 200 }}>
              <option value="all">All regions</option>
              {regions.map((r) => <option key={r} value={r}>{r}</option>)}
            </Select>
          </>}>
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>#</th><th>Country</th><th>Tier</th><th className="r">Score</th>
                  {DOMAIN_KEYS.map((k) => <th key={k} className="r" title={doms[k].label} style={{ width: 40 }}>{doms[k].label.split(" ")[0].slice(0, 5)}</th>)}
                  <th style={{ width: 90 }}>Rank interval</th><th className="r">Evidence</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, limit).map((r) => {
                  const p = r.c.priority!;
                  const moved = r.baseRank - r.rank;
                  return (
                    <tr key={r.c.iso3} className={`click ${country === r.c.iso3 ? "sel" : ""}`} onClick={() => setCountry(r.c.iso3)}>
                      <td><div className="row gap-4"><span className={`rank-num ${r.rank <= 10 ? "top" : ""}`}>{r.rank}</span>
                        {changed && moved !== 0 && <span className="small" style={{ color: moved > 0 ? "var(--lime-700)" : "var(--muted)" }}>{moved > 0 ? "▲" : "▼"}{Math.abs(moved)}</span>}</div></td>
                      <td style={{ maxWidth: 210 }}><div className="strong" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={r.c.name}>{r.c.name}</div><div className="small muted" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.c.region}</div></td>
                      <td><TierBadge tier={r.tier} /></td>
                      <td className="r strong">{r.composite.toFixed(1)}</td>
                      {DOMAIN_KEYS.map((k) => {
                        const v = p.domains[k];
                        return (
                          <td key={k} className="r" style={{ padding: "6px 3px" }}>
                            <span style={{ display: "inline-grid", placeItems: "center", width: 30, height: 24, borderRadius: 6, fontSize: 11, fontWeight: 600, background: scoreColor(v), color: scoreText(v) }}
                              onPointerMove={(e) => tooltip.show(e, <><div className="tt-title">{r.c.name} · {doms[k].label}</div><TTRow k="Need score" v={v == null ? "No evidence" : v.toFixed(0)} /></>)}
                              onPointerLeave={() => tooltip.hide()}>{v == null ? "" : v.toFixed(0)}</span>
                          </td>
                        );
                      })}
                      <td>
                        <svg width={84} height={18} aria-label={`Rank interval ${p.rank_p5} to ${p.rank_p95}`}>
                          <line x1={4} x2={80} y1={9} y2={9} stroke="#efefea" strokeWidth={4} strokeLinecap="round" />
                          <line x1={4 + ((p.rank_p5! - 1) / maxRank) * 76} x2={4 + ((p.rank_p95! - 1) / maxRank) * 76} y1={9} y2={9} stroke="#6CCFF6" strokeWidth={4} strokeLinecap="round" />
                          <circle cx={4 + ((r.rank - 1) / maxRank) * 76} cy={9} r={4} fill="#001011" stroke="#fff" strokeWidth={1.5} />
                        </svg>
                        <div className="small muted num">#{p.rank_p5}–#{p.rank_p95}</div>
                      </td>
                      <td className="r"><div style={{ width: 54, marginLeft: "auto" }}><div className="meter"><i style={{ width: `${p.evidence * 100}%`, background: p.evidence < 0.6 ? "#b4b5bc" : "#98CE00" }} /></div></div>
                        <div className="small muted num">{Math.round(p.evidence * 100)}%</div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {rows.length > limit && (
            <div className="row mt-16" style={{ justifyContent: "center" }}><button className="btn" onClick={() => setLimit(limit + 60)}>Show more ({rows.length - limit} remaining)</button></div>
          )}
        </Card>
      </div>
      {country && ranked.some((r) => r.c.iso3 === country) && <CountryDrawer iso={country} live={live} onClose={() => setCountry(null)} />}
    </>
  );
}
