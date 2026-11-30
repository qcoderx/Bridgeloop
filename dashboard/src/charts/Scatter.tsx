import { useMemo, useState } from "react";
import * as d3 from "d3";
import { tooltip, useSize } from "../components/ui";

export interface Dot { id: string; x: number; y: number; r?: number; color: string; label?: string }

export function Scatter({ dots, height = 300, xLabel, yLabel, xFmt = String, yFmt = String, tip, onSelect, selected, diagonal, labelIds = [] }: {
  dots: Dot[]; height?: number; xLabel: string; yLabel: string; xFmt?: (v: number) => string; yFmt?: (v: number) => string;
  tip: (d: Dot) => React.ReactNode; onSelect?: (id: string) => void; selected?: string | null; diagonal?: boolean; labelIds?: string[];
}) {
  const [ref, width] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);
  const m = { t: 24, r: 16, b: 40, l: 48 };
  const W = Math.max(width, 240);
  const xs = d3.extent(dots, (d) => d.x) as [number, number];
  const ys = d3.extent(dots, (d) => d.y) as [number, number];
  const lo = diagonal ? Math.min(xs[0], ys[0]) : 0;
  const hi = diagonal ? Math.max(xs[1], ys[1]) : 0;
  const x = d3.scaleLinear().domain(diagonal ? [lo, hi] : xs).nice().range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain(diagonal ? [lo, hi] : ys).nice().range([height - m.b, m.t]);
  const delaunay = useMemo(() => d3.Delaunay.from(dots, (d) => x(d.x), (d) => y(d.y)), [dots, W, height]);
  const sorted = [...dots].sort((a, b) => (b.r ?? 4) - (a.r ?? 4));
  return (
    <div ref={ref} className="chart" style={{ height }}>
      {width > 0 && (
        <svg width={W} height={height} role="img" aria-label={`${yLabel} vs ${xLabel}`}>
          <g className="axis">
            {y.ticks(5).map((t) => (
              <g key={t} transform={`translate(0,${y(t)})`}>
                <line className="gridline" x1={m.l} x2={W - m.r} />
                <text x={m.l - 8} dy="0.32em" textAnchor="end">{yFmt(t)}</text>
              </g>
            ))}
            {x.ticks(Math.min(6, Math.floor(W / 90))).map((t) => (
              <g key={t} transform={`translate(${x(t)},0)`}>
                <line className="gridline" y1={m.t} y2={height - m.b} />
                <text y={height - m.b + 16} textAnchor="middle">{xFmt(t)}</text>
              </g>
            ))}
            <text x={W - m.r} y={height - 4} textAnchor="end" style={{ fill: "#3a4647" }}>{xLabel} →</text>
            <text x={m.l - 8} y={m.t - 12} textAnchor="start" style={{ fill: "#3a4647" }}>↑ {yLabel}</text>
          </g>
          {diagonal && <line x1={x(lo)} y1={y(lo)} x2={x(hi)} y2={y(hi)} stroke="#c9cac4" strokeDasharray="3 4" />}
          {sorted.map((d) => (
            <circle key={d.id} cx={x(d.x)} cy={y(d.y)} r={d.r ?? 4} fill={d.color} fillOpacity={hover && hover !== d.id ? 0.45 : 0.85}
              stroke="#fff" strokeWidth={selected === d.id || hover === d.id ? 2.5 : 1.2} style={{ transition: "fill-opacity .2s" }} />
          ))}
          {dots.filter((d) => labelIds.includes(d.id) || d.id === selected).map((d) => (
            <text key={d.id + "l"} x={x(d.x) + (d.r ?? 4) + 4} y={y(d.y)} dy="0.32em" fontSize={11} fontWeight={600} fill="#1c2a2b"
              stroke="#fff" strokeWidth={3} paintOrder="stroke">{d.label ?? d.id}</text>
          ))}
          {selected && (() => { const d = dots.find((q) => q.id === selected); return d ? <circle cx={x(d.x)} cy={y(d.y)} r={(d.r ?? 4) + 4} fill="none" stroke="#001011" strokeWidth={1.5} /> : null; })()}
          <rect x={m.l} y={m.t} width={W - m.l - m.r} height={height - m.t - m.b} fill="transparent" style={{ cursor: onSelect ? "pointer" : undefined }}
            onPointerMove={(e) => {
              const r = (e.currentTarget as SVGRectElement).getBoundingClientRect();
              const i = delaunay.find(e.clientX - r.left + m.l, e.clientY - r.top + m.t);
              const d = dots[i];
              if (!d) return;
              setHover(d.id);
              tooltip.show(e, tip(d));
            }}
            onPointerLeave={() => { setHover(null); tooltip.hide(); }}
            onClick={() => hover && onSelect?.(hover)} />
        </svg>
      )}
    </div>
  );
}
