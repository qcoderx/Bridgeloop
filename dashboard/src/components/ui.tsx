import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { Icon } from "./Icon";
import { tierClass } from "../lib/format";

/* ------------------------------------------------------------------ tooltip */
type TT = { x: number; y: number; content: ReactNode } | null;
let ttState: TT = null;
const ttSubs = new Set<() => void>();
const ttEmit = () => ttSubs.forEach((f) => f());
export const tooltip = {
  show(e: { clientX: number; clientY: number }, content: ReactNode) {
    ttState = { x: e.clientX, y: e.clientY, content };
    ttEmit();
  },
  hide() {
    ttState = null;
    ttEmit();
  },
};

export function TooltipLayer() {
  const s = useSyncExternalStore((f) => { ttSubs.add(f); return () => ttSubs.delete(f); }, () => ttState);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => {
    if (!s || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    let left = s.x;
    let top = s.y;
    if (left + r.width + 30 > window.innerWidth) left = s.x - r.width - 28;
    if (top + r.height + 30 > window.innerHeight) top = s.y - r.height - 28;
    setPos({ left, top });
  }, [s]);
  if (!s) return null;
  return <div ref={ref} className="tooltip" role="tooltip" style={pos}>{s.content}</div>;
}

export function TTRow({ k, v, color, line = true }: { k: ReactNode; v: ReactNode; color?: string; line?: boolean }) {
  return (
    <div className="tt-row">
      <span className="k">{color && <i className="tt-key" style={{ background: color, height: line ? 2.5 : 8, width: line ? 12 : 8, borderRadius: line ? 2 : 2 }} />}{k}</span>
      <span className="v">{v}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ sizing */
export function useSize<T extends HTMLElement>(): [React.RefObject<T>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((es) => setW(Math.floor(es[0].contentRect.width)));
    ro.observe(ref.current);
    setW(Math.floor(ref.current.getBoundingClientRect().width));
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/* ------------------------------------------------------------------ layout */
export function PageHead({ eyebrow, title, actions }: { eyebrow: string; title: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1 className="page-title">{title}</h1>
      </div>
      {actions && <div className="head-actions">{actions}</div>}
    </header>
  );
}

export function Card({ title, sub, kicker, right, children, className = "", style, foot }: {
  title?: ReactNode; sub?: ReactNode; kicker?: ReactNode; right?: ReactNode; children?: ReactNode;
  className?: string; style?: CSSProperties; foot?: ReactNode;
}) {
  return (
    <section className={`card ${className}`} style={style}>
      {(title || right || kicker) && (
        <div className="card-head">
          <div style={{ minWidth: 0 }}>
            {kicker && <span className="card-kicker">{kicker}</span>}
            {title && <h3 className="card-title">{title}</h3>}
            {sub && <p className="card-sub">{sub}</p>}
          </div>
          {right && <div className="row wrap" style={{ justifyContent: "flex-end" }}>{right}</div>}
        </div>
      )}
      {children}
      {foot && <div className="card-foot">{foot}</div>}
    </section>
  );
}

export function Stat({ label, value, unit, note, delta, icon, tone, fill }: {
  label: ReactNode; value: ReactNode; unit?: string; note?: ReactNode;
  delta?: { text: string; good?: boolean | null }; icon?: string; tone?: "lake" | "lime" | "ink"; fill?: "lake" | "lime" | "ink";
}) {
  return (
    <section className={`card kpi lift ${fill ?? ""}`}>
      {icon && <span className={`icon-badge ${tone ?? ""}`}><Icon name={icon} size={17} /></span>}
      <div className="stat">
        <span className="stat-label">{label}</span>
        <span className="stat-value">{value}{unit && <small>{unit}</small>}</span>
        <div className="row wrap gap-8">
          {delta && <span className={`stat-delta ${delta.good == null ? "neutral" : delta.good ? "good" : "bad"}`}>{delta.text}</span>}
          {note && <span className="stat-note">{note}</span>}
        </div>
      </div>
    </section>
  );
}

export function Note({ children, tone, icon = "info" }: { children: ReactNode; tone?: "lake" | "lime"; icon?: string }) {
  return <div className={`note ${tone ?? ""}`}><Icon name={icon} size={16} /><div>{children}</div></div>;
}

/* ------------------------------------------------------------------ controls */
export function Slider({ label, value, min, max, step, onChange, fmt, fill }: {
  label: ReactNode; value: number; min: number; max: number; step: number; onChange: (v: number) => void;
  fmt?: (v: number) => string; fill?: string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className="field">
      <span className="field-label"><span>{label}</span><b>{fmt ? fmt(value) : value}</b></span>
      <span className="range-wrap">
        <span className="range-track"><span className="range-fill" style={{ display: "block", width: `${pct}%`, background: fill ?? "var(--ink)" }} /></span>
        <input className="range" type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      </span>
    </label>
  );
}

export function Toggle({ label, checked, onChange }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="track" />
      <span>{label}</span>
    </label>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label?: string;
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} role="radio" aria-checked={o.value === value} className={o.value === value ? "on" : ""}
          onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Select({ value, onChange, children, label, style }: {
  value: string; onChange: (v: string) => void; children: ReactNode; label: string; style?: CSSProperties;
}) {
  return (
    <select className="select" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} style={style}>
      {children}
    </select>
  );
}

/* ------------------------------------------------------------------ badges */
export function TierBadge({ tier }: { tier: string }) {
  return <span className={`badge ${tierClass(tier)}`}>{tier}</span>;
}

export const DECISION_COLOR: Record<string, string> = {
  MOVE: "#6CCFF6", REPAIR: "#98CE00", SHARE: "#001011", BUY: "#757780", VERIFY: "#D9DAD4",
};
export const DECISION_TEXT: Record<string, string> = {
  MOVE: "#001011", REPAIR: "#001011", SHARE: "#FFFFFC", BUY: "#FFFFFC", VERIFY: "#001011",
};
export const DECISION_DESC: Record<string, string> = {
  MOVE: "Transfer usable surplus from another school",
  REPAIR: "Restore screened, repairable copies",
  SHARE: "Rotate an intermittent-use resource",
  BUY: "Purchase new — verified need only",
  VERIFY: "Hold: verify stock count before buying",
};

export function DChip({ d }: { d: string }) {
  return <span className="dchip"><i style={{ background: DECISION_COLOR[d] }} />{d}</span>;
}

export function Legend({ items }: { items: { label: ReactNode; color: string; line?: boolean; dashed?: boolean }[] }) {
  return (
    <div className="legend">
      {items.map((it, i) => (
        <span key={i}>
          {it.line ? (
            <svg width="16" height="8"><line x1="1" y1="4" x2="15" y2="4" stroke={it.color} strokeWidth="2.2" strokeLinecap="round" strokeDasharray={it.dashed ? "3 3" : undefined} /></svg>
          ) : <i className="swatch" style={{ background: it.color }} />}
          {it.label}
        </span>
      ))}
    </div>
  );
}

export function SegBar({ parts, thin, height }: { parts: { key: string; value: number; color: string; text?: string; label: string }[]; thin?: boolean; height?: number }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  return (
    <div className={`segbar ${thin ? "thin" : ""}`} style={height ? { height } : undefined} role="img"
      aria-label={parts.map((p) => `${p.label} ${Math.round((p.value / total) * 100)}%`).join(", ")}>
      {parts.filter((p) => p.value > 0).map((p) => {
        const share = p.value / total;
        return (
          <div key={p.key} style={{ flexBasis: `${share * 100}%`, background: p.color, color: p.text ?? "#001011" }}
            onPointerMove={(e) => tooltip.show(e, <><div className="tt-title">{p.label}</div><TTRow k="Share" v={`${(share * 100).toFixed(1)}%`} color={p.color} line={false} /></>)}
            onPointerLeave={() => tooltip.hide()}>
            {!thin && share > 0.09 ? `${Math.round(share * 100)}%` : ""}
          </div>
        );
      })}
    </div>
  );
}

export function Meter({ value, color }: { value: number; color?: string }) {
  return <div className="meter"><i style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: color }} /></div>;
}
