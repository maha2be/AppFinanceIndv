"""Domain service for recurring transaction schedule creation and updates."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from ..db.categories import category_belongs_to, find_or_create_category
from ..db.connection import transaction
from ..db.recurring import (
    RecurringTransaction,
    create_recurring,
    get_recurring,
    update_recurring,
)
from ..recurring import first_on_or_after, validate_schedule
from ..timezones import today_in


class InvalidRecurringCategoryError(ValueError):
    """Raised when a schedule references a category not owned or wrong type."""


def compute_next_run_date(
    *,
    start_date: date,
    last_run_date: str | None,
    today: date,
    frequency: str,
    day_of_week: int | None,
    day_of_month: int | None,
) -> date:
    """Pick the next occurrence without replaying history the user already has."""

    anchor = max(start_date, today)
    if last_run_date:
        last_run = date.fromisoformat(last_run_date)
        if anchor <= last_run:
            anchor = last_run + timedelta(days=1)
    return first_on_or_after(anchor, frequency, day_of_week, day_of_month)


def _resolve_category(
    connection: Any,
    *,
    user_id: int,
    transaction_type: str,
    category_id: int | None,
    category_name: str | None,
) -> int | None:
    if category_id is not None:
        if not category_belongs_to(
            connection,
            user_id=user_id,
            category_id=category_id,
            category_type=transaction_type,
        ):
            raise InvalidRecurringCategoryError("Kategori tidak valid untuk transaksi ini.")
        return category_id
    if category_name:
        return find_or_create_category(
            connection,
            user_id=user_id,
            category_type=transaction_type,
            category_name=category_name,
        )
    return None


def create_recurring_schedule(
    connection: Any,
    *,
    user_id: int,
    timezone: str,
    type: str,
    category_id: int | None,
    category_name: str | None,
    amount: int,
    note: str | None,
    asset_name: str | None,
    frequency: str,
    day_of_week: int | None,
    day_of_month: int | None,
    start_date: date,
    is_active: bool = True,
) -> RecurringTransaction:
    """Validate, resolve category, compute next run, and persist a recurring schedule."""

    validate_schedule(frequency, day_of_week, day_of_month)
    today = today_in(timezone)
    next_run = compute_next_run_date(
        start_date=start_date,
        last_run_date=None,
        today=today,
        frequency=frequency,
        day_of_week=day_of_week,
        day_of_month=day_of_month,
    )

    with transaction(connection):
        resolved_category_id = _resolve_category(
            connection,
            user_id=user_id,
            transaction_type=type,
            category_id=category_id,
            category_name=category_name,
        )
        return create_recurring(
            connection,
            user_id=user_id,
            type=type,
            category_id=resolved_category_id,
            amount=amount,
            note=note,
            asset_name=asset_name,
            frequency=frequency,
            day_of_week=day_of_week if frequency == "weekly" else None,
            day_of_month=day_of_month if frequency == "monthly" else None,
            start_date=start_date.isoformat(),
            next_run_date=next_run.isoformat(),
            is_active=is_active,
        )


def update_recurring_schedule(
    connection: Any,
    *,
    user_id: int,
    recurring_id: int,
    timezone: str,
    updates: dict[str, Any],
    fields_set: set[str],
) -> RecurringTransaction | None:
    """Update a schedule atomically without rewriting past transactions."""

    with transaction(connection):
        existing = get_recurring(connection, user_id=user_id, recurring_id=recurring_id)
        if existing is None:
            return None

        payload = dict(updates)
        final_type = payload.get("type", existing.type)
        category_id = payload.get("category_id", existing.category_id)
        if "category_name" in fields_set:
            category_name = payload.pop("category_name")
            if category_name:
                category_id = find_or_create_category(
                    connection,
                    user_id=user_id,
                    category_type=final_type,
                    category_name=category_name,
                )
        else:
            payload.pop("category_name", None)

        if category_id is not None and not category_belongs_to(
            connection,
            user_id=user_id,
            category_id=category_id,
            category_type=final_type,
        ):
            raise InvalidRecurringCategoryError("Kategori tidak valid untuk transaksi ini.")

        frequency = payload.get("frequency", existing.frequency)
        day_of_week = payload.get("day_of_week", existing.day_of_week)
        day_of_month = payload.get("day_of_month", existing.day_of_month)
        if frequency == "weekly":
            day_of_month = None
        else:
            day_of_week = None
        validate_schedule(frequency, day_of_week, day_of_month)

        start_date = payload.get("start_date", date.fromisoformat(existing.start_date))
        is_active = payload.get("is_active", bool(existing.is_active))

        schedule_changed = bool(
            {"frequency", "day_of_week", "day_of_month", "start_date"} & fields_set
        )
        activating = not existing.is_active and is_active
        if schedule_changed or activating:
            next_run = compute_next_run_date(
                start_date=start_date,
                last_run_date=existing.last_run_date,
                today=today_in(timezone),
                frequency=frequency,
                day_of_week=day_of_week,
                day_of_month=day_of_month,
            )
        else:
            next_run = date.fromisoformat(existing.next_run_date)

        return update_recurring(
            connection,
            user_id=user_id,
            recurring_id=recurring_id,
            type=final_type,
            category_id=category_id,
            amount=payload.get("amount", existing.amount),
            note=payload.get("note", existing.note),
            asset_name=payload.get("asset_name", existing.asset_name),
            frequency=frequency,
            day_of_week=day_of_week,
            day_of_month=day_of_month,
            start_date=start_date.isoformat(),
            next_run_date=next_run.isoformat(),
            is_active=is_active,
        )
