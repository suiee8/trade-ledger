# Migration guide

Trade Ledger was formerly Obsidian Ledger.

On first load, the app copies a legacy browser preference if its destination is
empty, then removes the legacy entry. Existing preferences take precedence.
Provider keys are copied to the current OS keychain service on first access.
The legacy entry is removed after a successful copy.

API settings prefer the current brand prefix, then accept the former brand
prefix with a deprecation warning. Generic `LEDGER_*` settings still work.
The local journal remains in `.ledger-data`. Export contents and import columns
are compatible across the rename.
