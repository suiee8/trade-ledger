# 17. Version journal upgrades

Accepted. Replaying every DDL statement on each open obscures failed upgrades. Store verifies a contiguous history, snapshots the old database and commits pending steps together. Append new steps to SCHEMA_STEPS. Never edit released steps. Test upgrade, reopen, rollback and future-version refusal before shipping.
