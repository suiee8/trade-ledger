import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { defineConfig } from "@playwright/test";

// Each run gets a fresh data folder, so tests never depend on earlier runs. Playwright starts the
// API and the built web app itself. The web app must be built first (`pnpm -C web test:e2e` does).
const port = Number(process.env.E2E_API_PORT || 19301);
const temporaryPort = Number(process.env.E2E_TEMP_API_PORT || 19304);
const webPort = Number(process.env.E2E_WEB_PORT || 19302);
const mockPort = Number(process.env.E2E_MOCK_PORT || 19303);
const origin = "http://127.0.0.1:" + webPort;
const output = process.env.E2E_OUTPUT_DIR || "dist";
if (!/^dist(-e2e-[0-9]+)?$/.test(output)) throw Error("Invalid browser build directory");
for (const value of [mockPort, webPort, temporaryPort]) {
  if (!Number.isInteger(value) || value < 1 || value > 65535) throw Error("Invalid test port");
}
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid test API port");
const dataDir = mkdtempSync(join(tmpdir(), "ledger-e2e-"));

export default defineConfig({
  testDir: "e2e",
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  workers: 1,
  fullyParallel: false,
  reporter: [["list"]],
  use: {
    baseURL: origin,
    // The API refuses writes without this header, for the browser and for direct API calls alike.
    extraHTTPHeaders: { "X-Ledger-Client": "web" },
    // Uses the Microsoft Edge that is already installed, so no browser download is needed.
    // E2E_BROWSER_CHANNEL=chrome selects Chrome on machines without Edge (for example Linux CI).
    ...(process.env.E2E_CHROMIUM_PATH
      ? { launchOptions: { executablePath: process.env.E2E_CHROMIUM_PATH } }
      : process.env.E2E_BROWSER_CHANNEL === "chromium" ? {} : { channel: process.env.E2E_BROWSER_CHANNEL ?? "msedge" }),
    viewport: { width: 1440, height: 1000 },
    trace: "retain-on-failure",
    // Without these, a locator that matches nothing waits for the whole test timeout.
    actionTimeout: 30_000,
    navigationTimeout: 30_000,
  },
  webServer: [
    ...[port, temporaryPort].map((apiPort) => ({
      command: "uv run --directory ../api uvicorn trade_ledger.main:app --host 127.0.0.1 --port " + apiPort + " --no-access-log",
      url: "http://127.0.0.1:" + apiPort + "/health/ready",
      reuseExistingServer: false,
      // Keys live in memory for the run, never in your Windows Credential Manager. The mock below
      // is offered as an extra "Test model" provider; no real AI provider is ever contacted.
      env: {
        TRADE_LEDGER_DATA_DIR: join(dataDir, String(apiPort)),
        TRADE_LEDGER_PUBLIC: "false",
        TRADE_LEDGER_CORS_ORIGINS: origin,
        TRADE_LEDGER_ALLOW_SAMPLE_IMPORTS: "true",
        TRADE_LEDGER_SCANNER: "off",
        TRADE_LEDGER_PERSIST_JOURNAL: String(apiPort === port),
        TRADE_LEDGER_LLM_SECRET_STORE: "memory",
        TRADE_LEDGER_LLM_TEST_PROVIDER_URL: "http://127.0.0.1:" + mockPort + "/v1",
      },
      timeout: 120_000,
    })),
    {
      // A scripted OpenAI-compatible model (api/tests/llm/mock_server.py). Standard library only.
      command: "uv run --directory ../api python tests/llm/mock_server.py --port " + mockPort,
      url: "http://127.0.0.1:" + mockPort + "/v1/models",
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: "pnpm exec vite preview --host 127.0.0.1 --port " + webPort + " --strictPort --outDir " + output,
      url: origin + "/",
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
