import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import { IconMotion } from "./icons";

// Each slice of the strip is a separately lit glass candlestick. Depth and
// the drop from the top of the scene are independent of the phone's pixels.
const candles = [
  { top: 68, depth: -88, scale: 0.74 },
  { top: 59, depth: -26, scale: 0.93 },
  { top: 64, depth: 4, scale: 0.92 },
  { top: 48, depth: 36, scale: 1.05 },
  { top: 38, depth: 22, scale: 0.91 },
  { top: 52, depth: 48, scale: 1.04 },
  { top: 36, depth: 12, scale: 0.98 },
  { top: 26, depth: -58, scale: 0.8 },
];

export function MarketScene() {
  const scene = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const element = scene.current!;
    const visibility = new IntersectionObserver(([entry]) => {
      element.toggleAttribute("data-offscreen", !entry.isIntersecting);
    });
    visibility.observe(element);
    return () => visibility.disconnect();
  }, []);

  function tilt(event: PointerEvent<HTMLDivElement>) {
    if (
      paused ||
      !event.isPrimary ||
      (event.pointerType === "mouse" && !event.buttons)
    )
      return;
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const offset = (event.clientX - left) / width - 0.5;
    scene.current?.style.setProperty("--turn", `${offset * 32}deg`);
  }

  function release() {
    scene.current?.style.removeProperty("--turn");
  }

  return (
    <div className="intro-art" ref={scene} data-paused={paused}>
      <div
        className="market-depth"
        aria-hidden="true"
        onPointerDown={tilt}
        onPointerMove={tilt}
        onPointerLeave={release}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <div className="market-candles">
          {candles.map(({ top, depth, scale }, index) => (
            <span
              key={index}
              style={
                {
                  "--column": index,
                  "--slice": `${(100 * index) / (candles.length - 1)}%`,
                  top: `${top}%`,
                  transform: `translate3d(-50%, -50%, ${depth}px) scale(${scale})`,
                } as CSSProperties
              }
            />
          ))}
        </div>
      </div>
      <button
        type="button"
        className="motion-toggle"
        aria-label={paused ? "Play animation" : "Pause animation"}
        onClick={() => setPaused(!paused)}
      >
        <IconMotion paused={paused} />
      </button>
    </div>
  );
}
