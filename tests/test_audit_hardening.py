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
