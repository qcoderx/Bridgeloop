import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { DISTRICT, GLOBAL } from "../data";
import { tooltip } from "../components/ui";
import { simulate } from "../model/transition";
import { run as runEngine } from "../model/engine";
import { plan as planKits } from "../model/kits";
import type { Assumptions, EngineResult, KitParams, KitPlan, TransitionParams, TransitionResult } from "../model/types";

export type PageId = "overview" | "evidence" | "priority" | "nigeria" | "forecast" | "transition" | "engine" | "kits" | "impact" | "method";
export const PAGES: PageId[] = ["overview", "evidence", "priority", "nigeria", "forecast", "transition", "engine", "kits", "impact", "method"];

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

interface Store {
  page: PageId;
  go: (p: PageId, opts?: { country?: string; need?: string }) => void;
  calIso: string;
  setCalIso: (iso: string) => void;
  tparams: TransitionParams;
  setTparams: (f: (p: TransitionParams) => TransitionParams) => void;
  assumptions: Assumptions;
  setAssumptions: (f: (a: Assumptions) => Assumptions) => void;
  kitParams: KitParams;
  setKitParams: (f: (k: KitParams) => KitParams) => void;
  weights: Record<string, number>;
  setWeights: (w: Record<string, number>) => void;
  country: string | null;
  setCountry: (iso: string | null) => void;
  need: string | null;
  setNeed: (id: string | null) => void;
  transition: TransitionResult;
  engine: EngineResult;
  kits: KitPlan;
  scenarioDirty: boolean;
  resetScenario: () => void;
}

const Ctx = createContext<Store | null>(null);

function readHash(): PageId {
  const h = window.location.hash.replace(/^#\/?/, "").split("?")[0] as PageId;
  return PAGES.includes(h) ? h : "overview";
}

function paramsFor(iso: string): TransitionParams {
  const base = clone(DISTRICT.transition_params);
  const cal = DISTRICT.calibration[iso];
  if (cal) {
    base.female_penalty = cal.female_penalty;
    base.affordability_scale = cal.affordability_scale;
  }
  return base;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [page, setPage] = useState<PageId>(readHash);
  const [calIso, setCalIsoRaw] = useState(DISTRICT.calibration_country);
  const [tparams, setTparamsRaw] = useState<TransitionParams>(() => clone(DISTRICT.transition_params));
  const [assumptions, setAssumptionsRaw] = useState<Assumptions>(() => clone(DISTRICT.assumptions));
  const [kitParams, setKitParamsRaw] = useState<KitParams>(() => clone(DISTRICT.kit_params));
  const [weights, setWeights] = useState<Record<string, number>>(() => ({ ...GLOBAL.priority.weights }));
  const [country, setCountry] = useState<string | null>(null);
  const [need, setNeed] = useState<string | null>(null);

  useEffect(() => {
    const on = () => setPage(readHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  const go = useCallback((p: PageId, opts?: { country?: string; need?: string }) => {
    tooltip.hide();
    if (opts?.country) setCountry(opts.country);
    if (opts?.need) setNeed(opts.need);
    window.location.hash = `/${p}`;
    setPage(p);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const setCalIso = useCallback((iso: string) => {
    setCalIsoRaw(iso);
    const cal = DISTRICT.calibration[iso];
    setTparamsRaw((p) => ({ ...p, female_penalty: cal?.female_penalty ?? p.female_penalty,
      affordability_scale: cal?.affordability_scale ?? p.affordability_scale }));
  }, []);

  const transition = useMemo(() => simulate(DISTRICT.district.schools, tparams), [tparams]);
  const engine = useMemo(() => runEngine(DISTRICT.district, transition, assumptions, kitParams), [transition, assumptions, kitParams]);
  const kits = useMemo(() => planKits(DISTRICT.district, transition, kitParams, assumptions), [transition, kitParams, assumptions]);

  const scenarioDirty = useMemo(() => {
    const base = paramsFor(DISTRICT.calibration_country);
    return calIso !== DISTRICT.calibration_country || JSON.stringify(base) !== JSON.stringify(tparams)
      || JSON.stringify(assumptions) !== JSON.stringify(DISTRICT.assumptions)
      || JSON.stringify(kitParams) !== JSON.stringify(DISTRICT.kit_params);
  }, [calIso, tparams, assumptions, kitParams]);

  const resetScenario = useCallback(() => {
    setCalIsoRaw(DISTRICT.calibration_country);
    setTparamsRaw(clone(DISTRICT.transition_params));
    setAssumptionsRaw(clone(DISTRICT.assumptions));
    setKitParamsRaw(clone(DISTRICT.kit_params));
  }, []);

  const value: Store = {
    page, go, calIso, setCalIso, tparams, setTparams: setTparamsRaw, assumptions, setAssumptions: setAssumptionsRaw,
    kitParams, setKitParams: setKitParamsRaw, weights, setWeights, country, setCountry, need, setNeed,
    transition, engine, kits, scenarioDirty, resetScenario,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside provider");
  return s;
}
