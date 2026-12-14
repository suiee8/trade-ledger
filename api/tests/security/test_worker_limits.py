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
        assert run.call_args.kwargs["close_fds"] is True
        assert set(run.call_args.kwargs["env"]) <= {
            "SYSTEMROOT",
            "WINDIR",
            "LANG",
            "TZ",
            "OPENBLAS_NUM_THREADS",
            "POLARS_MAX_THREADS",
        }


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
    bytearray(513 * 1024 * 1024)
except MemoryError:
    pass
else:
    raise AssertionError("Job memory limit did not apply")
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


def test_windows_limits_with_mock_kernel() -> None:
    from trade_ledger.security import restrictions

    with (
        patch.object(sys, "platform", "win32"),
        patch.object(restrictions.ctypes, "WinDLL", create=True) as loader,
    ):
        kernel = loader.return_value
        kernel.CreateJobObjectW.return_value = 123
        restrictions.configure_windows_job(123456)
        limits = kernel.SetInformationJobObject.call_args.args[2]._obj
        assert limits.memory == 123456
        assert limits.basic.flags == 0x2108
        assert limits.basic.active == 1
        kernel.AssignProcessToJobObject.assert_called_once()
        kernel.AssignProcessToJobObject.return_value = 0
        with pytest.raises(RuntimeError):
            restrictions.configure_windows_job(123456)


def test_only_a_new_directory_can_claim_ownership(tmp_path: Path) -> None:
    from trade_ledger.security import perms

    journal = tmp_path / "journal"
    with patch.object(perms, "os") as platform, patch.object(perms, "windows_acl") as acl:
        platform.name = "nt"
        perms.restrict_data_dir(journal)
        acl.assert_called_once_with(journal, apply=True, claim_owner=True)
        acl.reset_mock()
        perms.restrict_data_dir(journal)
        acl.assert_called_once_with(journal, apply=True, claim_owner=False)


def test_windows_acl_verifies_after_icacls(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from trade_ledger.security import perms

    monkeypatch.setenv("SystemRoot", str(tmp_path))
    with patch.object(perms.subprocess, "run") as run:
        run.return_value.stdout = b"S-1-5-21-123\r\n"
        assert perms.windows_acl(tmp_path, apply=True)
        assert run.call_count == 3
        command = run.call_args_list[1].args[0]
        assert command[0].endswith("icacls.exe")
        assert command[2:] == ["/inheritance:r", "/grant:r", "*S-1-5-21-123:(OI)(CI)F"]
        assert run.call_args.kwargs["env"]["LEDGER_ACL_ACTION"] == "verify"
        run.return_value.stdout = b""
        assert not perms.windows_acl(tmp_path, apply=True)


@pytest.mark.parametrize(
    "code,detail",
    [(21, "different Windows account"), (22, "extra permission"), (23, "full control")],
)
def test_acl_failure_detail(tmp_path: Path, code: int, detail: str) -> None:
    from trade_ledger.security import perms

    failure = subprocess.CalledProcessError(code, ["powershell.exe"], stderr=b"private data")
    with (
        patch.object(perms, "os") as platform,
        patch.object(perms, "windows_acl", side_effect=failure),
    ):
        platform.name = "nt"
        with pytest.raises(PermissionError, match=detail) as error:
            perms.restrict_data_dir(tmp_path)
        assert "private data" not in str(error.value)
