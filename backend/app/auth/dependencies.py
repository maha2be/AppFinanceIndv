"""FastAPI dependencies for database access and authentication."""

from __future__ import annotations

import sqlite3
from collections.abc import Generator

from fastapi import Depends, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from finance_core.db.connection import is_postgres, open_database
from finance_core.db.users import AppUser, get_auth_user_by_id

from ..config import get_settings
from ..errors import ApiError
from .jwt_handler import decode_access_token
from .jwt_handler import token_version as claimed_token_version

security = HTTPBearer(auto_error=True)


def get_db() -> Generator[sqlite3.Connection, None, None]:
    """Provide one database connection per request.

    The schema is migrated once at startup, never here. PostgreSQL connections
    come from a shared pool and SQLite connections are opened per request.
    ``check_same_thread`` is disabled because FastAPI may run the dependency and
    the endpoint in different thread-pool threads.

    Repositories do not commit. The request is the transaction boundary: a
    successful response commits, an exception rolls back.
    """

    settings = get_settings()
    connection = open_database(
        settings.database_path,
        url=settings.database_url,
        check_same_thread=False,
    )
    try:
        yield connection
    except BaseException:
        connection.rollback()
        raise
    else:
        if is_postgres(connection) or getattr(connection, "in_transaction", False):
            connection.commit()
    finally:
        connection.close()


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: sqlite3.Connection = Depends(get_db),
) -> AppUser:
    """Validate the Bearer token and return the authenticated user."""

    payload = decode_access_token(credentials.credentials)
    if payload is None:
        raise _unauthorized("Token tidak valid atau sudah kedaluwarsa.", error_code="token_invalid")

    try:
        user_id = int(payload["sub"])
    except (KeyError, ValueError):
        raise _unauthorized("Subjek token tidak valid.", error_code="token_invalid")

    user = get_auth_user_by_id(db, user_id)
    if user is None:
        raise _unauthorized("Pengguna tidak ditemukan.", error_code="user_not_found")

    if claimed_token_version(payload) != user.token_version:
        raise _unauthorized("Token sudah tidak berlaku. Silakan login kembali.", error_code="token_revoked")

    return user


def _unauthorized(detail: str, *, error_code: str = "unauthorized") -> ApiError:
    return ApiError(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        error_code=error_code,
        headers={"WWW-Authenticate": "Bearer"},
    )