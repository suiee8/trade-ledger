import { useId, useMemo, useState } from "react";
import type { Trade } from "../analysis";

const number = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function Curve({ rows, values }: { rows: Trade[]; values: number[] }) {
  const gradient = useId();
  const [point, setPoint] = useState<number | null>(null);
  const { path, y } = useMemo(() => {
    const min = values.reduce((a, b) => Math.min(a, b), 0),
      max = values.reduce((a, b) => Math.max(a, b), 0);
    const y = (v: number) => 180 - (160 * (v - min)) / (max - min || 1);
    // Preserve the extremes of each pixel bucket even on very large journals.
    const step = Math.max(1, Math.ceil(values.length / 1600));
    let path = "M0 " + y(values[0]);
    for (let start = 1; start < values.length; start += step) {
      const end = Math.min(start + step, values.length);
      let lo = start,
        hi = start;
      for (let i = start + 1; i < end; i++) {
        if (values[i] < values[lo]) lo = i;
        if (values[i] > values[hi]) hi = i;
      }
      for (const i of new Set([Math.min(lo, hi), Math.max(lo, hi), end - 1])) {
        path +=
          "L" +
          ((900 * i) / (values.length - 1)).toFixed(2) +
          " " +
          y(values[i]).toFixed(2);
      }
    }
    return { path, y };
  }, [values]);
  const i = Math.min(rows.length, point ?? rows.length);
  if (!rows.length)
    return (
      <p className="muted">
        No matching trades. Change a filter to see the curve.
      </p>
    );
  const pos = (100 * i) / rows.length;
  return (
    <div className="curve">
      <svg
        role="img"
        aria-label="Cumulative profit and loss by closing order"
        viewBox="0 0 900 200"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="#417aff" stopOpacity=".55" />
            <stop offset="1" stopColor="#2c5fff" stopOpacity=".015" />
          </linearGradient>
        </defs>
        {[20, 60, 100, 140, 180].map((v) => (
          <path
            key={v}
            stroke="#aac4ff20"
            strokeDasharray="4 6"
            d={"M0 " + v + "h900"}
          />
        ))}
        <path stroke="#adc2ff60" d={"M0 " + y(0) + "h900"} />
        <path fill={"url(#" + gradient + ")"} d={path + "L900 200H0Z"} />
        <path
          fill="none"
          stroke="#78a5ff"
          strokeWidth="1.9"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          d={path}
        />
      </svg>
      <span
        className="curve-dot"
        style={{ left: pos + "%", top: y(values[i]) / 2 + "%" }}
      />
      {point !== null && (
        <div className="probe" style={{ left: pos + "%" }}>
          <output style={pos > 50 ? { right: 6 } : { left: 6 }}>
            {i ? rows[i - 1].date.slice(0, 10) : "Start"} ·{" "}
            {number.format(values[i])}
          </output>
        </div>
      )}
      <input
        aria-label="Inspect cumulative P&L by trade"
        type="range"
        min={0}
        max={rows.length}
        value={i}
        aria-valuetext={`After ${i} trades, ${number.format(values[i])}`}
        onChange={(e) => setPoint(+e.target.value)}
        onFocus={() => setPoint(i)}
        onBlur={() => setPoint(null)}
        onPointerMove={(e) => {
          const b = e.currentTarget.getBoundingClientRect();
          setPoint(
            Math.max(
              0,
              Math.round((rows.length * (e.clientX - b.left)) / b.width),
            ),
          );
        }}
        onPointerLeave={() => setPoint(null)}
      />
    </div>
  );
}
