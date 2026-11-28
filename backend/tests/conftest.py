"""Shared test configuration for the FastAPI backend."""

from __future__ import annotations

import os

import pytest

os.environ.setdefault("SECRET_KEY", "test-secret-key-1234567890123456789012")
# Keep the recurring scheduler out of TestClient runs; tests drive the runner directly.
os.environ.setdefault("RECURRING_SCHEDULER_ENABLED", "0")


@pytest.fixture(autouse=True)
def _reset_login_limiter() -> None:
    """Keep auth throttling state from leaking between tests."""

    from backend.app.auth.rate_limit import (
        google_link_limiter,
        google_login_limiter,
        login_limiter,
        refresh_limiter,
        register_limiter,
    )

    for limiter in (
        login_limiter,
        refresh_limiter,
        register_limiter,
        google_login_limiter,
        google_link_limiter,
    ):
        limiter.clear()


@pytest.fixture(autouse=True)
def _reset_account_security_limiters() -> None:
    """Keep the account-security throttles from leaking between tests.

    Resolved through ``getattr`` so this fixture does not fail while the
    account-security module is still being implemented.
    """

    from backend.app.auth import rate_limit

    for name in (
        "account_action_limiter",
        "forgot_password_limiter",
        "forgot_password_email_limiter",
        "reset_password_limiter",
    ):
        limiter = getattr(rate_limit, name, None)
        clear = getattr(limiter, "clear", None)
        if callable(clear):
            clear()
            continue
        buckets = getattr(limiter, "_buckets", None)
        if buckets is not None:
            buckets.clear()
