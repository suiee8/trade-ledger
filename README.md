# Trade Ledger

[Open the browser journal](https://trade-ledger-gilt-alpha.vercel.app/) · [User guide](docs/user-guide.md) · [Browser privacy](https://trade-ledger-gilt-alpha.vercel.app/privacy.html)

Trade Ledger helps traders review closed trades, trace drawdowns and replay rules against their own history. Try the browser edition with 1,000 synthetic trades. No account, API key or database required.

![Browser Analytics showing 5,083.08 USD net P&L, a 48.5% win rate and the cumulative result over 250 trading days](docs/screenshots/browser-analytics.png)

## Replay the sample

Use Node.js 24 and npm from the repository root.

```sh
cd browser
npm ci
npm run dev -- --host 127.0.0.1 --port 5174 --strictPort
```

Open <http://127.0.0.1:5174> and choose **Explore 1,000 sample trades**. If the port is busy, change `5174` in both places.

1. **Analytics** shows 485 wins and 515 losses. Average wins of 84.65 USD exceed average losses of 69.85 USD. The [sample journal](browser/public/examples/sample.csv) finishes up **5,083.08 USD** despite losing more often than winning.
   Choose **Inspect 177 trades** under **Max drawdown** to see the trades behind the 2,808.71 USD decline. Choose **Back to analytics** to return.
2. In **Simulator**, set **Direction** to **Long**. On mobile, open **More** to find Simulator. The replay keeps 505 trades and finishes at **5,538.76 USD**. The original curve stays visible for comparison.
3. Choose **Reset rules**, then set **Most trades per day** to **1**. The same history now totals **3,393.07 USD**. These are comparisons on one synthetic dataset. They cannot predict future returns.

For a smaller example, use **Workspace → Replace trades** with [template.csv](browser/public/template.csv). Two longs earned 8.50 and 6.40. One short lost 4.00. The total is **10.90**, or **14.90** with longs only. A rejected replacement leaves the previous report intact.

Files are parsed in a browser worker. Use a single currency and non-overlapping files. Refreshing clears the journal. The local Coach works in the tab. Google sign-in and external reviews require server functions. An external review sends a numeric summary and your provider key through the review function on request. See [browser formats and privacy](browser/README.md) and the [browser release guide](docs/browser-release.md).

### What was known when a trade opened?

Suppose trade A opens at 09:00 and loses money at 10:00. A rule to stop after one loss should still allow trade B at 09:30. Simply iterating through completed trades can apply A’s loss too early.

The [import worker](browser/src/import.worker.ts) sorts trades by close time. The [simulator](browser/src/replay.ts) visits entries in time order and advances through closes up to each entry. Only retained trades contribute realized results, using their resized P&L and UTC entry day. A skipped trade contributes zero to the comparison curve.

This needs both timestamps for every selected trade. Missing times disable daily rules. Behavior excludes date-only closes from post-loss comparisons because midnight would invent a sequence. See the [overlap and missing-time tests](browser/test/performance.test.mjs) and [browser walkthrough test](web/scripts/check-browser-journal.mjs).

Stop the dev server with Ctrl+C. From `browser/`, run `npm test` and `npm run build` for the parser, replay, Coach, server function tests, TypeScript checks and production build.

## Self-hosted edition

Choose the React and FastAPI application for import previews, broker-specific parsing, editable records and local DuckDB and Parquet storage. It runs separately from the browser edition.

- **Import and reconcile.** Import CSV, TSV, text, XLSX, XLS, or JSON. Review detected columns, assumptions, capabilities, and rejected rows before committing. IBKR execution imports can pair fills using FIFO.
- **Review a journal.** Filter by account, symbol, and side. The Dashboard explains the workflow and links to Import. Analytics shows headline metrics, equity, a P&L calendar, and a weekday-by-hour heatmap. Use Trades to inspect individual records and edit journal fields.
- **Investigate results.** Analytics includes segment comparisons, Trade Constellation, MAE/MFE, streaks, fee drag, and a Monte Carlo fan. Behavior and Simulator cover trading patterns and what-if rules.
- **Use Coach with or without AI.** The rules-based report runs locally. Optional AI explains computed tool results through a provider you configure and authorize.
- **Keep and export your data.** The local DuckDB and Parquet store holds the journal and source records. Export a workspace ZIP from Settings or export a Coach report and print the HTML to PDF.

### Run the local API and web app

**Requirements:** Node.js 22+, pnpm 12.23.0, Python 3.12, and [uv](https://docs.astral.sh/uv/).

Linux also requires libseccomp2 for file imports. Keep the API on loopback for local use. The default journal is temporary and a reload starts a new one. Export first or configure LEDGER_PERSIST_JOURNAL=true. Public access with separate journals or a single owner needs [Google setup](docs/google-signin-setup.md) and remains under [release review](docs/release-checklist.md). See the [FAQ](docs/faq.md).

Run these commands from the repository root in PowerShell or a terminal:

```text
pnpm install --frozen-lockfile
uv sync --directory api --frozen
pnpm dev
```

Open <http://127.0.0.1:5173>. The launcher starts Vite on port 5173 and FastAPI on port 8000, both on `127.0.0.1`. For your own data, open **Import**, review the preview, and confirm the import.

The default setup works without an `.env` file. Set LEDGER_DEV_API_PORT and LEDGER_DEV_WEB_PORT to override the launcher ports. See the [local configuration and troubleshooting guide](docs/user-guide.md#local-configuration) for settings and separate service commands.

<details>
<summary>Local Docker Desktop setup</summary>


With Docker Desktop running Linux containers, Node.js 22+ and pnpm installed, run these from the repository root. Leave VITE_API_URL unset so the built app uses the local proxy.

```powershell
pnpm install --frozen-lockfile
pnpm -C web build
docker compose -f compose.local.yaml up -d --build --wait
docker compose -f compose.local.yaml ps
```

Open [Trade Ledger](http://127.0.0.1:5173/) and check [liveness](http://127.0.0.1:5173/health), [readiness](http://127.0.0.1:5173/health/ready) or the [API schema](http://127.0.0.1:5173/openapi.json). Stop any Vite server using port 5173 first. Coach opens from the app and streams progress from `/api/coach/stream`.

This login-free configuration binds only to loopback. Keep it private. It saves the journal in a dedicated Docker volume across restarts. The API network is isolated, so external AI providers are unavailable. The local rules-based Coach works offline. The default `compose.yaml` is for the separate public deployment with Google sign-in.

Use `docker compose -f compose.local.yaml logs --tail 100` for diagnostics and `docker compose -f compose.local.yaml down` to stop while keeping the volume.

</details>

### Self-hosted privacy

The browser sends imports to the local API, which stores the journal on your machine. The app has no telemetry. AI is optional. If you consent to using a cloud provider, the provider receives the selected result data. Aggregate-only sharing is the default, and provider keys are stored in the operating system's keychain. See the [privacy guide](docs/user-guide.md#privacy-choices) and [security notes](docs/security.md).

### Self-hosted checks

Run the core GitHub Actions checks from the repository root:

```text
pnpm install --frozen-lockfile
uv lock --check --directory api
uv sync --directory api --frozen
pnpm test
```

| Command | Use |
| --- | --- |
| `pnpm check` | Run lint, type checks, and unit/API tests. |
| `pnpm test` | Run web and API checks and build the production frontend. |
| `pnpm test:e2e` | Run Playwright with isolated sample data. Microsoft Edge is the default; set `E2E_BROWSER_CHANNEL=chrome` to use installed Google Chrome. Stop `pnpm dev` first so the runner can start its own services. |
| `pnpm bench` | Run the performance harness for 1,000, 5,000, and 10,000 synthetic trades. |

See the [historical validation report](docs/test-report.txt) for earlier revisions and [CI](.github/workflows/ci.yml) for the workflow.

## Documentation

| If you want to… | Start here |
| --- | --- |
| Use the app or configure local services | [User guide](docs/user-guide.md) · [Accessibility](docs/accessibility.md) |
| Prepare an import or try sample trades | [Import reference](docs/ingestion.md) · [Sample files](samples/README.md) |
| Understand results or implementation | [Metrics definitions](docs/metrics-definitions.md) · [Architecture and decision records](docs/architecture.md) |
| Review privacy, deployment boundaries, or dependencies | [Network](docs/network.md) · [Threat model](docs/threat-model.md) · [Dependencies and licenses](docs/dependencies.md) |
| Reproduce performance measurements | [Benchmark commands](benchmarks/README.md) · [Recorded results](benchmarks/RESULTS.md) |
| Report a vulnerability privately | [Security policy](SECURITY.md) |

The project is licensed under the [MIT License](LICENSE).

### Self-hosted sample screens

The bundled 1,000-trade sample produced these screens in a disposable test journal.

![Analytics with synthetic equity and drawdown](docs/screenshots/sample-analytics.png)
![Trades from synthetic data](docs/screenshots/sample-trades.png)
