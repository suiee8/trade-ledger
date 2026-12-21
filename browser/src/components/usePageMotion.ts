import { useLayoutEffect, useRef } from "react";
import type { Route } from "../routes";

const duration = 240;

export function usePageMotion(route: Route, journalId?: number) {
  const content = useRef<HTMLElement>(null);
  const previous = useRef({ route, journalId });
  const fadeStart = useRef(-Infinity);

  useLayoutEffect(() => {
    if (previous.current.route === route && previous.current.journalId === journalId) return;
    previous.current = { route, journalId };

    if (new URLSearchParams(location.search).get("transition") === "off") return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const page = content.current?.querySelector(
      ":scope > :is(.dashboard, .journal-home, .guide-page)",
    );
    if (motion.matches || !page) return;

    // Keep one fade timeline across quick taps so the screen never pulses.
    const now = performance.now();
    if (now - fadeStart.current >= duration) fadeStart.current = now;
    const fade = page.animate(
      [{ opacity: 0.4 }, { opacity: 1 }],
      {
        duration,
        delay: fadeStart.current - now,
        easing: "cubic-bezier(.22,.68,.32,1)",
      },
    );
    const stop = () => fade.cancel();
    motion.addEventListener("change", stop);
    return () => {
      motion.removeEventListener("change", stop);
      stop();
    };
  }, [route, journalId]);

  return content;
}
