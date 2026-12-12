# Release checklist for one owner

Keep the site private until the pending checks in [the ledger](production-ledger.md) pass. Use disposable journals with synthetic records throughout staging. Do not put credentials in repository files, screenshots or command output.

## Configure identity

1. Check Google's [redirect URI rules](https://developers.google.com/identity/protocols/oauth2/web-server#uri-validation) and [branding requirements](https://developers.google.com/identity/branding-guidelines). The build environment could not retrieve either page. The current link is text only. Review and install the current approved button artwork in `web/src/components/AuthGate.tsx` before public use. Run the Google browser and accessibility cases again.
2. In Google Cloud select a project, open Google Auth Platform and configure Branding, Audience, support details and the owner as a test user. Request only OpenID and email. Create a web application client. Register exactly `https://YOUR_HOST/api/auth/callback` with your real DNS hostname. No trailing slash.
3. Provide GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, AUTH_ALLOWED_EMAILS with one verified owner address, and SESSION_SECRET through protected runtime environment variables. Generate at least 32 random bytes for SESSION_SECRET using a password manager. Keep it stable and backed up separately from journal data. Set LEDGER_DOMAIN to the bare hostname. Compose derives GOOGLE_REDIRECT_URI. For a direct launch set that variable, LEDGER_PUBLIC=1, LEDGER_ALLOWED_HOSTS, LEDGER_PERSIST_JOURNAL=true and LEDGER_CORS_ORIGINS explicitly. Use one API process.
4. Restrict initial network access to the owner. Complete sign-in once and preserve the owner binding in the data directory. Check rejection of another account, sign-out from Settings, expiry and reload. Check that reverse proxy logs omit query strings. See [Google setup](google-signin-setup.md).

## Verify the platform

1. Follow [the deployment kit](../deploy/README.md) on a host with Docker Compose, DNS and certificate provisioning. Build the web app without VITE_API_URL. Rebuild after browser tests because those builds use a loopback API. Confirm `/health` returns 200 and `/api/trades` returns 401 before sign-in. Verify the redirect uses the public HTTPS port, check the certificate chain, then import and export a synthetic sample. Restore a stopped-volume backup to a separate test instance.
2. Run the official OWASP ZAP baseline in passive mode against the disposable local instance on a Docker host with adequate disk. Limit scope to that instance. Triage alerts and record exceptions in security.md. The two-route passive check in this workspace is insufficient for release.
3. If scanning is required, install ClamAV with current definitions or Windows Defender on the API host, configure LEDGER_SCANNER to clamd or defender and verify a harmless import plus the EICAR rejection test. The stock image lacks a scanner. The off or unavailable state must display “Not scanned.” Avoid enabling provider keys unless the API has a supported operating-system keychain.
4. On Windows use a private directory with inheritance disabled and grant only the journal account access. Inspect the resulting ACL with icacls. Run the Windows worker CI job and verify process and memory limits. Enforce outbound isolation with operating-system policy or deploy on the restricted Linux profile. A Python socket hook alone cannot contain native code.
5. After reviewing the local branch, publish it yourself if approved. In repository settings require review and passing validation, audit, Windows worker and secret-scan checks for the protected main branch. Check Dependabot and repository Actions permissions. Use a test account for hosted checks. Never commit Google secrets.

## Release decision

Run `pnpm bootstrap`, `pnpm check`, `pnpm api:contract`, `pnpm coverage:core`, `pnpm coverage:web`, `pnpm test:e2e` and the temporary journal test in CI. Run CPU timing tests and Lighthouse sequentially. Require at least 90 in performance and accessibility on the production Dashboard. Review the remaining partial items, resolve each release blocker, update CHANGELOG and only then set version 1.0.0. Merging and tagging remain owner decisions.
