# Security verification map

Run `pnpm verify:local` from the repository root after bootstrap. It runs each check independently, records a partial report as it goes and returns nonzero for any missing evidence. Exit 77 from a standalone verifier means SKIPPED. The ignored docs/verification-report.md and artifacts/verification.json contain results and selected measurements without raw logs. For details rerun the command named in a failed row. Do not publish local reports containing real data.

| Control | Verification | Evidence |
|---|---|---|
| Toolchain, clean revision, unique ports, release refusal, brand | scripts/verification.test.mjs, test-ports.mjs and check-brand.mjs | prerequisites, ports, tooling and brand rows, CI validate |
| Deny by default, strict request bounds, CSRF, Origin, Host, CORS, request headers, error redaction, rate and concurrency limits | api/tests/security/test_api_hardening.py, test_request_attacks.py, test_production.py, api/tests/test_request_policy.py | check and core rows, validate job |
| Session lifetime, owner binding, state and token checks | test_google.py with mocks, web/e2e/google.spec.ts | check and browser rows. Live provider and artwork remain manual |
| Content signatures, safe archive paths, XML, macros, embedded objects, corruption, limits and quarantine cleanup | test_upload_safety.py, test_malicious_corpus.py and api/tests/ingest | check and core, Windows live corpus via verify-windows.ps1 |
| Worker timeouts, process and memory limits, network and file handle restrictions | test_worker_limits.py, Linux seccomp probe, Windows Job Object subprocess, mocked OS calls | check, windows and windows-worker. Native Windows needs separate network policy |
| Data directory owner, permissions and readiness | test_health.py, test_worker_limits.py and test_readiness_acl | windows, windows-worker and deploy, /health/ready checks.data_dir_private |
| Scanner choice, failure state, clean file and EICAR refusal | test_scanner.py and scripts/check-av.py | antivirus row, standalone verify-windows.ps1 and Security antivirus job with freshclam |
| Migrations, snapshots, data handling, SQL, export escaping and secret redaction | test_production.py, test_data_handling.py, test_csv_safety.py, test_secrets_safety.py, workspace and Coach tests | check and core rows, CI validate |
| Provider consent, endpoint restrictions and key storage | api/tests/llm/test_llm_coach.py and security tests, zz-coach-ai.spec.ts | check and browser, hosted validate |
| CSP, browser safety, destructive actions, disposable journal and accessibility | zz-security.spec.ts, zz-wipe.spec.ts, a11y.spec.ts and easy-import.spec.ts | browser and temporary, CI validate |
| Contract, static analysis and coverage thresholds | pnpm check, api:contract, coverage:core, coverage:web | check, contract, core and web rows, CI validate |
| Secrets, dependencies and supply chain | Gitleaks history scan, pnpm high threshold, pip-audit, SHA pins and Dependabot | secrets, pnpmAudit, pipAudit, secret-scan and audit jobs, public CodeQL under Security |
| Non-root, read-only, dropped capabilities, no new privileges, API internal network, outbound denial, health and TLS proxy | scripts/verify-deploy.sh or .ps1 on disposable volumes, unpublished ports and synthetic settings | deploy and deploy-smoke logs include both image sizes |
| Passive HTTP scan and security headers | scripts/zap-baseline.sh or .ps1 with deploy/zap-rules.tsv on the disposable proxy | zap job and artifacts/zap/baseline.html and baseline.json. Review warnings even when configured rules pass |
| Production mobile performance and accessibility | scripts/lighthouse.mjs on a temporary same-origin site | lighthouse row, artifacts/lighthouse/run-1.json through run-3.json and hosted artifact |

## Scope of evidence

Use the current clean commit’s verification report. Earlier run summaries remain in Git history. Local mocked Windows calls cannot establish native enforcement. The Docker verifier uses a disposable login-free profile to inspect readiness, with no published ports. It does not verify public DNS, owner authentication or recovery. The hosted checks, native ACL and Job Object, current antivirus definitions, container runtime and ZAP require separate evidence. See [the release checklist](release-checklist.md) for the owner checks.

## December 13 handoff for the Windows report on 31170f6

The uploaded report recorded ten failed rows. Its exit codes alone cannot identify the original Windows exceptions. The following are separate Linux checks performed during development through 19c1214. They do not constitute clean Windows release evidence.

| Original failure | Follow-up | Still required |
| --- | --- | --- |
| check | pnpm check passed. The new API factory import test and six health tests passed separately. Ruff and Pyright passed. | Run on the final clean Windows checkout. |
| core | Security, ingestion and storage coverage 84.35%, 236 passes and two skips | Native Windows and scanner checks |
| browser, temporary | Chromium 112 passed, zero failures or flakes. The separate temporary-journal run passed its one test. | Confirm the Windows installation and browser startup. |
| lighthouse | Three mobile runs 93/100, 95/100 and 93/100 for performance/accessibility | Review hosted medians. |
| secrets | Pinned Gitleaks container scanned 116 commits through 19c1214 with no findings. | Repeat on the final history. |
| windows | Default journal creation removed from API factory imports. PowerShell reports ASGI startup separately. | Native Windows ACL, Job Object and live rejection corpus |
| antivirus | No installed scanner on this runner. The combined verifier runs EICAR once in its own row. | Clean file and EICAR on Windows plus hosted fresh ClamAV |
| deploy, zap | Compose validation passed. Existing local stack ready. Existing local API and web images measured 738.5 and 66.9 MiB. Production smoke and ZAP skipped for VFS capacity. | Rebuild the final images and require both smoke and ZAP, including artifacts. |

Also passed during development: seven verification tool tests, 69 web tests, 93.48% web line coverage, OpenAPI contract, brand check, dependency audits, workflow YAML parsing and action pin review. The gate refused an incomplete release. Live Google login, identity egress, public hosting, real recovery and GitHub settings remain open. Use the [owner runbook](release-checklist.md) in order. Do not substitute this table for machine-generated verification evidence.
