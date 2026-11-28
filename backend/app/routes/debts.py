"""Debt and receivable management routes."""

from __future__ import annotations

import sqlite3
from typing import Optional

from fastapi import APIRouter, Depends, Query, status

from finance_core.db.connection import INTEGRITY_ERRORS, transaction
from finance_core.db.debts import (
    delete_debt,
    delete_debt_payment,
    get_debt_by_id,
    get_debt_summary,
    list_debt_payments,
    list_debts,
)
from finance_core.db.users import AppUser
from finance_core.services.debt_service import (
    create_debt_with_cash,
    record_debt_payment_with_cash,
    update_debt_with_cash,
)
from finance_core.timezones import today_in

from ..auth.dependencies import get_current_user, get_db
from ..errors import ApiError
from ..models.schemas import (
    DebtCreate,
    DebtPaymentCreate,
    DebtPaymentResponse,
    DebtResponse,
    DebtSummaryResponse,
    DebtUpdate,
)

router = APIRouter(prefix="/api/debts", tags=["Debts & Receivables"])

NOT_FOUND_DETAIL = "Hutang/piutang tidak ditemukan."


@router.post("", response_model=DebtResponse, status_code=status.HTTP_201_CREATED)
def create_new_debt(
    payload: DebtCreate,
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> DebtResponse:
    """Create a new debt or receivable record."""

    debt = create_debt_with_cash(
        db,
        user_id=current_user.id,
        timezone=current_user.timezone,
        type=payload.type,
        person_name=payload.person_name,
        total_amount=payload.total_amount,
        note=payload.note,
        due_date=payload.due_date,
        sync_cash=payload.sync_cash,
    )
    return DebtResponse.model_validate(debt)


@router.get("/summary", response_model=DebtSummaryResponse)
def get_summary(
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> DebtSummaryResponse:
    """Get an aggregated summary of debts and receivables."""

    summary = get_debt_summary(
        db,
        user_id=current_user.id,
        today=today_in(current_user.timezone).isoformat(),
    )
    return DebtSummaryResponse(**summary)


@router.get("", response_model=list[DebtResponse])
def get_debts(
    type: Optional[str] = Query(None, pattern="^(debt|receivable)$"),
    status_filter: Optional[str] = Query(None, alias="status", pattern="^(active|settled)$"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> list[DebtResponse]:
    """List debts/receivables with optional filters."""

    items = list_debts(
        db,
        user_id=current_user.id,
        debt_type=type,
        status=status_filter,
        limit=limit,
        offset=offset,
    )
    return [DebtResponse.model_validate(item) for item in items]


@router.get("/{debt_id}", response_model=DebtResponse)
def get_debt(
    debt_id: int,
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> DebtResponse:
    """Get a single debt/receivable by ID."""

    debt = get_debt_by_id(db, user_id=current_user.id, debt_id=debt_id)
    if debt is None:
        raise ApiError(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=NOT_FOUND_DETAIL,
            error_code="debt_not_found",
        )
    return DebtResponse.model_validate(debt)


@router.put("/{debt_id}", response_model=DebtResponse)
def edit_debt(
    debt_id: int,
    payload: DebtUpdate,
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> DebtResponse:
    """Update fields of an existing debt/receivable."""

    try:
        updated = update_debt_with_cash(
            db,
            user_id=current_user.id,
            debt_id=debt_id,
            timezone=current_user.timezone,
            person_name=payload.person_name,
            total_amount=payload.total_amount,
            note=payload.note,
            due_date=payload.due_date,
            status=payload.status,
        )
    except ValueError as error:
        raise ApiError(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error),
            error_code="debt_invalid",
        ) from error
    if updated is None:
        raise ApiError(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=NOT_FOUND_DETAIL,
            error_code="debt_not_found",
        )
    return DebtResponse.model_validate(updated)


@router.delete("/{debt_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_debt(
    debt_id: int,
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> None:
    """Delete a debt/receivable, all its payments, and their cash rows."""

    with transaction(db):
        deleted = delete_debt(db, user_id=current_user.id, debt_id=debt_id)
    if not deleted:
        raise ApiError(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=NOT_FOUND_DETAIL,
            error_code="debt_not_found",
        )


@router.post(
    "/{debt_id}/payments",
    response_model=DebtPaymentResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_payment(
    debt_id: int,
    payload: DebtPaymentCreate,
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> DebtPaymentResponse:
    """Record a payment/installment for a debt or receivable."""

    try:
        payment = record_debt_payment_with_cash(
            db,
            user_id=current_user.id,
            debt_id=debt_id,
            amount=payload.amount,
            note=payload.note,
            payment_date=payload.payment_date,
        )
    except ValueError as error:
        raise ApiError(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error),
            error_code="debt_payment_invalid",
        ) from error
    except INTEGRITY_ERRORS as error:
        raise ApiError(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pembayaran tidak dapat disimpan.",
            error_code="debt_payment_invalid",
        ) from error

    return DebtPaymentResponse.model_validate(payment)


@router.delete("/{debt_id}/payments/{payment_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_payment(
    debt_id: int,
    payment_id: int,
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> None:
    """Hapus satu cicilan, baris kasnya, dan hitung ulang sisa utang/piutang."""

    with transaction(db):
        deleted = delete_debt_payment(
            db,
            user_id=current_user.id,
            debt_id=debt_id,
            payment_id=payment_id,
        )
    if deleted is None:
        raise ApiError(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=NOT_FOUND_DETAIL,
            error_code="debt_payment_not_found",
        )


@router.get("/{debt_id}/payments", response_model=list[DebtPaymentResponse])
def get_payments(
    debt_id: int,
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> list[DebtPaymentResponse]:
    """List all payments for one debt/receivable."""

    payments = list_debt_payments(db, debt_id=debt_id, user_id=current_user.id)
    return [DebtPaymentResponse.model_validate(payment) for payment in payments]