"""Rotating refresh token persistence and reuse detection."""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any

from .connection import insert_returning_id, is_postgres, transaction


@dataclass(frozen=True)
class RefreshTokenRecord:
    """Persisted refresh token state for rotation and reuse detection."""

    id: int
    jti: str
    user_id: int
    token_version: int
    expires_at: int
    revoked_at: int | None
    replaced_by_jti: str | None


def _row_to_record(row: Any) -> RefreshTokenRecord:
    return RefreshTokenRecord(
        id=int(row["id"]),
        jti=str(row["jti"]),
        user_id=int(row["user_id"]),
        token_version=int(row["token_version"]),
        expires_at=int(row["expires_at"]),
        revoked_at=int(row["revoked_at"]) if row["revoked_at"] is not None else None,
        replaced_by_jti=row["replaced_by_jti"],
    )


def record_refresh_token(
    connection: Any,
    *,
    jti: str,
    user_id: int,
    token_version: int,
    expires_at: int,
) -> int:
    """Store a newly issued refresh token identifier."""

    now = int(time.time())
    connection.execute(
        "DELETE FROM refresh_tokens WHERE user_id = ? AND expires_at <= ?",
        (user_id, now),
    )
    return insert_returning_id(
        connection,
        """
        INSERT INTO refresh_tokens (jti, user_id, token_version, expires_at)
        VALUES (?, ?, ?, ?)
        """,
        (jti, user_id, token_version, expires_at),
    )


def rotate_refresh_token(
    connection: Any,
    *,
    jti: str,
    user_id: int,
    token_version: int,
    new_jti: str,
    new_expires_at: int,
    now: int | None = None,
) -> str:
    """Validate and rotate one refresh token inside a locked transaction.

    Returns ``"rotated"`` when valid, ``"reused"`` when an already-rotated
    token is presented (revoking all sessions for the user), or ``"invalid"``
    when missing/expired/mismatched.
    """

    current_time = int(time.time()) if now is None else now
    with transaction(connection):
        sql = (
            "SELECT id, jti, user_id, token_version, expires_at, revoked_at, replaced_by_jti "
            "FROM refresh_tokens WHERE jti = ?"
        )
        if is_postgres(connection):
            sql += " FOR UPDATE"
        row = connection.execute(sql, (jti,)).fetchone()
        if row is None:
            return "invalid"
        record = _row_to_record(row)
        if record.user_id != user_id or record.token_version != token_version:
            return "invalid"
        if record.revoked_at is not None:
            # Reuse of an already-rotated refresh token signals theft: revoke
            # every active session for this user immediately.
            connection.execute(
                "UPDATE users SET token_version = token_version + 1 WHERE id = ?",
                (user_id,),
            )
            return "reused"
        if record.expires_at <= current_time:
            return "invalid"

        connection.execute(
            "UPDATE refresh_tokens SET revoked_at = ?, replaced_by_jti = ? WHERE id = ?",
            (current_time, new_jti, record.id),
        )
        record_refresh_token(
            connection,
            jti=new_jti,
            user_id=user_id,
            token_version=token_version,
            expires_at=new_expires_at,
        )
        return "rotated"


def revoke_user_refresh_tokens(connection: Any, *, user_id: int) -> None:
    """Delete stored refresh tokens for a user when sessions are revoked."""

    connection.execute("DELETE FROM refresh_tokens WHERE user_id = ?", (user_id,))
