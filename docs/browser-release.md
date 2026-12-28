# Releasing the Trade Ledger browser edition

The Vercel site and the GitHub repository have independent visibility settings. Vercel can deploy from a private repository. Publishing the code is optional. A Google session identifies a visitor but does not lock the site, synchronize journals or create storage. Use Vercel deployment protection to keep a preview private.

## Before exposing a domain

1. The GitHub integration builds **obsidian-ledger** from **main** with **browser** as its root and serves [the journal](https://obsidian-ledger-zeta.vercel.app/). The [standalone deployment](https://trade-ledger-gilt-alpha.vercel.app/) uses project **trade-ledger** with the contents of the same commit’s **browser** directory at its root. Verify each hostname separately. Use the committed npm lockfile and the commands in [vercel.json](../browser/vercel.json). Only the browser build and its two API functions belong on this domain. Confirm the production branch and hostname before promoting a deployment. Check for duplicate project integrations.
2. Review the [privacy notice](../browser/public/privacy.html), support contact and social links. Confirm the host's log retention and access controls. Never log raw requests, authorization headers, callback queries, provider keys, cookies or import data. Keep previews protected, use HTTPS and configure request limits on the host for the review and authentication routes. Monitor errors and spending after release.
3. To enable Google, register the exact HTTPS origin in the Google OAuth web client, with no trailing slash. Register that origin followed by `/api/auth/callback` as its redirect URI. Set the homepage and `/privacy.html` on the same verified domain. Confirm Google audience and consent-screen publication settings. Use the Vercel production environment for `AUTH_ORIGIN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and a random `SESSION_SECRET` generated from at least 32 bytes. Never use a client-side prefix for credentials. Redeploy after changing variables. Keep test credentials separate from production.
4. Test a protected deployment using only synthetic files. Set the shell variable `SITE_ORIGIN` to the HTTPS origin without a trailing slash. From the repository root run the following checks. Omit `--require-google` only for a deliberate guest-only deployment. The script does not submit credentials or follow the redirect to Google.

```sh
node browser/check-deployment.mjs "$SITE_ORIGIN" --require-google
```

5. Complete sign-in and sign-out in a real browser on the configured domain. Check a denied sign-in, guest use, reopening a second tab, clearing the workspace and session expiry. Verify that imports cause no upload. Confirm that Settings and Coach request explicit consent for external review. Check the mobile menu, keyboard navigation, reduced motion and downloads.
6. Keep required branch checks enabled. Confirm the reviewed commit passed on GitHub and Vercel. After approval, promote the verified build and repeat the domain checks. If a regression appears, restore the previous known-good Vercel deployment and verify its settings before reopening access.

## Before changing GitHub visibility

- Inspect every branch, tag, pull request, discussion, release, attachment, Actions log and artifact for private records, personal contact details and credentials. Git author and committer addresses remain in old commits even if account privacy settings change. Decide whether to keep that attribution before publication. Changing history needs coordination with collaborators.
- From a full checkout, fetch all branches and tags and run `gitleaks git . --log-opts="--all" --redact`. Inspect the working tree and generated files separately. Review any exclusions. Rotate exposed credentials before cleanup. Keep exports, raw broker statements and private screenshots outside the checkout.
- Review the MIT license, copyright, sample data rights and contributor permissions. Confirm private vulnerability reporting is available, review branch protection and require approval for untrusted Actions runs. Check that forks receive no secrets or write credentials. Enable available dependency and secret alerts and push protection.
- Keep the repository private if the only goal is to make the website accessible. Publishing the self-hosted API is a separate undertaking covered by the [self-hosted checklist](release-checklist.md).
