import { useEffect } from "react";
import { COUNTRY, FORECAST, GLOBAL } from "../data";
import { Card, Legend, Meter, TierBadge } from "../components/ui";
import { Icon } from "../components/Icon";
import { LineChart, type Series } from "../charts/LineChart";
import { scoreColor, scoreText, DOMAIN_KEYS, type Ranked } from "../lib/priority";

export function forecastSeries(iso: string, level: "sec" | "pri"): Series[] {
  const f = FORECAST.countries[iso];
  if (!f) return [];
  const out: Series[] = [];
  for (const [sex, color, label] of [["f", "#6A9800", "Girls"], ["m", "#1590C4", "Boys"]] as const) {
    const t = f[`${level}_${sex}` as "sec_f"];
    if (!t) continue;
    out.push({ key: `${sex}h`, label: `${label} (observed)`, color, points: t.history });
    out.push({
      key: `${sex}p`, label: `${label} (forecast P50)`, color, dashed: true,
      points: [{ year: t.origin, value: t.y0 }, ...t.path.map((p) => ({ year: p.year, value: p.p50 }))],
      band: [{ year: t.origin, lo: t.y0, hi: t.y0 }, ...t.path.map((p) => ({ year: p.year, lo: p.p10, hi: p.p90 }))],
    });
  }
  return out;
}

export function CountryDrawer({ iso, live, onClose }: { iso: string; live?: Ranked; onClose: () => void }) {
  const c = COUNTRY.get(iso)!;
  const p = c.priority!;
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const sec = forecastSeries(iso, "sec");
  const doms = GLOBAL.priority.domains;
  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={`${c.name} profile`}>
        <div className="row between" style={{ alignItems: "flex-start" }}>
          <div>
            <div className="eyebrow">{c.region} · {c.income}</div>
            <h2 className="page-title" style={{ fontSize: 40 }}>{c.name}</h2>
          </div>
          <button className="btn ghost" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </div>
        <div className="row wrap gap-8 mt-12">
          <TierBadge tier={live?.tier ?? p.tier} />
          {p.rank != null && <span className="badge outline">Rank #{live?.rank ?? p.rank} · interval #{p.rank_p5}–#{p.rank_p95}</span>}
          <span className="badge outline">Evidence {Math.round(p.evidence * 100)}% · {p.domains_covered}/6 domains</span>
        </div>
        {p.lens && (
          <div className="note lake mt-16"><Icon name="target" size={16} /><div>Driver: <b>{doms[p.driver!]?.label}</b> → {p.lens}</div></div>
        )}
        {p.evidence < 0.6 && (
          <div className="note mt-12"><Icon name="alert" size={16} /><div><b>Thin or stale evidence</b>: treat as a prompt for data.</div></div>
        )}

        <Card className="mt-16" title="Domain need scores" sub="0–100, higher = more need">
          <div className="stack gap-12">
            {DOMAIN_KEYS.map((k) => {
              const v = p.domains[k];
              return (
                <div key={k} className="row gap-12">
                  <span style={{ width: 150 }} className="small">{doms[k].label}</span>
                  <div style={{ flex: 1 }}><Meter value={(v ?? 0) / 100} color={v == null ? "transparent" : scoreColor(v)} /></div>
                  <span className="num small strong" style={{ width: 34, textAlign: "right" }}>{v == null ? "—" : v.toFixed(0)}</span>
                </div>
              );
            })}
          </div>
        </Card>

        {sec.length > 0 && (
          <Card className="mt-16" title="Secondary NER" sub="Observed + forecast, 80% interval"
            right={<Legend items={[{ label: "Girls", color: "#6A9800", line: true }, { label: "Boys", color: "#1590C4", line: true }, { label: "Forecast", color: "#757780", line: true, dashed: true }]} />}>
            <LineChart series={sec} height={220} yFmt={(v) => `${v.toFixed(0)}%`} endLabels={false} markYear={FORECAST.countries[iso]?.sec_f?.origin} />
          </Card>
        )}

        <Card className="mt-16" title="Indicators">
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>Indicator</th><th className="r">Value</th><th className="r">Year</th><th className="r">Need</th></tr></thead>
              <tbody>
                {Object.values(doms).flatMap((d) => d.indicators).map((ind) => {
                  const v = p.indicators[ind.key];
                  return (
                    <tr key={ind.key}>
                      <td>{ind.label}</td>
                      <td className="r">{v ? v.value.toFixed(1) : <span className="muted">—</span>}</td>
                      <td className="r muted">{v?.year ?? ""}</td>
                      <td className="r">{v ? <span className="badge" style={{ background: scoreColor(v.score), color: scoreText(v.score) }}>{v.score.toFixed(0)}</span> : ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </aside>
    </>
  );
}
