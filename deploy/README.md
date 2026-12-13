# Single-owner deployment candidate

Public release is gated by docs/release-checklist.md. The kit requires Docker Compose v2, a dedicated DNS name, ports 80 and 443, and the setup in docs/google-signin-setup.md. Use a single API replica. Set LEDGER_DOMAIN to the bare host name, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, AUTH_ALLOWED_EMAILS and SESSION_SECRET outside the repository. Restrict access to the Docker daemon and host. Docker administrators can inspect service environments.

1. Run `pnpm install --frozen-lockfile` and `VITE_SITE_ORIGIN="https://$LEDGER_DOMAIN" pnpm -C web build` without VITE_API_URL. The proxy image packages this build. HTTPS uses the browser origin.
2. Run `docker compose config -q` and `docker compose build`. Avoid printing resolved configuration with secrets.
3. On a staging host with ingress restricted for enrollment, start with `docker compose up -d`. Caddy manages certificates. Only the proxy publishes ports. The API uses non-root UID 10001, a private journal volume and temporary scratch space. Network access is required for Google and optional providers. The Linux parser blocks socket creation separately.
4. Verify HTTPS, /health, protected routes, enrollment, import and logout. Keep the journal and certificate volumes private, back them up while stopped and rehearse restoration. Preserve the owner binding and session secret. Stop with `docker compose down` without deleting volumes.

The image does not include antivirus software or an OS credential service. Do not enable provider keys unless a secure keychain backend is available. Keep proxy and upstream access logs free of callback query strings.

## Network boundary

The API and its worker share only the internal journal_private network. Caddy alone joins edge. This blocks outbound Internet including Google token exchange, signing key refresh and hosted AI. Keep public login offline until the final identity phase provides separately reviewed restricted egress. Never attach the parser to edge. Caddy must only proxy fixed upstreams.

Run scripts/verify-deploy.sh or scripts/verify-deploy.ps1 with Compose 2.24.4+ and Node 22+. The disposable override disables login only inside the isolated test project, resets published ports, and generates synthetic settings. It checks both health paths, application UID, root filesystem, capabilities, network membership and blocked outbound TCP. It prints the actual image sizes and removes only its own test project and volumes. Exit 77 means SKIPPED. Allow 4 GiB free on ordinary storage or 12 GiB on VFS, plus 5 GiB for ZAP. Also check Docker Desktop's separate disk allocation.
