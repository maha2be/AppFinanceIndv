"""Recurring transaction schedule routes."""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends, Query, status

from finance_core.db.connection import transaction
from finance_core.db.recurring import delete_recurring, list_recurring
from finance_core.db.users import AppUser
from finance_core.services.recurring_service import (
    InvalidRecurringCategoryError,
    create_recurring_schedule,
    update_recurring_schedule,
)

from ..auth.dependencies import get_current_user, get_db
from ..errors import ApiError
from ..models.schemas import RecurringCreate, RecurringResponse, RecurringUpdate

router = APIRouter(prefix="/api/recurring", tags=["Recurring Transactions"])

NOT_FOUND_DETAIL = "Jadwal transaksi berulang tidak ditemukan."


@router.get("", response_model=list[RecurringResponse])
def get_recurring_transactions(
    active_only: bool = Query(False),
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> list[RecurringResponse]:
    """List the user's recurring schedules, soonest due first."""

    items = list_recurring(db, user_id=current_user.id, active_only=active_only)
    return [RecurringResponse.model_validate(item) for item in items]


@router.post("", response_model=RecurringResponse, status_code=status.HTTP_201_CREATED)
def create_recurring_transaction(
    payload: RecurringCreate,
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> RecurringResponse:
    """Create a weekly or monthly schedule."""

    try:
        recurring = create_recurring_schedule(
            db,
            user_id=current_user.id,
            timezone=current_user.timezone,
            type=payload.type,
            category_id=payload.category_id,
            category_name=payload.category_name,
            amount=payload.amount,
            note=payload.note,
            asset_name=payload.asset_name,
            frequency=payload.frequency,
            day_of_week=payload.day_of_week,
            day_of_month=payload.day_of_month,
            start_date=payload.start_date,
            is_active=payload.is_active,
        )
    except InvalidRecurringCategoryError as error:
        raise ApiError(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error),
            error_code="invalid_category",
        ) from error
    return RecurringResponse.model_validate(recurring)


@router.put("/{recurring_id}", response_model=RecurringResponse)
def edit_recurring_transaction(
    recurring_id: int,
    payload: RecurringUpdate,
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> RecurringResponse:
    """Update a schedule. Already generated transactions are not rewritten."""

    try:
        updated = update_recurring_schedule(
            db,
            user_id=current_user.id,
            recurring_id=recurring_id,
            timezone=current_user.timezone,
            updates=payload.model_dump(exclude_unset=True),
            fields_set=set(payload.model_fields_set),
        )
    except InvalidRecurringCategoryError as error:
        raise ApiError(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error),
            error_code="invalid_category",
        ) from error
    if updated is None:
        raise ApiError(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=NOT_FOUND_DETAIL,
            error_code="recurring_not_found",
        )
    return RecurringResponse.model_validate(updated)


@router.delete("/{recurring_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_recurring_transaction(
    recurring_id: int,
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> None:
    """Delete a schedule. Transactions it already generated stay in the ledger."""

    with transaction(db):
        deleted = delete_recurring(db, user_id=current_user.id, recurring_id=recurring_id)
    if not deleted:
        raise ApiError(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=NOT_FOUND_DETAIL,
            error_code="recurring_not_found",
        )
