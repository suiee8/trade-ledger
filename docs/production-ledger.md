# Production ledger

Base d1386fc, 64 web and 432 API tests passed, optional scanner skipped. Paths below are relative to docs, api/src/trade_ledger, api/tests, web or the repository root. Each milestone commit includes its ledger update.

| Item | Status | Evidence or next work |
|---|---|---|
| M1 scorecard and OWASP | done-untested | added production-readiness.md, source review |
| M1 threats | done-untested | verified and extended threat-model.md |
| M1 remediation | partial | see ranked findings in production-readiness.md |
| M2 quarantine and disposal | done-tested | fixed ingest/service.py and staging.py, test_original_discarded, test_api_imports.py. Crash cleanup remains an operational risk |
| M2 content checks | partial | extended security/files.py, test_upload_safety.py and test_malicious_corpus.py. Verify legacy XLS fixtures |
| M2 limits and XML | done-tested | added defusedxml, fileio.py and staging.py, test_unsafe_xml and test_truncated_and_nested_inputs |
| M2 worker isolation | partial | added restrictions.py and sandbox.py, test_worker_limits.py passed Linux. Windows Job Object untested, native network isolation outside Linux and restricted deployment pending |
| M2 scanner disclosure | partial | verified security/scanner.py, added Import.tsx disclosure, test_original_discarded. Live scanner and browser check pending |
| M2 malicious corpus | done-tested | extended test_malicious_corpus.py including test_fuzz_upload, EICAR skipped without scanner |
| M3 global gate and limits | partial | fixed middleware.py, metrics/routes.py, ingest/options.py. test_production.py, test_api_hardening.py. Finish model bounds and streamed response review |
| M3 SQL paths SSRF and browser controls | partial | verified test_request_attacks.py, test_llm_coach.py, fixed llm/provider.py and vite.config.ts. Production browser CSP and full static sink review pending |
| M3 migrations and data safety | partial | added store/db.py schema_version, test_migration_replay_and_rollback, test_resilience.py. Windows ACL and full export review pending |
| M3 logging and redaction | partial | security/events.py JSON, test_redacted_event and test_rate_limit_returns_429_and_is_logged. General API log formatting pending |
| M3 audits and CI | partial | security.md, .gitleaksignore, .github/workflows/ci.yml. Full ZAP baseline and release rerun pending |
| M4 owner binding | done-tested | added security/auth.py GoogleOwner, test_session_lifecycle and test_reject_bad_login |
| M4 OIDC and PKCE | partial | Authlib PKCE and validation, test_google.py passed. Google documentation blocked by cloud policy. Live test pending |
| M4 sessions | done-tested | fixed SessionStore and security/routes.py, test_limits, test_session_lifecycle |
| M4 login UI | partial | AuthGate.tsx and google.spec.ts. Official artwork, current branding review and logout failure UI pending |
| M4 configuration and guide | partial | settings.py, .env.example, google-signin-setup.md. Verify current redirect requirements with Google |
| M4 mock and browser tests | done-tested | test_google.py 11 passed, google.spec.ts 2 passed including axe in Chromium |
| M5 screen audit and navigation | not started | pending verification |
| M5 product polish | not started | pending verification |
| M5 types and coverage | not started | pending verification |
| M5 documentation and ADRs | not started | pending verification |
| M6 deployment kit | not started | pending verification |
| M6 CI gates | not started | pending verification |
| M6 fresh clone and full verification | not started | pending verification |
| M6 Lighthouse | not started | pending verification |
| M6 conditional version and changelog | not started | pending verification |
