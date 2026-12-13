"""Set and recheck the journal root without exposing paths or account names."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

# Read ACLs using SIDs to avoid localized icacls output. Never interpolate paths into code.
_ACL = r"""
$ErrorActionPreference = 'Stop'
$id = [Security.Principal.WindowsIdentity]::GetCurrent().User
$acl = Get-Acl -LiteralPath $env:LEDGER_ACL_ROOT
if ($acl.GetOwner([Security.Principal.SecurityIdentifier]) -ne $id) {exit 1}
if ($env:LEDGER_ACL_ACTION -eq 'owner') {Write-Output $id.Value; exit 0}
$rules = @($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))
if (!$acl.AreAccessRulesProtected -or $rules.Count -ne 1) {exit 1}
$r = $rules[0]
if ($r.IdentityReference -ne $id -or $r.AccessControlType -ne 'Allow' -or
    [int]$r.InheritanceFlags -ne 3 -or [int]$r.PropagationFlags -ne 0 -or
    $r.FileSystemRights -ne 'FullControl') {exit 1}
"""


def windows_acl(root: Path, *, apply: bool) -> bool:
    system = Path(os.environ["SystemRoot"]) / "System32"
    env = {"SystemRoot": str(system.parent), "LEDGER_ACL_ROOT": str(root.absolute())}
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
        except (KeyError, UnicodeError, OSError, subprocess.SubprocessError):
            pass
        raise PermissionError("Cannot verify a private journal ACL.")
    if data_dir.stat().st_uid != os.geteuid():
        raise PermissionError("Use a private journal directory owned by this account.")
    data_dir.chmod(0o700)
