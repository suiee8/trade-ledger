import { afterEach, describe, expect, it, vi } from "vitest";

import { z } from "zod";
import { apiFetch, jsonBody, requestJson, subscribeAuthRequired, subscribeConnectivity, journalUrl } from "./api";

describe("API fetch policy", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("retries a failed GET and returns the first successful response", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError("network unavailable"))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = apiFetch("/health", undefined, { timeoutMs: 1_000 });
    await vi.advanceTimersByTimeAsync(500);
    await expect(result).resolves.toMatchObject({ status: 200 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry POST requests", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("network unavailable"));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      apiFetch("/api/imports/commit", { method: "POST" }, { timeoutMs: 1_000 }),
    ).rejects.toThrow("network unavailable");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("journal transport", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("scopes downloads and writes to the same workspace without putting a session in the URL", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", send);
    await requestJson("/api/example", z.undefined(), jsonBody({ name: "example" }));
    const init = send.mock.calls[0]![1]!;
    const headers = new Headers(init.headers);
    expect(headers.get("X-Ledger-Client")).toBe("web");
    expect(init.credentials).toBe("include");
    const params = new URL(journalUrl("/api/example")).searchParams;
    expect([...params.keys()]).toEqual(["workspace"]);
    expect(params.get("workspace")).toMatch(/^[a-f0-9]{32}$/);
    expect(headers.get("X-Ledger-Workspace")).toBe(params.get("workspace"));
  });

  it("signals expiry once and maps structured, validation and non-JSON errors", async () => {
    const expired = vi.fn();
    const stop = subscribeAuthRequired(expired);
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({error: {code: "expired", message: "Sign in"}}, {status: 401}))
      .mockResolvedValueOnce(Response.json({detail: "Invalid input"}, {status: 422}))
      .mockResolvedValueOnce(new Response("private proxy detail", {status: 500}));
    vi.stubGlobal("fetch", send);
    try {
      await expect(requestJson("/api/example", z.string())).rejects.toMatchObject({code:"expired", status:401});
      expect(expired).toHaveBeenCalledOnce();
      await expect(requestJson("/api/example", z.string())).rejects.toThrow("Invalid input");
      await expect(requestJson("/api/example", z.string())).rejects.toThrow("Request failed (500)");
    } finally {
      stop();
    }
  });

  it("opens the circuit after repeated failures and closes on a successful probe", async () => {
    const changed = vi.fn();
    const stop = subscribeConnectivity(changed);
    const send = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(true)).mockRejectedValue(new TypeError());
    vi.stubGlobal("fetch", send);
    try {
      await requestJson("/health", z.boolean(), undefined, {probe:true});
      for (let i = 0; i < 3; i++) await expect(apiFetch("/health", undefined, { attempts: 1 })).rejects.toThrow();
      await expect(apiFetch("/health")).rejects.toMatchObject({code:"api_offline"});
      send.mockResolvedValueOnce(Response.json(true));
      await apiFetch("/health", undefined, { probe: true });
      expect(changed.mock.calls).toEqual([[true], [false]]);
    } finally {
      stop();
    }
  });
});
