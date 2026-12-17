import { lazy, Suspense, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";

import { CONFIG, glyphIndex } from "./glyph-field";
import TidalField from "./TidalField";
import { usePhoneLayout } from "./usePhoneLayout";
import { FlipBrand, LiquidFilter, SocialFooter } from "./ShellEffects";
import { ROUTE_LABELS, type Route } from "../routes";
import {
  IconAnalytics,
  IconArrow,
  IconBehavior,
  IconClose,
  IconCoach,
  IconImport,
  IconMore,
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

const icons = {
  dashboard: <IconOverview />,
  analytics: <IconAnalytics />,
  behavior: <IconBehavior />,
  simulator: <IconSimulator />,
  trades: <IconTrades />,
  import: <IconImport />,
  settings: <IconSettings />,
};
type Destination = keyof typeof icons;
const NAV = Object.keys(icons) as Destination[];
const DOCK: Destination[] = ["dashboard", "analytics", "import", "trades"];
const MORE: Destination[] = ["behavior", "simulator", "settings"];

function MobileNavigation({ route, onNavigate }: Pick<ShellProps, "route" | "onNavigate">) {
  const menu = useRef<HTMLDialogElement>(null);
  const phone = usePhoneLayout();
  const inMenu = MORE.some(id => id === route);
  useEffect(() => {
    menu.current?.close();
  }, [phone, route]);

  return (
    <>
      <nav className="mobile-dock" aria-label="Primary">
        {DOCK.map(id => (
          <button
            key={id}
            type="button"
            onClick={() => onNavigate(id)}
            aria-current={route === id ? "page" : undefined}
          >
            {icons[id]}
            {id === "dashboard" ? "Home" : ROUTE_LABELS[id]}
          </button>
        ))}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label="More"
          className={inMenu ? "is-current" : undefined}
          onClick={() => menu.current?.showModal()}
        >
          <IconMore />
          More
        </button>
      </nav>
      <dialog
        ref={menu}
        className="more-menu"
        aria-labelledby="more-title"
        onClick={event => {
          if (event.target === event.currentTarget) menu.current?.close();
        }}
      >
        <section>
          <header className="row">
            <h2 id="more-title">More tools</h2>
            <button aria-label="Close menu" onClick={() => menu.current?.close()}>
              <IconClose />
            </button>
          </header>
          {MORE.map(id => (
            <button
              key={id}
              aria-current={route === id ? "page" : undefined}
              onClick={() => {
                menu.current?.close();
                onNavigate(id);
              }}
            >
              {icons[id]}
              {ROUTE_LABELS[id]}
              <IconArrow />
            </button>
          ))}
        </section>
      </dialog>
    </>
  );
}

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
          {showCoach && <button
            type="button"
            className={`coach-toggle${coachOpen ? " is-open" : ""}`}
            aria-pressed={coachOpen}
            onClick={onToggleCoach}
          >
            <IconCoach />
            Coach
          </button>}
        </div>
      </header>
      <nav className="rail" aria-label="Primary">
        {NAV.map((id) => (
          <button
            type="button"
            key={id}
            className="rail-button"
            aria-label={ROUTE_LABELS[id]}
            title={ROUTE_LABELS[id]}
            aria-current={route === id ? "page" : undefined}
            onClick={() => onNavigate(id)}
          >
            {icons[id]}
          </button>
        ))}
      </nav>
      <MobileNavigation route={route} onNavigate={onNavigate} />
      <main className="main" id="content" tabIndex={-1}>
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
