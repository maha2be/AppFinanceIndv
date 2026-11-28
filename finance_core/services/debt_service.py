"""Domain service coordinating debts/receivables with cash-ledger synchronization."""

from __future__ import annotations

from datetime import date
from typing import Any

from ..db.categories import find_or_create_category
from ..db.connection import transaction
from ..db.debts import (
    Debt,
    DebtPayment,
    create_debt,
    create_debt_payment,
    get_debt_by_id,
    sync_derived_debt_transaction,
    update_debt,
)
from ..db.transactions import create_transaction
from ..timezones import today_in

CASH_CATEGORY_NAME = "Lainnya"


def _cash_note(base: str, note: str | None) -> str:
    """Keep generated cash notes clear while preserving the user's note."""

    if not note:
        return base
    return f"{base}: {note}"[:500]


def _cash_transaction_type(debt_type: str, *, opening: bool) -> str:
    """Borrowing and receiving a payment add cash; lending and paying remove it."""

    if debt_type == "debt":
        return "income" if opening else "expense"
    return "expense" if opening else "income"


def _record_payment_cash(
    connection: Any,
    *,
    user_id: int,
    debt: Debt,
    payment: DebtPayment,
) -> None:
    """Write the cash row for one installment when the debt is cash-synced."""

    if not debt.cash_synced:
        return

    cash_type = _cash_transaction_type(debt.type, opening=False)
    category_id = find_or_create_category(
        connection,
        user_id=user_id,
        category_type=cash_type,
        category_name=CASH_CATEGORY_NAME,
    )
    base_note = (
        f"Bayar hutang ke {debt.person_name}"
        if debt.type == "debt"
        else f"Terima piutang dari {debt.person_name}"
    )
    create_transaction(
        connection,
        user_id=user_id,
        type=cash_type,
        category_id=category_id,
        amount=payment.amount,
        note=_cash_note(base_note, payment.note),
        asset_name=None,
        transaction_date=payment.payment_date,
        source_key=f"debt_payment:{user_id}:{payment.id}",
    )


def create_debt_with_cash(
    connection: Any,
    *,
    user_id: int,
    timezone: str,
    type: str,
    person_name: str,
    total_amount: int,
    note: str | None = None,
    due_date: date | None = None,
    sync_cash: bool = False,
) -> Debt:
    """Create a debt/receivable and optional opening cash transaction atomically."""

    with transaction(connection):
        debt = create_debt(
            connection,
            user_id=user_id,
            type=type,
            person_name=person_name,
            total_amount=total_amount,
            note=note,
            due_date=due_date.isoformat() if due_date else None,
            cash_synced=sync_cash,
        )
        if sync_cash:
            cash_type = _cash_transaction_type(type, opening=True)
            category_id = find_or_create_category(
                connection,
                user_id=user_id,
                category_type=cash_type,
                category_name=CASH_CATEGORY_NAME,
            )
            base_note = (
                f"Pinjaman dari {debt.person_name}"
                if type == "debt"
                else f"Piutang ke {debt.person_name}"
            )
            create_transaction(
                connection,
                user_id=user_id,
                type=cash_type,
                category_id=category_id,
                amount=debt.total_amount,
                note=_cash_note(base_note, debt.note),
                asset_name=None,
                transaction_date=today_in(timezone).isoformat(),
                source_key=f"debt:{user_id}:{debt.id}",
            )
    return debt


def update_debt_with_cash(
    connection: Any,
    *,
    user_id: int,
    debt_id: int,
    timezone: str,
    person_name: str | None = None,
    total_amount: int | None = None,
    note: str | None = None,
    due_date: date | None = None,
    status: str | None = None,
) -> Debt | None:
    """Update a debt/receivable, settle remaining cash if marked settled, and sync totals."""

    with transaction(connection):
        existing = get_debt_by_id(
            connection,
            user_id=user_id,
            debt_id=debt_id,
            for_update=True,
        )
        if existing is None:
            return None

        if status == "settled" and existing.status != "settled":
            target_total = total_amount if total_amount is not None else existing.total_amount
            remaining = target_total - existing.paid_amount
            if remaining > 0:
                payment = create_debt_payment(
                    connection,
                    debt_id=debt_id,
                    user_id=user_id,
                    amount=remaining,
                    note="Pelunasan",
                    payment_date=today_in(timezone).isoformat(),
                )
                _record_payment_cash(
                    connection,
                    user_id=user_id,
                    debt=existing,
                    payment=payment,
                )

        updated = update_debt(
            connection,
            user_id=user_id,
            debt_id=debt_id,
            person_name=person_name,
            total_amount=total_amount,
            note=note,
            due_date=due_date.isoformat() if due_date else None,
            status=status,
        )

        if total_amount is not None and total_amount != existing.total_amount:
            sync_derived_debt_transaction(
                connection,
                user_id=user_id,
                debt_id=debt_id,
                amount=total_amount,
            )
    return updated


def record_debt_payment_with_cash(
    connection: Any,
    *,
    user_id: int,
    debt_id: int,
    amount: int,
    note: str | None,
    payment_date: date,
) -> DebtPayment:
    """Record an installment and mirror it into the cash ledger when cash-synced."""

    with transaction(connection):
        debt = get_debt_by_id(
            connection,
            user_id=user_id,
            debt_id=debt_id,
            for_update=True,
        )
        payment = create_debt_payment(
            connection,
            debt_id=debt_id,
            user_id=user_id,
            amount=amount,
            note=note,
            payment_date=payment_date.isoformat(),
        )
        if debt is not None:
            _record_payment_cash(
                connection,
                user_id=user_id,
                debt=debt,
                payment=payment,
            )
    return payment
