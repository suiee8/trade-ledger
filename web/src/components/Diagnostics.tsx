import { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { getJson } from "../lib/client";
import { fmtInt } from "../lib/format";
import { useUi } from "../state/ui";
import { Panel } from "./Panel";

const schema = z.object({
  version: z.string(), database_bytes: z.number(), schema_version: z.number(), database: z.string(),
});

export function Diagnostics() {
  const about = useRef<HTMLDialogElement>(null);
  const navigate = useUi(state => state.setRoute);
  const query = useQuery({
    queryKey: ["diagnostics"],
    queryFn: () => getJson("/api/diagnostics", schema),
  });
  const data = query.data;
  return <Panel title="Diagnostics" className="span-6">
    {query.isPending ? <p role="status">Checking the API…</p> : data ? <>
      <p>API {data.version} online · Database {data.database}</p>
      <p>{fmtInt(data.database_bytes)} bytes · Schema {data.schema_version}</p>
      <a className="btn" download="ledger-diagnostics.json" href={"data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(data, null, 2))}>Export redacted diagnostics</a>
    </> : <button className="btn" onClick={() => void query.refetch()}>Retry diagnostics</button>}
    <div className="row-actions">
      <button className="btn" onClick={() => about.current?.showModal()}>About</button>
      <button className="btn" onClick={() => navigate("privacy")}>Privacy details</button>
    </div>
    <p className="muted">Press Ctrl or ⌘ + K to find a screen.</p>
    <dialog ref={about} className="easy-import-dialog glass panel" aria-label="About Trade Ledger">
      <h2 className="panel-title">Trade Ledger {data?.version}</h2>
      <p>Build {import.meta.env.VITE_BUILD_ID || import.meta.env.MODE} · Not financial advice</p>
      <p>Your API stores the journal. Sharing results with an AI provider is optional.</p>
      <button className="btn" onClick={() => about.current?.close()}>Close</button>
    </dialog>
  </Panel>;
}
