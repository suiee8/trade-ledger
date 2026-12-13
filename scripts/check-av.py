"""Run the real scanner and upload path. Exit 77 only when no scanner is installed."""

import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import pytest

from trade_ledger.security.scanner import _command


def main() -> int:
    os.chdir(Path(__file__).resolve().parents[1] / "api")
    mode = next((m for m in ("clamd", "defender") if _command(m, Path("probe"))), None)
    if not mode:
        print("SKIPPED no ClamAV or Defender command found")
        return 77
    print("Testing harmless EICAR signature. Your antivirus may display an alert.")
    with TemporaryDirectory() as root:
        os.environ.update(
            TRADE_LEDGER_DATA_DIR=root,
            TRADE_LEDGER_PUBLIC="false",
            LEDGER_VERIFY_LIVE="1",
            LEDGER_VERIFY_AV=mode,
        )
        test = "tests/security/test_malicious_corpus.py::test_eicar_is_refused_when_a_scanner_is_present"
        result = pytest.main(["-q", "--tb=short", test])
    print(("PASS" if not result else "FAIL") + " EICAR upload via " + mode)
    return int(result)


if __name__ == "__main__":
    sys.exit(main())
