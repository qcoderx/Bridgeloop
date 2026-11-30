import * as d3 from "d3";
import { tooltip, TTRow, useSize } from "../components/ui";
import { int } from "../lib/format";
import { roundedTop } from "./Bars";

export interface WStep { key: string; label: string; value: number; color: string; kind: "total" | "loss" | "result" }

/** Cohort waterfall: completers → barrier losses → projected transitions. */
export function Waterfall({ steps, height = 260 }: { steps: WStep[]; height?: number }) {
  const [ref, width] = useSize<HTMLDivElement>();
  const m = { t: 22, r: 8, b: 40, l: 8 };
  const W = Math.max(width, 260);
  const x = d3.scaleBand().domain(steps.map((s) => s.key)).range([m.l, W - m.r]).padding(0.32);
  const max = steps[0]?.value ?? 1;
  const y = d3.scaleLinear().domain([0, max]).range([height - m.b, m.t]);
  let level = max;
  const bars = steps.map((s) => {
    if (s.kind === "total" || s.kind === "result") return { ...s, y0: 0, y1: s.value };
    const b = { ...s, y0: level - s.value, y1: level };
    level -= s.value;
    return b;
  });
  const bw = Math.min(56, x.bandwidth());
  return (
    <div ref={ref} className="chart" style={{ height }}>
      {width > 0 && (
        <svg width={W} height={height} role="img" aria-label="Cohort waterfall">
          <line x1={m.l} x2={W - m.r} y1={y(0)} y2={y(0)} stroke="#e4e5df" />
          {bars.map((b, i) => {
            const bx = (x(b.key) ?? 0) + (x.bandwidth() - bw) / 2;
            const top = y(b.y1);
            const h = Math.max(1, y(b.y0) - y(b.y1));
            const next = bars[i + 1];
            return (
              <g key={b.key} onPointerMove={(e) => tooltip.show(e, <><div className="tt-title">{b.label}</div><TTRow k={b.kind === "loss" ? "Learners lost to this barrier" : "Learners"} v={int(b.value)} color={b.color} line={false} /></>)}
                onPointerLeave={() => tooltip.hide()}>
                <rect x={x(b.key)} y={m.t} width={x.bandwidth()} height={height - m.t - m.b} fill="transparent" />
                {b.kind === "loss"
                  ? <rect x={bx} y={top} width={bw} height={h} rx={4} fill={b.color} />
                  : <path d={roundedTop(bx, top, bw, h, 5)} fill={b.color} />}
                {next && next.kind === "loss" && (
                  <line x1={bx + bw} x2={(x(next.key) ?? 0) + (x.bandwidth() - bw) / 2} y1={y(b.kind === "loss" ? b.y0 : b.y1)} y2={y(b.kind === "loss" ? b.y0 : b.y1)} stroke="#c9cac4" strokeDasharray="2 3" />
                )}
                <text x={bx + bw / 2} y={top - 6} textAnchor="middle" fontSize={11.5} fontWeight={600} fill="#001011">
                  {b.kind === "loss" ? (b.value < 0.5 ? "0" : `−${int(b.value)}`) : int(b.value)}
                </text>
                <text x={(x(b.key) ?? 0) + x.bandwidth() / 2} y={height - m.b + 16} textAnchor="middle" fontSize={11} fill="#3a4647">{b.label.split(" ")[0]}</text>
                {b.label.split(" ").length > 1 && <text x={(x(b.key) ?? 0) + x.bandwidth() / 2} y={height - m.b + 29} textAnchor="middle" fontSize={11} fill="#757780">{b.label.split(" ").slice(1).join(" ")}</text>}
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}
