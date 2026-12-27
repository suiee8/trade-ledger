import { useEffect, useLayoutEffect, useRef } from "react";
import type { EChartsOption } from "echarts";
import type { echarts } from "./echarts";

/**
 * Creates one ECharts instance per element, updates it when the option changes, resizes it with
 * its container, and disposes it on unmount. `onChart` receives the instance after it is created
 * and null when it is disposed, for charts that need events such as brushing.
 */
export function useChart(option: EChartsOption, onChart?: (chart: echarts.ECharts | null) => void) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const onChartRef = useRef(onChart);
  const optionRef = useRef(option);
  useLayoutEffect(() => {
    onChartRef.current = onChart;
    optionRef.current = option;
  }, [onChart, option]);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let disposed = false;
    let resize: ResizeObserver | undefined;
    async function mountChart(target: HTMLDivElement) {
      const { echarts } = await import("./echarts");
      if (disposed) return;
      const chart = echarts.init(target, undefined, { renderer: "canvas" });
      chartRef.current = chart;
      chart.setOption(optionRef.current, { notMerge: true });
      onChartRef.current?.(chart);
      resize = new ResizeObserver(() => chart.resize());
      resize.observe(target);
    }
    const visibility = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      visibility.disconnect();
      void mountChart(element).catch(() => {
        if (!disposed) element.textContent = "Chart could not load.";
      });
    }, { rootMargin: "240px" });
    visibility.observe(element);
    return () => {
      disposed = true;
      visibility.disconnect();
      resize?.disconnect();
      if (chartRef.current) {
        onChartRef.current?.(null);
        chartRef.current.dispose();
      }
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    chartRef.current?.setOption(option, { notMerge: true });
  }, [option]);

  return ref;
}
