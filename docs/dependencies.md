# Dependencies and licenses

This inventory covers the app's direct dependencies and selected transitive and development tools. The [web lockfile](../pnpm-lock.yaml) and [API lockfile](../api/uv.lock) record the resolved dependency trees.

Trade Ledger uses the MIT license. When redistributing Apache-2.0 dependencies, include the Apache license and retain applicable attributions from any upstream `NOTICE` file. The `web` production build copies the installed ECharts license, notice, and related d3 and zrender licenses into `dist/licenses/echarts/`. Keep that directory with the deployed assets. The OFL-1.1 fonts may be bundled and self-hosted with their license text included.

## Shipped to the browser (web runtime)

| Package | Version | License | Purpose |
| --- | --- | --- | --- |
| react | 19.3.1 | MIT | UI rendering |
| react-dom | 19.3.1 | MIT | DOM rendering |
| zod | 4.6.7 | MIT | Runtime validation of API responses |
| clsx | 2.1.1 | MIT | Class name composition |
| tailwind-merge | 3.7.0 | MIT | Tailwind class conflict resolution |
| lenis | 1.3.29 | MIT | Smooth page scrolling for mouse wheels and trackpads |
| @fontsource/sora | 5.3.0 | OFL-1.1 | Self-hosted display font |
| @fontsource/manrope | 5.3.0 | OFL-1.1 | Self-hosted UI font |
| @fontsource/jetbrains-mono | 5.3.0 | OFL-1.1 | Self-hosted numeric font |


## Build and development only (web)

| Package | Version | License |
| --- | --- | --- |
| vite | 6.4.6 | MIT |
| vite-plugin-pwa | 1.3.0 | MIT |
| @vitejs/plugin-react | 4.7.0 | MIT |
| tailwindcss | 4.3.5 | MIT |
| @tailwindcss/vite | 4.3.5 | MIT |
| typescript | 5.9.3 | Apache-2.0 |
| vitest | 4.1.12 | MIT |
| eslint | 9.39.5 | MIT |
| @eslint/js | 9.39.5 | MIT |
| typescript-eslint | 8.72.2 | MIT |
| eslint-plugin-react-hooks | 5.2.0 | MIT |
| eslint-plugin-react-refresh | 0.4.26 | MIT |
| globals | 14.0.0 and 16.5.0 | MIT |
| @types/react | 19.3.0 | MIT |
| @types/react-dom | 19.3.0 | MIT |
| @types/node | 22.20.5 | MIT |

Two transitive build-time packages have non-MIT licenses. Neither is shipped in the browser bundle:

- `lightningcss` 1.33.0 (MPL-2.0) is a CSS build tool. MPL-2.0 applies per file, so it is compatible with distributing this MIT project.
- `caniuse-lite` 1.0.30001823 (CC-BY-4.0) is browser-support data used by build tools.

## Runtime (API)

| Package | Version | License | Purpose |
| --- | --- | --- | --- |
| fastapi | 0.162.4 | MIT | HTTP API |
| starlette | 1.10.0 | BSD-3-Clause | Web framework under FastAPI |
| uvicorn | 0.54.0 | BSD-3-Clause | ASGI server |
| pydantic | 2.14.3 | MIT | Data validation |
| pydantic-settings | 2.16.2 | MIT | Environment configuration |
| polars | 2.1.0 | MIT | ETL and metrics |
| duckdb | 2.0.0 | MIT | Embedded database, trade views, and Parquet writer for raw rows |
| pyarrow | 26.0.1 | Apache-2.0 | Arrow bridge DuckDB uses to read Polars frames during bulk inserts |
| keyring | 25.7.0 | MIT | Stores provider credentials in the operating-system keychain |
| tzdata | 2026.6 | Apache-2.0 | IANA timezone database, needed on Windows |
| numpy | 2.5.4 | BSD-3-Clause and others | Numerical arrays |
| scipy | 1.18.1 | BSD-3-Clause | Statistics |
| openpyxl | 3.1.5 | MIT | XLSX support in the test suite |
| httpx | 0.28.1 | BSD-3-Clause | HTTP client for provider adapters and API tests |
| orjson | 3.13.0 | MPL-2.0 AND (Apache-2.0 OR MIT) | JSON serialization |
| python-calamine | 0.9.1 | MIT | Reads XLSX and XLS cached values |
| charset-normalizer | 3.5.2 | MIT | Encoding detection for non-UTF-8 text |

`uvicorn[standard]` adds `httptools` (MIT), `watchfiles` (MIT), and `websockets` (BSD-3-Clause).

## Development and tests (API)

| Package | Version | License |
| --- | --- | --- |
| pytest | 9.2.0 | MIT |
| ruff | 0.17.4 | MIT |
| pyright | 1.1.414 | MIT |
| httpx2 | 2.16.0 | BSD-3-Clause |

`certifi` (MPL-2.0) is installed as a transitive dependency of the HTTP client. MPL-2.0 is file-level copyleft, so it does not change the license of this project.

## Build tools (web icons)

| Package | Version | License | Purpose |
| --- | --- | --- | --- |
| @resvg/resvg-js | 2.6.2 | MPL-2.0 | Renders `web/icons/icon.svg` to PNG icons. Build-time only, not shipped. MPL-2.0 is file-level copyleft, so it does not change the license of this project. |

## Browser and accessibility checks

| Package | Version | License | Purpose |
| --- | --- | --- | --- |
| @playwright/test | 1.65.0 | Apache-2.0 | End-to-end tests and screenshots. Uses the installed Microsoft Edge, so no browser download. |
| playwright-core | 1.65.0 | Apache-2.0 | Installed with `@playwright/test`. |
| @axe-core/playwright | 4.14.0 | MPL-2.0 | Accessibility checks in the Playwright tests. Not shipped. MPL-2.0 is file-level copyleft, so it does not change the license of this project. |
| axe-core | 4.14.0 | MPL-2.0 | Installed with `@axe-core/playwright`. Not shipped. |

## Browser state, charts, and imports

| Package | Version | License | Purpose |
| --- | --- | --- | --- |
| echarts | 6.1.0 | Apache-2.0 | Equity and edge radar charts. Only the chart types and components the app uses are registered. Apache-2.0 requires keeping the NOTICE file with redistributed copies. |
| @tanstack/react-query | 5.107.1 | MIT | Server state, caching, and request retries |
| @tanstack/react-virtual | 3.14.26 | MIT | Virtualized rows in the Trades table |
| zustand | 5.1.0 | MIT | Filter and UI state |
| react-dropzone | 20.2.0 | MIT | Drag-and-drop file selection on the Import screen |

Development and test only (web):

| Package | Version | License |
| --- | --- | --- |
| jsdom | 31.0.0 | MIT |
| @testing-library/react | 16.3.3 | MIT |
| @testing-library/dom | 10.4.2 | MIT |

Phase 3 also uses `@resvg/resvg-js` 2.6.2 (MPL-2.0) for the PNG icon build, listed above.

The Trades table uses TanStack Virtual with plain column definitions. Shell animations use CSS and browser APIs. The adapted VengeanceUI animation patterns carry their MIT notice in [the shell stylesheet](../web/src/components/shell-effects.css).

## Transitive security override

| Package | Version | License | Purpose |
| --- | --- | --- | --- |
| tinypool | 2.1.2 | MIT | Vitest worker pool; pinned through `pnpm-workspace.yaml` to the patched release |

Optional cloud provider adapters use the runtime HTTP client. See the [provider catalog](../api/src/trade_ledger/llm/providers.py).

## Audit and browser tools (not application dependencies)

| Tool | Version | License | Use |
| --- | --- | --- | --- |
| pip-audit | 2.10.1 | Apache-2.0 | Ephemeral API dependency audit via `uv run --with pip-audit pip-audit --local`; not added to a project manifest or lockfile |
| Lighthouse CLI | 13.6.0 | Apache-2.0 | Ephemeral desktop performance audit in Microsoft Edge; not added to a package manifest or lockfile |

`pip-audit` is invoked ephemerally for the API dependency audit, so it is not added to `api/pyproject.toml` or `api/uv.lock`. Lighthouse is likewise invoked with `npx` and is not a shipped dependency.

## Regenerate this inventory

```powershell
pnpm -C web licenses list --json
uv run --directory api python -c "from importlib.metadata import distributions; [print(d.metadata['Name'], d.version, d.metadata.get('License-Expression') or d.metadata.get('License')) for d in distributions()]"
```

## Property-test dependencies

| Package | Version | License | Purpose |
| --- | --- | --- | --- |
| hypothesis | 6.170.15 | MPL-2.0 | Property tests. Development only. Not shipped. |
| sortedcontainers | 2.4.0 | Apache-2.0 | Installed with Hypothesis. Development only. |

## Upload worker

- defusedxml 0.7.1 (PSF license) rejects DTDs, entity expansion and external XML references before workbook decoding.
- olefile 0.47 (BSD) inspects legacy XLS compound storage and BIFF records before decoding.
- Linux requires the system libseccomp.so.2 (LGPL-2.1), e.g. Debian libseccomp2. Worker startup fails closed without it. Windows uses the operating system Job Object API.

## Google login

Authlib 1.9.11 (BSD-3-Clause) handles authorization code, PKCE and OIDC validation. Its JOSE implementation joserfc 1.8.0 (BSD-3-Clause) also signs test tokens. HTTPX2 (BSD-3-Clause), previously a dev dependency, is needed by this Authlib release for async exchanges. No paid service or browser SDK is required by this implementation.

## Development verification

- openapi-typescript 7.10.1 (MIT) generates declarations from the local FastAPI schema. The transport keeps the existing session and retry policy.
- pytest-cov 7.1.0 (MIT) and coverage.py 7.18.0 (Apache-2.0) report branch-independent statement coverage of import, security and store modules in the core test run.

The static tests/security/fixtures/legacy.xls sample was generated once with xlwt 1.3.0 (BSD) using a synthetic trade. No runtime writer is required. The integration test used Debian ClamAV 1.4.6 (GPL-2.0) with a disposable test signature database. This checks refusal on detection and does not validate the freshness or scope of a deployment's antivirus signatures.

- @vitest/coverage-v8 4.1.12 (MIT, development only) uses native V8 instrumentation for browser client, formatting, theme and shader controller unit coverage. Matched to Vitest 4.1.12.
- Existing transitive build dependencies minimatch 11.0.10 (BlueOak-1.0.0) and terser 5.51.3 (BSD-2-Clause) are pinned to patched releases for GHSA-3924-r96c-gp9w and GHSA-6jpm-p5cq-9q44.

- ClamAV and freshclam (GPL-2.0, optional local scanner and required CI scanner) verify uploaded files and EICAR. Windows can reuse the operating system's Defender installation. Neither is bundled.

## Release verification tools

These run outside the application. OWASP ZAP (Apache-2.0) provides a passive baseline. Lighthouse CLI 13.0.3 (Apache-2.0) measures the production build. GitHub CLI (MIT) applies repository settings. GitHub upload-artifact (MIT) preserves reports. The CodeQL action (MIT) runs only for public repositories using GitHub's free hosted analysis. No CodeQL engine is bundled or installed locally.

Gitleaks v8 (MIT) checks Git history locally. The verifier uses the installed CLI or the digest-pinned 8.24.3 Docker image with networking disabled.
