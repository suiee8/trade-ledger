"""Set and recheck the journal root without exposing paths or account names."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

# Read ACLs using SIDs to avoid localized icacls output. Never interpolate paths into code.
_ACL = r"""
$ErrorActionPreference = 'Stop'
$id = [Security.Principal.WindowsIdentity]::GetCurrent().User
# Windows PowerShell 5.1 has the .NET Framework ACL API even without module autoload.
$acl = [System.IO.Directory]::GetAccessControl($env:LEDGER_ACL_ROOT)
if ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $id.Value) {exit 21}
if ($env:LEDGER_ACL_ACTION -eq 'owner') {[Console]::WriteLine($id.Value); exit 0}
$rules = @($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))
if (!$acl.AreAccessRulesProtected -or $rules.Count -ne 1) {exit 22}
$r = $rules[0]
if ($r.IdentityReference.Value -ne $id.Value -or $r.AccessControlType -ne 'Allow' -or
    [int]$r.InheritanceFlags -ne 3 -or [int]$r.PropagationFlags -ne 0 -or
    $r.FileSystemRights -ne 'FullControl') {exit 23}
exit 0
"""


def windows_acl(root: Path, *, apply: bool) -> bool:
    system = Path(os.environ["SystemRoot"]) / "System32"
    env = {"SystemRoot": str(system.parent), "LEDGER_ACL_ROOT": str(root.absolute())}
    for key in ("USERPROFILE", "LOCALAPPDATA", "APPDATA", "TEMP", "TMP", "WINDIR", "ProgramFiles"):
        if key in os.environ:
            env[key] = os.environ[key]
    shell = system / "WindowsPowerShell" / "v1.0" / "powershell.exe"

    def invoke(args: list[str]) -> bytes:
        return subprocess.run(  # noqa: S603 - fixed executable and arguments, no command shell
            args, env=env, capture_output=True, timeout=15, check=True, close_fds=True
        ).stdout

    query = [str(shell), "-NoProfile", "-NonInteractive", "-Command", _ACL]
    if apply:
        env["LEDGER_ACL_ACTION"] = "owner"
        sid = invoke(query).decode("ascii").strip()
        if not sid.startswith("S-1-") or not sid[2:].replace("-", "").isdigit():
            return False
        invoke(
            [
                str(system / "icacls.exe"),
                str(root.absolute()),
                "/inheritance:r",
                "/grant:r",
                f"*{sid}:(OI)(CI)F",
            ]
        )
    env["LEDGER_ACL_ACTION"] = "verify"
    invoke(query)
    return True


def private_data_dir(root: Path) -> bool:
    try:
        if root.is_symlink() or root.is_junction():
            return False
        if os.name == "nt":
            return windows_acl(root, apply=False)
        info = root.stat()
        return info.st_uid == os.geteuid() and (info.st_mode & 0o777) == 0o700
    except (OSError, KeyError, subprocess.SubprocessError):
        return False


def restrict_data_dir(data_dir: Path) -> None:
    if (
        data_dir.is_symlink()
        or data_dir.is_junction()
        or data_dir.resolve() == Path(data_dir.resolve().anchor)
    ):
        raise PermissionError("Use a dedicated private journal directory.")
    if os.name == "nt":
        try:
            if windows_acl(data_dir, apply=True):
                return
        except subprocess.CalledProcessError as exc:
            if Path(exc.cmd[0]).name.lower() == "icacls.exe":
                reason = "icacls could not apply the journal permissions"
            else:
                reason = {
                    21: "the journal folder belongs to a different Windows account",
                    22: "the journal folder has inherited or extra permission entries",
                    23: "the journal permission entry does not give only the owner full control",
                }.get(exc.returncode, "Windows PowerShell could not read the journal permissions")
            raise PermissionError(
                f"Cannot secure journal folder. {reason} ({exc.returncode})."
            ) from None
        except subprocess.TimeoutExpired:
            raise PermissionError("Windows journal permission check timed out.") from None
        except (KeyError, UnicodeError, OSError, subprocess.SubprocessError):
            raise PermissionError("Could not run Windows journal permission tools.") from None
        raise PermissionError("Cannot verify a private journal ACL.")
    if data_dir.stat().st_uid != os.geteuid():
        raise PermissionError("Use a private journal directory owned by this account.")
    data_dir.chmod(0o700)
