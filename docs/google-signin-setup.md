# Google sign-in for one owner

Keep public mode disabled until release verification finishes. Google documentation was inaccessible in the build environment. Review the [current redirect requirements](https://developers.google.com/identity/protocols/oauth2/web-server) and [branding guidelines](https://developers.google.com/identity/branding-guidelines) before deployment. The current sign-in link awaits official artwork.

## Configure the owner

1. Create or select a Google Cloud project. In Google Auth Platform configure branding, support contacts and audience. For testing add your Google account as a test user. Request only openid and email.
2. Create a web application OAuth client. Register the exact HTTPS callback that the API sends, for example `https://ledger.example/api/auth/callback`. Use a separate test client for local work. Copy the client ID and secret into the server environment.
3. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, AUTH_ALLOWED_EMAILS and SESSION_SECRET. Use a password manager to generate at least 32 random bytes for the session secret. Supply secrets through the service environment. Never use VITE_ variables for secrets.
4. Set LEDGER_PUBLIC=1, LEDGER_ALLOWED_HOSTS to the hostname and LEDGER_CORS_ORIGINS to the single HTTPS origin. Use a single API process. Serve the web build and API through the same TLS origin. Leave VITE_API_URL unset. Disable request query logging at both proxy and API. Enable persistent storage only with a private, backed-up directory.
5. Use one owner email. If several comma-separated emails are supplied, only the first approved Google subject to sign in can claim the journal. A keyed digest of the subject persists in owner.sub outside DuckDB. Keep the binding and session secret across restarts. Changing the secret invalidates the binding. Prevent public traffic during initial enrollment or supervised owner recovery. Never remove the binding on a live installation.

## Test

Run `uv run --directory api pytest tests/security/test_google.py` without credentials. For a live test, serve a disposable instance behind locally trusted HTTPS, register the same callback in the test client, and use a test owner. Verify a different account is denied, the owner can sign in, and sign-out denies access to /api/trades. Local mode defaults to login-free loopback operation.

Session state stays in memory. A restart signs everyone out. A session expires after 30 idle minutes or eight hours total. Active background requests can extend idle time. The app has one journal owner and provides no tenant separation.
