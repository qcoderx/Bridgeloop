import * as d3 from "d3";
import { DISTRICT, SCHOOL } from "../data";
import { tooltip, TTRow, useSize, DECISION_COLOR } from "../components/ui";
import type { TransitionResult } from "../model/types";
import { int, pct } from "../lib/format";

export interface Transfer { from: string; to: string; qty: number; decision: string }
export interface Loop { id: string; schools: string[]; color: string }

const SHORT = (name: string) => name.replace(/ (Primary|Junior Secondary|Community Secondary|Secondary)$/, "").replace("District Resource Store", "Resource Store");

export function DistrictMap({ transition, mode, transfers = [], loops = [], highlight, onSelect, height, showRadius = true }: {
  transition: TransitionResult; mode: "transition" | "engine" | "kits"; transfers?: Transfer[]; loops?: Loop[];
  highlight?: string | null; onSelect?: (id: string) => void; height?: number; showRadius?: boolean;
}) {
  const [ref, width] = useSize<HTMLDivElement>();
  const [ex, ey] = DISTRICT.district.extent_km;
  const W = Math.max(width, 280);
  const H = height ?? Math.round(Math.min(W * (ey / ex), 520));
  const pad = 26;
  const k = Math.min((W - pad * 2) / ex, (H - pad * 2) / ey);
  const ox = (W - ex * k) / 2;
  const oy = (H - ey * k) / 2;
  const X = (v: number) => ox + v * k;
  const Y = (v: number) => H - (oy + v * k);
  const schools = DISTRICT.district.schools;
  const prim = schools.filter((s) => s.type === "primary");
  const sec = schools.filter((s) => s.type === "secondary");
  const depot = DISTRICT.district.depot;
  const comm = new Map(transition.communities.map((c) => [c.id, c]));
  const secOut = new Map(transition.secondaries.map((s) => [s.id, s]));
  const rScale = d3.scaleSqrt().domain([0, 260]).range([0, 15 * Math.min(1.2, k / 13)]);
  const rateColor = d3.scaleLinear<string>().domain([0.2, 0.6, 1]).range(["#001011", "#1590C4", "#98CE00"]).clamp(true);
  const maxFlow = d3.max(transition.communities.flatMap((c) => c.flows.map((f) => f.learners))) ?? 1;
  const maxQty = d3.max(transfers, (t) => t.qty) ?? 1;

  return (
    <div ref={ref} className="chart" style={{ height: H }}>
      {width > 0 && (
        <svg width={W} height={H} role="img" aria-label="District map">
          <defs>
            <pattern id="dgrid" width={k * 2} height={k * 2} patternUnits="userSpaceOnUse" x={ox} y={oy}>
              <path d={`M ${k * 2} 0 L 0 0 0 ${k * 2}`} fill="none" stroke="#eef0ea" strokeWidth={1} />
            </pattern>
            <clipPath id="dclip"><rect x={ox} y={oy} width={ex * k} height={ey * k} rx={16} /></clipPath>
            <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#001011" opacity="0.5" />
            </marker>
          </defs>
          <rect x={ox} y={oy} width={ex * k} height={ey * k} rx={16} fill="#FFFFFC" stroke="#001011" strokeWidth={1.5} />
          <rect x={ox} y={oy} width={ex * k} height={ey * k} rx={16} fill="url(#dgrid)" />
          {/* a river for orientation */}
          <path clipPath="url(#dclip)" d={`M ${X(0)} ${Y(21)} C ${X(9)} ${Y(19)}, ${X(13)} ${Y(9)}, ${X(19)} ${Y(11)} S ${X(30)} ${Y(4)}, ${X(46)} ${Y(3)}`}
            fill="none" stroke="#daf3fd" strokeWidth={Math.max(4, k * 0.55)} strokeLinecap="round" />

          {showRadius && mode === "transition" && sec.map((s) => (
            <circle key={s.id + "r"} clipPath="url(#dclip)" cx={X(s.x)} cy={Y(s.y)} r={transition.threshold_km * k} fill="#6CCFF6" fillOpacity={0.1} stroke="#1590C4" strokeOpacity={0.5} strokeDasharray="3 4" />
          ))}

          {mode === "transition" && transition.communities.flatMap((c) => c.flows.map((f) => {
            const a = SCHOOL.get(c.id)!;
            const b = SCHOOL.get(f.to)!;
            const dim = highlight && highlight !== c.id && highlight !== f.to;
            return (
              <line key={c.id + f.to} x1={X(a.x)} y1={Y(a.y)} x2={X(b.x)} y2={Y(b.y)} stroke="#0B6E99"
                strokeOpacity={dim ? 0.06 : 0.38} strokeWidth={0.6 + (f.learners / maxFlow) * 7} strokeLinecap="round" />
            );
          }))}

          {mode === "engine" && transfers.map((t, i) => {
            const a = SCHOOL.get(t.from);
            const b = SCHOOL.get(t.to);
            if (!a || !b) return null;
            const mx = (X(a.x) + X(b.x)) / 2;
            const my = (Y(a.y) + Y(b.y)) / 2;
            const dx = X(b.x) - X(a.x);
            const dy = Y(b.y) - Y(a.y);
            const cx = mx - dy * 0.18;
            const cy = my + dx * 0.18;
            const dim = highlight && highlight !== t.from && highlight !== t.to;
            return (
              <path key={i} d={`M${X(a.x)},${Y(a.y)} Q${cx},${cy} ${X(b.x)},${Y(b.y)}`} fill="none"
                stroke={t.decision === "SHARE" ? "#001011" : t.decision === "REPAIR" ? "#6A9800" : "#1590C4"}
                strokeOpacity={dim ? 0.06 : 0.5} strokeWidth={0.8 + (t.qty / maxQty) * 5} strokeLinecap="round"
                strokeDasharray={t.decision === "SHARE" ? "4 4" : undefined}
                onPointerMove={(e) => tooltip.show(e, <><div className="tt-title">{t.decision}: {SHORT(a.name)} → {SHORT(b.name)}</div><TTRow k="Units" v={int(t.qty)} color={DECISION_COLOR[t.decision]} /></>)}
                onPointerLeave={() => tooltip.hide()} />
            );
          })}

          {mode === "kits" && loops.map((l) => {
            const pts = l.schools.map((id) => SCHOOL.get(id)!).map((s) => [X(s.x), Y(s.y)] as [number, number]);
            const d = pts.length > 1 ? d3.line().curve(d3.curveCatmullRomClosed.alpha(0.6))(pts) : null;
            const dim = highlight && highlight !== l.id;
            return d ? (
              <g key={l.id} opacity={dim ? 0.18 : 1}>
                <path d={d} fill={l.color} fillOpacity={0.07} stroke={l.color} strokeWidth={2.2} strokeLinejoin="round" />
              </g>
            ) : null;
          })}

          {/* depot */}
          <g transform={`translate(${X(depot.x)},${Y(depot.y)})`}
            onPointerMove={(e) => tooltip.show(e, <><div className="tt-title">{depot.name}</div><div className="tt-dim">Holds older stock: the main MOVE / REPAIR pool</div></>)}
            onPointerLeave={() => tooltip.hide()}>
            <rect x={-7} y={-7} width={14} height={14} transform="rotate(45)" fill="#fff" stroke="#001011" strokeWidth={2} />
            <rect x={-2.5} y={-2.5} width={5} height={5} transform="rotate(45)" fill="#98CE00" />
          </g>

          {sec.map((s) => {
            const o = secOut.get(s.id)!;
            const size = 10 + rScale(o.capacity) * 1.1;
            const dim = highlight && highlight !== s.id && mode !== "kits";
            return (
              <g key={s.id} transform={`translate(${X(s.x)},${Y(s.y)})`} opacity={dim ? 0.5 : 1} style={{ cursor: onSelect ? "pointer" : undefined }}
                onClick={() => onSelect?.(s.id)}
                onPointerMove={(e) => tooltip.show(e, (
                  <>
                    <div className="tt-title">{s.name}</div>
                    <TTRow k="Places" v={int(o.capacity)} />
                    <TTRow k="Projected intake" v={int(o.intake)} />
                    <TTRow k="First-preference demand" v={int(o.first_preference_demand)} />
                    <TTRow k="Utilisation" v={pct(o.utilisation)} />
                  </>
                ))}
                onPointerLeave={() => tooltip.hide()}>
                <rect x={-size / 2 - 3} y={-size / 2 - 3} width={size + 6} height={size + 6} rx={7} fill="#fff" stroke={highlight === s.id ? "#001011" : "rgba(0,16,17,.12)"} strokeWidth={highlight === s.id ? 2 : 1} />
                <rect x={-size / 2} y={-size / 2} width={size} height={size} rx={5} fill="#001011" />
                <rect x={-size / 2} y={size / 2 - size * Math.min(1, o.utilisation)} width={size} height={size * Math.min(1, o.utilisation)} rx={5} fill="#6CCFF6" opacity={0.9} />
                <text y={-size / 2 - 9} textAnchor="middle" fontSize={10.5} fontWeight={600} fill="#001011" stroke="#fbfcf9" strokeWidth={3} paintOrder="stroke">{SHORT(s.name)}</text>
              </g>
            );
          })}

          {prim.map((s) => {
            const c = comm.get(s.id)!;
            const r = 4 + rScale(s.completers ?? 0);
            const dim = highlight && highlight !== s.id && mode !== "kits";
            return (
              <g key={s.id} transform={`translate(${X(s.x)},${Y(s.y)})`} opacity={dim ? 0.55 : 1} style={{ cursor: onSelect ? "pointer" : undefined }}
                onClick={() => onSelect?.(s.id)}
                onPointerMove={(e) => tooltip.show(e, (
                  <>
                    <div className="tt-title">{s.name}</div>
                    <TTRow k="Primary completers" v={int(c.completers)} />
                    <TTRow k="Projected to transition" v={`${int(c.placed)} (${pct(c.transition_rate)})`} />
                    <TTRow k="Nearest secondary" v={`${c.nearest_km.toFixed(1)} km`} />
                    <TTRow k="Poverty index" v={(s.poverty ?? 0).toFixed(2)} />
                  </>
                ))}
                onPointerLeave={() => tooltip.hide()}>
                <circle r={r + 3} fill="#fff" stroke={highlight === s.id ? "#001011" : "rgba(0,16,17,.12)"} strokeWidth={highlight === s.id ? 2 : 1} />
                <circle r={r} fill={mode === "transition" ? rateColor(c.transition_rate) : mode === "kits" ? "#fff" : "#1590C4"} stroke={mode === "kits" ? "#757780" : "none"} />
                <text y={r + 15} textAnchor="middle" fontSize={10.5} fill="#3a4647" stroke="#fbfcf9" strokeWidth={3} paintOrder="stroke">{SHORT(s.name)}</text>
              </g>
            );
          })}

          {/* scale bar */}
          <g transform={`translate(${ox + 14},${oy + ey * k - 16})`}>
            <line x1={0} x2={5 * k} y1={0} y2={0} stroke="#001011" strokeWidth={2} />
            <line x1={0} x2={0} y1={-4} y2={4} stroke="#001011" strokeWidth={1.5} />
            <line x1={5 * k} x2={5 * k} y1={-4} y2={4} stroke="#001011" strokeWidth={1.5} />
            <text x={5 * k + 6} dy="0.32em" fontSize={10.5} fill="#3a4647">5 km</text>
          </g>
        </svg>
      )}
    </div>
  );
}
