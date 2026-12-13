# Security notes

## Local data and network boundary

- The supported development commands bind the API and web server to loopback (`127.0.0.1`). The API rejects any request carrying an Origin header that is not in its configured allow-list.
- Uploads are size-limited. XLSX archive validation rejects excessive expansion, excessive member counts, and absolute or parent-traversal member paths. File extension and content signatures are checked before parsing.
- Uploaded originals are discarded after parsing. Journal values stay in the API host’s DuckDB and Parquet storage. Provider requests are optional, require explicit consent, and use the selected provider endpoint. No telemetry is configured.

## Export and credential controls

- CSV output is parsed after serialization and every cell is checked. Cells beginning with `=`, `+`, `-`, `@`, tab, carriage return, or optional leading spaces before those prefixes receive a leading apostrophe. This covers trade, segment, Coach-report, rejected-row, and CSV-in-ZIP exports. JSON numbers remain numeric.
- Provider keys are stored through `keyring` in the OS keychain. The API returns only a masked hint; the database, captured logs, exports, and every ZIP member are checked by a canary-key test.
- ZIP exports are assembled locally and do not contain the provider key.

## Historical backend audit (2026-11-13)

Each item was re-verified with a test run. "Fixed" means a test failed or the control was missing and was changed in this phase.

| # | Control | Result | Evidence |
| --- | --- | --- | --- |
| 1 | API binds only to 127.0.0.1; Host guard allows `127.0.0.1` and `localhost` | Verified | `test_api_binds_only_to_localhost_by_default`, `test_api_host_setting_rejects_non_loopback_bind_addresses`, `test_wrong_host_is_rejected` |
| 2 | Origin present and not allow-listed is rejected, including simple cross-origin POSTs and preflights | Fixed (middleware and tests tightened) | `test_request_from_unlisted_origin_is_rejected`, `test_cors_options_preflight_from_unlisted_origin_rejected` |
| 3 | Body-size limits on every endpoint (small JSON cap, larger upload cap, streamed bodies without Content-Length cut off); archive traversal and zip-bomb rejection | Fixed (limits applied to every endpoint) / archive checks verified | `test_global_request_body_limit_rejects_non_upload_endpoint`, `test_json_endpoints_use_a_small_body_cap_below_the_upload_limit`, `test_streamed_body_without_content_length_is_cut_off`, existing XLSX archive tests |
| 4 | Security headers on API responses | Verified | `test_all_api_responses_have_security_headers` |
| 4 | CSP and headers on the Vite dev and preview servers; shader runs under the CSP | See the web header results in `docs/test-report.txt` (`shader.spec.ts`) | `web/vite.config.ts` |
| 5 | Provider keys only in the OS keychain; no key in DB, logs, exports or ZIP | Verified | Canary-key test (existing) |
| 5 | Logs never contain notes, trade ids or file names | Verified (new) | `api/tests/security/test_data_handling.py::test_notes_trade_ids_and_filenames_never_reach_the_logs` |
| 6 | Imports treat cells as data: formula neutralisation on export, no instruction-following from notes | Verified | Existing export-escaping tests; notes are stored and returned as plain strings and are never interpreted. The AI mapping help sends value shapes only. |
| 7 | `pip-audit` and `pnpm audit` | See the dependency audit below | |
| 8 | SQL path accepting model-written queries | None exists. Coach tools take typed arguments only. | `test_coach_tools_expose_no_free_form_sql_or_query_argument`, `test_coach_tool_call_rejects_unknown_arguments`. A SELECT-only guard is therefore not needed; if a SQL tool is ever added it must ship with one. |

## Dated dependency audit results

The November 12–13, 2026 runs provide historical evidence. On November 13, `pip-audit` reports no known vulnerabilities, and `pnpm audit` reports 7 findings (1 high, 5 moderate, 1 low), all listed below. There are no critical findings.

Commands:

```powershell
uv run --directory api --with pip-audit pip-audit --local
pnpm audit
```

`pip-audit` reported no known vulnerabilities in the installed API environment. The first JavaScript audit found two critical Tinypool advisories, one high Zod advisory, five moderate advisories, and one low advisory. Tinypool was `1.1.1`; it is now pinned to patched `2.1.2` via `pnpm-workspace.yaml`. A repeat audit removed both critical findings.

### High finding resolved

| Package | Finding | Current version | Patched version | Reason and mitigation |
| --- | --- | --- | --- | --- |
| zod | GHSA-mrhx-c7xc-m3w5: memory exhaustion while validating oversized constrained collections | 3.25.76 | 4.6.6 or later | Resolved 2026-11-17: migrated to Zod 4.6.7. The only code change was the `parseWith` schema type in `web/src/lib/api.ts`; lint, typecheck, 62 unit tests and the production build pass. |

### Remaining lower-severity advisories

Before the 2026-11-17 upgrades the audit reported five moderate advisories and one low advisory:

- Vitest and `@vitest/mocker` advisories are resolved by upgrading to Vitest 4.1.12 (2026-11-17).
- `glob` and `minimatch` advisories arrive transitively through `vite-plugin-pwa`/`workbox-build` and `typescript-eslint`; the published patched ranges require major versions. They are build/development dependencies.
- `deepmerge` 4.3.1 has a low-severity advisory with no patched version listed, through `workbox-build`.

The November 17, 2026 run reported two moderate findings (`glob` and `minimatch`) and one low finding (`deepmerge`) through build dependencies. Consult the [current CI workflow](../.github/workflows/ci.yml) for the checks run on each revision.

## Known limitations

- The current provider catalog has no Ollama adapter; installing Ollama does not connect it to this app.
- Browser printing an exported HTML report to PDF is controlled by the browser and is not an application-generated PDF export.
- Optional cloud AI use sends selected result data to the chosen provider only after consent. Review that provider's own retention and billing terms before enabling it.

## Security settings

These settings are opt-in.

| Setting | Effect |
| --- | --- |
| `LEDGER_PUBLIC=1` | Requires [Google owner configuration](google-signin-setup.md) and explicit `LEDGER_CORS_ORIGINS`. Enables login and disables the API documentation endpoints. |
| `LEDGER_DEMO_READONLY=1` | Import, edit, delete, wipe, key storage and settings writes refused; read-only banner in the UI |
| `LEDGER_SCANNER=auto` (default), `clamd` or `defender` | Scan the quarantined upload before parsing |

The API sets the journal directory to mode 700 on POSIX. On Windows it applies an owner-only ACL with icacls and verifies the owner, inheritance and grant. Use a dedicated directory. Inspect legacy child permissions and run scripts/verify-windows.ps1 before trusting a migrated journal.

### Bandit findings (Ruff `S` rules)

- `S608` in `store/db.py` and `store/raw.py`: interpolated parts are constants, table names from fixed
  tuples, column names checked against an allow-list, or WHERE/ORDER fragments built from allow-listed
  fields. Every value is bound as a parameter.
- `S101`: `assert` only narrows types for the checker; no security decision depends on it.
- `S105`: `llm_secret_store` is a mode name (`keyring` or `memory`), not a secret.
- `S112`: a keychain failure must not undo a data wipe.

### CI exceptions policy

CI fails on any high or critical `pnpm audit` finding and on any `pip-audit` finding. An
exception is allowed only when it is recorded in this file with the package, advisory, reason and
review date.

## Test coverage

- `api/tests/security/test_malicious_corpus.py`: zip bombs, zip-slip, macro and external-link workbooks, wrong magic bytes, polyglots, DDE formulas, oversized rows and columns, nested JSON, prototype keys, and seeded fuzzing. Every file is refused or gets a structured error, never a 500. The EICAR case runs only when ClamAV is installed.
- `api/tests/security/test_request_attacks.py`: spoofed Host and Origin, missing client header, rate limiting, path traversal, SQL injection strings in every filter and sort, and error bodies that never show internals.
- `web/e2e/zz-security.spec.ts`: hostile symbols render as text, the web app sends `X-Ledger-Client`, strict page headers, and forged requests are refused.
- Known limits: `style-src` keeps `'unsafe-inline'` because charts and React inline styles need it. The dev server also allows inline scripts for the Vite refresh preamble; The configured Vite preview server uses a stricter script policy. Production hosting must serve the corresponding headers.

## Production audit, 2026-12-12

- Ruff including S rules passed. Pyright passed. The request, rollback, access and store run passed 43 tests. The final targeted API and provider run passed 17 tests with overlap.
- pip-audit against frozen uv export reported no known vulnerabilities before M4. pnpm audit reported one low and one moderate, no high or critical. Repeat against release lockfiles.
- Gitleaks 8.24.3 initially reported two generic keys in historical test fixtures (security canary 80611dc1 and mock LLM key b73679a5). Only those fingerprints are excepted in .gitleaksignore. Repeat scan of 78 commits reported no leaks.
- The stable ZAP image exceeded the Docker filesystem. The smaller ZAP 2.17.1 Automation Framework passive check succeeded on local /health and /api/auth/status with disposable data. This covers only two responses. Full baseline spider, production UI, TLS and authenticated routes remain unverified.
- Production preview CSP excludes inline scripts and styles. The development server still permits inline React refresh and CSS injection. Check charts and virtualized tables in a production browser before release.
- Schema versions 1 and 2 establish the initial schema and legacy upgrades. Store startup snapshots pending migrations and applies them in one transaction. Invalid or future histories block startup. Backups contain private journal data and need the same protection as live data.

## M6 local verification

Final dependency audits after Authlib and OpenAPI tooling reported no known pip findings and two pnpm findings (one low, one moderate). CI already blocks high and critical findings. The core security, store and ingestion test run passed 220 tests with the optional EICAR check skipped. Coverage was 83.67%.

Docker Compose configuration and both Docker build checks passed. The cloud builder required a temporary host CA trust bundle via the ca_bundle BuildKit secret. No TLS verification was disabled. Both images built. An isolated, read-only non-root API container with all capabilities dropped, no-new-privileges, no network and disposable credentials returned 200 on /health and 401 on /api/trades. Caddy validated the configuration inside the restricted proxy container. The full composed HTTPS service was not started. Rebuild web assets without test API overrides before deployment.

### Second-pass controls

The API logger emits fixed event names, UTC timestamps and levels. It discards arbitrary messages and arguments. Request models reject extra keys and coercion, with explicit date parsing for ISO date fields. JSON responses with a declared size and the Coach event stream are limited to 32 MiB. Downloads use their own export and ownership checks. The export allows only associated regular Parquet and rejected CSV files and skips symlinks. On POSIX, protect the entire parent directory from write access by other accounts. A malicious process with the same user permissions remains a risk.

### Second verification pass

The follow-up pnpm audit reported GHSA-3924-r96c-gp9w (low) and GHSA-6jpm-p5cq-9q44 (moderate). Updating minimatch to 11.0.10 and terser to 5.51.3 cleared both findings. A repeat audit reported no known vulnerabilities.

Tested a public-mode API with disposable configuration and a production build behind the pinned Caddy binary on loopback. The local certificate was verified against its test CA. Chromium initially reported CSP font violations. The proxy now permits embedded data fonts alongside same-origin fonts. Rechecked the login screen at 1440 and 390 pixels with a pinned test certificate, no CSP violations, no protected shell, HTTPS preview URL and HSTS. The HTTP redirect preserves the path and targets standard HTTPS. The API returned 200 for health and auth status, 401 for trades, and a 302 login redirect without following it. This exercised local TLS. Verify public DNS, ACME, an actual Google callback and operating-system policies separately.

### Verification after the DuckDB fix

A single fetch of a status count could hold the DuckDB connection open. In test_resilience.py both test_export_after_status_probe cases reproduced the failure before the change. Consuming all rows before releasing the lock fixed both. The subsequent Linux check passed 462 API tests including the test-only EICAR signature. Only the Windows Job Object case was skipped. For the 67 web tests the coverage run measured 93.44% lines, 88.15% statements, 81.34% branches and 82.35% functions on the core selection.

Lighthouse 13.0.3 used the default mobile profile against a production Dashboard served over HTTPS on localhost with the pinned Caddy binary, internal test certificate, same-origin API and disposable persistent journal. The final three idle runs after the touch-only graphics change were as follows.

| Run | Performance | Accessibility | First contentful paint | Largest contentful paint | Total blocking time |
|---|---|---|---|---|---|
| 1 | 91 | 100 | 1.8 s | 2.1 s | 310 ms |
| 2 | 91 | 100 | 1.8 s | 2.0 s | 310 ms |
| 3 | 94 | 100 | 1.8 s | 2.1 s | 220 ms |

The three timing audits in the table reduced the performance score. The two remaining scored metrics reached full marks. These are local measurements. Earlier Vite preview runs were slower, including 76–82 performance before the final touch optimization. The public Google callback was not part of the measurement.

A separate attempt to start the restricted Compose pair using local review images and isolated networking ran out of Docker VFS storage during container creation. No journal started in that attempt. The deployment kit still needs a complete Compose startup and external certificate test. The official stable ZAP image also exceeded disk capacity. A separate request for its registry manifest was denied. Run the full passive baseline on staging.

## Close-out checks on 2026-12-13

The locked Python dependency audit and pnpm audit found no known vulnerabilities. Gitleaks 8.24.3 with redaction found no leaks across the 99 commits through part 4. CI repeats the history scan on publication. Five Node tests cover report and release failure paths. The dedicated security run passed 127 tests with one Windows-only skip. ClamAV used a test signature database. Hosted fresh definitions, Windows enforcement and passive ZAP results remain pending. No new exceptions were added. See [verification evidence](security-verification.md).
