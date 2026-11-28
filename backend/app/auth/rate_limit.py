"""Sliding-window rate limiting with DB persistence and in-memory fallback.

Single-worker deployments on SQLite and multi-worker deployments on PostgreSQL
share counters in the ``rate_limits`` table so restarts do not wipe lockouts.
Unit tests without a migrated database automatically fall back to in-memory
buckets without creating stray SQLite files on disk.
"""

from __future__ import annotations

import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, TypeVar

from finance_core.config import get_common_settings
from finance_core.db.connection import open_database
from finance_core.db.rate_limits import (
    check_rate_limit,
    clear_rate_limits,
    record_rate_limit_failure,
    reset_rate_limit,
)

DEFAULT_MAX_ATTEMPTS = 5
DEFAULT_WINDOW_SECONDS = 15 * 60
# Memory bound when operating in fallback mode so spoofed IPs stay bounded.
MAX_BUCKETS = 10_000

_T = TypeVar("_T")


@dataclass
class _Bucket:
    failures: list[float] = field(default_factory=list)


class SlidingWindowLimiter:
    """Limit repeated failed attempts inside a rolling time window."""

    def __init__(
        self,
        *,
        max_attempts: int = DEFAULT_MAX_ATTEMPTS,
        window_seconds: int = DEFAULT_WINDOW_SECONDS,
        namespace: str | None = None,
    ) -> None:
        self._max_attempts = max_attempts
        self._window_seconds = window_seconds
        self._namespace = namespace
        self._buckets: dict[str, _Bucket] = {}
        self._lock = threading.Lock()

    def is_blocked(self, key: str) -> bool:
        """Return True when the key exhausted its attempts in the window."""

        persisted = self._try_db(
            lambda conn: check_rate_limit(
                conn,
                bucket_key=self._scoped_key(key),
                max_attempts=self._max_attempts,
                window_seconds=self._window_seconds,
            )
        )
        if persisted is not None:
            return persisted

        with self._lock:
            bucket = self._buckets.get(key)
            if bucket is None:
                return False
            self._prune(bucket)
            return len(bucket.failures) >= self._max_attempts

    def register_failure(self, key: str) -> None:
        """Record one failed attempt for the key."""

        with self._lock:
            if key not in self._buckets and len(self._buckets) >= MAX_BUCKETS:
                self._evict_oldest()
            bucket = self._buckets.setdefault(key, _Bucket())
            self._prune(bucket)
            bucket.failures.append(time.monotonic())

        self._try_db(
            lambda conn: record_rate_limit_failure(
                conn,
                bucket_key=self._scoped_key(key),
                window_seconds=self._window_seconds,
            )
        )

    def reset(self, key: str) -> None:
        """Clear the counter for a key after a successful attempt."""

        with self._lock:
            self._buckets.pop(key, None)
        self._try_db(
            lambda conn: reset_rate_limit(conn, bucket_key=self._scoped_key(key))
        )

    def clear(self) -> None:
        """Clear both in-memory and persisted buckets for this limiter namespace."""

        with self._lock:
            self._buckets.clear()
        if self._namespace is not None:
            prefix = f"{self._namespace}:"
            self._try_db(lambda conn: clear_rate_limits(conn, prefix=prefix))

    def _scoped_key(self, key: str) -> str:
        if not self._namespace:
            return key
        return f"{self._namespace}:{key}"

    def _try_db(self, action: Callable[[Any], _T]) -> _T | None:
        if self._namespace is None:
            return None
        try:
            common = get_common_settings(load_dotenv_file=False)
        except Exception:
            return None
        if not common.database_url and not Path(common.database_path).is_file():
            return None

        connection = None
        try:
            connection = open_database(
                common.database_path,
                url=common.database_url,
                check_same_thread=False,
            )
            return action(connection)
        except Exception:
            return None
        finally:
            if connection is not None:
                connection.close()

    def _prune(self, bucket: _Bucket) -> None:
        cutoff = time.monotonic() - self._window_seconds
        bucket.failures = [moment for moment in bucket.failures if moment > cutoff]

    def _evict_oldest(self) -> None:
        """Drop the oldest key when the in-memory bucket cache is full."""

        if not self._buckets:
            return
        oldest_key = next(iter(self._buckets))
        self._buckets.pop(oldest_key, None)


login_limiter = SlidingWindowLimiter(max_attempts=5, window_seconds=15 * 60, namespace="login")
register_limiter = SlidingWindowLimiter(
    max_attempts=10, window_seconds=60 * 60, namespace="register"
)
refresh_limiter = SlidingWindowLimiter(
    max_attempts=30, window_seconds=15 * 60, namespace="refresh"
)
google_login_limiter = SlidingWindowLimiter(
    max_attempts=10, window_seconds=15 * 60, namespace="google_login"
)
google_link_limiter = SlidingWindowLimiter(
    max_attempts=5, window_seconds=15 * 60, namespace="google_link"
)
account_action_limiter = SlidingWindowLimiter(
    max_attempts=5, window_seconds=15 * 60, namespace="account_action"
)
forgot_password_limiter = SlidingWindowLimiter(
    max_attempts=10, window_seconds=15 * 60, namespace="forgot_password"
)
forgot_password_email_limiter = SlidingWindowLimiter(
    max_attempts=3, window_seconds=15 * 60, namespace="forgot_password_email"
)
reset_password_limiter = SlidingWindowLimiter(
    max_attempts=30, window_seconds=15 * 60, namespace="reset_password"
)
