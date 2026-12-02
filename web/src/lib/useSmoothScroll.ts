import "lenis/dist/lenis.css";

import { useEffect } from "react";
import type Lenis from "lenis";

export function useSmoothScroll() {
  useEffect(() => {
    const enabled = window.matchMedia("(prefers-reduced-motion: no-preference) and (any-pointer: fine)");
    let scroll: Lenis | undefined;
    let disposed = false;

    function sync() {
      if (!enabled.matches) {
        scroll?.destroy();
        scroll = undefined;
        return;
      }

      void import("lenis").then(({ default: SmoothScroll }) => {
        if (disposed || !enabled.matches || scroll) return;
        scroll = new SmoothScroll({
          autoRaf: true,
          allowNestedScroll: true,
          stopInertiaOnNavigate: true,
          prevent: (node) => node.matches("dialog, .coach-drawer, input, select, textarea, [contenteditable]"),
          virtualScroll: ({ event }) => !event.defaultPrevented,
        });
      }).catch(() => {
        // Native scrolling is available if the optional chunk fails to load.
      });
    }

    enabled.addEventListener("change", sync);
    sync();
    return () => {
      disposed = true;
      enabled.removeEventListener("change", sync);
      scroll?.destroy();
    };
  }, []);
}
