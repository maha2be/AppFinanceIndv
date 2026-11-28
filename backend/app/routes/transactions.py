"""Transaction management routes."""

from __future__ import annotations

import sqlite3
from datetime import date
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query, status

from finance_core.db.categories import (
    category_belongs_to,
    find_or_create_category,
    list_categories,
)
from finance_core.db.connection import transaction as db_transaction
from finance_core.db.transactions import (
    DerivedTransactionError,
    create_transaction,
    delete_transaction,
    get_transaction_by_id,
    list_transaction_history,
    list_transactions,
    list_transactions_page,
    update_transaction,
)
from finance_core.db.users import AppUser
from finance_core.domain import transaction_type_label
from finance_core.services.quick_input_parser import parse_quick_input
from finance_core.services.transaction_service import (
    TransactionServiceError,
    save_quick_input_transaction,
)

from ..auth.dependencies import get_current_user, get_db
from ..errors import ApiError
from ..models.schemas import (
    QuickInputPreviewResponse,
    QuickInputRequest,
    TransactionCreate,
    TransactionHistoryResponse,
    TransactionPageResponse,
    TransactionResponse,
    TransactionUpdate,
)

router = APIRouter(prefix="/api/transactions", tags=["Transactions"])


def _custom_categories(db: sqlite3.Connection, user_id: int) -> list[tuple[str, str]]:
    """Kategori kustom milik pengguna, untuk memprioritaskan quick input."""

    return [
        (category.type, category.name)
        for category in list_categories(db, user_id=user_id)
        if category.is_default == 0
    ]


NOT_FOUND_DETAIL = "Transaksi tidak ditemukan."


@router.post("", response_model=TransactionResponse, status_code=status.HTTP_201_CREATED)
def create_new_transaction(
    payload: TransactionCreate,
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> TransactionResponse:
    """Create a new transaction manually."""

    with db_transaction(db):
        category_id = payload.category_id
        if category_id is not None and not category_belongs_to(
            db,
            user_id=current_user.id,
            category_id=category_id,
            category_type=payload.type,
        ):
            raise ApiError(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Kategori tidak valid untuk transaksi ini.",
                error_code="invalid_category",
            )
        if category_id is None and payload.category_name:
            category_id = find_or_create_category(
                db,
                user_id=current_user.id,
                category_type=payload.type,
                category_name=payload.category_name,
            )

        transaction = create_transaction(
            db,
            user_id=current_user.id,
            type=payload.type,
            category_id=category_id,
            amount=payload.amount,
            note=payload.note,
            asset_name=payload.asset_name,
            transaction_date=payload.transaction_date.isoformat(),
        )
    return TransactionResponse.model_validate(transaction)


@router.post("/quick-input", response_model=QuickInputPreviewResponse)
def preview_quick_input(
    payload: QuickInputRequest,
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> QuickInputPreviewResponse:
    """Parse quick input text and return a preview before saving."""

    result = parse_quick_input(
        payload.text,
        today=payload.reference_date,
        timezone=current_user.timezone,
        custom_categories=_custom_categories(db, current_user.id),
    )

    if result.error:
        return QuickInputPreviewResponse(
            note=result.note,
            is_valid=False,
            error=result.error,
        )

    return QuickInputPreviewResponse(
        type=result.type,
        type_label=transaction_type_label(result.type) if result.type else None,
        category_name=result.category_name,
        amount=result.amount,
        note=result.note,
        asset_name=result.asset_name,
        transaction_date=result.transaction_date.isoformat() if result.transaction_date else None,
        is_valid=True,
        error=None,
    )


@router.post(
    "/quick-input/confirm",
    response_model=TransactionResponse,
    status_code=status.HTTP_201_CREATED,
)
def confirm_quick_input(
    payload: QuickInputRequest,
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> TransactionResponse:
    """Parse and immediately save quick input."""

    result = parse_quick_input(
        payload.text,
        today=payload.reference_date,
        timezone=current_user.timezone,
        custom_categories=_custom_categories(db, current_user.id),
    )
    if result.error:
        raise ApiError(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=result.error,
            error_code="quick_input_invalid",
        )

    try:
        with db_transaction(db):
            transaction = save_quick_input_transaction(db, user_id=current_user.id, preview=result)
    except TransactionServiceError as error:
        raise ApiError(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error),
            error_code="quick_input_invalid",
        ) from error

    return TransactionResponse.model_validate(transaction)


@router.get("", response_model=list[TransactionResponse])
def get_transactions(
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    type: Optional[str] = Query(None, description="Transaction type filter"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> list[TransactionResponse]:
    """List transactions with optional filters and pagination."""

    items = list_transactions(
        db,
        user_id=current_user.id,
        start_date=start_date.isoformat() if start_date else None,
        end_date=end_date.isoformat() if end_date else None,
        transaction_type=type,
        limit=limit,
        offset=offset,
    )
    return [TransactionResponse.model_validate(item) for item in items]


@router.get("/history", response_model=list[TransactionHistoryResponse])
def get_transaction_history(
    transaction_id: int | None = Query(None, ge=1),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> list[dict]:
    """List owned snapshots, including deleted transactions."""
    return list_transaction_history(
        db,
        user_id=current_user.id,
        transaction_id=transaction_id,
        limit=limit,
        offset=offset,
    )


@router.get("/page", response_model=TransactionPageResponse)
def get_transaction_page(
    q: Optional[str] = Query(None, max_length=200),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    type: Optional[Literal["income", "expense", "investment"]] = Query(None),
    category_id: Optional[int] = Query(None, ge=1),
    min_amount: Optional[int] = Query(None, ge=1, le=9_007_199_254_740_991),
    max_amount: Optional[int] = Query(None, ge=1, le=9_007_199_254_740_991),
    sort: Literal["date_desc", "date_asc", "amount_desc", "amount_asc"] = Query("date_desc"),
    page: int = Query(1, ge=1, le=2_147_483_647),
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> TransactionPageResponse:
    """One page of the searchable, filterable transaction browser.

    The page size is fixed so a client cannot request an unbounded read. Every
    filter is scoped to the authenticated owner, and the total counts exactly the
    rows the filters match, which is what numbered navigation needs.
    """

    if start_date and end_date and start_date > end_date:
        raise ApiError(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Tanggal awal tidak boleh setelah tanggal akhir.",
            error_code="invalid_date_range",
        )
    if min_amount is not None and max_amount is not None and min_amount > max_amount:
        raise ApiError(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Nominal minimum tidak boleh lebih dari nominal maksimum.",
            error_code="invalid_amount_range",
        )

    result = list_transactions_page(
        db,
        user_id=current_user.id,
        page=page,
        page_size=20,
        start_date=start_date.isoformat() if start_date else None,
        end_date=end_date.isoformat() if end_date else None,
        transaction_type=type,
        category_id=category_id,
        search=q,
        min_amount=min_amount,
        max_amount=max_amount,
        sort=sort,
    )
    return TransactionPageResponse(
        items=[TransactionResponse.model_validate(item) for item in result.items],
        total=result.total,
        page=result.page,
        page_size=result.page_size,
        total_pages=result.total_pages,
    )


@router.get("/{transaction_id}", response_model=TransactionResponse)
def get_transaction(
    transaction_id: int,
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> TransactionResponse:
    """Get a single transaction by ID."""

    transaction = get_transaction_by_id(
        db,
        user_id=current_user.id,
        transaction_id=transaction_id,
    )
    if transaction is None:
        raise ApiError(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=NOT_FOUND_DETAIL,
            error_code="transaction_not_found",
        )
    return TransactionResponse.model_validate(transaction)


@router.put("/{transaction_id}", response_model=TransactionResponse)
def edit_transaction(
    transaction_id: int,
    payload: TransactionUpdate,
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> TransactionResponse:
    """Update fields of an existing transaction."""

    try:
        with db_transaction(db):
            if payload.category_id is not None:
                existing = get_transaction_by_id(
                    db,
                    user_id=current_user.id,
                    transaction_id=transaction_id,
                )
                if existing is None:
                    raise ApiError(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail=NOT_FOUND_DETAIL,
                        error_code="transaction_not_found",
                    )
                if not category_belongs_to(
                    db,
                    user_id=current_user.id,
                    category_id=payload.category_id,
                    category_type=existing.type,
                ):
                    raise ApiError(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Kategori tidak valid untuk transaksi ini.",
                        error_code="invalid_category",
                    )

            updated = update_transaction(
                db,
                user_id=current_user.id,
                transaction_id=transaction_id,
                source="api",
                **payload.model_dump(exclude_unset=True, mode="json"),
            )
    except DerivedTransactionError as error:
        raise ApiError(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(error),
            error_code="derived_transaction_locked",
        ) from error
    if updated is None:
        raise ApiError(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=NOT_FOUND_DETAIL,
            error_code="transaction_not_found",
        )
    return TransactionResponse.model_validate(updated)


@router.delete("/{transaction_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_transaction(
    transaction_id: int,
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> None:
    """Delete a transaction."""

    try:
        with db_transaction(db):
            deleted = delete_transaction(
                db, user_id=current_user.id, transaction_id=transaction_id, source="api"
            )
    except DerivedTransactionError as error:
        raise ApiError(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(error),
            error_code="derived_transaction_locked",
        ) from error

    if not deleted:
        raise ApiError(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=NOT_FOUND_DETAIL,
            error_code="transaction_not_found",
        )
