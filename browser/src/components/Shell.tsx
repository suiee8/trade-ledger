import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";

import { CONFIG, glyphIndex } from "./glyph-field";
import TidalField from "./TidalField";
import { FlipBrand, LiquidFilter, SocialFooter } from "./ShellEffects";
import { ROUTE_LABELS, type Route } from "../routes";
import {
  IconAnalytics,
  IconBehavior,
  IconCoach,
  IconImport,
  IconOverview,
  IconSettings,
  IconSimulator,
  IconTrades,
} from "./icons";

const TOUCH_ONLY = "(pointer: coarse) and (hover: none)";
const GlyphFieldBackground = lazy(() => import("./GlyphFieldBackground"));
const SapphireAurora = lazy(() => import("../shader/SapphireAurora"));

// A tiled first frame while the interactive desktop canvas starts.
const { cell, glyphs, fontSize } = CONFIG;
const tiles = Array.from({ length: 20 }, (_, i) => i);
const grid = (
  <svg className="initial-grid" aria-hidden="true">
    <defs>
      <pattern id="initial-grid" patternUnits="userSpaceOnUse"
        x={-cell / 2} y={-cell / 2} width={cell * tiles.length} height={cell * tiles.length}>
        {tiles.map(j => (
          <text key={j} x={tiles.map(i => (i + 0.5) * cell).join(" ")}
            y={(j + 0.5) * cell} dominantBaseline="central" textAnchor="middle"
            fill="currentColor" fontSize={fontSize}>
            {tiles.map(i => glyphs[glyphIndex(i, j, 0)]).join("")}
          </text>
        ))}
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#initial-grid)" />
  </svg>
);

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

const MORE = NAV.filter(({ id }) => !["dashboard", "analytics", "trades"].includes(id));

const LIQUID_CONTROL = ".health-badge, .filters-toggle, .filter-bar button";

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
  const content = useRef<HTMLElement>(null);
  const previousRoute = useRef(route);
  useLayoutEffect(() => {
    if (previousRoute.current === route) return;
    previousRoute.current = route;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // Report tabs share a mounted dashboard. Animate it without resetting filters.
    const page = content.current?.querySelector(
      ":scope > :is(.dashboard, .journal-home, .guide-page)",
    );
    const entrance = page?.animate(
      [
        { opacity: 0.45, transform: "translateY(12px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 340, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
    return () => entrance?.cancel();
  }, [route]);

  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const screen = matchMedia("(width > 800px)");
    const touch = matchMedia(TOUCH_ONLY);
    const update = () => setDesktop(screen.matches && !touch.matches);
    update();
    screen.addEventListener("change", update);
    touch.addEventListener("change", update);
    return () => {
      screen.removeEventListener("change", update);
      touch.removeEventListener("change", update);
    };
  }, []);

  const ambient = <div className="aurora-layer" data-fallback="true" data-render-state="fallback" />;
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
        </div>
      </header>
      <nav className="rail" aria-label="Primary">
        {NAV.map((item) => (
          <button
            type="button"
            key={item.id}
            className={MORE.includes(item) ? "rail-button secondary-route" : "rail-button"}
            aria-label={ROUTE_LABELS[item.id]}
            title={ROUTE_LABELS[item.id]}
            aria-current={route === item.id ? "page" : undefined}
            onClick={() => onNavigate(item.id)}
          >
            {item.icon}
          </button>
        ))}
        {showCoach && (
          <button
            type="button"
            className="rail-button"
            aria-label="Coach"
            title="Coach"
            aria-expanded={coachOpen}
            onClick={onToggleCoach}
          >
            <IconCoach />
          </button>
        )}
        <button
          type="button"
          className="rail-button more-toggle"
          aria-label="More"
          popoverTarget="more-routes"
          data-active={MORE.some(({ id }) => id === route)}
        >
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            {[5, 12, 19].map(x => <circle key={x} cx={x} cy="12" r="2" />)}
          </svg>
        </button>
        <div id="more-routes" popover="auto">
          {MORE.map(({ id, icon }) => (
            <button
              type="button"
              key={id}
              aria-current={route === id ? "page" : undefined}
              popoverTarget="more-routes"
              popoverTargetAction="hide"
              onClick={() => onNavigate(id)}
            >
              {icon}
              {ROUTE_LABELS[id]}
            </button>
          ))}
        </div>
      </nav>
      <main ref={content} className="main" id="content" tabIndex={-1}>
        <div className="shell-ambient" aria-hidden="true">
          {desktop ? <Suspense fallback={ambient}><SapphireAurora /></Suspense> : ambient}
        </div>
        <TidalField />
        {grid}
        {desktop && (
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
