"""FastAPI application entrypoint."""

from __future__ import annotations

import asyncio
import logging
import re
import time
import uuid
from contextlib import asynccontextmanager, suppress
from typing import AsyncGenerator

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from finance_core.db.connection import close_pools, open_database
from finance_core.db.migrations import run_migrations

from .config import Settings, get_settings
from .errors import ApiError
from .routes.account_security import router as account_security_router
from .routes.auth import router as auth_router
from .routes.budgets import router as budgets_router
from .routes.categories import router as categories_router
from .routes.debts import router as debts_router
from .routes.recurring import router as recurring_router
from .routes.reports import router as reports_router
from .routes.shopping_lists import router as shopping_lists_router
from .routes.transactions import router as transactions_router
from .scheduler import recurring_scheduler_loop

logger = logging.getLogger(__name__)
_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9_.-]{1,64}$")


def _resolve_request_id(request: Request) -> str:
    candidate = request.headers.get("X-Request-ID", "").strip()
    if candidate and _REQUEST_ID_RE.match(candidate):
        return candidate
    return uuid.uuid4().hex


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build the FastAPI application, optionally applying migrations on startup."""

    resolved_settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncGenerator[None, None]:
        # Re-read settings at startup so tests and deployments can override the
        # database path without rebuilding the application object.
        runtime_settings = get_settings()
        if runtime_settings.run_migrations_on_startup:
            connection = open_database(
                runtime_settings.database_path,
                url=runtime_settings.migration_database_url,
                check_same_thread=False,
            )
            try:
                version = run_migrations(connection)
                logger.info("Database schema ready at version %s", version)
            finally:
                connection.close()
        else:
            logger.info("Startup migrations disabled (RUN_MIGRATIONS_ON_STARTUP=0)")

        scheduler_task: asyncio.Task[None] | None = None
        if runtime_settings.recurring_scheduler_enabled:
            scheduler_task = asyncio.create_task(
                recurring_scheduler_loop(
                    runtime_settings.database_path,
                    runtime_settings.recurring_scheduler_interval_seconds,
                    database_url=runtime_settings.database_url,
                )
            )
            logger.info("Recurring transaction scheduler started")
        else:
            logger.info("Recurring transaction scheduler disabled")

        try:
            yield
        finally:
            if scheduler_task is not None:
                scheduler_task.cancel()
                with suppress(asyncio.CancelledError):
                    await scheduler_task
            # Close PostgreSQL pool explicitly so restarts do not leave idle
            # connections hanging on Supabase until server-side idle timeout.
            close_pools()

    application = FastAPI(
        title="Personal Finance API",
        description=(
            "Backend API for personal finance tracking with quick text input parsing."
        ),
        version="1.0.0",
        lifespan=lifespan,
        # Production hides the schema: the VPS is reachable through a Cloudflare
        # Tunnel, so /docs and /openapi.json would hand scanners the full list of
        # endpoints and payloads for free.
        docs_url=None if resolved_settings.is_production else "/docs",
        redoc_url=None if resolved_settings.is_production else "/redoc",
        openapi_url=None if resolved_settings.is_production else "/openapi.json",
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=list(resolved_settings.cors_origins),
        allow_credentials=resolved_settings.allow_credentials,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.middleware("http")
    async def request_context_middleware(request: Request, call_next):
        request_id = _resolve_request_id(request)
        request.state.request_id = request_id
        started = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception:
            duration_ms = round((time.perf_counter() - started) * 1000, 2)
            logger.exception(
                "request_failed request_id=%s method=%s path=%s duration_ms=%s",
                request_id,
                request.method,
                request.url.path,
                duration_ms,
            )
            raise
        duration_ms = round((time.perf_counter() - started) * 1000, 2)
        response.headers["X-Request-ID"] = request_id
        logger.info(
            "request_complete request_id=%s method=%s path=%s status=%s duration_ms=%s",
            request_id,
            request.method,
            request.url.path,
            response.status_code,
            duration_ms,
        )
        return response

    @application.exception_handler(ApiError)
    async def handle_api_error(_request: Request, exc: ApiError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.detail, "error_code": exc.error_code},
            headers=exc.headers,
        )

    application.include_router(auth_router)
    application.include_router(account_security_router)
    application.include_router(transactions_router)
    application.include_router(categories_router)
    application.include_router(reports_router)
    application.include_router(debts_router)
    application.include_router(recurring_router)
    application.include_router(shopping_lists_router)
    application.include_router(budgets_router)

    @application.get("/", tags=["Health"])
    def health_check() -> dict[str, str]:
        """Health check and API info."""

        info = {
            "status": "online",
            "app": "Personal Finance API",
            "version": "1.0.0",
        }
        if not resolved_settings.is_production:
            info["docs_url"] = "/docs"
        return info

    @application.get("/health", tags=["Health"])
    def readiness_check() -> dict[str, str]:
        """Verify database readiness for uptime probes and deploy smoke checks."""

        runtime_settings = get_settings()
        connection = None
        try:
            connection = open_database(
                runtime_settings.database_path,
                url=runtime_settings.database_url,
                check_same_thread=False,
            )
            connection.execute("SELECT 1").fetchone()
        except Exception as exc:
            logger.warning("Readiness database check failed: %s", exc)
            raise ApiError(
                status_code=503,
                detail="Database is unavailable.",
                error_code="database_unavailable",
            ) from exc
        finally:
            if connection is not None:
                connection.close()
        return {"status": "healthy", "database": "ok"}

    return application


app = create_app()
