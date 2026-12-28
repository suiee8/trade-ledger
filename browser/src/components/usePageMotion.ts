import { useLayoutEffect, useRef } from "react";
import type { Route } from "../routes";

const duration = 200;

export function usePageMotion(route: Route, journalId?: number) {
  const content = useRef<HTMLElement>(null);
  const previous = useRef({ route, journalId });
  const lastChange = useRef(-Infinity);

  useLayoutEffect(() => {
    if (previous.current.route === route && previous.current.journalId === journalId) return;
    previous.current = { route, journalId };

    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    if (new URLSearchParams(location.search).get("transition") === "off") return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const page = content.current?.querySelector(
      ":scope > :is(.dashboard, .journal-home, .guide-page)",
    );
    if (motion.matches || !page) return;

    // Shorten repeated taps without ever hiding the incoming journal.
    const now = performance.now();
    const quick = now - lastChange.current < duration;
    lastChange.current = now;
    const entrance = page.animate(
      [
        { opacity: quick ? 0.97 : 0.87, transform: "translateY(" + (quick ? 2 : 6) + "px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      {
        duration: quick ? 120 : duration,
        easing: "cubic-bezier(.22,.68,.32,1)",
      },
    );
    const stop = () => entrance.cancel();
    motion.addEventListener("change", stop);
    return () => {
      motion.removeEventListener("change", stop);
      stop();
    };
  }, [route, journalId]);

  return content;
}
