import { Preferences, Settings } from "./Preferences";
import { Match, type Mapping } from "./Match";
import { lazy, startTransition, Suspense, useEffect, useRef, useState } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import type { Trade } from "./analysis.ts";
import { Shell } from "./components/Shell";
import { ROUTE_LABELS, type Route } from "./routes";
import { Introduction } from "./components/Introduction";
import { Guide } from "./components/Guide";
import { IconArrow, IconImport } from "./components/icons";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource/manrope/latin-400.css";
import "@fontsource/manrope/latin-500.css";
import "@fontsource/manrope/latin-600.css";
import "@fontsource/sora/latin-600.css";
import "./theme.css";
import "./components/shell-effects.css";
import "./style.css";
import "./journal.css";
import "./reports.css";
import "./curves.css";
import "./workspace.css";

const loadReports = () => import("./Report");
const JournalCoach = lazy(async () => {
  try {
    return { default: (await loadReports()).JournalCoach };
  } catch {
    return {
      default: () => (
        <p role="alert">
          Coach could not load. Check your connection and reload before
          importing.
        </p>
      ),
    };
  }
});

function GoogleLabel() {
  return (
    <>
      <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.14-3.09-.4-4.55H24v9.02h12.94a11.07 11.07 0 0 1-4.8 7.26v6.01h7.77c4.54-4.18 7.07-10.34 7.07-17.74Z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.92-2.15 15.91-5.71l-7.77-6.01c-2.15 1.44-4.92 2.29-8.14 2.29-6.25 0-11.54-4.22-13.43-9.89H2.54v6.21A24 24 0 0 0 24 48Z"
        />
        <path
          fill="#FBBC05"
          d="M10.57 28.68a14.8 14.8 0 0 1 0-9.36v-6.21H2.54a24.02 24.02 0 0 0 0 21.78Z"
        />
        <path
          fill="#EA4335"
          d="M24 9.43c3.52 0 6.68 1.21 9.17 3.59l6.87-6.87C35.89 2.28 30.47 0 24 0A24 24 0 0 0 2.54 13.11l8.03 6.21C12.46 13.65 17.75 9.43 24 9.43Z"
        />
      </svg>
      <span>Sign in<span className="google-provider"> with Google</span></span>
    </>
  );
}

function signOutChannel() {
  try {
    return new BroadcastChannel("ledger-signout");
  } catch {
    // Some privacy modes disallow cross-tab messages.
    return null;
  }
}

export function App() {
  const [connection, connect] = useState({ index: 0, keyText: "" });
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCoach(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);

  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [manual, setManual] = useState(false);
  const [route, setRoute] = useState<Route>("dashboard");
  const [coach, setCoach] = useState(false);
  function navigate(next: Route) {
    setCoach(false);
    setMapping(null);
    setError("");
    if (next === route) window.scrollTo(0, 0);
    setRoute(next);
  }
  const [data, setData] = useState<{
    Report: typeof import("./Report").default;
    rows: Trade[];
    sample: boolean;
    id: number;
  } | null>(null);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [imported, setImported] = useState<{
    id: number;
    count: number;
    positions: boolean;
  } | null>(null);
  useEffect(() => {
    if (!imported) return;
    const timer = window.setTimeout(() => setImported(null), 6500);
    return () => window.clearTimeout(timer);
  }, [imported]);
  const [signInFailed, setSignInFailed] = useState(false);
  const googleNotice = useRef<HTMLDialogElement>(null);
  const [checkingAuth, setCheckingAuth] = useState(import.meta.env.PROD);
  const [auth, setAuth] = useState({ enabled: false, signed: false });
  const job = useRef<Worker | null>(null),
    serial = useRef(0),
    input = useRef<HTMLInputElement>(null);
  function clear() {
    serial.current++;
    job.current?.terminate();
    job.current = null;
    connect({ index: 0, keyText: "" });
    setManual(false);
    setData(null);
    setImported(null);
    navigate("dashboard");
    setError("");
    setBusy(false);
    if (input.current) input.current.value = "";
  }
  useEffect(() => {
    let active = true;
    let expiry: number | undefined;
    setSignInFailed(
      new URLSearchParams(location.search).get("signin") === "failed",
    );
    if (import.meta.env.PROD && location.protocol === "https:")
      fetch("/api/auth/status", {
        cache: "no-store",
        signal: AbortSignal.timeout?.(8000),
      })
        .then((r) => r.json())
        .then((s) => {
          if (!active) return;
          setAuth({ enabled: s.enabled === true, signed: s.signed === true });
          if (s.signed && Number.isFinite(s.expiresAt))
            expiry = window.setTimeout(
              () => setAuth((a) => ({ ...a, signed: false })),
              Math.max(0, s.expiresAt - Date.now()),
            );
        })
        .catch(() => {})
        .finally(() => setCheckingAuth(false));
    else setCheckingAuth(false);
    const channel = signOutChannel();
    if (channel) channel.onmessage = () => {
      active = false;
      clear();
      setAuth((a) => ({ ...a, signed: false }));
    };
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener("pagehide", clear);
    window.addEventListener("pageshow", restore);
    return () => {
      active = false;
      window.clearTimeout(expiry);
      channel?.close();
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("pageshow", restore);
    };
  }, []);
  async function load(
    files: File[],
    sample = false,
    destination: Route | "coach" = "analytics",
    maps: string[][] = [],
  ) {
    setMapping(null);
    const id = ++serial.current;
    job.current?.terminate();
    setImported(null);
    setBusy(true);
    setError("");
    function fail(message: string) {
      if (id === serial.current) {
        job.current?.terminate();
        job.current = null;
        setBusy(false);
        setError(message);
        window.scrollTo(0, 0);
      }
    }
    try {
      if (sample) {
        const response = await fetch("/examples/sample.csv", {
          signal: AbortSignal.timeout?.(15000),
        });
        if (!response.ok) return fail("Sample unavailable. Retry or import a file.");
        if (id !== serial.current) return;
        files = [new File([await response.blob()], "sample.csv")];
      }
      if (id !== serial.current) return;
      if (
        files.some((f) => !/[.](csv|xlsx)$/i.test(f.name)) ||
        files.reduce((n, f) => n + f.size, 0) > 20 * 1024 * 1024
      )
        return fail("Select CSV or XLSX files totaling up to 20 MB.");
      // Fetch the report code in parallel with parsing, never on the landing page.
      const reports = loadReports().catch(() => null);
      const w = (job.current = new Worker(
        new URL("./import.worker.ts", import.meta.url),
        { type: "module" },
      ));
      w.onerror = () => fail("The import worker stopped. Try a smaller file.");
      w.onmessage = async ({ data: reply }) => {
        if (serial.current !== id) return;
        if (reply.headers) {
          fail(
            reply.error.startsWith("Missing ")
              ? "We couldn’t identify every column. Match the fields below to continue."
              : reply.error,
          );
          setMapping({ ...reply, files, maps });
          return;
        }
        if (reply.error) return fail(reply.error);
        w.terminate();
        job.current = null;
        const module = await reports;
        if (id !== serial.current) return;
        if (!module)
          return fail(
            "Reports could not load. Check your connection and reload the page.",
          );
        setBusy(false);
        setData({ Report: module.default, rows: reply.result, sample, id });
        if (!sample)
          setImported({
            id,
            count: reply.result.length,
            positions: !!reply.result[0]?.fills,
          });
        navigate(destination === "coach" ? "analytics" : destination);
        if (destination === "coach") setCoach(true);
      };
      w.postMessage({
        files,
        maps,
        manual: !sample && route === "import" && manual,
      });
    } catch {
      fail(sample ? "Sample unavailable. Retry or import a file." : "Could not open the selected files.");
    }
  }
  const pick = (
    <button
      className="btn btn-primary"
      disabled={busy}
      onClick={() => input.current?.click()}
    >
      <IconImport />
      {busy ? "Analyzing…" : data ? "Replace trades" : "Import trades"}
    </button>
  );
  const report = ["analytics", "behavior", "simulator", "trades"].includes(
    route,
  );
  const sampleButton = (
    <button className="btn" disabled={busy} onClick={() => load([], true)}>
      Explore 1,000 sample trades <IconArrow />
    </button>
  );
  return (
    <Preferences.Provider
      value={{
        ...connection,
        change: (index, keyText) => connect({ index, keyText }),
        settings: () => navigate("settings"),
      }}
    >
      <Shell
        route={route}
        journalId={data?.id}
        onNavigate={(next) => startTransition(() => navigate(next))}
        busy={busy}
        coachOpen={coach}
        showCoach={true}
        onToggleCoach={() => {
          startTransition(() => setCoach((open) => !open));
        }}
        filters={
          <div
            className="notification-slot"
            aria-live="polite"
            aria-atomic="true"
          >
            {imported && (
              <div key={imported.id} className="import-success" role="status">
                <svg
                  aria-hidden="true"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="m7.5 12 3 3 6-6" />
                </svg>
                <span>
                  Import successful <span aria-hidden="true">·</span>{" "}
                  {imported.count.toLocaleString("en-US")}{" "}
                  {imported.positions ? "position" : "trade"}
                  {imported.count === 1 ? "" : "s"}
                </span>
                <button
                  type="button"
                  aria-label="Dismiss import notification"
                  onClick={() => setImported(null)}
                >
                  ×
                </button>
              </div>
            )}
          </div>
        }
        status={
          <div className="row-actions">
            {auth.signed ? (
              <button
                className="btn"
                onClick={async () => {
                  clear();
                  const c = signOutChannel();
                  c?.postMessage("clear");
                  c?.close();
                  const response = await fetch("/api/auth/logout", {
                    method: "POST",
                  }).catch(() => null);
                  if (response?.ok) location.replace("/");
                  else
                    setError(
                      "Workspace cleared. Sign-out could not be confirmed.",
                    );
                }}
              >
                Sign out
              </button>
            ) : (
              !data &&
              !busy &&
              (auth.enabled ? (
                <a className="google-login" href="/api/auth/login">
                  <GoogleLabel />
                </a>
              ) : (
                <button
                  type="button"
                  className="google-login"
                  disabled={checkingAuth}
                  aria-busy={checkingAuth}
                  onClick={() => googleNotice.current?.showModal()}
                >
                  <GoogleLabel />
                </button>
              ))
            )}
            <dialog
              ref={googleNotice}
              className="google-notice"
              aria-labelledby="google-title"
            >
              <h2 id="google-title">Google sign-in</h2>
              <p>
                Google sign-in is unavailable on this site. You can still use
                the journal as a guest.
              </p>
              <form method="dialog">
                <button className="btn">Continue as guest</button>
              </form>
            </dialog>
          </div>
        }
      >
        <input
          hidden
          ref={input}
          type="file"
          multiple
          accept=".csv,.xlsx"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (files.length) void load(files);
          }}
        />
        {(error || signInFailed) && (
          <p role="alert">
            {error || "Google sign-in did not finish. Please try again."}{" "}
            {data && error && "Your current report is unchanged."}
            {error && !mapping && (
              <>
                {" "}
                <a href="/template.csv" download>
                  Download template
                </a>{" "}
                <button className="btn" onClick={() => input.current?.click()}>
                  Try another file
                </button>
              </>
            )}
          </p>
        )}
        {mapping && (
          <Match
            source={mapping}
            apply={(maps) => load(mapping.files, false, "analytics", maps)}
            cancel={() => {
              setMapping(null);
              setError("");
            }}
          />
        )}
        {data && (
          <div className="row tools">
            <small className="muted">
              {data.sample ? "Sample journal" : "Private journal"} ·{" "}
              {data.rows.length.toLocaleString("en-US")}{" "}
              {data.rows.length === 1 ? "trade" : "trades"}
            </small>
            <details className="workspace-actions">
              <summary className="btn">Workspace</summary>
              <div>
                {pick}
                <button className="btn" onClick={() => {
                  if (data.sample || window.confirm(
                    "Close this journal? Imported trades and this session’s selections will be cleared. Your original files stay on your device.",
                  )) clear();
                }}>Close journal</button>
              </div>
            </details>
          </div>
        )}
        <Suspense fallback={null}>
          {coach && (!data || !report) && (
            <JournalCoach
              key={data?.id ?? 0}
              rows={data?.rows ?? []}
              close={() => setCoach(false)}
            />
          )}
        </Suspense>
        {data && report ? (
          <div className="dashboard">
            <data.Report
              key={data.id}
              navigate={navigate}
              rows={data.rows}
              tab={ROUTE_LABELS[route]}
              coach={coach}
              close={() => setCoach(false)}
            />
          </div>
        ) : route === "dashboard" ? (
          <Introduction
            rows={data?.rows}
            isSample={data?.sample ?? true}
            busy={busy}
            open={(next) => {
              if (next === "import") navigate("import");
              else if (!data) void load([], true, next);
              else if (next === "coach") {
                window.scrollTo(0, 0);
                setCoach(true);
              } else navigate(next);
            }}
            actions={
              data ? (
                <>
                  <button
                    className="btn btn-primary"
                    onClick={() => navigate("analytics")}
                  >
                    Open Analytics
                  </button>
                  <button className="btn" onClick={() => navigate("trades")}>
                    View trades
                  </button>
                </>
              ) : (
                <>
                  {pick}
                  {sampleButton}
                  {busy && (
                    <button className="btn" onClick={clear}>
                      Cancel
                    </button>
                  )}
                </>
              )
            }
          />
        ) : route === "settings" ? (
          <Settings rows={data?.rows ?? []} open={() => setCoach(true)} />
        ) : (
          <Guide
            manual={manual}
            setManual={setManual}
            route={route}
            data={!!data}
            busy={busy}
            pick={() => input.current?.click()}
            load={(files) => void load(files)}
            actions={
              <>
                {sampleButton}
                {busy && (
                  <button className="btn" onClick={clear}>
                    Cancel
                  </button>
                )}
              </>
            }
          />
        )}
      </Shell>
    </Preferences.Provider>
  );
}
if (!import.meta.env.SSR) {
  const root = document.getElementById("root")!;
  if (root.hasChildNodes()) hydrateRoot(root, <App />);
  else createRoot(root).render(<App />);
}
