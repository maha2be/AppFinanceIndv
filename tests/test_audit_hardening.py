"""Regression tests for critical & production-stability audit fixes."""

from __future__ import annotations

import sqlite3
from datetime import date, timedelta
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from backend.app.auth.client_ip import client_ip
from backend.app.config import get_settings
from backend.app.main import create_app
from finance_core.db.budgets import upsert_budget
from finance_core.db.categories import seed_default_categories
from finance_core.db.connection import (
    INTEGRITY_ERRORS,
    connect,
    is_unique_violation,
    transaction,
)
from finance_core.db.migrations import init_db
from finance_core.db.recurring import create_recurring, run_due_recurring
from finance_core.db.shopping_lists import (
    add_shopping_list_item,
    create_shopping_list,
    get_shopping_list_detail,
    list_shopping_lists,
)
from finance_core.db.users import (
    create_mobile_user,
    get_auth_user_by_id,
    get_or_create_user,
    get_user_by_id,
    link_telegram_account,
)


def _client(tmp_path, monkeypatch) -> TestClient:
    db_path = tmp_path / "audit-hardening.sqlite3"
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("DATABASE_PATH", str(db_path))
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("SECRET_KEY", "test-secret-key-0123456789abcdef0123456789")
    monkeypatch.setenv("RECURRING_SCHEDULER_ENABLED", "0")
    return TestClient(create_app(get_settings(load_dotenv_file=False)))


def test_sqlite_nested_transaction_uses_savepoints(tmp_path) -> None:
    conn = connect(tmp_path / "nested-tx.sqlite3")
    init_db(conn)

    with pytest.raises(RuntimeError, match="boom"):
        with transaction(conn):
            create_mobile_user(
                conn,
                email="nested@example.com",
                password_hash="hashed",
                first_name="Nested",
            )
            raise RuntimeError("boom")

    count = conn.execute("SELECT COUNT(*) FROM users WHERE email = ?", ("nested@example.com",)).fetchone()[0]
    assert count == 0

    with transaction(conn):
        create_mobile_user(
            conn,
            email="outer@example.com",
            password_hash="hashed",
            first_name="Outer",
        )
        with pytest.raises(ValueError, match="inner-fail"):
            with transaction(conn):
                conn.execute(
                    "UPDATE users SET first_name = 'Changed' WHERE email = ?",
                    ("outer@example.com",),
                )
                raise ValueError("inner-fail")

    row = conn.execute("SELECT first_name FROM users WHERE email = ?", ("outer@example.com",)).fetchone()
    assert row is not None
    assert row["first_name"] == "Outer"
    conn.close()


def test_integrity_error_helpers_support_sqlite_and_postgres_sqlstate() -> None:
    assert sqlite3.IntegrityError in INTEGRITY_ERRORS
    assert is_unique_violation(sqlite3.IntegrityError("UNIQUE constraint failed"))

    class FakePgUnique(Exception):
        sqlstate = "23505"

    assert is_unique_violation(FakePgUnique("duplicate key"))
    assert not is_unique_violation(ValueError("nope"))


def test_get_auth_user_by_id_excludes_avatar_while_profile_endpoint_returns_it(
    tmp_path, monkeypatch
) -> None:
    with _client(tmp_path, monkeypatch) as client:
        reg = client.post(
            "/api/auth/register",
            json={
                "email": "avatar@example.com",
                "password": "StrongPassword123!",
                "first_name": "Ayu",
            },
        )
        assert reg.status_code == 201
        token = reg.json()["access_token"]
        user_id = reg.json()["user"]["id"]
        headers = {"Authorization": f"Bearer {token}"}

        png_uri = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
        patched = client.patch("/api/auth/me", json={"avatar_url": png_uri}, headers=headers)
        assert patched.status_code == 200
        assert patched.json()["avatar_url"] == png_uri

        me = client.get("/api/auth/me", headers=headers)
        assert me.status_code == 200
        assert me.json()["avatar_url"] == png_uri

        conn = connect(tmp_path / "audit-hardening.sqlite3")
        auth_user = get_auth_user_by_id(conn, user_id)
        full_user = get_user_by_id(conn, user_id)
        conn.close()
        assert auth_user is not None and auth_user.avatar_url is None
        assert full_user is not None and full_user.avatar_url == png_uri


def test_api_error_preserves_detail_and_returns_structured_error_code(
    tmp_path, monkeypatch
) -> None:
    with _client(tmp_path, monkeypatch) as client:
        bad_token = client.get("/api/transactions", headers={"Authorization": "Bearer not-a-jwt"})
        assert bad_token.status_code == 401
        assert bad_token.json()["detail"] == "Token tidak valid atau sudah kedaluwarsa."
        assert bad_token.json()["error_code"] == "token_invalid"

        reg = client.post(
            "/api/auth/register",
            json={"email": "err@example.com", "password": "StrongPassword123!"},
        )
        assert reg.status_code == 201
        headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
        refresh_token = reg.json()["refresh_token"]

        assert client.post("/api/auth/logout", headers=headers).status_code == 204

        revoked = client.get("/api/transactions", headers=headers)
        assert revoked.status_code == 401
        assert revoked.json()["detail"] == "Token sudah tidak berlaku. Silakan login kembali."
        assert revoked.json()["error_code"] == "token_revoked"

        refreshed = client.post("/api/auth/refresh", json={"refresh_token": refresh_token})
        assert refreshed.status_code == 401
        assert refreshed.json()["error_code"] == "token_revoked"


def test_report_date_range_validation_rejects_inverted_and_oversized_ranges(
    tmp_path, monkeypatch
) -> None:
    with _client(tmp_path, monkeypatch) as client:
        reg = client.post(
            "/api/auth/register",
            json={"email": "range@example.com", "password": "StrongPassword123!"},
        )
        headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

        inverted = client.get(
            "/api/reports/category-breakdown?start_date=2026-05-10&end_date=2026-05-01",
            headers=headers,
        )
        assert inverted.status_code == 400
        assert inverted.json()["error_code"] == "invalid_date_range"

        oversized = client.get(
            "/api/reports/investment?start_date=2010-01-01&end_date=2026-05-01",
            headers=headers,
        )
        assert oversized.status_code == 400
        assert oversized.json()["error_code"] == "invalid_date_range"


def test_link_telegram_account_migrates_shopping_lists_and_budgets(tmp_path) -> None:
    conn = connect(tmp_path / "merge-new-tables.sqlite3")
    init_db(conn)

    with transaction(conn):
        owner = create_mobile_user(conn, email="owner@example.com", password_hash="hash")
        bot = get_or_create_user(conn, telegram_user_id=998877, first_name="BotOnly")
        seed_default_categories(conn, bot.id)

        bot_cat_id = conn.execute(
            "SELECT id FROM categories WHERE user_id = ? AND type = 'expense' LIMIT 1",
            (bot.id,),
        ).fetchone()["id"]
        upsert_budget(conn, user_id=bot.id, category_id=None, amount=2_000_000)
        upsert_budget(conn, user_id=bot.id, category_id=bot_cat_id, amount=500_000)

        sl, _ = create_shopping_list(conn, user_id=bot.id, title="Belanja Mingguan")
        add_shopping_list_item(conn, user_id=bot.id, list_id=sl.id, name="Beras", price=75_000)

        merged = link_telegram_account(conn, user_id=owner.id, telegram_user_id=998877)

    assert merged.telegram_user_id == 998877
    owner_lists = list_shopping_lists(conn, user_id=owner.id)
    assert len(owner_lists) == 1
    detail = get_shopping_list_detail(conn, user_id=owner.id, list_id=sl.id)
    assert detail is not None and len(detail[1]) == 1

    owner_budgets = conn.execute(
        "SELECT category_id, amount FROM budgets WHERE user_id = ? ORDER BY amount DESC",
        (owner.id,),
    ).fetchall()
    assert [row["amount"] for row in owner_budgets] == [2_000_000, 500_000]
    conn.close()


def test_client_ip_rejects_malformed_forwarded_headers() -> None:
    request = SimpleNamespace(
        client=SimpleNamespace(host="127.0.0.1"),
        headers={"X-Forwarded-For": "not-an-ip, 10.0.0.1"},
    )
    assert client_ip(request) == "127.0.0.1"


def test_get_settings_caches_same_env_and_invalidates_on_change(monkeypatch) -> None:
    monkeypatch.setenv("SECRET_KEY", "cache-test-secret-0123456789abcdef0123456789")
    monkeypatch.setenv("TIMEZONE", "Asia/Jakarta")
    s1 = get_settings(load_dotenv_file=False)
    s2 = get_settings(load_dotenv_file=False)
    assert s1 is s2

    monkeypatch.setenv("TIMEZONE", "UTC")
    s3 = get_settings(load_dotenv_file=False)
    assert s3.timezone == "UTC"
    assert s3 is not s1


def test_run_due_recurring_sql_filter_skips_future_schedules(tmp_path) -> None:
    conn = connect(tmp_path / "recurring-filter.sqlite3")
    init_db(conn)
    with transaction(conn):
        user = create_mobile_user(conn, email="rec@example.com", password_hash="hash")
        today = date.today()
        future = (today + timedelta(days=30)).isoformat()
        due = today.isoformat()
        create_recurring(
            conn,
            user_id=user.id,
            type="expense",
            category_id=None,
            amount=10_000,
            note="Future",
            asset_name=None,
            frequency="monthly",
            day_of_week=None,
            day_of_month=1,
            start_date=future,
            next_run_date=future,
        )
        create_recurring(
            conn,
            user_id=user.id,
            type="expense",
            category_id=None,
            amount=25_000,
            note="Due today",
            asset_name=None,
            frequency="monthly",
            day_of_week=None,
            day_of_month=today.day,
            start_date=due,
            next_run_date=due,
        )
        runs = run_due_recurring(conn)

    assert len(runs) == 1
    conn.close()


def test_get_db_allows_cross_thread_usage(tmp_path, monkeypatch) -> None:
    import concurrent.futures

    from backend.app.auth.dependencies import get_db

    db_path = tmp_path / "thread-safe.sqlite3"
    conn = connect(db_path)
    init_db(conn)
    conn.close()

    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("DATABASE_PATH", str(db_path))
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("SECRET_KEY", "test-secret-key-0123456789abcdef0123456789")

    gen = get_db()
    db = next(gen)
    try:
        with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
            row = pool.submit(lambda: db.execute("SELECT 1").fetchone()).result()
        assert row[0] == 1
    finally:
        gen.close()


def test_refresh_token_rotation_and_reuse_revokes_all_sessions(tmp_path, monkeypatch) -> None:
    with _client(tmp_path, monkeypatch) as client:
        reg = client.post(
            "/api/auth/register",
            json={"email": "rotate@example.com", "password": "StrongPassword123!"},
        )
        assert reg.status_code == 201
        first_refresh = reg.json()["refresh_token"]

        rotated = client.post("/api/auth/refresh", json={"refresh_token": first_refresh})
        assert rotated.status_code == 200
        second_refresh = rotated.json()["refresh_token"]
        second_access = rotated.json()["access_token"]
        assert second_refresh != first_refresh

        replayed = client.post("/api/auth/refresh", json={"refresh_token": first_refresh})
        assert replayed.status_code == 401
        assert replayed.json()["error_code"] == "token_revoked"

        revoked_access = client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {second_access}"},
        )
        assert revoked_access.status_code == 401
        assert revoked_access.json()["error_code"] == "token_revoked"

        revoked_refresh = client.post("/api/auth/refresh", json={"refresh_token": second_refresh})
        assert revoked_refresh.status_code == 401
        assert revoked_refresh.json()["error_code"] == "token_revoked"


def test_rate_limiter_persists_failures_in_db_across_limiter_instances(
    tmp_path, monkeypatch
) -> None:
    from backend.app.auth.rate_limit import SlidingWindowLimiter

    db_path = tmp_path / "rate-limit-persist.sqlite3"
    conn = connect(db_path)
    init_db(conn)
    conn.close()

    monkeypatch.setenv("DATABASE_PATH", str(db_path))
    monkeypatch.setenv("DATABASE_URL", "")

    limiter_a = SlidingWindowLimiter(max_attempts=2, window_seconds=900, namespace="persist-test")
    assert not limiter_a.is_blocked("user-1")
    limiter_a.register_failure("user-1")
    assert not limiter_a.is_blocked("user-1")
    limiter_a.register_failure("user-1")
    assert limiter_a.is_blocked("user-1")

    # Simulate a fresh worker/process with empty in-memory buckets reading the same DB.
    limiter_b = SlidingWindowLimiter(max_attempts=2, window_seconds=900, namespace="persist-test")
    assert limiter_b.is_blocked("user-1")
    limiter_b.reset("user-1")
    assert not limiter_b.is_blocked("user-1")


def test_health_endpoint_checks_database_and_emits_request_id(tmp_path, monkeypatch) -> None:
    with _client(tmp_path, monkeypatch) as client:
        root = client.get("/", headers={"X-Request-ID": "req-abc-123"})
        assert root.status_code == 200
        assert root.headers["X-Request-ID"] == "req-abc-123"
        assert root.json()["status"] == "online"

        healthy = client.get("/health")
        assert healthy.status_code == 200
        assert healthy.json() == {"status": "healthy", "database": "ok"}
        assert len(healthy.headers["X-Request-ID"]) > 0

        monkeypatch.setattr(
            "backend.app.main.open_database",
            lambda *args, **kwargs: (_ for _ in ()).throw(sqlite3.OperationalError("down")),
        )
        unhealthy = client.get("/health")
        assert unhealthy.status_code == 503
        assert unhealthy.json()["error_code"] == "database_unavailable"


def test_direct_database_url_and_startup_migration_flag(tmp_path, monkeypatch) -> None:
    from finance_core.db.migrations import current_version
    from finance_core.db.migrations import main as migrations_main

    db_path = tmp_path / "manual-migrate.sqlite3"
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("DATABASE_PATH", str(db_path))
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("DIRECT_DATABASE_URL", "postgresql://direct:pass@db.local:5432/postgres")
    monkeypatch.setenv("SECRET_KEY", "test-secret-key-0123456789abcdef0123456789")
    monkeypatch.setenv("RUN_MIGRATIONS_ON_STARTUP", "0")

    settings = get_settings(load_dotenv_file=False)
    assert settings.run_migrations_on_startup is False
    assert (
        settings.migration_database_url == "postgresql://direct:pass@db.local:5432/postgres"
    )

    # Clear DIRECT_DATABASE_URL and DATABASE_URL so SQLite file receives manual CLI migration.
    monkeypatch.setenv("DIRECT_DATABASE_URL", "")
    app = create_app(get_settings(load_dotenv_file=False))
    with TestClient(app):
        conn = connect(db_path)
        # Table schema_migrations does not exist yet because startup migrations were skipped.
        row = conn.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'"
        ).fetchone()
        assert row is None
        conn.close()

    assert migrations_main() == 0
    conn = connect(db_path)
    assert current_version(conn) >= 12
    conn.close()


def test_sql_report_and_budget_services_match_in_memory_aggregator(tmp_path) -> None:
    from finance_core.date_ranges import DateRange
    from finance_core.db.budgets import get_budget_overview
    from finance_core.db.categories import find_or_create_category
    from finance_core.db.transactions import create_transaction, list_transactions_in_range
    from finance_core.reports.aggregator import (
        aggregate_by_category,
        aggregate_cash_flow,
        aggregate_daily_series,
        aggregate_investments,
        aggregate_transactions,
    )
    from finance_core.services.report_service import (
        build_cash_flow_comparison,
        build_category_breakdown_data,
        build_investment_report_data,
        build_period_report_data,
    )

    conn = connect(tmp_path / "sql-reports.sqlite3")
    init_db(conn)
    with transaction(conn):
        user = create_mobile_user(conn, email="sqlrep@example.com", password_hash="hash")
        income_cat = find_or_create_category(
            conn, user_id=user.id, category_type="income", category_name="Gaji"
        )
        food_cat = find_or_create_category(
            conn, user_id=user.id, category_type="expense", category_name="Makanan"
        )
        other_expense_cat = find_or_create_category(
            conn, user_id=user.id, category_type="expense", category_name="Lainnya"
        )
        invest_cat = find_or_create_category(
            conn, user_id=user.id, category_type="investment", category_name="Reksa Dana"
        )
        create_transaction(
            conn,
            user_id=user.id,
            type="income",
            category_id=income_cat,
            amount=10_000_000,
            note="Salary",
            asset_name=None,
            transaction_date="2026-03-01",
        )
        create_transaction(
            conn,
            user_id=user.id,
            type="expense",
            category_id=food_cat,
            amount=1_500_000,
            note="Lunch",
            asset_name=None,
            transaction_date="2026-03-02",
        )
        create_transaction(
            conn,
            user_id=user.id,
            type="investment",
            category_id=invest_cat,
            amount=2_000_000,
            note="RDPU",
            asset_name="Bibit RDPU",
            transaction_date="2026-03-02",
        )
        create_transaction(
            conn,
            user_id=user.id,
            type="expense",
            category_id=other_expense_cat,
            amount=500_000,
            note="Bayar hutang",
            asset_name=None,
            transaction_date="2026-03-03",
            source_key=f"debt_payment:{user.id}:1",
        )
        upsert_budget(conn, user_id=user.id, category_id=food_cat, amount=2_000_000)

    span = DateRange(start_date=date(2026, 3, 1), end_date=date(2026, 3, 3))
    txs = list_transactions_in_range(
        conn, user_id=user.id, start_date="2026-03-01", end_date="2026-03-03"
    )
    sql_summary, sql_timeline = build_period_report_data(conn, user_id=user.id, date_range=span)
    assert sql_summary == aggregate_transactions(txs)
    assert sql_timeline == aggregate_daily_series(
        txs, start_date=span.start_date, end_date=span.end_date
    )

    sql_cat_items, sql_cat_total = build_category_breakdown_data(
        conn,
        user_id=user.id,
        category_type="expense",
        start_date="2026-03-01",
        end_date="2026-03-03",
    )
    assert (sql_cat_items, sql_cat_total) == aggregate_by_category(txs, category_type="expense")

    sql_by_type, sql_by_asset, sql_inv_total, sql_inv_pct = build_investment_report_data(
        conn, user_id=user.id, start_date="2026-03-01", end_date="2026-03-03"
    )
    mem_by_type, mem_by_asset, mem_inv_total = aggregate_investments(txs)
    assert (sql_by_type, sql_by_asset, sql_inv_total) == (mem_by_type, mem_by_asset, mem_inv_total)
    assert sql_inv_pct == 20.0

    prev_span = DateRange(start_date=date(2026, 2, 1), end_date=date(2026, 2, 28))
    sql_cf = build_cash_flow_comparison(
        conn, user_id=user.id, current_range=span, previous_range=prev_span
    )
    assert sql_cf.current == aggregate_cash_flow(txs)

    overview = get_budget_overview(conn, user_id=user.id, year=2026, month=3)
    assert overview.category_budgets[0].spent == 1_500_000
    assert overview.category_budgets[0].remaining == 500_000
    conn.close()
