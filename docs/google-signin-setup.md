# Google sign-in

## Separate journals for verified Google accounts

Set `LEDGER_MULTI_USER=true`, leave `AUTH_ALLOWED_EMAILS` empty and use a new Docker project with a dedicated volume. Each Google subject gets a separate persistent database. The server derives the directory from the verified subject and a keyed digest. Back up the session secret alongside the volume in separate secure storage. Changing it makes existing journals unreachable. Existing single-owner data is never assigned to new users.

For local testing register `https://localhost/api/auth/callback` on a web OAuth client. Put `LEDGER_DOMAIN=localhost`, `LEDGER_MULTI_USER=true`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and a random `SESSION_SECRET` of at least 32 bytes in a private environment file outside the repository. With PowerShell and the file location below run

```powershell
pnpm.cmd -C web build
docker compose --env-file "$env:LOCALAPPDATA/TradeLedgerGoogle/.env" -f compose.yaml -f compose.google.yaml -f deploy/google-local.yaml up -d --build --wait
```

Open https://localhost. Caddy uses a local certificate. Use a trusted development certificate before entering account information. This profile binds only to loopback. The Google overlay adds outbound network access to the API for token exchange and key retrieval. It does not restrict outbound traffic to Google.

For public hosting use a separate web client, an external audience and the exact production HTTPS callback. Set the production domain in the environment file and omit the localhost override. Use one API process. Each active account uses one journal slot, with a maximum of 32 open journals. Idle journals close after two hours. AI provider keys are memory-only per journal. Plan storage quotas, backups and abuse controls before open registration. Review the [release checklist](release-checklist.md) and [Google web server requirements](https://developers.google.com/identity/protocols/oauth2/web-server).

## Restricted single-owner mode

Leave `LEDGER_MULTI_USER=false` and include the Google network overlay for live authentication.

1. Create or select a Google Cloud project. In Google Auth Platform configure branding, support contacts and audience. For testing add your Google account as a test user. Request only openid and email.
2. Create a web application OAuth client. Register the exact HTTPS callback that the API sends, for example `https://ledger.example/api/auth/callback`. Use a separate test client for local work. Copy the client ID and secret into the server environment.
3. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, AUTH_ALLOWED_EMAILS and SESSION_SECRET. Use a password manager to generate at least 32 random bytes for the session secret. Supply secrets through the service environment. Never use VITE_ variables for secrets.
4. Set LEDGER_PUBLIC=1, LEDGER_ALLOWED_HOSTS to the hostname and LEDGER_CORS_ORIGINS to the single HTTPS origin. Use a single API process. Serve the web build and API through the same TLS origin. Leave VITE_API_URL unset. Disable request query logging at both proxy and API. Enable persistent storage only with a private, backed-up directory.
5. Use one owner email. If several comma-separated emails are supplied, only the first approved Google subject to sign in can claim the journal. A keyed digest of the subject persists in owner.sub outside DuckDB. Keep the binding and session secret across restarts. Changing the secret invalidates the binding. Prevent public traffic during initial enrollment or supervised owner recovery. Never remove the binding on a live installation.

## Test

Run `uv run --directory api pytest tests/security/test_google.py` without credentials. For a live test, serve a disposable instance behind locally trusted HTTPS, register the same callback in the test client, and use a test owner. Verify a different account is denied, the owner can sign in, and sign-out denies access to /api/trades. Local mode defaults to login-free loopback operation.

Session state stays in memory. A restart signs everyone out. A session expires after 30 idle minutes or eight hours total. Active background requests can extend idle time. The app has one journal owner in restricted mode.
