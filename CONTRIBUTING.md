# Contributing

Use the versions and setup in README.md. Reproduce issues with synthetic data. Keep metric definitions and security boundaries covered by tests. Add browser tests for interactive changes. Run `pnpm check`, `pnpm api:contract`, `pnpm coverage:core` and `pnpm test:e2e`. If the API intentionally changes, regenerate with `pnpm api:generate` and review the diff.

Describe the change, user impact, evidence and remaining limitations in the pull request. Report vulnerabilities privately using SECURITY.md.
