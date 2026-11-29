import { useState, type KeyboardEvent, type ReactNode } from "react";

const arrowStep: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

function chartCell(target: EventTarget | null) {
  return target instanceof Element ? target.closest<HTMLElement>("[data-chart-cell]") : null;
}

function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
  const step = arrowStep[event.key];
  if (!step || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const current = chartCell(event.target)?.dataset.chartCell;
  let selector = "[data-chart-cell]";
  if (current) {
    const [column = 0, row = 0] = current.split(",").map(Number);
    selector = `[data-chart-cell="${column + step[0]},${row + step[1]}"]`;
  }
  const next = event.currentTarget.querySelector<HTMLElement>(selector);
  if (!next) return;
  event.preventDefault();
  next.focus();
}

interface ChartCellReadoutProps {
  caption: string;
  className: string;
  label: string;
  role?: "region" | "table";
  children: ReactNode;
}

export function ChartCellReadout({ caption, className, label, role = "region", children }: ChartCellReadoutProps) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const details = hovered ?? focused;

  return (
    <>
      <p className="dashboard-chart-caption chart-cell-readout" data-active={details !== null}>
        {details ?? caption}
      </p>
      <div
        className={className}
        role={role}
        tabIndex={0}
        aria-label={label}
        onPointerOver={(event) => {
          if (event.pointerType !== "touch") setHovered(chartCell(event.target)?.getAttribute("aria-label") ?? null);
        }}
        onPointerLeave={() => setHovered(null)}
        onPointerUp={(event) => {
          if (event.pointerType === "touch") chartCell(event.target)?.focus({ preventScroll: true });
        }}
        onFocus={(event) => setFocused(chartCell(event.target)?.getAttribute("aria-label") ?? null)}
        onBlur={() => setFocused(null)}
        onKeyDown={moveFocus}
      >
        {children}
      </div>
    </>
  );
}
