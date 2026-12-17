import { ExtraReview } from "./Preferences";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { answer, type Analysis } from "./engine.ts";
import type { Trade } from "./analysis.ts";
import { usePhoneLayout } from "./components/usePhoneLayout";
const prompts = [
  "What is my biggest leak?",
  "What do my strengths have in common?",
  "How did my risk look?",
  "What if I excluded shorts?",
];
export function CoachPanel({
  rows,
  scope,
  close,
  children,
}: {
  rows: Trade[];
  scope: string;
  close: () => void;
  children: ReactNode;
}) {
  const [run, setRun] = useState(1),
    [status, setStatus] = useState("Starting review"),
    [report, setReport] = useState<Analysis>(),
    [ask, setAsk] = useState(false),
    [question, setQuestion] = useState(""),
    [turns, setTurns] = useState<[string, string][]>([]);
  const worker = useRef<Worker | null>(null);
  const panel = useRef<HTMLElement>(null);
  const phone = usePhoneLayout();
  useEffect(() => {
    const previous = document.activeElement;
    const app = document.getElementById("root")!;
    panel.current?.focus({ preventScroll: true });
    if (phone) app.inert = true;
    return () => {
      if (phone) app.inert = false;
      if (previous instanceof HTMLElement)
        previous.focus({ preventScroll: true });
    };
  }, [phone]);
  useEffect(() => {
    if (!rows.length) return;
    let active = true;
    const fail = () => {
      if (active) {
        setStatus("Review failed");
        worker.current?.terminate();
        worker.current = null;
      }
    };
    try {
      const w = new Worker(new URL("./coach.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.current = w;
      w.onerror = fail;
      w.onmessage = ({ data }) => {
        if (!active) return;
        if (data.error) return fail();
        if (data.status) return setStatus(data.status);
        setReport(data.result);
        setStatus("Ready");
        w.terminate();
        worker.current = null;
      };
      w.postMessage(rows);
    } catch {
      fail();
    }
    return () => {
      active = false;
      worker.current?.terminate();
      worker.current = null;
    };
  }, [rows, run]);
  const running =
    rows.length > 0 &&
    !report &&
    status !== "Stopped" &&
    status !== "Review failed";
  function send(q: string) {
    if (!report || !q.trim()) return;
    setTurns((old) => [
      [q, answer(q, rows, report)] as [string, string],
      ...old.slice(0, 19),
    ]);
    setQuestion("");
  }
  function download(a: Analysis) {
    const text = [
      "Trade Ledger Coach",
      scope,
      a.basis,
      a.verdict,
      a.risk,
      a.behavior,
      ...a.findings.map((f) => f.text),
      "7-day action plan",
      ...a.plan,
      "Pre-trade checklist",
      ...a.checklist,
      a.caveat,
    ].join("\n\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    link.download = "coach-report.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return createPortal(
    <aside
      role={phone ? "dialog" : undefined}
      aria-modal={phone || undefined}
      tabIndex={-1}
      ref={panel}
      aria-label="Trade review"
      className="agent-panel"
    >
      <header className="row">
        <div className="row-actions">
          <strong>Coach</strong>
          <small role="status">
            {rows.length ? status : "Waiting for trades"}
          </small>
        </div>
        <button type="button" className="btn close-review" onClick={close}>
          Close
        </button>
      </header>
      {!rows.length ? (
        <>
          <p>
            Import trades or load the sample to run Coach. If a filter excluded
            every trade, clear it first.
          </p>
          {children}
        </>
      ) : (
        <>
          <p className="muted">
            {scope} · {rows.length} trades · Local rules engine
          </p>
          <div className="row-actions">
            {running ? (
              <button
                className="btn"
                onClick={() => {
                  worker.current?.terminate();
                  worker.current = null;
                  setStatus("Stopped");
                }}
              >
                Stop
              </button>
            ) : (
              <button
                className="btn"
                onClick={() => {
                  setStatus("Starting review");
                  setReport(undefined);
                  setRun(run + 1);
                }}
              >
                Run again
              </button>
            )}
            {report && (
              <button className="btn" onClick={() => download(report)}>
                Download review
              </button>
            )}
          </div>
          <ExtraReview rows={rows} />
          {report && (
            <>
              <div className="row-actions">
                {["Report", "Ask the Coach"].map((label, i) => (
                  <button
                    className={"btn " + (ask === !!i ? "btn-primary" : "")}
                    key={label}
                    aria-pressed={ask === !!i}
                    onClick={() => setAsk(!!i)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="muted">{report.basis}</p>
              {ask ? (
                <>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      send(question);
                    }}
                  >
                    <label htmlFor="coach-question">
                      Ask about this selection
                    </label>
                    <textarea
                      id="coach-question"
                      maxLength={400}
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      placeholder="How did I perform after a loss?"
                    />
                    <button
                      className="btn btn-primary"
                      disabled={!question.trim()}
                    >
                      Ask
                    </button>
                  </form>
                  <div className="row-actions">
                    {prompts.map((p) => (
                      <button key={p} className="btn" onClick={() => send(p)}>
                        {p}
                      </button>
                    ))}
                  </div>
                  <div aria-live="polite">
                    {turns.map(([q, a], i) => (
                      <section key={i}>
                        <strong>{q}</strong>
                        <p>{a}</p>
                      </section>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <p>{report.verdict}</p>
                  {children}
                  {["Top leaks", "Top strengths"].map((title, i) => {
                    const list = report.findings.filter((f) =>
                      i ? f.delta > 0 : f.delta < 0,
                    );
                    return (
                      <section key={title}>
                        <h3>{title}</h3>
                        {list.length ? (
                          list.map((f) => (
                            <div key={f.name}>
                              <p>{f.text}</p>
                              <details>
                                <summary>
                                  View evidence · {f.ids.length} trades
                                </summary>
                                {f.ids.map((id) => (
                                  <p key={id}>
                                    {rows[id].date
                                      .slice(0, 16)
                                      .replace("T", " ")}{" "}
                                    UTC · {rows[id].symbol} · {rows[id].side} ·{" "}
                                    {rows[id].pnl.toFixed(2)}
                                  </p>
                                ))}
                              </details>
                            </div>
                          ))
                        ) : (
                          <p>No qualifying result for this selection.</p>
                        )}
                      </section>
                    );
                  })}
                  <section>
                    <h3>Behavior patterns</h3>
                    <p>{report.behavior}</p>
                    <h3>Risk review</h3>
                    <p>{report.risk}</p>
                  </section>
                  <section>
                    <h3>7-day action plan</h3>
                    {report.plan.map((p) => (
                      <p key={p}>{p}</p>
                    ))}
                  </section>
                  <section>
                    <h3>Pre-trade checklist</h3>
                    {report.checklist.map((p) => (
                      <label key={p}>
                        <input type="checkbox" /> {p}
                      </label>
                    ))}
                  </section>
                  <details>
                    <summary>Data caveats</summary>
                    {report.caveat}
                  </details>
                </>
              )}
            </>
          )}
        </>
      )}
    </aside>,
    document.body,
  );
}
