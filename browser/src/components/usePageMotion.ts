import { useLayoutEffect, useRef, type MouseEvent } from "react";
import type { Route } from "../routes";

export function usePageMotion(route: Route, journalId?: number) {
  const content = useRef<HTMLElement>(null);
  const wave = useRef<HTMLDivElement>(null);
  const origin = useRef<{ x: number; y: number; time: number } | null>(null);

  // Read the control before navigation scrolls or dismisses the More popover.
  function captureOrigin(event: MouseEvent<HTMLElement>) {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("button");
    if (!button || !event.currentTarget.contains(button)) return;
    const rect = button.getBoundingClientRect();
    origin.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      time: performance.now(),
    };
  }

  useLayoutEffect(() => {
    const point = origin.current;
    origin.current = null;
    if (!point || performance.now() - point.time > 2500) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const ripple = wave.current;
    const page = content.current?.querySelector(
      ":scope > :is(.dashboard, .journal-home, .guide-page)",
    );
    if (motion.matches || !page || !ripple) return;

    // Shared reports stay mounted, so a transition never resets filters.
    const { x, y } = point;
    const bounds = page.getBoundingClientRect();
    const center = `${x - bounds.left}px ${y - bounds.top}px`;
    const radius = Math.hypot(
      Math.max(x, innerWidth - x),
      Math.max(y, innerHeight - y),
    ) + 32;
    const timing = { duration: 480, easing: "cubic-bezier(.2,.72,.2,1)" };
    const reveal = page.animate(
      [
        { clipPath: `circle(24px at ${center})`, opacity: 0.42 },
        { clipPath: `circle(${radius}px at ${center})`, opacity: 1 },
      ],
      timing,
    );
    const settle = page.animate(
      [
        { transformOrigin: center, transform: "scale(.97)" },
        { transformOrigin: center, transform: "scale(1)" },
      ],
      { duration: 540, easing: "cubic-bezier(.16,1,.3,1)" },
    );

    // Scale one small texture in sync with the reveal instead of redrawing it.
    const diameter = ripple.offsetWidth;
    const ring = (r: number) =>
      `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${2 * r / diameter})`;
    const light = ripple.animate(
      [
        { transform: ring(24), opacity: 0.8 },
        { opacity: 0.55, offset: 0.55 },
        { transform: ring(radius), opacity: 0 },
      ],
      timing,
    );
    function stop() {
      reveal.cancel();
      settle.cancel();
      light.cancel();
    }
    motion.addEventListener("change", stop);
    return () => {
      motion.removeEventListener("change", stop);
      stop();
    };
  }, [route, journalId]);

  return { content, wave, captureOrigin };
}
