# Production ledger

Base d1386fc, 64 web and 432 API tests passed, optional scanner skipped. Paths below are relative to docs, api/src/trade_ledger, api/tests, web or the repository root. Each milestone commit includes its ledger update.

| Item | Status | Evidence or next work |
|---|---|---|
| M1 scorecard and OWASP | done-untested | added production-readiness.md, source review |
| M1 threats | done-untested | verified and extended threat-model.md |
| M1 remediation | partial | verified remediation evidence in production-readiness.md, Windows and deployed TLS checks remain |
| M2 quarantine and disposal | done-tested | fixed ingest/service.py and staging.py, test_original_discarded, test_api_imports.py. Crash cleanup remains an operational risk |
| M2 content checks | done-tested | fixed BIFF EOF padding in security/files.py, test_legacy_workbook_in_worker verifies synthetic XLS, truncated and macro inputs |
| M2 limits and XML | done-tested | added defusedxml, fileio.py and staging.py, test_unsafe_xml and test_truncated_and_nested_inputs |
| M2 worker isolation | partial | added restrictions.py and sandbox.py, test_worker_limits.py passed Linux. Windows Job Object untested, native network isolation outside Linux and restricted deployment pending |
| M2 scanner disclosure | done-tested | verified security/scanner.py, added Import.tsx disclosure, test_original_discarded. ClamAV 1.4.6 test-only EICAR signature passed, easy-import.spec.ts Not scanned passed |
| M2 malicious corpus | done-tested | extended test_malicious_corpus.py including test_fuzz_upload, EICAR skipped without scanner |
| M3 global gate and limits | done-tested | middleware.py and input models, test_strict_request_bounds and test_public_default_deny. Coach streams capped and share heavy-job slots |
| M3 SQL paths SSRF and browser controls | done-tested | verified test_request_attacks.py, test_llm_coach.py, fixed llm/provider.py and vite.config.ts. Reviewed SQL identifiers, file paths, providers, subprocess and deserialization sinks. Caddy HTTPS login CSP passed at both widths after font fix |
| M3 migrations and data safety | partial | added store/db.py schema_version, test_migration_replay_and_rollback, test_resilience.py. Reviewed export allow-list and excluded symlinks in store/export.py. Fixed DuckDB unfinished results in status and startup queries. test_export_after_status_probe failed both cases before and passed both after. Windows ACL verification pending |
| M3 logging and redaction | done-tested | security/events.py and logging_setup.py, test_api_log_discards_values, test_redacted_event and test_rate_limit_returns_429_and_is_logged |
| M3 audits and CI | partial | security.md, .gitleaksignore, .github/workflows/ci.yml. pnpm audit and pip-audit clean after updates, redacted Gitleaks history clean. Full ZAP baseline pending |
| M4 owner binding | done-tested | added security/auth.py GoogleOwner, test_session_lifecycle and test_reject_bad_login |
| M4 OIDC and PKCE | partial | Authlib PKCE and validation, test_google.py passed. Google documentation blocked by cloud policy. Live test pending |
| M4 sessions | done-tested | fixed SessionStore and security/routes.py, test_limits, test_session_lifecycle |
| M4 login UI | partial | AuthGate.tsx and google.spec.ts. Settings sign-out retry, 401 expiry and axe passed at both widths. Official artwork and current branding review pending |
| M4 configuration and guide | partial | settings.py, .env.example, google-signin-setup.md. Verify current redirect requirements with Google |
| M4 mock and browser tests | done-tested | test_google.py 11 passed, google.spec.ts 2 passed including axe in Chromium |
| M5 screen audit and navigation | done-tested | Navigation.tsx, App.tsx, routes.ts, navigation.spec.ts passed. All 17 a11y.spec.ts cases passed across desktop and mobile. Reviewed route focus, screen states, noUnused settings and console/TODO searches. Fixed PageDown listener race in smooth-scroll.spec.ts, 4/4 repeated runs passed. Final Chromium suite passed |
| M5 product polish | done-tested | Diagnostics.tsx, Settings.tsx, Dashboard.tsx, data_routes.py, test_diagnostics_allowlist, synthetic screenshots. Added retention disclosure, fixed import locale, scheduled deletions with Undo, VITE_SITE_ORIGIN for preview URL. 14 targeted Chromium cases passed including scheduling, Undo, sign-out and templates |
| M5 types and coverage | done-tested | added api-contract.mjs and client.ts, pnpm api:contract passed, coverage:core 83.67% against 75% (220 passed, 1 skipped). Auth and diagnostics use generated GET types. 67 web tests passed, selected frontend line coverage 93.44% against 75% |
| M5 documentation and ADRs | done-untested | README, user-guide.md, faq.md, architecture.md, ADR 0015–0017, SECURITY.md verified, CHANGELOG, CONTRIBUTING, CODE_OF_CONDUCT and templates added |
| M6 deployment kit | partial | Dockerfile, compose.yaml, deploy/Caddyfile and README. Docker build lint, Compose config, API smoke 200/401 and Caddy validation passed. Local Caddy TLS and redirect passed. Combined Compose start failed copying API layers on VFS before startup. Verify on a larger Docker host, then test external certificates and Windows |
| M6 CI gates | partial | .github/workflows/ci.yml, Dependabot and brand check. Added browser, contract, coverage, Windows Job Object test, temporary journal and Docker gates. Hosted CI and branch protection pending |
| M6 fresh clone and local verification | done-tested | bootstrap passed, fixed scripts/dev.mjs port shadowing, fresh dev health and web 200. Fresh bootstrap and both dev endpoints passed at 7e757f7. Fresh b9d7bb2 pnpm check passed, 67 web and 460 API, 1 Windows-only skip. Export and dropped-stream tests each passed twice on an isolated API after fixes. Latest checkout pnpm check passed with 462 API and 67 web, only the Windows job skipped. Final pnpm test:e2e passed 112, 0 failed or flaky. The one conditional temporary journal case passed separately |
| M6 Lighthouse | done-tested | Shell.tsx skips unused graphics modules on touch, shell-effects.css uses the static wordmark. Production HTTPS via deploy/Caddyfile scored 91/100, 91/100, 94/100. See security.md for measurements |
| M6 conditional version and changelog | not started | release blocked. Version unchanged until all gates pass |

## Verification notes

- The original checkout had no production branch, stash or ledger. production/finalize started at remote main d1386fc. Unrelated local branches and stale local main were preserved. No push, merge or tag.
- The prior browser run had 95 passes, 16 failures and one temporary-mode skip. The first rerun had 110 passes, one PageDown timeout and the same skip. The listener fix passed four repeated cases, temporary isolation passed separately and the latest Settings group passed 14 cases.
- Two cold Coach timing assertions failed under concurrent browser load. Both passed in the fresh checkout without changing the thresholds, metrics or Coach logic. The scanner-enabled run used a test-only signature, not current antivirus definitions.
- See [release checklist](release-checklist.md) for the external steps, test environments and release conditions. Version remains 0.1.0.
- The next full run identified two intermittent issues. A partial DuckDB fetch blocked exports after a status check. Both probe regression cases reproduced the issue and now pass. chaos.spec.ts now blocks worker interception in the simulated outage suite and waits for an actual failed stream request. Four isolated repeat cases passed.

## Final local result at 9c4eff2

| Gate | Result |
|---|---|
| pnpm check | 462 API passed (+30 from baseline) with only test_windows_worker_job skipped on Linux. 67 web passed (+3). Both cold Coach tests and the 10,613-trade benchmark met the original limits when run serially. |
| Browser | 112 passed, no failures or retries reported. The additional temporary-mode test passed separately, covering all 113 cases. Chromium, synthetic records, mock Google and mock AI. |
| Build and contracts | ESLint, strict TypeScript, Ruff with S rules, Pyright, brand, OpenAPI comparison, frontend coverage and production build passed. Rebuilt without the E2E API override. Vite reported third-party annotation and chunk-size warnings. |
| Security | 117 of 118 security cases passed including ClamAV test signature. The Windows-only case needs Windows. pip-audit, pnpm audit and redacted Gitleaks scans clean. Full passive ZAP baseline outstanding. |
| Operations | Latest Compose config and both Docker build checks clean. Local Caddy HTTPS works. Combined runtime, public TLS, keychain, live AV and Google approval remain unverified. CI configuration is local until the owner publishes it. |

No Critical finding was confirmed. Original High findings and control boundaries are tracked in [production readiness](production-readiness.md). The next release review must address the partial rows and [manual steps](release-checklist.md) before setting 1.0.0.

## Close-out except Google

| Item | Status | Evidence or next work |
|---|---|---|
| 1 Docker | partial | Dockerfile multi-stage production venv, internal API network in compose.yaml, deploy/verify.yaml and scripts/verify-deploy.*. Compose config and both Docker build checks passed here. Runtime, egress and new sizes SKIPPED on VFS under 1 GiB free. Prior images were 826 MB API and 70.2 MB proxy. |
| 2 Windows | partial | security/perms.py, restrictions.py and sandbox.py. Mocked ACL, Job Object and scrubbed subprocess checks passed on Linux. 26 non-EICAR corpus cases passed using the live socket harness. scripts/verify-windows.ps1 exercises the native Windows controls. Native validation still required. |
| 3 Antivirus | done-tested | scanner.py, test_scanner.py, scripts/check-av.py. ClamAV accepted clean control and rejected EICAR over live HTTP with test-only definitions. Auto detection and Defender status mapping tested with mocks. security.yml requires fresh signatures in hosted CI. |
| 4 Hosted checks | partial | ci.yml, security.yml, deploy-smoke.yml and lighthouse.yml parsed with SHA pins. scripts/test-ports.mjs and temporary Playwright test passed alongside dev. scripts/lighthouse.mjs scored 90/100, 89/100, 90/100. ZAP skipped for disk. Hosted jobs and github-setup.* need owner review and execution. |
| 5 Local verification and release | done-tested | scripts/verify-local.mjs, verification.mjs and release-gate.mjs, docs/release-checklist.md and security-verification.md. Four Node tests passed for stale and missing evidence, failure continuation, version transforms and occupied ports. Real release refusal verified without changing version. Positive release deliberately not invoked. Native Windows and hosted evidence remain open. |
| 6 Linux verification, 2026-12-13 | done-tested | pnpm check passed with 67 web and 472 API tests, one Windows-only skip. Dedicated security suite passed 127 with the same skip. Five verifier tests passed, including complete report output under missing dependencies. Brand, OpenAPI, Ruff, Pyright, pnpm audit, pip-audit and Gitleaks passed. YAML and action pins checked by parsing. Temporary browser case passed. Full Playwright, new Docker image sizes and ZAP skipped with less than 1 GiB free. |

The Lighthouse mobile median met the 90/90 gates at 90 performance and 100 accessibility. The 89 performance run flagged first and largest contentful paint, blocking time, main-thread work, forced reflow, unused CSS and JavaScript, and cache lifetimes. Review the hosted artifact for repeatability. The complete positive verify:local run requires a Windows machine with sufficient disk. No Google setup, publication, version change, merge or tag was performed.

## Windows launch follow-up

Partial. security/perms.py uses Windows PowerShell’s .NET ACL reader without module autoload and reports redacted failure details. test_worker_limits.py and test_health.py passed 14 cases on Linux with one native Windows skip. Awaiting Windows launch verification.
