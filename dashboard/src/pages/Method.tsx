import { DISTRICT, FORECAST, GLOBAL, META } from "../data";
import { Card, PageHead } from "../components/ui";
import { Icon } from "../components/Icon";
import { usd } from "../lib/format";

const SAFEGUARDS = [
  ["Do not confuse correlation with causation", "A country-level enrolment gap does not prove that resource shortages caused non-transition. Every view states its evidence, assumptions and uncertainty."],
  ["Do not infer individual risk from aggregates", "Country data supports geographic prioritisation only. School- or learner-level action requires local data."],
  ["Protect learners", "Only aggregated or pseudonymised data. The prototype contains no identifiable student records."],
  ["Quality before reuse", "The Learning Yield threshold rejects unsafe, unusable or curriculum-incompatible materials before they can count as circular."],
  ["Account for barriers beyond materials", "The transition model separates capacity, distance, affordability and gender barriers so each gets its own policy response."],
  ["Validate recommendations", "BUY is blocked for unverified needs. Savings and impact are labelled projected until a pilot verifies inventory, cost and use."],
];

export function Method() {
  const ext = Object.values(META.external.indicators);
  const bt = FORECAST.targets.sec_f.backtest;
  const C = DISTRICT.assumptions.costs;
  const E = DISTRICT.assumptions.engine;
  return (
    <>
      <PageHead eyebrow="Model card" title="Methodology" />

      <div className="grid">
        <Card className="span-12" title="Data lineage">
          <Lineage />
        </Card>

        <Card className="span-7" title="Challenge datasets">
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>File</th><th>Content</th><th className="r">Rows</th><th className="r">Countries</th><th className="r">Years</th></tr></thead>
              <tbody>
                {META.challenge_sources.map((s) => (
                  <tr key={s.file}><td className="mono small">{s.file}</td><td className="small">{s.label}</td><td className="r">{s.rows.toLocaleString()}</td><td className="r">{s.countries}</td><td className="r small">{s.year_min}–{s.year_max}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card className="span-5" title="Supplementary open data" sub={`${META.external.provider} · ${META.external.licence} · fetched ${META.external.fetched}`}>
          <div className="scroll-y" style={{ maxHeight: 260 }}>
            <table className="t">
              <tbody>
                {ext.map((e) => (
                  <tr key={e.code}><td className="small">{e.label}</td><td className="mono small muted">{e.code}</td><td className="r small">{e.observations.toLocaleString()}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="span-6" kicker="Model 1" title="Transition forecast">
          <div className="formula">
            <span className="k">Δy</span> = y[t+h] − y[t] ~ <span className="g">GBM</span><sub>q</sub>(state, trend, covariates, h){"\n"}
            q ∈ {"{"}0.1, 0.5, 0.9{"}"} · h ∈ 1…{FORECAST.targets.sec_f.backtest.margins ? Object.keys(bt.margins).length : 13} years{"\n"}
            <span className="c"># split-conformal widening per horizon</span>{"\n"}
            band = [P10 − q̂ₕ , P90 + q̂ₕ]
          </div>
          <ul className="small mt-16" style={{ paddingLeft: 18, color: "var(--ink-3)", lineHeight: 1.7 }}>
            <li>Out-of-time backtest: trained on target years ≤ {bt.cutoff}; MAE {bt.mae.model.toFixed(2)} pp vs {bt.mae.persistence.toFixed(2)} (persistence) and {bt.mae.trend.toFixed(2)} (damped trend).</li>
            <li>Calibrated 80% interval coverage {Math.round(bt.coverage_80 * 100)}% (raw quantiles {Math.round(bt.coverage_80_raw * 100)}%).</li>
            <li>Covariates are taken as-of the origin year, so the model cannot look ahead.</li>
          </ul>
        </Card>

        <Card className="span-6" kicker="Model 2" title="Education Priority Index">
          <div className="formula">
            need<sub>i</sub> = percentile rank, oriented so higher = more need{"\n"}
            domain<sub>d</sub> = mean(need<sub>i</sub> ∈ d){"\n"}
            <span className="k">EPI</span> = Σ w<sub>d</sub>·domain<sub>d</sub> / Σ w<sub>d</sub>   <span className="c"># over available domains, ≥ 3</span>{"\n"}
            robustness: {GLOBAL.priority.sensitivity.draws.toLocaleString()} Dirichlet(α = {GLOBAL.priority.sensitivity.concentration}·w) draws → rank P5–P95
          </div>
          <div className="row wrap gap-8 mt-16">
            {Object.entries(GLOBAL.priority.domains).map(([k, d]) => <span key={k} className="badge outline">{d.label} · {Math.round(d.weight * 100)}%</span>)}
          </div>
        </Card>

        <Card className="span-6" kicker="Model 3" title="Cohort flow & barrier attribution">
          <div className="formula">
            completers → <span className="k">affordability</span> (poverty × {DISTRICT.transition_params.affordability_elasticity} × income × (1 − bursary)){"\n"}
            {"           "}→ <span className="k">gender</span> (female penalty × (1 − programme)){"\n"}
            {"           "}→ <span className="k">distance</span> (0.6·(1 − e^−(d−thr)/8) beyond {DISTRICT.transition_params.walk_threshold_km} km){"\n"}
            {"           "}→ <span className="k">capacity</span> (Huff e^−d/{DISTRICT.transition_params.distance_decay_km}, 8 re-routes){"\n"}
            {"           "}= <span className="g">projected transitions</span>
          </div>
        </Card>

        <Card className="span-6" kicker="Model 4" title="Decision engine & Learning Yield">
          <div className="formula">
            quality = edition fit × grade fit × condition{"\n"}
            <span className="k">LY</span> = quality × e^(−km/{E.reach_decay_km}) × timeliness × utilisation{"\n"}
            reject if quality × reach &lt; {E.min_learning_yield} or unit cost ≥ new price{"\n"}
            rank options by <span className="g">LY / unit cost</span>; serve needs by priority{"\n"}
            BUY only for verified needs, otherwise VERIFY
          </div>
        </Card>

        <Card className="span-7" title="Safeguards" sub="Concept note §9">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
            {SAFEGUARDS.map(([t]) => (
              <div key={t} className="row gap-12" style={{ padding: 12, borderRadius: 12, border: "2px solid var(--ink)" }}>
                <span className="icon-badge lime" style={{ width: 28, height: 28, flex: "none" }}><Icon name="check" size={14} /></span>
                <div className="small strong">{t}</div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="span-5" title="Planning assumptions" sub={`v${META.assumptions_version} · illustrative`}>
          <dl className="kv">
            <dt>New textbook</dt><dd>{usd(C.new_textbook, { cents: true })}</dd>
            <dt>Repair per book</dt><dd>{usd(C.repair_textbook, { cents: true })} ÷ {E.repair_success_rate} success</dd>
            <dt>Transport</dt><dd>{usd(C.transport_per_trip)}/trip + {usd(C.transport_per_km, { cents: true })}/km</dd>
            <dt>Books per trip</dt><dd>{C.books_per_trip}</dd>
            <dt>New kit</dt><dd>{usd(C.new_kit)}</dd>
            <dt>Kit rotation move</dt><dd>{usd(C.share_rotation_per_move)}</dd>
            <dt>Lead times (buy / move / repair)</dt><dd>{E.buy_lead_time_weeks} / {E.move_lead_time_weeks} / {E.repair_lead_time_weeks} wks</dd>
            <dt>Edition fit (legacy)</dt><dd>{E.edition_fit.legacy}</dd>
            <dt>Max transfer distance</dt><dd>{E.max_move_km} km</dd>
          </dl>
        </Card>

        <Card className="span-12" title="Reproduce everything">
          <div className="formula">
            <span className="c"># 1 · fetch documented supplements (World Bank, CC BY 4.0)</span>{"\n"}
            python3 scripts/fetch_external.py{"\n"}
            <span className="c"># 2 · build panel → train forecasts → index → district models → data bundle</span>{"\n"}
            python3 scripts/run_pipeline.py{"\n"}
            <span className="c"># 3 · verify: Python unit tests + TypeScript parity</span>{"\n"}
            python3 -m unittest discover tests && (cd dashboard && npm test){"\n"}
            <span className="c"># 4 · build the single-file dashboard</span>{"\n"}
            cd dashboard && npm run build   <span className="c"># → dist/index.html</span>
          </div>
          <div className="small muted mt-12">Generated {new Date(META.generated).toUTCString()} · BridgeLoop v{META.version}</div>
        </Card>
      </div>
    </>
  );
}

function Lineage() {
  const col = (title: string, items: { t: string; s?: string; tone?: string }[], tone: string) => (
    <div className="stack gap-8" style={{ flex: 1, minWidth: 180 }}>
      <div className="card-kicker">{title}</div>
      {items.map((it) => (
        <div key={it.t} style={{ padding: "10px 12px", borderRadius: 12, background: tone === "ink" ? "var(--ink)" : tone === "lake" ? "var(--lake)" : tone === "lime" ? "var(--lime)" : "var(--surface)", color: tone === "ink" ? "var(--porcelain)" : undefined, border: "2px solid var(--ink)" }}>
          <div className="small strong">{it.t}</div>
          {it.s && <div className="small" style={{ opacity: 0.65 }}>{it.s}</div>}
        </div>
      ))}
    </div>
  );
  const arrow = <div style={{ alignSelf: "center", color: "var(--faint)" }}><Icon name="arrow" size={20} /></div>;
  return (
    <div className="row gap-12" style={{ alignItems: "stretch", flexWrap: "wrap" }}>
      {col("Sources", [
        { t: "basic_edu_share.csv", s: "formal education" }, { t: "gender_edu_gap.csv", s: "NER/GER by sex" },
        { t: "out_of_school_children.csv", s: "OOS by sex" }, { t: "learning_adjusted_years.csv", s: "LAYS" },
        { t: "World Bank WDI / EdStats", s: "15 indicators + metadata" },
        { t: "Nigeria EMIS census 2024/25", s: "37 states · LGA ratios" }, { t: "UNICEF MICS-EAGLE", s: "state OOS by sex" },
      ], "plain")}
      {arrow}
      {col("Harmonise", [{ t: "Country-year panel", s: `${META.panel.countries} countries · ${META.panel.country_years.toLocaleString()} rows` }, { t: "Derived indicators", s: "gaps, GPI, log OOS, rates" }, { t: "As-of covariates", s: "no look-ahead" }], "lake")}
      {arrow}
      {col("Model", [{ t: "Quantile GBM forecast", s: "12 models + conformal" }, { t: "Priority index", s: "6 domains + sensitivity" }, { t: "Cohort-flow simulator", s: "barrier attribution" }, { t: "Decision engine", s: "Learning Yield" }, { t: "Kit rotation planner", s: "SDG 12 circuits" }], "lime")}
      {arrow}
      {col("Decide & audit", [{ t: "Interactive dashboard", s: "live what-if (TS port)" }, { t: "Decision ledger", s: "rule + assumptions + hash" }, { t: "Measurement framework", s: "concept note §8" }], "ink")}
    </div>
  );
}
