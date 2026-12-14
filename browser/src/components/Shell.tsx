import { lazy, Suspense, useEffect, useState, type MouseEvent, type ReactNode } from "react";

import TidalField from "./TidalField";
import { FlipBrand, LiquidFilter, SocialFooter } from "./ShellEffects";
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

const LIQUID_CONTROL = ".coach-toggle, .health-badge, .filters-toggle, .filter-bar button";

function animateShellClick(event: MouseEvent<HTMLElement>) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !(event.target instanceof Element)) return;
  const button = event.target.closest<HTMLButtonElement>(LIQUID_CONTROL);
  if (!button || !event.currentTarget.contains(button) || button.disabled) return;

  const bounds = button.getBoundingClientRect();
  const x = event.detail ? event.clientX - bounds.left : bounds.width / 2;
  const y = event.detail ? event.clientY - bounds.top : bounds.height / 2;
  const radius = Math.hypot(Math.max(x, bounds.width - x), Math.max(y, bounds.height - y));
  button.style.setProperty("--liquid-x", `${x}px`);
  button.style.setProperty("--liquid-y", `${y}px`);
  button.style.setProperty("--liquid-radius", `${radius}px`);

  const running = button.getAnimations({ subtree: true }).find(
    (animation) => animation instanceof CSSAnimation && animation.animationName === "shell-liquid-click",
  );
  if (running) {
    running.currentTime = 0;
    return;
  }

  button.dataset.liquidClick = "";
  button.addEventListener("animationend", function clearClick(animation) {
    if (animation.animationName !== "shell-liquid-click") return;
    delete button.dataset.liquidClick;
    button.removeEventListener("animationend", clearClick);
  });
}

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
  const [wideScreen, setWideScreen] = useState(() => matchMedia("(width > 800px)").matches);
  useEffect(() => {
    const screen = matchMedia("(width > 800px)");
    const update = () => setWideScreen(screen.matches);
    screen.addEventListener("change", update);
    return () => screen.removeEventListener("change", update);
  }, []);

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
      <LiquidFilter />
      <a className="skip-link" href="#content">
        Skip to content
      </a>
      <div className={`pulse-bar${busy ? " is-busy" : ""}`} data-busy={busy ? "true" : "false"} />
      <header className="topbar" onClickCapture={animateShellClick}>
        <p className="brand">
          <span className="mark" aria-hidden="true" />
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
        {wideScreen && !touchOnly && shaderReady && (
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
