import { useEffect, useRef, useState } from "react";
import * as d3 from "d3";
import { feature } from "topojson-client";
import type { Feature, Geometry, MultiPolygon, Polygon } from "geojson";
import { WORLD } from "../data";
import { tooltip, useSize } from "../components/ui";

type F = Feature<Geometry, { iso3: string; name: string }>;
const FEATURES: F[] = (feature(WORLD, WORLD.objects.countries) as unknown as { features: F[] }).features
  .filter((f) => f.properties.name !== "Antarctica");

// centroid of the largest polygon (so France sits in Europe, not the Atlantic)
const CENTROID = new Map<string, [number, number]>();
for (const f of FEATURES) {
  let target: Feature = f as Feature;
  if (f.geometry.type === "MultiPolygon") {
    const polys = (f.geometry as MultiPolygon).coordinates.map((c) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: c } as Polygon }) as Feature);
    target = polys.reduce((a, b) => (d3.geoArea(b) > d3.geoArea(a) ? b : a));
  }
  CENTROID.set(f.properties.iso3, d3.geoCentroid(target) as [number, number]);
}
const GRATICULE = d3.geoGraticule10();
const SPHERE = { type: "Sphere" } as const;

export const FOCUS: Record<string, [number, number]> = {
  Africa: [-18, -2], Asia: [-90, -22], Americas: [72, -8], Europe: [-15, -48],
};

export interface Spike { iso: string; value: number; color: string }

export function Globe({ value, color, spikes, selected, onSelect, tip, height = 460, focus }: {
  value: (iso: string) => number | null | undefined;
  color: (v: number) => string;
  spikes: Spike[];
  selected?: string | null;
  onSelect?: (iso: string) => void;
  tip: (iso: string, name: string) => React.ReactNode;
  height?: number;
  focus?: string;
}) {
  const [wrap, width] = useSize<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const rot = useRef<[number, number, number]>([-18, -6, 0]);
  const drag = useRef<{ x: number; y: number; r: [number, number, number]; moved: boolean } | null>(null);
  const hover = useRef<string | null>(null);
  const idleUntil = useRef(0);
  const anim = useRef<{ from: [number, number, number]; to: [number, number, number]; t0: number } | null>(null);
  const props = useRef({ value, color, spikes, selected });
  props.current = { value, color, spikes, selected };
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const W = Math.max(width, 280);
  const H = height;
  const R = Math.min(W / 2.55, (H - 80) / 2);
  const C: [number, number] = [W / 2 - 4, H / 2 + 22];

  // animate to a region
  useEffect(() => {
    if (!focus || !FOCUS[focus]) return;
    const [l, p] = FOCUS[focus];
    anim.current = { from: [...rot.current] as [number, number, number], to: [l, p, 0], t0: performance.now() };
    idleUntil.current = performance.now() + 6000;
  }, [focus]);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv || width === 0) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = W * dpr;
    cv.height = H * dpr;
    cv.style.width = `${W}px`;
    cv.style.height = `${H}px`;
    const ctx = cv.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const proj = d3.geoOrthographic().scale(R).translate(C).clipAngle(90).precision(0.6);
    const path = d3.geoPath(proj, ctx);
    let raf = 0;
    let last = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      if (anim.current) {
        const k = Math.min(1, (now - anim.current.t0) / 900);
        const e = d3.easeCubicInOut(k);
        const i = d3.interpolate(anim.current.from, anim.current.to);
        rot.current = i(e) as [number, number, number];
        if (k >= 1) anim.current = null;
      } else if (!drag.current && !pausedRef.current && now > idleUntil.current) {
        rot.current = [rot.current[0] + dt * 0.006, rot.current[1], 0];
      }
      proj.rotate(rot.current);
      const { value: val, color: col, spikes: sp, selected: sel } = props.current;

      ctx.clearRect(0, 0, W, H);
      // hard offset shadow + globe disc
      ctx.beginPath(); ctx.arc(C[0] + 9, C[1] + 9, R, 0, Math.PI * 2); ctx.fillStyle = "#001011"; ctx.fill();
      ctx.beginPath(); path(SPHERE as never); ctx.fillStyle = "#FFFFFC"; ctx.fill();
      ctx.beginPath(); path(GRATICULE); ctx.strokeStyle = "#E4E5DF"; ctx.lineWidth = 0.8; ctx.stroke();

      for (const f of FEATURES) {
        const v = val(f.properties.iso3);
        ctx.beginPath(); path(f);
        ctx.fillStyle = v != null && !Number.isNaN(v) ? col(v) : "#E4E5DF";
        ctx.fill();
        ctx.strokeStyle = "#FFFFFC"; ctx.lineWidth = 0.6; ctx.stroke();
      }
      for (const iso of [hover.current, sel]) {
        if (!iso) continue;
        const f = FEATURES.find((q) => q.properties.iso3 === iso);
        if (!f) continue;
        ctx.beginPath(); path(f); ctx.strokeStyle = "#001011"; ctx.lineWidth = iso === sel ? 2.2 : 1.6; ctx.stroke();
      }

      ctx.beginPath(); path(SPHERE as never); ctx.strokeStyle = "#001011"; ctx.lineWidth = 2.5; ctx.stroke();

      // priority spikes: radial extrusion, sorted back-to-front
      const centre: [number, number] = [-rot.current[0], -rot.current[1]];
      const vis = sp.map((s) => {
        const c = CENTROID.get(s.iso);
        if (!c) return null;
        const d = d3.geoDistance(c, centre);
        if (d > Math.PI / 2 - 0.04) return null;
        const p = proj(c);
        if (!p) return null;
        // oblique projection of the radial extrusion: the toward-viewer part (nz) reads as height
        const len = R * (0.06 + 0.34 * Math.pow(s.value / 100, 2.2));
        const nx = (p[0] - C[0]) / R;
        const ny = (p[1] - C[1]) / R;
        const nz = Math.cos(d);
        return { s, p, d, top: [p[0] + len * nx * 0.65, p[1] + len * ny * 0.65 - len * nz * 0.8] as [number, number] };
      }).filter(Boolean) as { s: Spike; p: [number, number]; d: number; top: [number, number] }[];
      vis.sort((a, b) => b.d - a.d);
      for (const v of vis) {
        const hot = v.s.iso === hover.current || v.s.iso === sel;
        ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(v.p[0], v.p[1]); ctx.lineTo(v.top[0], v.top[1]);
        ctx.strokeStyle = "#001011"; ctx.lineWidth = hot ? 6.5 : 5; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(v.p[0], v.p[1]); ctx.lineTo(v.top[0], v.top[1]);
        ctx.strokeStyle = v.s.color; ctx.lineWidth = hot ? 3.5 : 2.4; ctx.stroke();
        ctx.beginPath(); ctx.arc(v.top[0], v.top[1], hot ? 6 : 4.5, 0, Math.PI * 2);
        ctx.fillStyle = v.s.color; ctx.fill(); ctx.strokeStyle = "#001011"; ctx.lineWidth = 2; ctx.stroke();
        ctx.beginPath(); ctx.arc(v.p[0], v.p[1], 2.2, 0, Math.PI * 2); ctx.fillStyle = "#001011"; ctx.fill();
      }

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const pick = (e: PointerEvent): { iso: string; name: string } | null => {
      const r = cv.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      if (Math.hypot(x - C[0], y - C[1]) > R) return null;
      const ll = proj.invert?.([x, y]);
      if (!ll) return null;
      const f = FEATURES.find((q) => d3.geoContains(q, ll));
      return f ? { iso: f.properties.iso3, name: f.properties.name } : null;
    };
    const down = (e: PointerEvent) => {
      drag.current = { x: e.clientX, y: e.clientY, r: [...rot.current] as [number, number, number], moved: false };
      anim.current = null;
      cv.setPointerCapture(e.pointerId);
      cv.style.cursor = "grabbing";
    };
    const move = (e: PointerEvent) => {
      if (drag.current) {
        const dx = e.clientX - drag.current.x;
        const dy = e.clientY - drag.current.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) drag.current.moved = true;
        const k = 75 / R;
        rot.current = [drag.current.r[0] + dx * k, Math.max(-70, Math.min(70, drag.current.r[1] - dy * k)), 0];
        tooltip.hide();
        return;
      }
      const hit = pick(e);
      hover.current = hit?.iso ?? null;
      cv.style.cursor = hit ? "pointer" : "grab";
      if (hit) { idleUntil.current = performance.now() + 2500; tooltip.show(e, tip(hit.iso, hit.name)); } else tooltip.hide();
    };
    const up = (e: PointerEvent) => {
      const d = drag.current;
      drag.current = null;
      cv.style.cursor = "grab";
      idleUntil.current = performance.now() + 3000;
      if (d && !d.moved) { const hit = pick(e); if (hit) onSelect?.(hit.iso); }
    };
    const leave = () => { hover.current = null; tooltip.hide(); };
    cv.addEventListener("pointerdown", down);
    cv.addEventListener("pointermove", move);
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointerleave", leave);
    return () => {
      tooltip.hide();
      cancelAnimationFrame(raf);
      cv.removeEventListener("pointerdown", down);
      cv.removeEventListener("pointermove", move);
      cv.removeEventListener("pointerup", up);
      cv.removeEventListener("pointerleave", leave);
    };
  }, [W, H, R, width]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={wrap} className="chart" style={{ height: H, touchAction: "none" }}>
      <canvas ref={canvas} role="img" aria-label="3D globe of the Education Priority Index. Drag to rotate." style={{ display: "block", cursor: "grab" }} />
      <button className="btn sm" style={{ position: "absolute", left: 0, bottom: 0 }} onClick={() => setPaused((p) => !p)}>
        {paused ? "Spin" : "Pause"}
      </button>
    </div>
  );
}
