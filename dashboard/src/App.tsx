import { StoreProvider, useStore, type PageId } from "./lib/store";
import { Icon, Logo } from "./components/Icon";
import { TooltipLayer } from "./components/ui";
import { META } from "./data";
import { Overview } from "./pages/Overview";
import { Evidence } from "./pages/Evidence";
import { Priority } from "./pages/Priority";
import { Nigeria } from "./pages/Nigeria";
import { Forecast } from "./pages/Forecast";
import { Transition } from "./pages/Transition";
import { Engine } from "./pages/Engine";
import { Kits } from "./pages/Kits";
import { Impact } from "./pages/Impact";
import { Method } from "./pages/Method";

const NAV: { group: string; items: { id: PageId; label: string; icon: string }[] }[] = [
  { group: "Brief", items: [{ id: "overview", label: "Overview", icon: "overview" }] },
  {
    group: "Global intelligence", items: [
      { id: "evidence", label: "Global evidence", icon: "globe" },
      { id: "priority", label: "Priority index", icon: "target" },
      { id: "nigeria", label: "Nigeria states", icon: "map" },
      { id: "forecast", label: "Transition forecast", icon: "trend" },
    ],
  },
  {
    group: "District decisions", items: [
      { id: "transition", label: "Transition scenario", icon: "route" },
      { id: "engine", label: "Decision engine", icon: "loop" },
      { id: "kits", label: "SDG 12 kits", icon: "leaf" },
    ],
  },
  {
    group: "Accountability", items: [
      { id: "impact", label: "Impact & audit", icon: "shield" },
      { id: "method", label: "Methodology", icon: "book" },
    ],
  },
];

function Shell() {
  const { page, go } = useStore();
  let n = 0;
  const pageEl = {
    overview: <Overview />, evidence: <Evidence />, priority: <Priority />, nigeria: <Nigeria />, forecast: <Forecast />,
    transition: <Transition />, engine: <Engine />, kits: <Kits />, impact: <Impact />, method: <Method />,
  }[page];
  return (
    <div className="shell">
      <aside className="sidebar">
        <a className="brand" href="#/overview" onClick={(e) => { e.preventDefault(); go("overview"); }}>
          <Logo />
          <div className="brand-name">BridgeLoop</div>
        </a>
        <nav className="nav" aria-label="Sections">
          {NAV.map((g) => (
            <div key={g.group}>
              <div className="nav-label">{g.group}</div>
              {g.items.map((it) => {
                n += 1;
                return (
                  <button key={it.id} className={`nav-item ${page === it.id ? "active" : ""}`} onClick={() => go(it.id)}
                    aria-current={page === it.id ? "page" : undefined}>
                    <Icon name={it.icon} size={18} />
                    {it.label}
                    <span className="nav-num">{String(n).padStart(2, "0")}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="sdg-pills"><span className="sdg-pill s4">SDG 4</span><span className="sdg-pill s12">SDG 12</span></div>
          <span className="mono" style={{ fontSize: 10.5, opacity: 0.5 }}>v{META.version}</span>
        </div>
      </aside>
      <div className="mobile-bar">
        <Logo size={30} />
        {NAV.flatMap((g) => g.items).map((it) => (
          <button key={it.id} className={`nav-item ${page === it.id ? "active" : ""}`} onClick={() => go(it.id)}>{it.label}</button>
        ))}
      </div>
      <main className="main">
        <div className="page" key={page}>{pageEl}</div>
      </main>
      <TooltipLayer />
    </div>
  );
}

export function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
