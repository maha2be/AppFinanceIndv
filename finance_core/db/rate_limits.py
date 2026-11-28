"""Database-backed sliding-window rate-limit storage across SQLite and PostgreSQL."""

from __future__ import annotations

import json
import time
from typing import Any

from .connection import is_postgres, transaction


def check_rate_limit(
    connection: Any,
    *,
    bucket_key: str,
    max_attempts: int,
    window_seconds: int,
    now: float | None = None,
) -> bool:
    """Return True when ``bucket_key`` has exhausted ``max_attempts`` in the window."""

    current = time.time() if now is None else now
    cutoff = current - window_seconds
    row = connection.execute(
        "SELECT failures_json FROM rate_limits WHERE bucket_key = ?",
        (bucket_key,),
    ).fetchone()
    if row is None:
        return False
    failures = [float(item) for item in json.loads(row["failures_json"]) if float(item) > cutoff]
    return len(failures) >= max_attempts


def record_rate_limit_failure(
    connection: Any,
    *,
    bucket_key: str,
    window_seconds: int,
    now: float | None = None,
) -> None:
    """Append one failure timestamp atomically within ``window_seconds``."""

    current = time.time() if now is None else now
    cutoff = current - window_seconds
    expires_at = int(current + window_seconds) + 1

    with transaction(connection):
        connection.execute(
            "DELETE FROM rate_limits WHERE expires_at < ?",
            (int(current),),
        )
        lock_sql = "SELECT failures_json FROM rate_limits WHERE bucket_key = ?"
        if is_postgres(connection):
            lock_sql += " FOR UPDATE"
        row = connection.execute(lock_sql, (bucket_key,)).fetchone()
        failures = (
            [float(item) for item in json.loads(row["failures_json"]) if float(item) > cutoff]
            if row is not None
            else []
        )
        failures.append(current)
        payload = json.dumps(failures)
        if row is None:
            connection.execute(
                """
                INSERT INTO rate_limits (bucket_key, failures_json, expires_at)
                VALUES (?, ?, ?)
                ON CONFLICT (bucket_key) DO UPDATE
                SET failures_json = excluded.failures_json, expires_at = excluded.expires_at
                """,
                (bucket_key, payload, expires_at),
            )
        else:
            connection.execute(
                "UPDATE rate_limits SET failures_json = ?, expires_at = ? WHERE bucket_key = ?",
                (payload, expires_at, bucket_key),
            )


def reset_rate_limit(connection: Any, *, bucket_key: str) -> None:
    """Delete any recorded failures for ``bucket_key``."""

    with transaction(connection):
        connection.execute("DELETE FROM rate_limits WHERE bucket_key = ?", (bucket_key,))


def clear_rate_limits(connection: Any, *, prefix: str | None = None) -> None:
    """Clear stored rate-limit buckets, optionally restricted by key prefix."""

    with transaction(connection):
        if prefix is None:
            connection.execute("DELETE FROM rate_limits")
        else:
            connection.execute(
                "DELETE FROM rate_limits WHERE bucket_key LIKE ?",
                (f"{prefix}%",),
            )
