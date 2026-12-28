# Changelog

## [Unreleased]

### Added

- Both journals open the trades behind maximum drawdown. The browser journal groups replacement and closing under Workspace.
- Responsive metrics, aligned saved-view controls and accessible table row numbers.
- Transactional import writes with rollback and retry tests for interrupted file and database operations.

- Single-owner Google sign-in for HTTPS deployments, with server-side sessions and logout.
- Diagnostics, privacy details, screen links and keyboard navigation.
- Versioned database upgrades with pre-upgrade snapshots.

### Changed

- Uploads are converted into plain rows in a resource-limited worker. Linux requires libseccomp2.
- Public mode requires Google setup. Password login has been removed. Review the production ledger before enabling public access.
