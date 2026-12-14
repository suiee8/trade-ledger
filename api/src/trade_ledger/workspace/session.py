"""Isolate each page's journal and retire temporary files when the page leaves."""

from __future__ import annotations

import asyncio
import re
import threading
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic
from urllib.parse import parse_qs

from starlette.concurrency import run_in_threadpool
from starlette.datastructures import Headers
from starlette.responses import JSONResponse, Response
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from trade_ledger.coach.service import CoachService
from trade_ledger.coach.tools import ToolBox
from trade_ledger.ingest.service import ImportService
from trade_ledger.llm.coach import LLMCoach
from trade_ledger.llm.secrets import make_secrets
from trade_ledger.metrics.engine import AnalysisEngine
from trade_ledger.security.events import SecurityLog
from trade_ledger.settings import Settings
from trade_ledger.store.db import Store
from trade_ledger.workspace.selection import SelectionStore

SESSION_HEADER = "x-ledger-workspace"
SESSION_PATH = "/api/journal-session"
SESSION_ID = re.compile(r"[0-9a-f]{32}")
DIRECT_URL = re.compile(r"/api/(?:export|coach/stream|coach/reports/[^/]+/export)")
IDLE_LIMIT = 2 * 60 * 60
MAX_WORKSPACES = 32


class Journal:
    def __init__(self, settings: Settings, security_log: SecurityLog) -> None:
        self._temp = (
            None if settings.persist_journal else TemporaryDirectory(prefix="trade-ledger-")
        )
        path = settings.data_dir if self._temp is None else Path(self._temp.name)
        self.store = Store(path, allow_sample_imports=settings.allow_sample_imports)
        self.analysis = AnalysisEngine(self.store)
        self.selections = SelectionStore()
        self.coach = CoachService(self.store, self.analysis)
        self.tools = ToolBox(self.store, self.analysis, self.coach)
        self.llm = LLMCoach(
            self.store,
            self.analysis,
            self.coach,
            self.tools,
            make_secrets(settings.llm_secret_store if settings.persist_journal else "memory"),
            test_provider_url=settings.llm_test_provider_url,
        )
        self.imports = ImportService(
            self.store,
            default_timezone=settings.default_timezone,
            max_upload_bytes=settings.max_upload_mb * 1024 * 1024,
            scanner=settings.scanner,
            parse_timeout_seconds=settings.parse_timeout_seconds,
            parse_memory_mb=settings.parse_memory_mb,
            security_log=security_log,
        )

    def close(self) -> None:
        self.store.close()
        if self._temp is not None:
            self._temp.cleanup()


@dataclass
class _OpenJournal:
    journal: Journal
    last_used: float
    active: int = 0
    ended: bool = False


class JournalManager:
    def __init__(self, settings: Settings, security_log: SecurityLog) -> None:
        self.settings = settings
        self.security_log = security_log
        # Never open an existing owner's database in multi-user mode.
        default_settings = (
            settings.model_copy(update={"persist_journal": False})
            if settings.multi_user
            else settings
        )
        self.default = Journal(default_settings, security_log)
        self._journals: dict[str, _OpenJournal] = {}
        self._lock = threading.Lock()

    def acquire(self, token: str) -> Journal | None:
        with self._lock:
            existing = self._journals.get(token)
            if existing is None:
                if len(self._journals) >= MAX_WORKSPACES:
                    return None
                settings = self.settings
                if settings.multi_user:
                    settings = settings.model_copy(
                        update={
                            "data_dir": settings.data_dir / "accounts" / token,
                            "llm_secret_store": "memory",
                        }
                    )
                existing = _OpenJournal(Journal(settings, self.security_log), monotonic())
                self._journals[token] = existing
            if existing.ended:
                return None
            existing.active += 1
            return existing.journal

    def release(self, token: str) -> None:
        with self._lock:
            entry = self._journals[token]
            entry.active -= 1
            entry.last_used = monotonic()
            if entry.ended and entry.active == 0:
                self._journals.pop(token).journal.close()

    def end(self, token: str) -> None:
        with self._lock:
            if (entry := self._journals.get(token)) is not None:
                entry.ended = True
                if entry.active == 0:
                    self._journals.pop(token).journal.close()

    def expire(self) -> None:
        with self._lock:
            cutoff = monotonic() - IDLE_LIMIT
            for token, entry in list(self._journals.items()):
                if entry.active == 0 and entry.last_used < cutoff:
                    self._journals.pop(token).journal.close()

    def close(self) -> None:
        with self._lock:
            for entry in self._journals.values():
                entry.journal.close()
            self._journals.clear()
        self.default.close()


class JournalMiddleware:
    """Attach journal services after the host, origin, and login checks pass."""

    def __init__(self, app: ASGIApp, *, manager: JournalManager) -> None:
        self.app = app
        self.manager = manager

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        path = scope.get("path", "")
        if scope["type"] != "http" or not (
            (path.startswith("/api/") and not path.startswith("/api/auth/"))
            or path == "/health/ready"
        ):
            await self.app(scope, receive, send)
            return

        if self.manager.settings.multi_user:
            account = scope.get("state", {}).get("account")
            if not isinstance(account, str) or not re.fullmatch(r"[0-9a-f]{64}", account):
                await Response(status_code=401)(scope, receive, send)
                return
            await self.serve(account, scope, receive, send)
            return

        if self.manager.settings.persist_journal:
            scope.setdefault("state", {})["journal"] = self.manager.default
            await self.app(scope, receive, send)
            return

        token = Headers(scope=scope).get(SESSION_HEADER)
        if token is None and scope["method"] == "GET" and DIRECT_URL.fullmatch(path):
            tokens = parse_qs(scope.get("query_string", b"").decode("latin-1")).get("workspace", [])
            if len(tokens) == 1:
                token = tokens[0]
        if path == "/health/ready" and token is None:
            scope.setdefault("state", {})["journal"] = self.manager.default
            await self.app(scope, receive, send)
            return
        if token is None or not SESSION_ID.fullmatch(token):
            await JSONResponse(
                {"error": {"code": "workspace_required", "message": "Open a new journal."}},
                status_code=400,
            )(scope, receive, send)
            return
        if path == SESSION_PATH and scope["method"] == "DELETE":
            await run_in_threadpool(self.manager.end, token)
            await Response(status_code=204)(scope, receive, send)
            return

        await self.serve(token, scope, receive, send)

    async def serve(self, token: str, scope: Scope, receive: Receive, send: Send) -> None:
        journal = await run_in_threadpool(self.manager.acquire, token)
        if journal is None:
            await JSONResponse(
                {"error": {"code": "workspace_unavailable", "message": "Try again shortly."}},
                status_code=503,
            )(scope, receive, send)
            return
        scope.setdefault("state", {})["journal"] = journal

        async def send_uncached(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = [
                    (key, val) for key, val in message.get("headers", []) if key != b"cache-control"
                ]
                message = {**message, "headers": [*headers, (b"cache-control", b"no-store")]}
            await send(message)

        try:
            await self.app(scope, receive, send_uncached)
        finally:
            await asyncio.shield(run_in_threadpool(self.manager.release, token))
