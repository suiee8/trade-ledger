import { useEffect, useRef } from "react";
import TidalField from "./TidalField";

const glyphs = Array.from("ΣΔ±π∞∂×≈÷λ∫θ√%α");
const points = [
  [6, 22],
  [21, 9],
  [35, 25],
  [58, 8],
  [77, 17],
  [92, 34],
  [13, 75],
  [29, 63],
  [44, 84],
  [65, 74],
  [83, 87],
  [94, 66],
];

// Only animate the small symbols. The particle surface is painted once per size.
export function PhoneWave({ footer = false }: { footer?: boolean }) {
  const field = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = field.current!;
    const symbols = Array.from(el.querySelectorAll("span"));
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let timer: number | undefined;
    let tick = 0;
    let visible = false;
    function cycle(i: number) {
      const node = symbols[i];
      const index = glyphs.indexOf(node.textContent ?? "");
      node.textContent = glyphs[(index + 1 + (i % 5)) % glyphs.length];
      node.animate(
        [
          { opacity: 0.95, transform: "translateY(-4px) scale(1.28)" },
          { opacity: 0.48, transform: "none" },
        ],
        { duration: 960, easing: "ease-out" },
      );
    }
    function update() {
      clearInterval(timer);
      if (visible && !motion.matches)
        timer = window.setInterval(
          () => cycle((tick++ * 5) % symbols.length),
          1050,
        );
    }
    function touch(e: PointerEvent) {
      if (motion.matches) return;
      const rect = el.getBoundingClientRect();
      const x = ((e.clientX - rect.left) * 100) / rect.width,
        y = ((e.clientY - rect.top) * 100) / rect.height;
      points.forEach(([a, b], i) => {
        if (Math.hypot(a - x, ((b - y) * rect.height) / rect.width) < 29)
          cycle(i);
      });
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(el);
    motion.addEventListener("change", update);
    el.addEventListener("pointerdown", touch, { passive: true });
    return () => {
      observer.disconnect();
      clearInterval(timer);
      motion.removeEventListener("change", update);
      el.removeEventListener("pointerdown", touch);
    };
  }, []);
  return (
    <div
      ref={field}
      aria-hidden="true"
      className={"phone-wave" + (footer ? " wave-end" : "")}
    >
      <TidalField inline />
      {points.map(([x, y], i) => (
        <span
          key={i}
          style={{ left: x + "%", top: y + "%", fontSize: 13 + (i % 4) * 2 }}
        >
          {glyphs[i]}
        </span>
      ))}
    </div>
  );
}
