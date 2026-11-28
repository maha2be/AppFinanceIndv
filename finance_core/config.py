"""Environment configuration shared by the API and the Telegram bot.

Both entrypoints read the same database path, timezone, currency, and
environment from here so the two processes cannot drift apart.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv


@dataclass(frozen=True)
class CommonSettings:
    """Configuration values every adapter needs."""

    database_path: str = "bot04.sqlite3"
    database_url: str | None = None
    direct_database_url: str | None = None
    timezone: str = "Asia/Jakarta"
    currency: str = "IDR"
    environment: str = "development"
    allow_sqlite_in_production: bool = False
    run_migrations_on_startup: bool = True

    @property
    def is_production(self) -> bool:
        return self.environment.lower() == "production"

    @property
    def migration_database_url(self) -> str | None:
        """Prefer direct/session Postgres URL for DDL when configured."""
        return self.direct_database_url or self.database_url


def env_value(name: str, default: str) -> str:
    """Read and normalize one environment value."""

    return os.getenv(name, default).strip()


def env_bool(name: str, default: bool) -> bool:
    """Read a boolean environment flag with a permissive set of false values."""

    raw = env_value(name, "1" if default else "0").strip().lower()
    return raw not in {"", "0", "false", "no", "off"}


@lru_cache(maxsize=1)
def _load_dotenv_once() -> None:
    load_dotenv()


def get_common_settings(*, load_dotenv_file: bool = True) -> CommonSettings:
    """Read shared settings from the environment and validate them.

    Validation lives here, not in the API, so the Telegram bot and the API fail
    the same way. A production process that would silently write to the local
    SQLite file is the failure mode this guard exists to prevent.
    """

    if load_dotenv_file:
        _load_dotenv_once()

    settings = CommonSettings(
        database_path=env_value("DATABASE_PATH", "bot04.sqlite3"),
        database_url=env_value("DATABASE_URL", "") or None,
        direct_database_url=env_value("DIRECT_DATABASE_URL", "") or None,
        timezone=env_value("TIMEZONE", "Asia/Jakarta"),
        currency=env_value("CURRENCY", "IDR"),
        environment=env_value("ENVIRONMENT", "development"),
        allow_sqlite_in_production=env_value("ALLOW_SQLITE_IN_PRODUCTION", "0") == "1",
        run_migrations_on_startup=env_bool("RUN_MIGRATIONS_ON_STARTUP", True),
    )
    _validate_settings(settings)
    return settings


def _validate_settings(settings: CommonSettings) -> None:
    """Reject configurations that would split production data across stores."""

    if settings.is_production and not settings.database_url:
        if settings.allow_sqlite_in_production:
            path = Path(settings.database_path)
            if path.is_absolute() and path.is_file():
                return
            raise RuntimeError(
                "Production SQLite opt-in requires DATABASE_PATH to be an absolute existing file."
            )
        raise RuntimeError(
            "ENVIRONMENT=production requires DATABASE_URL. "
            "Refusing to start on SQLite in production."
        )
