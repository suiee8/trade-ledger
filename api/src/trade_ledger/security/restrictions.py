"""Install parser restrictions before reading any user data."""

from __future__ import annotations

import ctypes
import errno
import os
import sys


def _linux() -> None:
    lib = ctypes.CDLL("libseccomp.so.2")
    lib.seccomp_init.restype = ctypes.c_void_p
    ctx = ctypes.c_void_p(lib.seccomp_init(0x7FFF0000))  # SCMP_ACT_ALLOW
    if not ctx.value:
        raise RuntimeError("Missing sandbox")
    try:
        # No inherited sockets. Deny socket creation, io_uring and process launches.
        for name in (
            b"socket",
            b"socketpair",
            b"connect",
            b"socketcall",
            b"io_uring_setup",
            b"execve",
            b"execveat",
            b"fork",
            b"vfork",
            b"clone",
            b"clone3",
            b"ptrace",
            b"process_vm_writev",
            b"pidfd_getfd",
        ):
            number = lib.seccomp_syscall_resolve_name(name)
            if number == -1 or lib.seccomp_rule_add(ctx, 0x50000 | errno.EPERM, number, 0):
                raise RuntimeError("Cannot restrict parser")
        if lib.seccomp_load(ctx):
            raise RuntimeError("Cannot activate parser restrictions")
    finally:
        lib.seccomp_release(ctx)


def configure_windows_job(limit: int) -> None:
    if sys.platform != "win32":
        raise RuntimeError("Windows only")
    # JOBOBJECT_EXTENDED_LIMIT_INFORMATION contains basic limits and IO_COUNTERS.
    from ctypes import wintypes as w

    size = ctypes.c_size_t

    class Basic(ctypes.Structure):
        _fields_ = [
            ("process_time", ctypes.c_int64),
            ("job_time", ctypes.c_int64),
            ("flags", w.DWORD),
            ("minimum", size),
            ("maximum", size),
            ("active", w.DWORD),
            ("affinity", size),
            ("priority", w.DWORD),
            ("scheduling", w.DWORD),
        ]

    class Limits(ctypes.Structure):
        _fields_ = [
            ("basic", Basic),
            ("io", ctypes.c_uint64 * 6),
            ("memory", size),
            ("job_memory", size),
            ("peak", size),
            ("job_peak", size),
        ]

    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateJobObjectW.restype = w.HANDLE
    job = w.HANDLE(kernel.CreateJobObjectW(None, None))
    limits = Limits()
    limits.basic.flags = 0x100 | 0x8 | 0x2000  # memory, active process, kill on close
    limits.basic.active = 1
    limits.memory = limit
    if not job or not kernel.SetInformationJobObject(
        job, 9, ctypes.byref(limits), ctypes.sizeof(limits)
    ):
        raise RuntimeError("Cannot configure job")
    if not kernel.AssignProcessToJobObject(job, w.HANDLE(-1)):
        raise RuntimeError("Cannot restrict parser")
    # Keep job handle alive until worker exit.


def restrict(memory_mb: int, seconds: int) -> None:
    limit = memory_mb * 1024 * 1024
    if sys.platform == "win32":
        configure_windows_job(limit)
    else:
        import resource

        os.umask(0o077)
        resource.setrlimit(resource.RLIMIT_AS, (limit, limit))
        resource.setrlimit(resource.RLIMIT_CPU, (seconds, seconds))
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
        if sys.platform == "linux":
            _linux()

    def deny_network(event: str, args: tuple[object, ...]) -> None:
        if event.startswith("socket."):
            raise PermissionError("Parser networking disabled")

    sys.addaudithook(deny_network)
