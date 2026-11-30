import { useMemo } from "react";
import * as d3 from "d3";
import { feature } from "topojson-client";
import type { Feature, Geometry } from "geojson";
import { WORLD } from "../data";
import { useSize, tooltip } from "../components/ui";

type F = Feature<Geometry, { iso3: string; name: string }>;
const FEATURES: F[] = (feature(WORLD, WORLD.objects.countries) as unknown as { features: F[] }).features
  .filter((f) => f.properties.name !== "Antarctica");

export function WorldMap({ value, color, selected, onSelect, tip, height }: {
  value: (iso: string) => number | null | undefined;
  color: (v: number) => string;
  selected?: string | null;
  onSelect?: (iso: string) => void;
  tip: (iso: string, name: string) => React.ReactNode;
  height?: number;
}) {
  const [ref, width] = useSize<HTMLDivElement>();
  const W = Math.max(width, 280);
  const H = height ?? Math.round(W * 0.47);
  const path = useMemo(() => {
    const proj = d3.geoEqualEarth().fitExtent([[4, 4], [W - 4, H - 4]], { type: "FeatureCollection", features: FEATURES } as never);
    return d3.geoPath(proj);
  }, [W, H]);
  const sel = FEATURES.find((f) => f.properties.iso3 === selected);
  return (
    <div ref={ref} className="chart" style={{ height: H }}>
      {width > 0 && (
        <svg width={W} height={H} role="img" aria-label="World map">
          <path d={path({ type: "Sphere" } as never) ?? ""} fill="#FFFFFC" stroke="#001011" strokeWidth={1.5} />
          {FEATURES.map((f) => {
            const v = value(f.properties.iso3);
            const has = v != null && !Number.isNaN(v);
            return (
              <path key={f.properties.iso3 + f.properties.name} d={path(f) ?? ""}
                fill={has ? color(v as number) : "#E4E5DF"} stroke="#fff" strokeWidth={0.6}
                style={{ cursor: onSelect ? "pointer" : undefined, transition: "fill .35s" }}
                onPointerMove={(e) => { (e.currentTarget as SVGPathElement).setAttribute("stroke-width", "1.6"); tooltip.show(e, tip(f.properties.iso3, f.properties.name)); }}
                onPointerLeave={(e) => { (e.currentTarget as SVGPathElement).setAttribute("stroke-width", "0.6"); tooltip.hide(); }}
                onClick={() => onSelect?.(f.properties.iso3)} />
            );
          })}
          {sel && <path d={path(sel) ?? ""} fill="none" stroke="#001011" strokeWidth={1.8} pointerEvents="none" />}
        </svg>
      )}
    </div>
  );
}

/** Stepped legend: one swatch per colour class (no continuous ramps). */
export function RampLegend({ colors, min, max, fmt, label }: { colors: string[]; min: number; max: number; fmt: (v: number) => string; label?: string }) {
  return (
    <div className="row gap-12 small muted" style={{ flexWrap: "wrap" }}>
      {label && <span>{label}</span>}
      <span className="row gap-8">
        <span className="num">{fmt(min)}</span>
        <span className="row" style={{ gap: 2 }}>{colors.map((c) => <span key={c} style={{ width: 24, height: 12, borderRadius: 3, background: c, border: "1.5px solid #001011" }} />)}</span>
        <span className="num">{fmt(max)}</span>
      </span>
      <span className="row gap-4"><span className="swatch" style={{ background: "#E4E5DF" }} />No data</span>
    </div>
  );
}
