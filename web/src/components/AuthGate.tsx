import { useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { FlipBrand } from "./ShellEffects";
import { apiBase, apiFetch, subscribeAuthRequired } from "../lib/api";
import { getJson } from "../lib/client";
import { JournalMode } from "../lib/journalMode";

const statusSchema = z.object({
  public: z.boolean(),
  authenticated: z.boolean(),
  read_only: z.boolean(),
  persistent: z.boolean().optional(),
});

const STATUS_KEY = ["auth", "status"] as const;

function LoginScreen({ offline }: { offline: boolean }) {
  const reason = new URLSearchParams(location.search).get("signin");
  return (
    <main className="signin-page">
      <section className="glass panel signin-card" aria-labelledby="login-title">
        <FlipBrand />
        <h1 id="login-title" className="screen-title">{offline ? "Journal unavailable" : "Sign in to your journal"}</h1>
        {offline ? <>
          <p>We couldn’t check your session. Check the API connection and try again.</p>
          <button type="button" className="btn" onClick={() => location.reload()}>Try again</button>
        </> : <>
          <p>Sign in to access your private journal. Google verifies your email and receives no trade records.</p>
          {reason && <p role="alert">{reason === "denied" ? "This Google account is not allowed" : "Sign-in didn’t finish. Please try again."}</p>}
          <a className="btn" href={apiBase() + "/api/auth/login"}>Sign in with Google</a>
        </>}
      </section>
    </main>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const status = useQuery({
    queryKey: STATUS_KEY,
    queryFn: () => getJson("/api/auth/status", statusSchema),
    retry: 1,
  });

  useEffect(
    () => subscribeAuthRequired(() => {
      client.setQueryData(STATUS_KEY, { public: true, authenticated: false, read_only: false });
      client.removeQueries({ predicate: query => query.queryKey[0] !== "auth" });
      client.getMutationCache().clear();
    }),
    [client],
  );

  if (status.isPending) return <div className="signin-page" role="status">Opening Trade Ledger…</div>;
  if (status.isError || !status.data.authenticated) {
    return <LoginScreen offline={status.isError} />;
  }
  return (
    <JournalMode.Provider value={{ public: !!status.data.public, persistent: !!status.data.persistent }}>
      {status.data?.read_only ? (
        <div role="status" className="glass" data-testid="read-only-banner" style={{ padding: "6px 16px", textAlign: "center" }}>
          Read-only demo. Changes are turned off.
        </div>
      ) : null}
      {children}
    </JournalMode.Provider>
  );
}

export function SignOut() {
  const enabled = useContext(JournalMode).public;
  const [state, setState] = useState<"ready" | "pending" | "failed">("ready");
  if (!enabled) return null;

  async function signOut() {
    setState("pending");
    try {
      const response = await apiFetch("/api/auth/logout", { method: "POST" }, { timeoutMs: 10000 });
      if (response.ok) {
        location.replace("/");
        return;
      }
    } catch {
      // An interrupted request cannot confirm revocation.
    }
    setState("failed");
  }
  return <div>
    <button type="button" className="btn" disabled={state === "pending"} onClick={() => void signOut()}>Sign out</button>
    {state === "failed" && <p role="alert">Couldn’t confirm sign-out. Check your connection and try again.</p>}
  </div>;
}
