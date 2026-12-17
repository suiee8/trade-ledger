import { useEffect, useRef } from "react";

import { paint } from "./paint-wave.mjs";

export default function TidalField() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = ref.current!;
    const observer = new ResizeObserver(() => paint(element));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="tidal-field" aria-hidden="true">
      <canvas ref={ref} suppressHydrationWarning />
    </div>
  );
}
