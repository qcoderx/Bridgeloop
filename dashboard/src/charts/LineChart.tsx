import { useMemo, useState } from "react";
import * as d3 from "d3";
import { tooltip, TTRow, useSize } from "../components/ui";

export interface Series {
  key: string;
  label: string;
  color: string;
  points: { year: number; value: number }[];
  dashed?: boolean;
  band?: { year: number; lo: number; hi: number }[];
}

export function LineChart({ series, height = 240, yDomain, yFmt = (v) => `${v}`, xDomain, endLabels = true, area = false, yTicks = 4, markYear }: {
  series: Series[]; height?: number; yDomain?: [number, number]; yFmt?: (v: number) => string;
  xDomain?: [number, number]; endLabels?: boolean; area?: boolean; yTicks?: number; markYear?: number;
}) {
  const [ref, width] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const m = { t: 10, r: endLabels ? 74 : 12, b: 26, l: 44 };
  const W = Math.max(width, 200);
  const all = series.flatMap((s) => s.points);
  const bandVals = series.flatMap((s) => (s.band ?? []).flatMap((b) => [b.lo, b.hi]));
  const years = all.map((p) => p.year).concat(series.flatMap((s) => (s.band ?? []).map((b) => b.year)));
  const x = d3.scaleLinear().domain(xDomain ?? (d3.extent(years) as [number, number])).range([m.l, W - m.r]);
  const yd = yDomain ?? (() => {
    const vals = all.map((p) => p.value).concat(bandVals);
    const [lo, hi] = d3.extent(vals) as [number, number];
    const pad = (hi - lo) * 0.12 || 1;
    return [Math.max(0, lo - pad), hi + pad] as [number, number];
  })();
  const y = d3.scaleLinear().domain(yd).nice(yTicks).range([height - m.b, m.t]);
  const line = d3.line<{ year: number; value: number }>().x((d) => x(d.year)).y((d) => y(d.value)).curve(d3.curveMonotoneX);
  const areaGen = d3.area<{ year: number; value: number }>().x((d) => x(d.year)).y0(y(yd[0])).y1((d) => y(d.value)).curve(d3.curveMonotoneX);
  const bandGen = d3.area<{ year: number; lo: number; hi: number }>().x((d) => x(d.year)).y0((d) => y(d.lo)).y1((d) => y(d.hi)).curve(d3.curveMonotoneX);
  const allYears = useMemo(() => Array.from(new Set(years)).sort((a, b) => a - b), [years.join(",")]);

  // end labels, nudged apart (with leader lines) when they collide
  const ends = series.filter((s) => s.points.length).map((s) => {
    const p = s.points[s.points.length - 1];
    return { s, y0: y(p.value), y: y(p.value), x: x(p.year), v: p.value };
  }).sort((a, b) => a.y0 - b.y0);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = (e.currentTarget as SVGRectElement).getBoundingClientRect();
    const yr = x.invert(e.clientX - r.left + m.l);
    const nearest = allYears.reduce((a, b) => (Math.abs(b - yr) < Math.abs(a - yr) ? b : a), allYears[0]);
    setHover(nearest);
    tooltip.show(e, (
      <>
        <div className="tt-title">{nearest}</div>
        {series.map((s) => {
          const p = s.points.find((q) => q.year === nearest);
          const b = s.band?.find((q) => q.year === nearest);
          if (!p && !b) return null;
          return <TTRow key={s.key} k={s.label} v={p ? yFmt(p.value) + (b ? ` (${yFmt(b.lo)}–${yFmt(b.hi)})` : "") : "—"} color={s.color} />;
        })}
      </>
    ));
  };

  return (
    <div ref={ref} className="chart" style={{ height }}>
      {width > 0 && (
        <svg width={W} height={height} role="img" aria-label={series.map((s) => s.label).join(", ")}>
          <g className="axis">
            {y.ticks(yTicks).map((t) => (
              <g key={t} transform={`translate(0,${y(t)})`}>
                <line className="gridline" x1={m.l} x2={W - m.r} />
                <text x={m.l - 8} dy="0.32em" textAnchor="end">{yFmt(t)}</text>
              </g>
            ))}
            {x.ticks(Math.min(7, Math.floor(W / 80))).map((t) => (
              <text key={t} x={x(t)} y={height - 6} textAnchor="middle">{t}</text>
            ))}
          </g>
          {markYear != null && (
            <g>
              <line x1={x(markYear)} x2={x(markYear)} y1={m.t} y2={height - m.b} stroke="#d5d6d0" />
              <text x={x(markYear) + 4} y={m.t + 9} fontSize={10.5} fill="#757780">forecast →</text>
            </g>
          )}
          {series.map((s) => s.band && (
            <path key={s.key + "b"} d={bandGen(s.band) ?? ""} fill={s.color} opacity={0.14} />
          ))}
          {area && series.map((s) => (
            <path key={s.key + "a"} d={areaGen(s.points) ?? ""} fill={s.color} opacity={0.1} />
          ))}
          {series.map((s) => (
            <path key={s.key} d={line(s.points) ?? ""} fill="none" stroke={s.color} strokeWidth={2}
              strokeLinecap="round" strokeLinejoin="round" strokeDasharray={s.dashed ? "4 4" : undefined} />
          ))}
          {series.map((s) => {
            const p = s.points[s.points.length - 1];
            return p ? <circle key={s.key + "e"} cx={x(p.year)} cy={y(p.value)} r={4} fill={s.color} stroke="#fff" strokeWidth={2} /> : null;
          })}
          {endLabels && ends.map((e) => (
            <g key={e.s.key + "l"}>
              {Math.abs(e.y - e.y0) > 2 && <line x1={e.x + 6} x2={e.x + 12} y1={e.y0} y2={e.y} stroke="#c9cac4" />}
              <text x={e.x + 14} y={e.y} dy="0.32em" fontSize={11.5} fill="#1c2a2b" fontWeight={600}>{yFmt(e.v)}</text>
            </g>
          ))}
          {hover != null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={m.t} y2={height - m.b} stroke="#001011" strokeOpacity={0.25} />
              {series.map((s) => {
                const p = s.points.find((q) => q.year === hover);
                return p ? <circle key={s.key + "h"} cx={x(p.year)} cy={y(p.value)} r={4.5} fill={s.color} stroke="#fff" strokeWidth={2} /> : null;
              })}
            </g>
          )}
          <rect x={m.l} y={m.t} width={Math.max(0, W - m.l - m.r)} height={height - m.t - m.b} fill="transparent"
            onPointerMove={onMove} onPointerLeave={() => { setHover(null); tooltip.hide(); }} />
        </svg>
      )}
    </div>
  );
}
