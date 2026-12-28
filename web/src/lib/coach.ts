import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import { journalUrl, requestJson } from "./api";
import { CoachReportSchema, type CoachReport } from "./schemas";

export const COACH_STEPS = [
  { key: "reading", label: "Reading" },
  { key: "mapping", label: "Mapping" },
  { key: "cleaning", label: "Cleaning" },
  { key: "computing", label: "Computing" },
  { key: "finding", label: "Finding leaks" },
  { key: "writing", label: "Writing report" },
] as const;

export type StepKey = (typeof COACH_STEPS)[number]["key"];
export type StepStatus = "waiting" | "running" | "done";
export interface StepState {
  key: StepKey;
  label: string;
  status: StepStatus;
  detail: string;
  seconds: number;
}

export type CoachPhase = "idle" | "running" | "ready" | "error";

export interface CoachRun {
  phase: CoachPhase;
  steps: StepState[];
  report: CoachReport | null;
  error: string | null;
  rerun: () => void;
}

const initialSteps = (): StepState[] =>
  COACH_STEPS.map((step) => ({ ...step, status: "waiting", detail: "", seconds: 0 }));

interface StepEvent {
  step: string;
  status: "running" | "done" | "error";
  label?: string;
  detail?: string;
  seconds?: number;
  report_id?: string;
}

function decodeEvent(data: string): unknown {
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

function isStepEvent(value: unknown): value is StepEvent {
  return typeof value === "object" && value !== null && "step" in value && "status" in value;
}

/**
 * Runs the Coach for a filter string and streams its step timeline.
 *
 * `trigger` is any value that should start a new run when it changes (the drawer passes the
 * filter string and the run token). `enabled` is false while the drawer is closed, so a closed
 * drawer makes no request.
 */
export function useCoachRun(params: string, trigger: number, enabled: boolean): CoachRun {
  const client = useQueryClient();
  const [phase, setPhase] = useState<CoachPhase>("idle");
  const [steps, setSteps] = useState<StepState[]>(initialSteps);
  const [report, setReport] = useState<CoachReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [forced, setForced] = useState(0);
  const forceNext = useRef(false);

  const rerun = useCallback(() => {
    forceNext.current = true;
    setForced((value) => value + 1);
  }, []);

  // Reset before committing a new run so consumers never see the previous report as ready.
  const [run, setRun] = useState({ enabled: false, params, trigger, forced });
  if (enabled !== run.enabled || params !== run.params || trigger !== run.trigger || forced !== run.forced) {
    setRun({ enabled, params, trigger, forced });
    setPhase(enabled ? "running" : "idle");
    setReport(null);
    setSteps(initialSteps());
    setError(null);
  }

  useEffect(() => {
    if (!enabled) return undefined;
    const force = forceNext.current;
    forceNext.current = false;
    const query = [params, force ? "force=true" : ""].filter(Boolean).join("&");
    const stream = new EventSource(journalUrl(`/api/coach/stream${query ? `?${query}` : ""}`), {
      withCredentials: true,
    });
    let disposed = false;
    let finished = false;
    let opened = false;
    stream.addEventListener("open", () => {
      opened = true;
    });

    const apply = (event: StepEvent) => {
      setSteps((current) =>
        current.map((step) =>
          step.key === event.step
            ? {
                ...step,
                status: event.status === "done" ? "done" : "running",
                detail: event.detail || step.detail,
                seconds: event.seconds ?? step.seconds,
              }
            : step,
        ),
      );
    };

    stream.addEventListener("step", (message) => {
      if (disposed) return;
      const parsed = decodeEvent((message as MessageEvent<string>).data);
      if (isStepEvent(parsed)) apply(parsed);
    });
    stream.addEventListener("done", (message) => {
      finished = true;
      stream.close();
      if (disposed) return;
      const parsed = decodeEvent((message as MessageEvent<string>).data);
      if (!isStepEvent(parsed) || typeof parsed.report_id !== "string" || !/^[a-f0-9]{32}$/.test(parsed.report_id)) {
        setError("The Coach returned an invalid report ID. Try again.");
        setPhase("error");
        return;
      }
      const id = parsed.report_id;
      void client
        .fetchQuery({
          queryKey: ["coach-report", id],
          queryFn: () => requestJson(`/api/coach/reports/${id}`, CoachReportSchema),
          staleTime: Infinity,
        })
        .then((loaded) => {
          if (disposed) return;
          setReport(loaded);
          setPhase("ready");
        })
        .catch((reason: unknown) => {
          if (disposed) return;
          setError(reason instanceof Error ? reason.message : "The report could not be read.");
          setPhase("error");
        });
    });
    stream.addEventListener("error", (message) => {
      if (finished) return;
      // A named `error` event carries a message. A dropped connection has no data. The browser
      // reconnects a connection that dropped mid-run, but one that never opened means the API is
      // unreachable, so that fails at once instead of retrying silently forever.
      const data = (message as MessageEvent<string | undefined>).data;
      if (opened && typeof data !== "string" && stream.readyState === EventSource.CONNECTING) {
        return;
      }
      let text = "The Coach could not reach the local API.";
      if (typeof data === "string" && data) {
        const parsed: unknown = decodeEvent(data);
        if (typeof parsed === "object" && parsed !== null && "detail" in parsed) {
          text = String((parsed as { detail: unknown }).detail);
        }
      }
      finished = true;
      stream.close();
      setError(text);
      setPhase("error");
    });

    return () => {
      disposed = true;
      finished = true;
      stream.close();
    };
    // `forced` restarts the run. `trigger` restarts it when the filters or a run request change.
  }, [client, enabled, params, trigger, forced]);

  return { phase, steps, report, error, rerun };
}
