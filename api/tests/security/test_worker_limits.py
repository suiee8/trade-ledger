"""Exercise limits in a disposable child and simulate a lost worker."""

import subprocess
import sys
from pathlib import Path
from unittest.mock import patch

import pytest

from trade_ledger.ingest.errors import IngestError
from trade_ledger.ingest.options import ImportOptions
from trade_ledger.security.sandbox import run_isolated_probe


@pytest.mark.skipif(sys.platform != "linux", reason="Linux system-call filtering")
def test_network_blocked_below_python() -> None:
    subprocess.run(
        [
            sys.executable,
            "-I",
            "-c",
            """
import ctypes, errno, resource
from trade_ledger.security.restrictions import restrict
restrict(512, 5)
libc = ctypes.CDLL(None, use_errno=True)
assert libc.socket(2,1,0) == -1 and ctypes.get_errno() == errno.EPERM
assert resource.getrlimit(resource.RLIMIT_AS)[0] == 512 * 1024**2
assert resource.getrlimit(resource.RLIMIT_CPU)[0] == 5
""",
        ],
        check=True,
        timeout=10,
    )


@pytest.mark.parametrize("timeout", [True, False])
def test_reader_loss_is_structured(tmp_path: Path, timeout: bool) -> None:
    with patch("trade_ledger.security.sandbox.subprocess.run") as run:
        if timeout:
            run.side_effect = subprocess.TimeoutExpired("reader", 1)
        else:
            run.return_value = subprocess.CompletedProcess(["reader"], -9, b"", b"")
        with pytest.raises(IngestError) as error:
            run_isolated_probe(
                tmp_path / "input",
                "source.csv",
                timezone="UTC",
                timeout_seconds=1,
                memory_mb=512,
                options=ImportOptions(),
            )
        assert error.value.code == ("parse_timeout" if timeout else "parse_failed")


@pytest.mark.skipif(sys.platform != "win32", reason="Windows Job Object")
def test_windows_worker_job() -> None:
    subprocess.run(
        [
            sys.executable,
            "-I",
            "-c",
            """
import ctypes, socket, subprocess, sys
from ctypes import wintypes
from trade_ledger.security.restrictions import restrict
restrict(512, 5)
kernel = ctypes.WinDLL("kernel32", use_last_error=True)
active = wintypes.BOOL()
assert kernel.IsProcessInJob(wintypes.HANDLE(-1), None, ctypes.byref(active))
assert active.value
try:
    socket.socket()
except PermissionError:
    pass
else:
    raise AssertionError("Socket audit hook did not run")
try:
    subprocess.run([sys.executable, "-I", "-c", "pass"], timeout=3, check=True)
except (OSError, subprocess.CalledProcessError):
    pass
else:
    raise AssertionError("Child process unexpectedly succeeded")
""",
        ],
        check=True,
        timeout=15,
    )
