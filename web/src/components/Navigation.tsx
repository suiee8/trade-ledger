import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { routeFromPath, ROUTE_LABELS, type Route } from "../routes";
import { useUi } from "../state/ui";

export class ScreenBoundary extends Component<{children: ReactNode}> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? (
      <section className="glass panel" role="alert">
        <h1 className="screen-title">This screen couldn’t load</h1>
        <p>Your journal is still open. Choose another screen or try again.</p>
        <button className="btn" onClick={() => this.setState({ failed: false })}>Try again</button>
      </section>
    ) : this.props.children;
  }
}

export function Navigation({ route }: { route: Route }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState("");
  const navigate = useUi(state => state.setRoute);
  const choices = (Object.keys(ROUTE_LABELS) as Route[]).filter(key =>
    key !== "missing" && ROUTE_LABELS[key].toLowerCase().includes(search.toLowerCase().trim()));
  useEffect(() => {
    document.title = ROUTE_LABELS[route] + " · Trade Ledger";
    document.getElementById("content")?.focus({ preventScroll: true });
  }, [route]);
  useEffect(() => {
    const restore = () => navigate(routeFromPath(location.pathname));
    function keydown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) {
        event.preventDefault();
        setSearch("");
        dialog.current?.showModal();
      }
    }
    window.addEventListener("popstate", restore);
    window.addEventListener("keydown", keydown);
    return () => {
      window.removeEventListener("popstate", restore);
      window.removeEventListener("keydown", keydown);
    };
  }, [navigate]);
  return <dialog ref={dialog} className="easy-import-dialog glass panel" aria-label="Go to screen">
    <form method="dialog" onSubmit={event => {
      const submit = (event.nativeEvent as SubmitEvent).submitter;
      const value = submit?.getAttribute("value") ?? choices[0];
      if (value && choices.includes(value as Route)) navigate(value as Route);
    }}>
      <label className="field">Go to screen<input value={search} onChange={event => setSearch(event.target.value)} /></label>
      <div className="row-actions">{choices.map(key =>
        <button key={key} className="btn" value={key}>{ROUTE_LABELS[key]}</button>)}</div>
      {!choices.length && <p>No matching screens</p>}
      <button type="button" className="btn btn-quiet" onClick={() => dialog.current?.close()}>Close</button>
    </form>
  </dialog>;
}

export function Information({ missing }: { missing: boolean }) {
  const navigate = useUi(state => state.setRoute);
  return <section className="glass panel journal-welcome">
    <h1 className="screen-title">{missing ? "Page not found" : "Privacy"}</h1>
    {missing ? <p>Check the address or return to your journal.</p> : <>
      <p>Trade records, notes and source rows are stored by the API in DuckDB and Parquet. Temporary journals expire after the page closes. Persistent journals and backups remain in the configured data folder.</p>
      <p>Display preferences stay in your browser. Optional AI sends selected results to the provider you authorize. Persistent provider keys use the operating system keychain.</p>
      <p>Public sign-in uses Google to verify your identity. The server retains an owner identifier and keeps sessions in memory. Security logs record events without journal rows.</p>
    </>}
    <button className="btn" onClick={() => navigate(missing ? "dashboard" : "settings")}>{missing ? "Dashboard" : "Privacy settings"}</button>
  </section>;
}
