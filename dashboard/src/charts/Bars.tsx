import * as d3 from "d3";
import { tooltip, TTRow, useSize } from "../components/ui";

/** Horizontal bars with labels on the left and value at the tip. */
export function HBars({ rows, fmt = String, color = "#001011", max, height }: {
  rows: { key: string; label: string; value: number; color?: string; sub?: string }[];
  fmt?: (v: number) => string; color?: string; max?: number; height?: number;
}) {
  const [ref, width] = useSize<HTMLDivElement>();
  const rowH = 30;
  const H = height ?? rows.length * rowH + 4;
  const labelW = Math.min(190, Math.max(110, width * 0.36));
  const valW = 56;
  const x = d3.scaleLinear().domain([0, max ?? (d3.max(rows, (r) => r.value) || 1)]).range([0, Math.max(10, width - labelW - valW)]);
  return (
    <div ref={ref} className="chart" style={{ height: H }}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label="Bar chart">
          {rows.map((r, i) => {
            const y = i * rowH + 4;
            const w = Math.max(2, x(r.value));
            return (
              <g key={r.key} transform={`translate(0,${y})`}
                onPointerMove={(e) => tooltip.show(e, <><div className="tt-title">{r.label}</div><TTRow k={r.sub ?? "Value"} v={fmt(r.value)} color={r.color ?? color} line={false} /></>)}
                onPointerLeave={() => tooltip.hide()}>
                <rect x={0} y={0} width={width} height={rowH - 2} fill="transparent" />
                <text x={0} y={rowH / 2 - 1} dy="0.32em" fontSize={12.5} fill="#1c2a2b">{r.label.length > Math.floor((labelW - 10) / 6.6) ? r.label.slice(0, Math.floor((labelW - 10) / 6.6) - 1) + "…" : r.label}</text>
                <rect x={labelW} y={rowH / 2 - 9} width={x.range()[1]} height={16} rx={4} fill="#f4f5f1" />
                <path d={roundedRight(labelW, rowH / 2 - 9, w, 16, 4)} fill={r.color ?? color} />
                <text x={labelW + x.range()[1] + 8} y={rowH / 2 - 1} dy="0.32em" fontSize={12} fontWeight={600} fill="#001011" className="num">{fmt(r.value)}</text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

export function roundedRight(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, w / 2, h / 2);
  return `M${x},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h - rr}Q${x + w},${y + h} ${x + w - rr},${y + h}H${x}Z`;
}
export function roundedTop(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, w / 2, Math.abs(h) / 2);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

/** Grouped vertical columns (e.g. model vs baselines per horizon). */
export function GroupedColumns({ groups, series, height = 220, fmt = (v: number) => v.toFixed(1) }: {
  groups: string[]; series: { key: string; label: string; color: string; values: number[] }[]; height?: number; fmt?: (v: number) => string;
}) {
  const [ref, width] = useSize<HTMLDivElement>();
  const m = { t: 18, r: 8, b: 26, l: 36 };
  const W = Math.max(width, 240);
  const x0 = d3.scaleBand().domain(groups).range([m.l, W - m.r]).paddingInner(0.28).paddingOuter(0.1);
  const x1 = d3.scaleBand().domain(series.map((s) => s.key)).range([0, x0.bandwidth()]).padding(0.12);
  const maxV = d3.max(series.flatMap((s) => s.values)) ?? 1;
  const y = d3.scaleLinear().domain([0, maxV * 1.1]).nice(4).range([height - m.b, m.t]);
  const bw = Math.min(24, x1.bandwidth());
  return (
    <div ref={ref} className="chart" style={{ height }}>
      {width > 0 && (
        <svg width={W} height={height} role="img" aria-label="Grouped column chart">
          <g className="axis">
            {y.ticks(4).map((t) => (
              <g key={t} transform={`translate(0,${y(t)})`}>
                <line className="gridline" x1={m.l} x2={W - m.r} />
                <text x={m.l - 8} dy="0.32em" textAnchor="end">{t}</text>
              </g>
            ))}
            {groups.map((g) => <text key={g} x={(x0(g) ?? 0) + x0.bandwidth() / 2} y={height - 6} textAnchor="middle">{g}</text>)}
          </g>
          {groups.map((g, gi) => series.map((s) => {
            const v = s.values[gi];
            const bx = (x0(g) ?? 0) + (x1(s.key) ?? 0) + (x1.bandwidth() - bw) / 2;
            return (
              <g key={g + s.key} onPointerMove={(e) => tooltip.show(e, <><div className="tt-title">{g}</div>{series.map((q) => <TTRow key={q.key} k={q.label} v={fmt(q.values[gi])} color={q.color} line={false} />)}</>)}
                onPointerLeave={() => tooltip.hide()}>
                <path d={roundedTop(bx, y(v), bw, y(0) - y(v), 4)} fill={s.color} />
                {s.key === series[0].key && <text x={bx + bw / 2} y={y(v) - 5} textAnchor="middle" fontSize={10.5} fontWeight={600} fill="#001011">{fmt(v)}</text>}
              </g>
            );
          }))}
        </svg>
      )}
    </div>
  );
}
