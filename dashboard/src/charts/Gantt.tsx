import { SCHOOL } from "../data";
import { tooltip, TTRow, useSize } from "../components/ui";
import type { KitPlan } from "../model/types";
import { shortSchool } from "../lib/format";

/** Kit rotation timetable: one row per school, grouped by circuit; columns are term-weeks. */
export function Gantt({ plan, colors, highlight, onHover }: { plan: KitPlan; colors: Record<string, string>; highlight?: string | null; onHover?: (kit: string | null) => void }) {
  const [ref, width] = useSize<HTMLDivElement>();
  const terms = plan.params.terms;
  const weeks = plan.params.slots_per_term * plan.params.slot_weeks;
  const labelW = Math.min(200, Math.max(120, width * 0.25));
  const gap = 10;
  const colW = (width - labelW - gap * (terms.length - 1)) / (terms.length * weeks);
  const rowH = 24;
  const rows: { kit: string; school: string; first: boolean }[] = [];
  plan.circuits.forEach((c) => c.schools.forEach((s, i) => rows.push({ kit: c.kit, school: s, first: i === 0 })));
  const groupGaps = plan.circuits.length;
  const H = 26 + rows.length * rowH + groupGaps * 8;
  let yCursor = 26;
  const rowY: number[] = [];
  rows.forEach((r, i) => {
    if (r.first && i > 0) yCursor += 8;
    rowY.push(yCursor);
    yCursor += rowH;
  });
  return (
    <div ref={ref} className="chart" style={{ height: H }}>
      {width > 0 && colW > 0 && (
        <svg width={width} height={H} role="img" aria-label="Kit rotation timetable">
          {terms.map((t, ti) => {
            const x0 = labelW + ti * (weeks * colW + gap);
            return (
              <g key={t}>
                <rect x={x0} y={20} width={weeks * colW} height={H - 20} rx={8} fill="#f8f9f5" />
                <text x={x0 + 4} y={12} fontSize={11} fontWeight={600} fill="#3a4647">{t}</text>
                {Array.from({ length: plan.params.slots_per_term }, (_, s) => (
                  <text key={s} x={x0 + (s * plan.params.slot_weeks + plan.params.slot_weeks / 2) * colW} y={12} fontSize={10} fill="#a4a6ad" textAnchor="middle" dx={s === 0 ? 30 : 0}>{s === 0 ? "" : `wk ${s * plan.params.slot_weeks + 1}`}</text>
                ))}
              </g>
            );
          })}
          {rows.map((r, i) => {
            const y = rowY[i];
            const dim = highlight && highlight !== r.kit;
            return (
              <g key={r.kit + r.school} opacity={dim ? 0.3 : 1} onPointerEnter={() => onHover?.(r.kit)} onPointerLeave={() => onHover?.(null)}>
                {r.first && <text x={0} y={y + rowH / 2} dy="0.32em" fontSize={10.5} fontFamily="var(--font-mono)" fill={colors[r.kit]} fontWeight={600}>{r.kit}</text>}
                <text x={62} y={y + rowH / 2} dy="0.32em" fontSize={12} fill="#1c2a2b">{shortSchool(SCHOOL.get(r.school)?.name ?? r.school)}</text>
                {plan.schedule.filter((s) => s.kit === r.kit && s.school === r.school).map((s) => {
                  const ti = terms.indexOf(s.term);
                  const x = labelW + ti * (weeks * colW + gap) + (s.weeks[0] - 1) * colW;
                  return (
                    <rect key={s.term} x={x + 1} y={y + 4} width={plan.params.slot_weeks * colW - 2} height={rowH - 8} rx={5} fill={colors[r.kit]}
                      onPointerMove={(e) => tooltip.show(e, <><div className="tt-title">{SCHOOL.get(r.school)?.name}</div><TTRow k="Kit" v={r.kit} color={colors[r.kit]} line={false} /><TTRow k="When" v={`${s.term}, weeks ${s.weeks[0]}–${s.weeks[1]}`} /></>)}
                      onPointerLeave={() => tooltip.hide()} />
                  );
                })}
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}
