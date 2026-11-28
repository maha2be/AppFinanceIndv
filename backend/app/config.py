"""Configuration loading for the Finance API."""

from __future__ import annotations

import os
import threading
from dataclasses import dataclass, field

from finance_core.config import env_value, get_common_settings

MIN_PRODUCTION_SECRET_LENGTH = 32

_SETTINGS_ENV_KEYS = (
    "DATABASE_PATH",
    "DATABASE_URL",
    "DIRECT_DATABASE_URL",
    "TIMEZONE",
    "CURRENCY",
    "ENVIRONMENT",
    "ALLOW_SQLITE_IN_PRODUCTION",
    "RUN_MIGRATIONS_ON_STARTUP",
    "TRUSTED_PROXIES",
    "SECRET_KEY",
    "ALGORITHM",
    "ACCESS_TOKEN_EXPIRE_MINUTES",
    "REFRESH_TOKEN_EXPIRE_DAYS",
    "CORS_ORIGINS",
    "GOOGLE_WEB_CLIENT_ID",
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_SECURITY",
    "SMTP_USERNAME",
    "SMTP_PASSWORD",
    "SMTP_FROM",
    "RECURRING_SCHEDULER_ENABLED",
    "RECURRING_SCHEDULER_INTERVAL_SECONDS",
)
DEFAULT_TRUSTED_PROXIES = frozenset({"127.0.0.1", "::1", "::ffff:127.0.0.1", "localhost"})
_settings_lock = threading.Lock()
_cached_env_snapshot: tuple[bool, tuple[str | None, ...]] | None = None
_cached_settings: Settings | None = None


def trusted_proxies_from_env() -> frozenset[str]:
    """Return configured reverse-proxy peers, defaulting to localhost."""

    raw = env_value("TRUSTED_PROXIES", "")
    if not raw:
        return DEFAULT_TRUSTED_PROXIES
    return frozenset(item.strip() for item in raw.split(",") if item.strip())


@dataclass(frozen=True)
class Settings:
    """Application configuration values."""

    secret_key: str
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 30
    database_path: str = "bot04.sqlite3"
    database_url: str | None = None
    direct_database_url: str | None = None
    timezone: str = "Asia/Jakarta"
    currency: str = "IDR"
    cors_origins: tuple[str, ...] = field(default_factory=lambda: ("*",))
    environment: str = "development"
    run_migrations_on_startup: bool = True
    trusted_proxies: frozenset[str] = DEFAULT_TRUSTED_PROXIES
    google_web_client_id: str | None = None
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_security: str = "starttls"
    smtp_username: str = ""
    smtp_password: str = field(default="", repr=False)
    smtp_from: str = ""
    recurring_scheduler_enabled: bool = True
    recurring_scheduler_interval_seconds: int = 30

    @property
    def is_production(self) -> bool:
        return self.environment.lower() == "production"

    @property
    def allow_credentials(self) -> bool:
        """Credentials cannot be combined with a wildcard CORS origin."""

        return "*" not in self.cors_origins

    @property
    def migration_database_url(self) -> str | None:
        """Prefer direct/session Postgres URL for DDL migrations when set."""

        return self.direct_database_url or self.database_url


def _env_bool(name: str, default: bool) -> bool:
    """Read a boolean environment flag with a permissive set of false values."""

    raw = env_value(name, "1" if default else "0").strip().lower()
    return raw not in {"", "0", "false", "no", "off"}


def get_settings(*, load_dotenv_file: bool = True) -> Settings:
    """Load and validate configuration from the environment.

    Caches the built ``Settings`` object keyed by the relevant environment
    values so per-request callers do not re-parse settings, while tests that
    mutate ``os.environ`` via ``monkeypatch.setenv`` automatically invalidate
    the cache.
    """

    global _cached_env_snapshot, _cached_settings

    common = get_common_settings(load_dotenv_file=load_dotenv_file)
    snapshot = (
        load_dotenv_file,
        tuple(os.getenv(key) for key in _SETTINGS_ENV_KEYS),
    )
    with _settings_lock:
        if _cached_env_snapshot == snapshot and _cached_settings is not None:
            return _cached_settings

    secret_key = env_value("SECRET_KEY", "")
    if not secret_key:
        raise RuntimeError(
            "SECRET_KEY is not set. Copy backend/.env.example to backend/.env "
            "and set a random secret before starting the API."
        )

    environment = common.environment
    if environment.lower() == "production" and len(secret_key) < MIN_PRODUCTION_SECRET_LENGTH:
        raise RuntimeError(
            f"SECRET_KEY must be at least {MIN_PRODUCTION_SECRET_LENGTH} characters in production."
        )

    cors_raw = env_value("CORS_ORIGINS", "*")
    cors_origins = tuple(origin.strip() for origin in cors_raw.split(",") if origin.strip()) or (
        "*",
    )

    # Android and the Telegram bot are not browsers, so a wildcard origin buys
    # nothing in production and silently allows any website to call the API.
    if environment.lower() == "production" and "*" in cors_origins:
        raise RuntimeError(
            "CORS_ORIGINS='*' is not allowed in production. "
            "Set an explicit comma separated list of origins."
        )

    try:
        smtp_port = int(env_value("SMTP_PORT", "587"))
    except ValueError:
        # Invalid SMTP configuration disables recovery, not unrelated login.
        smtp_port = 0

    settings = Settings(
        secret_key=secret_key,
        algorithm=env_value("ALGORITHM", "HS256"),
        access_token_expire_minutes=int(env_value("ACCESS_TOKEN_EXPIRE_MINUTES", "30")),
        refresh_token_expire_days=int(env_value("REFRESH_TOKEN_EXPIRE_DAYS", "30")),
        database_path=common.database_path,
        database_url=common.database_url,
        direct_database_url=common.direct_database_url,
        timezone=common.timezone,
        currency=common.currency,
        cors_origins=cors_origins,
        environment=environment,
        run_migrations_on_startup=common.run_migrations_on_startup,
        trusted_proxies=trusted_proxies_from_env(),
        google_web_client_id=env_value("GOOGLE_WEB_CLIENT_ID", "") or None,
        smtp_host=env_value("SMTP_HOST", ""),
        smtp_port=smtp_port,
        smtp_security=env_value("SMTP_SECURITY", "starttls").lower(),
        smtp_username=env_value("SMTP_USERNAME", ""),
        smtp_password=env_value("SMTP_PASSWORD", ""),
        smtp_from=env_value("SMTP_FROM", ""),
        recurring_scheduler_enabled=_env_bool("RECURRING_SCHEDULER_ENABLED", True),
        recurring_scheduler_interval_seconds=max(
            5,
            int(env_value("RECURRING_SCHEDULER_INTERVAL_SECONDS", "30")),
        ),
    )

    with _settings_lock:
        _cached_env_snapshot = snapshot
        _cached_settings = settings
    return settings
