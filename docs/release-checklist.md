# Release checklist for one owner

Keep the site private until the checks below pass. Use disposable journals with synthetic records throughout staging. Do not put credentials in repository files, screenshots or command output.

## Windows close-out in order

This checklist covers **one owner**. The optional [multi-user Google configuration](google-signin-setup.md) requires additional release testing. Public source code, an internet-facing owner login and a service shared by several people are different decisions. Do not invite unrelated users into the same journal. Give testers separate local installations with synthetic data. A shared hosted product requires tenant isolation and separate authentication, storage, authorization, backup and deletion tests.

### 1. Prepare a clean workspace

Back up your journal from Settings before changing versions. Keep the backup outside Git. If using Docker, stop the old stack without deleting its volume. Open a normal PowerShell window in the repository root. Run each block separately and stop on errors. Do not discard changes to make a check pass.

```powershell
git status --short
git remote get-url origin
git fetch origin --prune
git switch production/finalize
git pull --ff-only origin production/finalize
git log -1 --oneline
```

If changes arrived in a Git bundle, save it to Downloads and run the following **after** the pull. If Git refuses a fast-forward, stop and reconcile the divergence on a separate branch.

```powershell
$bundle = "$HOME\Downloads\trade-ledger.bundle"
git bundle verify $bundle
git fetch $bundle refs/heads/production/finalize
git merge --ff-only FETCH_HEAD
git status --short
```

### 2. Install and verify prerequisites

Use Node 24, Python 3.12 via uv, Git, GitHub CLI and Docker Desktop with Linux containers. Start Docker Desktop and leave it running. Use a local NTFS folder owned by your Windows user. Keep production environment files outside the checkout.

```powershell
node --version
npm.cmd install --global pnpm@12.23.0
pnpm.cmd --version
uv python install 3.12
docker version
docker compose version
docker info --format '{{.Driver}}'
Get-PSDrive -PSProvider FileSystem
pnpm.cmd install --frozen-lockfile
npm.cmd ci --prefix browser
uv sync --directory api --frozen --python 3.12
pnpm.cmd -C web exec playwright install chromium
$env:E2E_BROWSER_CHANNEL = "chromium"
$env:CHROME_PATH = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
Test-Path $env:CHROME_PATH
```

If the last line is False, use your actual Chrome executable path. Check Docker Desktop disk capacity separately. Leave at least 9 GiB free on both disks, or 17 GiB with the VFS driver. Update Defender definitions through Windows Security, or install ClamAV and run freshclam. Never disable protection. The harmless EICAR test may generate an alert.

### 3. Collect all evidence

```powershell
pnpm.cmd verify:local
Get-Content docs/verification-report.md
```

After fixing a machine issue, continue in the same shell with `pnpm.cmd verify:local --resume`. This rechecks prerequisites, ports, tooling and missing or unsuccessful rows. A change of commit, dirty checkout, runtime mismatch or 24 hours since the first run requires a fresh run. Use the full command after changing tools, Docker settings, antivirus, browser or other environment configuration that could invalidate prior passes. The resume check cannot detect every external change. Keep artifacts/verification.json private and unedited. If the report is incomplete, unverified or contains FAIL or SKIPPED, stop before release.

| Failed row in the December 13 report | Isolate the problem from the repository root |
| --- | --- |
| check | Run `pnpm.cmd check`. Read the first failing stage after web tests. Fix lint, types, imports or tests according to that diagnostic. |
| core | Run `pnpm.cmd coverage:core`. Exit 2 can mean collection failed. Resolve import, ACL or lock errors before interpreting coverage. Require 75% or higher. |
| browser, temporary | Confirm the Chromium installation and variables above. Clear stale E2E port overrides. Run `pnpm.cmd test:e2e` and `pnpm.cmd -C web test:e2e --temporary`. Inspect the first server error or web/test-results locally. |
| windows | Run `powershell.exe -NoProfile -File .\scripts\verify-windows.ps1`. Check ACL, rejection and Job Object results individually. Use a private user-owned folder. Never grant broad access or bypass organizational script policy. |
| antivirus | Run `uv run --directory api --frozen python ../scripts/check-av.py`. Require clean control and rejected EICAR. Check the scanner installation and definitions if either fails. |
| deploy, zap | Run `node scripts/deploy-check.mjs`, then `node scripts/deploy-check.mjs --zap`. Check Docker, disk, registry access and the private network. Review artifacts/zap/baseline.html including warnings. |
| lighthouse | Close heavy applications. Run `node scripts/lighthouse.mjs`. Check all three JSON reports in artifacts/lighthouse. Require both medians at least 90. |
| secrets | Run `gitleaks git . --redact --no-banner` with Gitleaks v8 or use the verifier’s pinned Docker fallback. Rotate exposed credentials immediately and investigate history before publishing. |

### 4. Try the app privately

```powershell
pnpm.cmd -C web build
docker compose -f compose.local.yaml up -d --build --wait
docker compose -f compose.local.yaml ps
Invoke-RestMethod http://127.0.0.1:5173/health
Invoke-RestMethod http://127.0.0.1:5173/health/ready
Start-Process http://127.0.0.1:5173/
```

Expect ok and ready. Use the template with invented trades. The normal app intentionally refuses the bundled demo fixture. Check import preview, rejected rows, confirmation, duplicate handling, Analytics totals, Trades edits, Coach filters, retry and export. Reload, restart the stack and check persistence. Export from Settings. Stop with `docker compose -f compose.local.yaml down`. Never add a volume deletion flag when keeping data.

### 5. Review, stage and release

Run the hosted steps below only after local verification. Keep the deployment private. Verify account and repository before changing settings.

```powershell
gh auth status
gh repo view --json nameWithOwner,visibility
git push -u origin production/finalize
gh pr list --base main --head production/finalize
```

If there is no open PR, run `gh pr create --base main --head production/finalize --fill`. Run `gh pr checks production/finalize --watch` and `gh run list --branch production/finalize`. Review artifacts and logs for the exact commit. With administrator rights, review and run `.\scripts\github-setup.ps1` once. Verify protections manually even when setup reports success. Do not merge while any required evidence is missing.

'''
Require PRs, linear history, no force pushes and green validate, windows-worker, secret-scan, audit, antivirus, zap, deploy-smoke and lighthouse jobs. Check secret scanning, push protection, Dependabot, delete-on-merge and CodeQL availability. Review [the evidence map](security-verification.md).

Follow the [deployment guide](../deploy/README.md) using a dedicated staging hostname. The stock container has no antivirus. Confirm scanner coverage or explicitly account for the unscanned state. The internal network blocks Google token exchange and key retrieval. A separate, reviewed identity service or narrowly restricted identity connection still needs implementation and testing. An environment proxy alone will not work because the OAuth client ignores environment proxies. Preserve the parser’s network isolation. Do not attach the API directly to the public network.

## Configure identity

1. Check Google's [redirect URI rules](https://developers.google.com/identity/protocols/oauth2/web-server#uri-validation) and [branding requirements](https://developers.google.com/identity/branding-guidelines). The build environment could not retrieve either page. The current link is text only. Review and install the current approved button artwork in `web/src/components/AuthGate.tsx` before public use. Run the Google browser and accessibility cases again.
2. In Google Cloud select a project, open Google Auth Platform and configure Branding, Audience, support details and the owner as a test user. Request only OpenID and email. Create a web application client. Register exactly `https://YOUR_HOST/api/auth/callback` with your real DNS hostname. No trailing slash.
3. Provide GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, AUTH_ALLOWED_EMAILS with one verified owner address, and SESSION_SECRET through protected runtime environment variables. Generate at least 32 random bytes for SESSION_SECRET using a password manager. Keep it stable and backed up separately from journal data. Set LEDGER_DOMAIN to the bare hostname. Compose derives GOOGLE_REDIRECT_URI. For a direct launch set that variable, LEDGER_PUBLIC=1, LEDGER_ALLOWED_HOSTS, LEDGER_PERSIST_JOURNAL=true and LEDGER_CORS_ORIGINS explicitly. Use one API process.
4. Restrict initial network access to the owner. Complete sign-in once and preserve the owner binding in the data directory. Check rejection of another account, sign-out from Settings, expiry and reload. Check that reverse proxy logs omit query strings. See [Google setup](google-signin-setup.md).

## Acceptance before public exposure

Verify trusted TLS, HTTP redirect, health 200, unauthenticated protected requests 401, rejection of a second identity, session expiry, sign-out, synthetic import and export. Stop writes, take an encrypted volume backup, restore it on an isolated instance and compare record counts, totals and the owner binding. Test rollback with the previous image and its matching backup. Keep credentials separately recoverable. Confirm monitoring, update ownership, log redaction and incident response. On failure restrict access, stop writes and restore the known-good pair. Repeat affected checks after any change.

## Release decision

Only the owner should invoke `pnpm release -- 1.0.0` after the manual checks above. It prints the manual responsibilities, checks the branch, clean tree and complete 24-hour local evidence for HEAD, validates version markers, lock and generated contract and commits the version and dated changelog locally. It cannot certify Google, production configuration, repository settings, hosted results, backup recovery or human review. Local JSON is a convenience gate under the owner's control, not a signed attestation. Recheck CI on the version commit. Publishing, merging and tagging require separate owner actions.
