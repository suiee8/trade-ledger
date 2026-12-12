import { useEffect, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { FlipBrand } from "./ShellEffects";
import { apiBase, apiFetch, requestJson, subscribeAuthRequired } from "../lib/api";

const statusSchema = z.object({
  public: z.boolean(),
  authenticated: z.boolean(),
  read_only: z.boolean(),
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
          <p>Only the journal owner can sign in. Google verifies your email and receives no trade records.</p>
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
    queryFn: () => requestJson("/api/auth/status", statusSchema),
    retry: 1,
  });

  useEffect(
    () => subscribeAuthRequired(() => {
      client.clear();
      client.setQueryData(STATUS_KEY, { public: true, authenticated: false, read_only: false });
      void client.invalidateQueries({ queryKey: STATUS_KEY });
    }),
    [client],
  );

  if (status.isPending) return null;
  if (status.isError || !status.data.authenticated) {
    return <LoginScreen offline={status.isError} />;
  }
  async function signOut() {
    const response = await apiFetch("/api/auth/logout", { method: "POST" });
    if (response.ok) {
      client.clear();
      location.replace("/");
    }
  }
  return (
    <>
      {status.data.public && <button type="button" className="btn btn-quiet" onClick={() => void signOut()}>Sign out</button>}
      {status.data?.read_only ? (
        <div role="status" className="glass" data-testid="read-only-banner" style={{ padding: "6px 16px", textAlign: "center" }}>
          Read-only demo. Changes are turned off.
        </div>
      ) : null}
      {children}
    </>
  );
}
