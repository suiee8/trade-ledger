import asyncio
import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from starlette.middleware.gzip import GZipMiddleware

from trade_ledger import __version__
from trade_ledger.coach.routes import router as coach_router
from trade_ledger.ingest.errors import IngestError
from trade_ledger.ingest.routes import router as imports_router
from trade_ledger.llm.routes import router as llm_router
from trade_ledger.logging_setup import configure_api_logger
from trade_ledger.metrics.routes import router as analysis_router
from trade_ledger.middleware import (
    AccessControlMiddleware,
    GuardMiddleware,
    RequestBodyLimitMiddleware,
    RequestBodyTooLarge,
    RequestPolicyMiddleware,
    SecurityHeadersMiddleware,
)
from trade_ledger.security.auth import GoogleOwner, SessionStore
from trade_ledger.security.events import SecurityLog
from trade_ledger.security.perms import private_data_dir, restrict_data_dir
from trade_ledger.security.routes import router as auth_router
from trade_ledger.settings import Settings, get_settings
from trade_ledger.workspace.data_routes import router as data_router
from trade_ledger.workspace.routes import router as workspace_router
from trade_ledger.workspace.session import Journal, JournalManager, JournalMiddleware

MEGABYTE = 1024 * 1024


@asynccontextmanager
async def _lifespan(app: FastAPI) -> AsyncGenerator[None]:
    logger: logging.Logger = configure_api_logger(app.state.settings.data_dir)
    logger.info("API process started")
    manager: JournalManager = app.state.journals

    async def expire_journals() -> None:
        while True:
            await asyncio.sleep(60)
            await run_in_threadpool(manager.expire)

    cleanup = None
    if not manager.settings.persist_journal or manager.settings.multi_user:
        cleanup = asyncio.create_task(expire_journals())
    try:
        yield
    finally:
        if cleanup is not None:
            cleanup.cancel()
            with suppress(asyncio.CancelledError):
                await cleanup
        manager.close()
        app.state.security_log.close()
        logger.info("API process stopped")


def create_app(settings: Settings | None = None) -> FastAPI:
    resolved = settings if settings is not None else get_settings()
    if resolved.public:
        if "cors_origins" not in resolved.model_fields_set:
            raise RuntimeError("LEDGER_PUBLIC=1 needs an explicit LEDGER_CORS_ORIGINS list.")
    app = FastAPI(
        title="Trade Ledger",
        version=__version__,
        description=(
            "Trade Ledger is a local-first trading journal API for reviewing past behavior. "
            "It does not predict markets or issue trade signals. Not financial advice."
        ),
        lifespan=_lifespan,
        # Interactive docs stay on locally and are off in public mode.
        docs_url=None if resolved.public else "/docs",
        redoc_url=None if resolved.public else "/redoc",
        openapi_url=None if resolved.public else "/openapi.json",
    )
    if resolved.multi_user and not (resolved.public and resolved.persist_journal):
        raise RuntimeError("Multi-user journals require public authentication and persistence.")
    app.state.settings = resolved
    app.state.sessions = SessionStore(resolved.session_idle_minutes * 60)
    app.state.owner = GoogleOwner(resolved) if resolved.public else None
    restrict_data_dir(resolved.data_dir)
    app.state.security_log = SecurityLog(resolved.data_dir)
    manager = JournalManager(resolved, app.state.security_log)
    app.state.journals = manager
    if resolved.persist_journal and not resolved.multi_user:
        for name, value in vars(manager.default).items():
            if not name.startswith("_"):
                setattr(app.state, name, value)

    # Innermost first. A request passes CORS, gzip, the login and read-only gate, the body limit,
    # then the host/origin/method/header guard, the rate limit, and finally the response headers.
    app.add_middleware(JournalMiddleware, manager=manager)
    app.add_middleware(
        AccessControlMiddleware,
        public=resolved.public,
        read_only=resolved.demo_readonly,
        sessions=app.state.sessions,
    )
    # Dashboard and table payloads are large JSON. Compress anything above about 1 KB.
    app.add_middleware(GZipMiddleware, minimum_size=1024)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "X-Ledger-Client", "X-Ledger-Workspace"],
    )

    app.include_router(analysis_router)
    app.include_router(coach_router)
    app.include_router(workspace_router)
    app.include_router(data_router)
    app.include_router(llm_router)
    app.include_router(imports_router)
    app.include_router(auth_router)

    @app.delete("/api/journal-session", status_code=204)
    def end_persistent_journal_session() -> Response:
        # Temporary sessions end in the middleware. Closing a page never deletes a saved journal.
        return Response(status_code=204)

    @app.exception_handler(IngestError)
    async def ingest_error(_: Request, exc: IngestError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status,
            content={"error": {"code": exc.code, "message": exc.message, "details": exc.details}},
        )

    @app.exception_handler(RequestValidationError)
    async def invalid_request(_: Request, exc: RequestValidationError) -> JSONResponse:
        # Field names and rules only. FastAPI's default also echoes the submitted values.
        problems = [
            {"loc": [str(part) for part in err["loc"]], "type": err["type"], "msg": err["msg"]}
            for err in exc.errors()
        ]
        return JSONResponse(
            status_code=422,
            content={
                "error": {"code": "invalid_request", "message": "Invalid request."},
                "detail": problems,
            },
        )

    @app.exception_handler(Exception)
    async def unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        logging.getLogger("trade_ledger").error("Unhandled %s", type(exc).__name__)
        return JSONResponse(
            status_code=500,
            content={"error": {"code": "internal_error", "message": "Something went wrong."}},
        )

    @app.exception_handler(RequestBodyTooLarge)
    async def request_body_too_large(_: Request, exc: RequestBodyTooLarge) -> JSONResponse:
        return JSONResponse(
            status_code=413,
            content={"error": {"code": exc.code, "message": str(exc)}},
        )

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "service": "trade-ledger", "version": __version__}

    @app.get("/health/ready")
    def health_ready(request: Request, response: Response) -> dict[str, object]:
        journal: Journal = request.state.journal
        checks = journal.store.health_check()
        checks["data_dir_private"] = private_data_dir(resolved.data_dir)
        core_ready = (
            checks["database"] == "ok"
            and checks["data_dir_writable"] is True
            and checks["data_dir_private"] is True
            and checks["disk_space_ok"] is True
        )
        if not core_ready:
            ai_status = "unknown"
        else:
            config = journal.llm.config()
            if config.provider in journal.llm.providers:
                ai_status = (
                    "unavailable"
                    if journal.llm.provider_unavailable(config.provider)
                    else "configured"
                )
            else:
                ai_status = "not_configured"
        checks["ai"] = ai_status
        if not core_ready:
            status = "down"
            response.status_code = 503
        elif ai_status == "unavailable":
            status = "degraded"
        else:
            status = "ready"
        return {
            "status": status,
            "service": "trade-ledger",
            "version": __version__,
            "checks": checks,
        }

    @app.get("/")
    def root() -> dict[str, str]:
        return {
            "service": "trade-ledger",
            "version": __version__,
            "phase": "1",
            "docs": "/docs",
        }

    app.add_middleware(
        RequestBodyLimitMiddleware,
        max_body_bytes=resolved.max_upload_mb * MEGABYTE,
    )
    app.add_middleware(
        GuardMiddleware,
        allowed_hosts=resolved.allowed_host_list,
        allowed_origins=resolved.cors_origin_list,
    )
    app.add_middleware(
        RequestPolicyMiddleware,
        heavy_limit=2,
        requests_per_minute=resolved.requests_per_minute,
        timeout_seconds=resolved.request_timeout_seconds,
    )
    app.add_middleware(SecurityHeadersMiddleware)

    return app


def __getattr__(name: str) -> FastAPI:
    # Uvicorn imports main:app. Importing the factory for tests must not also
    # acquire the default journal lock or change its Windows ACL.
    if name != "app":
        raise AttributeError(name)
    instance = create_app()
    globals()["app"] = instance
    return instance
