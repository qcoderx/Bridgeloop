import { useMemo } from "react";
import * as d3 from "d3";
import type { Feature, Geometry } from "geojson";
import { NIGERIA } from "../data";
import { tooltip, useSize } from "../components/ui";

type F = Feature<Geometry, { state: string; iso: string }>;

// d3 expects clockwise exterior rings; GeoJSON (RFC 7946) files are often the reverse.
function rewind(f: F): F {
  if (d3.geoArea(f) <= 2 * Math.PI) return f;
  const g = f.geometry as { type: string; coordinates: number[][][] | number[][][][] };
  const coords = g.type === "Polygon"
    ? (g.coordinates as number[][][]).map((r) => [...r].reverse())
    : (g.coordinates as number[][][][]).map((p) => p.map((r) => [...r].reverse()));
  return { ...f, geometry: { ...g, coordinates: coords } as Geometry };
}
const FEATURES: F[] = (NIGERIA.geo.features as F[]).map(rewind);

export function StateMap({ value, color, selected, onSelect, tip, labels = [], height }: {
  value: (state: string) => number | null | undefined;
  color: (v: number) => string;
  selected?: string | null;
  onSelect?: (state: string) => void;
  tip: (state: string) => React.ReactNode;
  labels?: { state: string; text: string }[];
  height?: number;
}) {
  const [ref, width] = useSize<HTMLDivElement>();
  const W = Math.max(width, 280);
  const H = height ?? Math.round(W * 0.8);
  const path = useMemo(() => {
    const proj = d3.geoMercator().fitExtent([[10, 10], [W - 20, H - 20]], { type: "FeatureCollection", features: FEATURES } as never);
    return d3.geoPath(proj);
  }, [W, H]);
  const outline = useMemo(() => FEATURES.map((f) => path(f) ?? "").join(" "), [path]);
  const sel = FEATURES.find((f) => f.properties.state === selected);
  return (
    <div ref={ref} className="chart" style={{ height: H }}>
      {width > 0 && (
        <svg width={W} height={H} role="img" aria-label="Map of Nigerian states">
          {/* hard offset shadow of the whole country */}
          <path d={outline} transform="translate(7,7)" fill="#001011" stroke="#001011" strokeWidth={2.5} />
          {FEATURES.map((f) => {
            const st = f.properties.state;
            const v = value(st);
            const has = v != null && !Number.isNaN(v);
            return (
              <path key={st} d={path(f) ?? ""} fill={has ? color(v as number) : "#E4E5DF"}
                stroke="#001011" strokeWidth={1.2} strokeLinejoin="round"
                style={{ cursor: onSelect ? "pointer" : undefined, transition: "fill .35s" }}
                onPointerMove={(e) => { (e.currentTarget as SVGPathElement).setAttribute("stroke-width", "2.4"); tooltip.show(e, tip(st)); }}
                onPointerLeave={(e) => { (e.currentTarget as SVGPathElement).setAttribute("stroke-width", "1.2"); tooltip.hide(); }}
                onClick={() => onSelect?.(st)} />
            );
          })}
          {sel && <path d={path(sel) ?? ""} fill="none" stroke="#98CE00" strokeWidth={6} strokeLinejoin="round" pointerEvents="none" />}
          {sel && <path d={path(sel) ?? ""} fill="none" stroke="#001011" strokeWidth={2.2} strokeLinejoin="round" pointerEvents="none" />}
          {labels.map((l) => {
            const f = FEATURES.find((q) => q.properties.state === l.state);
            if (!f) return null;
            const [x, y] = path.centroid(f);
            return (
              <g key={l.state} transform={`translate(${x},${y})`} pointerEvents="none">
                <circle r={11} cx={2} cy={2} fill="#001011" />
                <circle r={11} fill="#98CE00" stroke="#001011" strokeWidth={2} />
                <text textAnchor="middle" dy="0.35em" fontSize={11} fontWeight={800} fill="#001011">{l.text}</text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}
