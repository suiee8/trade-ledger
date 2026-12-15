import { useEffect, useRef } from "react";

import { paint } from "./paint-wave.mjs";

export default function TidalField() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = ref.current!;
    const field = element.parentElement!;
    const phone = matchMedia("(max-width: 800px)");
    const onScroll = () => field.toggleAttribute("data-scrolled", window.scrollY > 105);
    function syncPhone() {
      window.removeEventListener("scroll", onScroll);
      if (phone.matches) {
        onScroll();
        window.addEventListener("scroll", onScroll, { passive: true });
      } else field.removeAttribute("data-scrolled");
    }
    phone.addEventListener("change", syncPhone);
    syncPhone();
    const observer = new ResizeObserver(() => paint(element));
    observer.observe(element);
    return () => {
      phone.removeEventListener("change", syncPhone);
      window.removeEventListener("scroll", onScroll);
      observer.disconnect();
    };
  }, []);
  return (
    <div className="tidal-field" aria-hidden="true">
      <canvas ref={ref} suppressHydrationWarning />
    </div>
  );
}
