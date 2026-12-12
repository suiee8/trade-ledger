# Production readiness at d1386fc

Public release is blocked. Severity reflects potential impact and exposure in the intended deployment. No Critical finding confirmed in this source review. This is a control map, not ASVS certification.

| Area | Rank | Evidence and required fix |
|---|---|---|
| Security | High | ingest/service.py validates and reopens attacker bytes in the API after a child probe. Move decoding to a restricted worker, discard originals and bound inference. |
| Security | High | security/worker.py silently ignores resource failures and inherits network access. Enforce OS limits before parsing and fail closed. |
| Security | High | security/routes.py and security/auth.py permit password access without Google owner binding or absolute expiry. Replace the public gate before exposure. |
| Reliability | Medium | store/ lacks a documented, tested snapshot and ordered migration path. Add rollback tests and version tracking. |
| Code quality | Medium | API and web contracts can drift. Generate TS types and compare in CI. |
| UX | Low | web/src needs explicit scanner disclosure, recovery and diagnostics. |
| Docs | Low | README.md describes persistent storage without explaining temporary page sessions. Document retention. |
| Operations | High | No reviewed production deployment profile. Require TLS, a restricted service account, isolation and validated proxy configuration before public use. |

## OWASP Top 10 (2021) and ASVS 4.0.3 Level 2 review map

| Risk | Applicable ASVS controls | Evidence and open verification |
|---|---|---|
| A01 Access | V4.1, V4.2 | middleware.py global gate, close ready exemption and test cookie CSRF |
| A02 Crypto | V6.4, V8.3, V9.1 | keychain, verify TLS and backup exclusions |
| A03 Injection | V5.1, V5.3, V5.5 | csvsafe.py, review store SQL identifiers and input bounds |
| A04 Design | V1.1, V1.4 | threat-model.md, single owner and parser isolation |
| A05 Configuration | V14.3, V14.4 | main.py disables public docs, test proxy CSP |
| A06 Components | V14.2 | lockfiles and CI, rerun audits |
| A07 Authentication | V2.2, V3.2–3.5 | security/auth.py throttle, add OIDC and absolute timeout |
| A08 Integrity | V10.3, V12.1–12.5 | security/files.py, worker limits, pin CI |
| A09 Logging | V7.1–7.4 | security/events.py, test redaction and failures |
| A10 SSRF | V12.6, V13.1 | llm/ provider destinations, verify redirects and allow-list |

## Follow-up review through 9c4eff2

| Original High finding | Resolution and evidence | Remaining boundary |
|---|---|---|
| Source replay | Plain JSON records replace uploads in ingest/staging.py. test_original_discarded and import replay tests cover it. | Power loss during upload may leave a partial file. |
| Parser isolation | Linux enforces rlimits and libseccomp. test_network_blocked_below_python verifies native sockets are denied. | Windows has a Job Object and Python socket checks only. No verified native network boundary there. |
| Owner authentication | The password path was removed. test_google.py exercises state, PKCE, token validation, binding, rotation, expiry and logout. | Live Google enrollment and redirect configuration are deployment checks. |
| Deployment | Pinned images, non-root UID, dropped capabilities, private volume and read-only root are defined in compose.yaml. | Do not expose the service until staging and production checks pass. |

The two Medium findings now have regression coverage through test_migration_replay_and_rollback and pnpm api:contract. The Low findings have corresponding diagnostics, upload disclosure and retention documentation. No Critical finding was identified. This review is limited to the repository and the tested configurations.
