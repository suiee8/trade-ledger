import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

os.environ["TRADE_LEDGER_ALLOW_SAMPLE_IMPORTS"] = "true"
os.environ["TRADE_LEDGER_SCANNER"] = "off"
os.environ["TRADE_LEDGER_PERSIST_JOURNAL"] = "true"

# The API requires `X-Ledger-Client` on writes, as the web app sends. Patched at import time
# so module-scoped fixtures that build clients get it too.
_original_init = TestClient.__init__


def _init(self: TestClient, *args: object, **kwargs: object) -> None:
    _original_init(self, *args, **kwargs)  # type: ignore[arg-type]
    self.headers.setdefault("X-Ledger-Client", "web")


TestClient.__init__ = _init  # type: ignore[method-assign]


if os.name == "nt":
    from trade_ledger.security.perms import restrict_data_dir

    @pytest.fixture(name="tmp_path")
    def private_windows_tmp_path(tmp_path: Path) -> Path:
        # pytest's Windows ACL includes explicit group grants. Some tests reopen
        # this directory as an existing journal, which requires an owner-only ACL.
        directory = tmp_path / "private"
        restrict_data_dir(directory)
        return directory
