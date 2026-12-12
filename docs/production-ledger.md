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
| M3 global gate and limits | not started | pending verification |
| M3 SQL paths SSRF and browser controls | not started | pending verification |
| M3 migrations and data safety | not started | pending verification |
| M3 logging and redaction | not started | pending verification |
| M3 audits and CI | not started | pending verification |
| M4 owner binding | not started | pending verification |
| M4 OIDC and PKCE | not started | pending verification |
| M4 sessions | not started | pending verification |
| M4 login UI | not started | pending verification |
| M4 configuration and guide | not started | pending verification |
| M4 mock and browser tests | not started | pending verification |
| M5 screen audit and navigation | not started | pending verification |
| M5 product polish | not started | pending verification |
| M5 types and coverage | not started | pending verification |
| M5 documentation and ADRs | not started | pending verification |
| M6 deployment kit | not started | pending verification |
| M6 CI gates | not started | pending verification |
| M6 fresh clone and full verification | not started | pending verification |
| M6 Lighthouse | not started | pending verification |
| M6 conditional version and changelog | not started | pending verification |
