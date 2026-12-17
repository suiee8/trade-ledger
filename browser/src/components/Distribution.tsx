import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import type { Trade } from "../analysis";
import { fan, day } from "../performance";
import { Figures, Panel, fmt, pct, type ReportProps } from "./ReportUI";

export function Distribution({ rows, inspect }: ReportProps) {
  const [r, setR] = useState(false);
  const [minValue, setMinValue] = useState(""),
    [maxValue, setMaxValue] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState<number[]>();
  const origin = useRef<number[] | null>(null);
  const priorBox = useRef<number[] | undefined>(undefined);
  const [hover, setHover] = useState("");
  const { points, low, high } = useMemo(() => {
    const all = rows.flatMap((t) => {
      const value = r ? t.r : t.pnl;
      return value === undefined
        ? []
        : [{ t, value, time: Date.parse(t.date) }];
    });
    const low = all.reduce((a, p) => Math.min(a, p.value), 0),
      high = all.reduce((a, p) => Math.max(a, p.value), 0);
    const first = all[0]?.time,
      last = all.at(-1)?.time ?? first;
    return {
      low,
      high,
      points: all.map((p) => ({
        ...p,
        x:
          first === last
            ? 0.5
            : 0.01 + (0.98 * (p.time - first)) / (last - first),
        y: 0.05 + (0.9 * (high - p.value)) / (high - low || 1),
      })),
    };
  }, [rows, r]);
  useEffect(() => {
    const el = canvas.current!;
    const render = () => {
      const w = (el.width = el.clientWidth * 2),
        h = (el.height = el.clientHeight * 2);
      const ctx = el.getContext("2d")!;
      ctx.fillStyle = "#475268";
      ctx.fillRect(0, h * (0.05 + (0.9 * high) / (high - low || 1)), w, 2);
      for (const p of points) {
        ctx.fillStyle = p.value < 0 ? "#f48f80ab" : "#53cfbaab";
        ctx.beginPath();
        ctx.arc(w * p.x, h * p.y, points.length > 4000 ? 3 : 5, 0, 2 * Math.PI);
        ctx.fill();
      }
    };
    const observer = new ResizeObserver(render);
    observer.observe(el);
    return () => observer.disconnect();
  }, [points, low, high]);
  const position = (e: PointerEvent<HTMLCanvasElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const unit = (v: number) => Math.max(0, Math.min(1, v));
    return [
      unit((e.clientX - b.left) / b.width),
      unit((e.clientY - b.top) / b.height),
    ];
  };
  const selected = useMemo(
    () =>
      points
        .filter(
          (p) =>
            (!box ||
              (p.x >= box[0] &&
                p.x <= box[2] &&
                p.y >= box[1] &&
                p.y <= box[3])) &&
            (!minValue || p.value >= +minValue) &&
            (!maxValue || p.value <= +maxValue),
        )
        .map((p) => p.t),
    [points, box, minValue, maxValue],
  );
  function clear() {
    setMinValue("");
    setMaxValue("");
    setBox(undefined);
    setHover("");
  }
  return (
    <Panel
      title="Trade distribution"
      tools={
        <div className="switch">
          {["P&L", "R multiple"].map((v, i) => (
            <button
              key={v}
              disabled={!!i && !rows.some((t) => t.r != null)}
              aria-pressed={r === !!i}
              onClick={() => {
                setR(!!i);
                clear();
              }}
            >
              {v}
            </button>
          ))}
        </div>
      }
    >
      <div className="scatter">
        <canvas
          ref={canvas}
          aria-label="Trade results by closing date"
          onPointerDown={(e) => {
            origin.current = position(e);
            priorBox.current = box;
            if (e.pointerType === "mouse") setBox(undefined);
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerUp={() => (origin.current = null)}
          onPointerCancel={() => {
            origin.current = null;
            setBox(priorBox.current);
          }}
          onPointerMove={(e) => {
            const [x, y] = position(e);
            if (origin.current) {
              const [a, b] = origin.current;
              if (
                Math.abs(x - a) * e.currentTarget.clientWidth < 4 &&
                Math.abs(y - b) * e.currentTarget.clientHeight < 4
              )
                return;
              setBox([
                Math.min(x, a),
                Math.min(y, b),
                Math.max(x, a),
                Math.max(y, b),
              ]);
              return;
            }
            const { clientWidth, clientHeight } = e.currentTarget;
            let min = 144,
              label = "";
            for (const p of points) {
              const d =
                ((x - p.x) * clientWidth) ** 2 +
                ((y - p.y) * clientHeight) ** 2;
              if (d < min) {
                min = d;
                label =
                  day(p.t) +
                  " · " +
                  p.t.symbol +
                  " · " +
                  fmt(p.value) +
                  (r ? " R" : "");
              }
            }
            setHover(label);
          }}
          onPointerLeave={() => setHover("")}
        />
        {box && (
          <div
            className="brush"
            style={{
              left: box[0] * 100 + "%",
              top: box[1] * 100 + "%",
              width: (box[2] - box[0]) * 100 + "%",
              height: (box[3] - box[1]) * 100 + "%",
            }}
          />
        )}
        <div className="axis">
          <span>{fmt(high)}</span>
          <span>{fmt(low)}</span>
        </div>
      </div>
      <div className="row chart-foot">
        <span>{day(rows[0])}</span>
        <span>
          {hover || points.length + " closes · Drag to select trades"}
        </span>
        <span>{day(rows.at(-1)!)}</span>
      </div>
      <div className="row-actions">
        <label className="capital">
          Min {r ? "R" : "P&L"}
          <input
            type="number"
            step="any"
            value={minValue}
            onChange={(e) => setMinValue(e.target.value)}
          />
        </label>
        <label className="capital">
          Max {r ? "R" : "P&L"}
          <input
            type="number"
            step="any"
            value={maxValue}
            onChange={(e) => setMaxValue(e.target.value)}
          />
        </label>
        <button
          className="btn"
          disabled={!selected.length}
          onClick={() =>
            inspect(r ? "R multiple selection" : "P&L selection", selected)
          }
        >
          View {selected.length} trades
        </button>
        {(box || minValue || maxValue) && (
          <button className="btn" onClick={clear}>
            Clear selection
          </button>
        )}
      </div>
    </Panel>
  );
}
export function MonteCarlo({ rows }: { rows: Trade[] }) {
  const [n, setN] = useState(100);
  const sim = useMemo(
    () => (rows.length >= 30 ? fan(rows, n) : null),
    [rows, n],
  );
  if (!sim)
    return (
      <Panel title="Monte Carlo">
        <p>
          At least 30 trades are needed for a resampling comparison. This
          selection has {rows.length}.
        </p>
      </Panel>
    );
  const { bands, histogram, ends, depths } = sim;
  const low = Math.min(...bands.flat()),
    high = Math.max(...bands.flat());
  const y = (v: number) => 190 - (180 * (v - low)) / (high - low || 1);
  const line = (i: number) =>
    bands.map((v, k) => (600 * k) / (bands.length - 1) + "," + y(v[i]));
  return (
    <Panel
      title="Monte Carlo fan"
      tools={
        <select
          aria-label="Simulation horizon"
          value={n}
          onChange={(e) => setN(+e.target.value)}
        >
          {[25, 50, 100, 250, 500].map((x) => (
            <option key={x} value={x}>
              {x} trades
            </option>
          ))}
        </select>
      }
    >
      <div className="report-pair">
        <div>
          <svg
            role="img"
            aria-label="Median cumulative P&L and 50% and 90% ranges"
            viewBox="0 0 600 200"
            preserveAspectRatio="none"
          >
            {[0, 1].map((i) => (
              <polygon
                key={i}
                fill={i ? "#477cc6" : "#213e68"}
                points={line(i)
                  .concat(line(4 - i).reverse())
                  .join(" ")}
              />
            ))}
            <path
              d={"M0 " + y(0) + "H600"}
              stroke="#a2afc4"
              strokeDasharray="4 5"
            />
            <polyline
              points={line(2).join(" ")}
              stroke="#e3edff"
              strokeWidth={2}
              fill="none"
            />
          </svg>
          <div className="row chart-foot">
            Cumulative P&L · Median and middle 50% / 90%
          </div>
        </div>
        <div>
          <div className="histogram">
            {histogram.map((v, i) => (
              <i
                key={i}
                title={
                  v +
                  " paths from " +
                  fmt(sim.low + ((sim.high - sim.low) * i) / 20) +
                  " to " +
                  fmt(sim.low + ((sim.high - sim.low) * (i + 1)) / 20)
                }
                style={{ height: (100 * v) / Math.max(...histogram) + "%" }}
              />
            ))}
          </div>
          <div className="row chart-foot">
            <span>{fmt(sim.low)}</span>Ending P&L<span>{fmt(sim.high)}</span>
          </div>
        </div>
      </div>
      <Figures
        items={[
          ["Finished positive", pct(sim.chance)],
          ["Median P&L", fmt(ends[2])],
          ["5th percentile", fmt(ends[0])],
          ["95th percentile", fmt(ends[4])],
          ["Median max drawdown", fmt(depths[2])],
          ["95th pct. drawdown", fmt(depths[4])],
        ]}
      />
      <p>
        1,000 paths of {n} trades starting at zero. Each draw independently
        samples a result from the selection with replacement. This ignores
        changing conditions and serial dependence. The range describes this
        sample and cannot predict future returns.
      </p>
    </Panel>
  );
}
