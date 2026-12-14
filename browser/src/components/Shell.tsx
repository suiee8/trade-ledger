import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";

import TidalField from "./TidalField";
import { FlipBrand, SocialFooter } from "./ShellEffects";
import { ROUTE_LABELS, type Route } from "../routes";
import {
  IconAnalytics,
  IconBehavior,
  IconImport,
  IconOverview,
  IconSettings,
  IconSimulator,
  IconTrades,
} from "./icons";

const TOUCH_ONLY = "(pointer: coarse) and (hover: none)";
const GlyphFieldBackground = lazy(() => import("./GlyphFieldBackground"));
const SapphireAurora = lazy(() => import("../shader/SapphireAurora"));

type ShellProps = {
  route: Route;
  busy: boolean;
  onNavigate: (route: Route) => void;
  coachOpen: boolean;
  showCoach: boolean;
  onToggleCoach: () => void;
  filters: ReactNode;
  status: ReactNode;
  children: ReactNode;
};

const NAV: readonly { id: Route; icon: ReactNode }[] = [
  { id: "dashboard", icon: <IconOverview /> },
  { id: "analytics", icon: <IconAnalytics /> },
  { id: "behavior", icon: <IconBehavior /> },
  { id: "simulator", icon: <IconSimulator /> },
  { id: "trades", icon: <IconTrades /> },
  { id: "import", icon: <IconImport /> },
  { id: "settings", icon: <IconSettings /> },
];

export function Shell({
  route,
  busy,
  onNavigate,
  coachOpen,
  showCoach,
  onToggleCoach,
  filters,
  status,
  children,
}: ShellProps) {
  const [shaderReady, setShaderReady] = useState(false);
  const [touchOnly, setTouchOnly] = useState(() => matchMedia(TOUCH_ONLY).matches);

  useEffect(() => {
    const query = matchMedia(TOUCH_ONLY);
    const update = () => setTouchOnly(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (typeof window.requestIdleCallback === "function") {
      const idle = window.requestIdleCallback(() => setShaderReady(true), { timeout: 800 });
      return () => window.cancelIdleCallback(idle);
    }
    const timer = window.setTimeout(() => setShaderReady(true), 120);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="shell" data-route={route} data-coach-open={coachOpen ? "true" : "false"}>
      <a className="skip-link" href="#content">
        Skip to content
      </a>
      <div className={`pulse-bar${busy ? " is-busy" : ""}`} data-busy={busy ? "true" : "false"} />
      <header className="topbar">
        <p className="brand">
          <img src="/favicon.svg" width="25" height="25" alt="" />
          <FlipBrand />
        </p>
        <div className="topbar-center">{filters}</div>
        <div className="topbar-end">
          {status}
          {showCoach && <button
            type="button"
            className={`coach-toggle${coachOpen ? " is-open" : ""}`}
            aria-pressed={coachOpen}
            onClick={onToggleCoach}
          >
            Coach
          </button>}
        </div>
      </header>
      <nav className="rail" aria-label="Primary">
        {NAV.map((item) => (
          <button
            type="button"
            key={item.id}
            className="rail-button"
            aria-label={ROUTE_LABELS[item.id]}
            title={ROUTE_LABELS[item.id]}
            aria-current={route === item.id ? "page" : undefined}
            onClick={() => onNavigate(item.id)}
          >
            {item.icon}
          </button>
        ))}
      </nav>
      <main className="main" id="content" tabIndex={-1}>
        {touchOnly && (
          <div className="shell-ambient" aria-hidden="true">
            <div className="aurora-layer" data-fallback="true" data-render-state="fallback" />
          </div>
        )}
        {!touchOnly && shaderReady && (
          <div className="shell-ambient" aria-hidden="true">
            <Suspense fallback={<div className="aurora-layer" />}>
              <SapphireAurora />
            </Suspense>
          </div>
        )}
        <TidalField />
        {!touchOnly && shaderReady && (
          <Suspense fallback={null}>
            <GlyphFieldBackground />
          </Suspense>
        )}
        {children}
        <SocialFooter />
      </main>
    </div>
  );
}
