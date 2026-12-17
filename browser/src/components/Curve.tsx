import {
  useId,
  useMemo,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import type { Trade } from "../analysis";

const number = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function Curve({
  rows,
  values,
  comparison,
  label = "Cumulative P&L",
  axis = false,
  drawdown = false,
}: {
  rows: Trade[];
  values: number[];
  comparison?: number[];
  label?: string;
  axis?: boolean;
  drawdown?: boolean;
}) {
  const gradient = useId();
  const [point, setPoint] = useState<number | null>(null);
  const { path, y, reference, min, max } = useMemo(() => {
    const min = values.reduce(
        (a, b) => Math.min(a, b),
        comparison?.reduce((a, b) => Math.min(a, b), 0) ?? 0,
      ),
      max = values.reduce(
        (a, b) => Math.max(a, b),
        comparison?.reduce((a, b) => Math.max(a, b), 0) ?? 0,
      );
    const y = (v: number) => 180 - (160 * (v - min)) / (max - min || 1);
    function line(values: number[]) {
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
        for (const i of new Set([
          Math.min(lo, hi),
          Math.max(lo, hi),
          end - 1,
        ])) {
          path +=
            "L" +
            ((900 * i) / (values.length - 1)).toFixed(2) +
            " " +
            y(values[i]).toFixed(2);
        }
      }
      return path;
    }
    return {
      path: line(values),
      y,
      min,
      max,
      reference: comparison && line(comparison),
    };
  }, [values, comparison]);
  const i = Math.min(rows.length, point ?? rows.length);
  if (!rows.length)
    return (
      <p className="muted">
        No matching trades. Change a filter to see the curve.
      </p>
    );
  const pos = (100 * i) / rows.length;
  const result =
    number.format(values[i]) +
    (comparison ? " / " + number.format(comparison[i]) : "");
  const date = i ? rows[i - 1].date.slice(0, 10) : "Start";
  function inspect(event: PointerEvent<HTMLInputElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    setPoint(
      Math.max(
        0,
        Math.min(
          rows.length,
          Math.round((rows.length * (event.clientX - left)) / width),
        ),
      ),
    );
  }
  return (
    <div className={drawdown ? "curve loss-curve" : "curve"}>
      <svg
        role="img"
        aria-label={label + " by closing order"}
        viewBox="0 0 900 200"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
            <stop
              stopColor={drawdown ? "#ff7081" : "#417aff"}
              stopOpacity=".55"
            />
            <stop
              offset="1"
              stopColor={drawdown ? "#ec4860" : "#2c5fff"}
              stopOpacity=".015"
            />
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
        <path
          fill={"url(#" + gradient + ")"}
          d={path + (drawdown ? "L900 " + y(0) + "H0Z" : "L900 200H0Z")}
        />
        <path
          fill="none"
          stroke={drawdown ? "#ff8592" : "#82afff"}
          strokeWidth="1.9"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          d={path}
        />
        {reference && (
          <path
            fill="none"
            stroke="#e2b787"
            strokeWidth="1.6"
            vectorEffect="non-scaling-stroke"
            d={reference}
          />
        )}
      </svg>
      {axis && (
        <div className="axis">
          <span>{number.format(max)}</span>
          <span>{number.format((max + min) / 2)}</span>
          <span>{number.format(min)}</span>
        </div>
      )}
      <span
        className="curve-dot"
        style={{ left: pos + "%", top: y(values[i]) / 2 + "%" }}
      />
      {point !== null && (
        <div
          className="probe"
          data-low={y(values[i]) < 100}
          style={{ "--position": pos + "%" } as CSSProperties}
        >
          <output style={pos > 50 ? { right: 6 } : { left: 6 }}>
            {date} · {result}
          </output>
        </div>
      )}
      <input
        aria-label={"Inspect " + label + " by trade"}
        type="range"
        min={0}
        max={rows.length}
        value={i}
        aria-valuetext={`${date}, after ${i} trades, ${result}`}
        onChange={(e) => setPoint(+e.target.value)}
        onFocus={() => setPoint((current) => current ?? i)}
        onBlur={() => setPoint(null)}
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse") {
            e.preventDefault();
            e.currentTarget.focus({ preventScroll: true });
            inspect(e);
          }
        }}
        onPointerMove={inspect}
        onPointerCancel={() => setPoint(null)}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setPoint(null);
        }}
      />
    </div>
  );
}
