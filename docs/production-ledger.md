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
| M3 migrations and data safety | partial | added store/db.py schema_version, test_migration_replay_and_rollback, test_resilience.py. Reviewed export allow-list and excluded symlinks in store/export.py. Windows ACL verification pending |
| M3 logging and redaction | done-tested | security/events.py and logging_setup.py, test_api_log_discards_values, test_redacted_event and test_rate_limit_returns_429_and_is_logged |
| M3 audits and CI | partial | security.md, .gitleaksignore, .github/workflows/ci.yml. pnpm audit and pip-audit clean after updates, redacted Gitleaks history clean. Full ZAP baseline pending |
| M4 owner binding | done-tested | added security/auth.py GoogleOwner, test_session_lifecycle and test_reject_bad_login |
| M4 OIDC and PKCE | partial | Authlib PKCE and validation, test_google.py passed. Google documentation blocked by cloud policy. Live test pending |
| M4 sessions | done-tested | fixed SessionStore and security/routes.py, test_limits, test_session_lifecycle |
| M4 login UI | partial | AuthGate.tsx and google.spec.ts. Settings sign-out retry, 401 expiry and axe passed at both widths. Official artwork and current branding review pending |
| M4 configuration and guide | partial | settings.py, .env.example, google-signin-setup.md. Verify current redirect requirements with Google |
| M4 mock and browser tests | done-tested | test_google.py 11 passed, google.spec.ts 2 passed including axe in Chromium |
| M5 screen audit and navigation | partial | Navigation.tsx, App.tsx, routes.ts, navigation.spec.ts passed. All 17 a11y.spec.ts cases passed across desktop and mobile. Reviewed route focus, screen states, noUnused settings and console/TODO searches. Fixed PageDown listener race in smooth-scroll.spec.ts, 4/4 repeated runs passed. Final browser regression pending |
| M5 product polish | partial | Diagnostics.tsx, Settings.tsx, Dashboard.tsx, data_routes.py, test_diagnostics_allowlist, synthetic screenshots. Added retention disclosure, fixed import locale, scheduled deletions with Undo, VITE_SITE_ORIGIN for preview URL. Verify updated Settings flows |
| M5 types and coverage | done-tested | added api-contract.mjs and client.ts, pnpm api:contract passed, coverage:core 83.67% against 75% (220 passed, 1 skipped). Auth and diagnostics use generated GET types. 67 web tests passed, selected frontend line coverage 93.44% against 75% |
| M5 documentation and ADRs | done-untested | README, user-guide.md, faq.md, architecture.md, ADR 0015–0017, SECURITY.md verified, CHANGELOG, CONTRIBUTING, CODE_OF_CONDUCT and templates added |
| M6 deployment kit | partial | Dockerfile, compose.yaml, deploy/Caddyfile and README. Docker build lint, Compose config, API smoke 200/401 and Caddy validation passed. Local Caddy TLS and redirect passed. External certificates, Compose runtime and Windows pending |
| M6 CI gates | partial | .github/workflows/ci.yml, Dependabot and brand check. Added browser, contract, coverage, Windows Job Object test, temporary journal and Docker gates. Hosted CI and branch protection pending |
| M6 fresh clone and full verification | partial | bootstrap passed, fixed scripts/dev.mjs port shadowing, fresh dev health and web 200. Fresh 7e757f7 bootstrap and dev 200 on both ports passed. Earlier fresh check passed. All 17 a11y.spec.ts cases passed. Final runs pending |
| M6 Lighthouse | partial | Lighthouse 13.0.3 production preview 57 performance and 100 accessibility. Improve blocking time and paint metrics, repeat without concurrent checks |
| M6 conditional version and changelog | not started | release blocked. Version unchanged until all gates pass |

## Resume after the M6 checkpoint

- Original checkout had no production branch, stash or production ledger. Branch base was verified against remote main d1386fc. Local main was stale. Existing branches retained because feat/easy-import was not fully merged.
- Check outstanding run logs in the cloud workspace under /workspace/work if retained. See check.log, fresh-check.log, fullbrowser.log and the matching exit markers check.exit, fresh.exit and fullbrowser.exit. No final pass recorded. Full pytest collected 457 cases, up from 433. The initial run showed a failure at case 82 in coach/test_service_and_api.py. Confirm the traceback and rerun the 10,000-trade timing test alone before drawing conclusions. Do not weaken performance assertions.
- The browser suite started before the lazy chart test changes. Analytics at both widths and Behavior at 390 waited for offscreen canvases before axe. Recheck web/e2e/a11y.spec.ts, then the entire suite. Record any further failures. Use E2E_API_PORT=18765 and E2E_CHROMIUM_PATH=/usr/bin/chromium on this computer. Avoid concurrent load for timing checks.
- Fresh checkout ae46add passed pnpm bootstrap. After applying the port variable fix, pnpm dev returned 200 for /health and / using ports 18766 and 5174. Fresh web tests passed 64/64. Rerun final checks from the latest commit. The default ports are unchanged.
- Lighthouse measured the production Dashboard while other checks ran. Performance lost points on total blocking time, first contentful paint, largest contentful paint, speed index and cumulative layout shift. Repeat on an idle machine before making design or rendering changes.
- Resolve partial items above before any release. No production Google credentials, externally reachable TLS deployment, live antivirus, or Windows runner were used. Preserve version 0.1.0 and leave push, merge and tagging to the owner.
