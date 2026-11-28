"""Financial reporting routes."""

from __future__ import annotations

import sqlite3
from datetime import date, timedelta
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query, status

from finance_core.date_ranges import (
    DateRange,
    month_range,
    today_range,
    week_range,
)
from finance_core.db.users import AppUser
from finance_core.services.report_service import (
    build_cash_flow_comparison,
    build_category_breakdown_data,
    build_investment_report_data,
    build_period_report_data,
)
from finance_core.timezones import today_in

from ..auth.dependencies import get_current_user, get_db
from ..errors import ApiError
from ..models.schemas import (
    CashFlowComparisonItem,
    CashFlowReportResponse,
    CashFlowSnapshotItem,
    CashFlowSummaryItem,
    CategoryBreakdownResponse,
    CategoryTotalItem,
    DailyFlowPointItem,
    InvestmentReportResponse,
    PeriodReportResponse,
)

router = APIRouter(prefix="/api/reports", tags=["Reports"])

_MONTH_NAMES_ID = (
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
)


def _to_category_items(items) -> list[CategoryTotalItem]:
    return [
        CategoryTotalItem(name=item.name, amount=item.amount, percentage=item.percentage)
        for item in items
    ]


def _build_period_report(
    db: sqlite3.Connection,
    user: AppUser,
    date_range: DateRange,
    title: str,
    *,
    timeline_range: DateRange | None = None,
) -> PeriodReportResponse:
    """Aggregate one date range into a period report."""

    summary, timeline = build_period_report_data(
        db,
        user_id=user.id,
        date_range=date_range,
        timeline_range=timeline_range,
    )
    return PeriodReportResponse(
        title=title,
        start_date=date_range.start_date.isoformat(),
        end_date=date_range.end_date.isoformat(),
        total_income=summary.total_income,
        total_expense=summary.total_expense,
        total_investment=summary.total_investment,
        net=summary.net,
        average_expense=summary.average_expense,
        investment_percentage=summary.investment_percentage,
        top_expense_categories=_to_category_items(summary.top_expense_categories),
        timeline=[
            DailyFlowPointItem(
                date=point.date,
                income=point.income,
                expense=point.expense,
                investment=point.investment,
                net=point.net,
                cumulative_net=point.cumulative_net,
            )
            for point in timeline
        ],
    )


def _default_range(user: AppUser) -> tuple[date, DateRange]:
    """Return the user's local today and the matching month range."""

    current = today_in(user.timezone)
    return current, month_range(current)


@router.get("/daily", response_model=PeriodReportResponse)
def get_daily_report(
    target_date: Optional[date] = Query(None, description="Defaults to the user's local today"),
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> PeriodReportResponse:
    """Generate a daily financial summary with a 7-day stability curve."""

    reference = target_date or today_in(current_user.timezone)
    date_range = today_range(reference)
    curve_range = DateRange(start_date=reference - timedelta(days=6), end_date=reference)
    title = f"Laporan Harian ({reference.day} {_MONTH_NAMES_ID[reference.month - 1]} {reference.year})"
    return _build_period_report(db, current_user, date_range, title, timeline_range=curve_range)


@router.get("/weekly", response_model=PeriodReportResponse)
def get_weekly_report(
    target_date: Optional[date] = Query(None, description="Any date within the week"),
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> PeriodReportResponse:
    """Generate a weekly financial summary."""

    reference = target_date or today_in(current_user.timezone)
    date_range = week_range(reference)
    start, end = date_range.start_date, date_range.end_date
    title = (
        f"Laporan Mingguan ({start.day} {_MONTH_NAMES_ID[start.month - 1]} - "
        f"{end.day} {_MONTH_NAMES_ID[end.month - 1]} {end.year})"
    )
    return _build_period_report(db, current_user, date_range, title)


@router.get("/monthly", response_model=PeriodReportResponse)
def get_monthly_report(
    year: Optional[int] = Query(None, ge=1970, le=2100),
    month: Optional[int] = Query(None, ge=1, le=12),
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> PeriodReportResponse:
    """Generate a monthly financial summary."""

    reference = today_in(current_user.timezone)
    target_year = year or reference.year
    target_month = month or reference.month
    date_range = month_range(date(target_year, target_month, 1))
    title = f"Laporan Bulanan ({_MONTH_NAMES_ID[target_month - 1]} {target_year})"
    return _build_period_report(db, current_user, date_range, title)


MAX_REPORT_RANGE_DAYS = 1830


def _resolve_validated_range(
    current_user: AppUser,
    start_date: Optional[date],
    end_date: Optional[date],
) -> tuple[str, str]:
    _, default_month = _default_range(current_user)
    resolved_start = start_date or default_month.start_date
    resolved_end = end_date or default_month.end_date
    if resolved_start > resolved_end:
        raise ApiError(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tanggal mulai tidak boleh melebihi tanggal selesai.",
            error_code="invalid_date_range",
        )
    if (resolved_end - resolved_start).days > MAX_REPORT_RANGE_DAYS:
        raise ApiError(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Rentang laporan maksimal {MAX_REPORT_RANGE_DAYS} hari.",
            error_code="invalid_date_range",
        )
    return resolved_start.isoformat(), resolved_end.isoformat()


@router.get("/category-breakdown", response_model=CategoryBreakdownResponse)
def get_category_breakdown(
    type: str = Query("expense", pattern="^(income|expense|investment)$"),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> CategoryBreakdownResponse:
    """Get category breakdown with amounts and percentages for pie charts."""

    start, end = _resolve_validated_range(current_user, start_date, end_date)
    items, total = build_category_breakdown_data(
        db,
        user_id=current_user.id,
        category_type=type,
        start_date=start,
        end_date=end,
    )
    return CategoryBreakdownResponse(
        title=f"Breakdown Kategori {type.capitalize()}",
        type=type,
        categories=_to_category_items(items),
        total_amount=total,
    )


@router.get("/investment", response_model=InvestmentReportResponse)
def get_investment_report(
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> InvestmentReportResponse:
    """Get investment allocations by asset and type."""

    start, end = _resolve_validated_range(current_user, start_date, end_date)
    by_type, by_asset, total_investment, investment_percentage = build_investment_report_data(
        db,
        user_id=current_user.id,
        start_date=start,
        end_date=end,
    )
    return InvestmentReportResponse(
        title="Laporan Alokasi Investasi",
        total_investment=total_investment,
        investment_percentage=investment_percentage,
        by_type=_to_category_items(by_type),
        by_asset=_to_category_items(by_asset),
    )


@router.get("/cash-flow", response_model=CashFlowReportResponse)
def get_cash_flow_report(
    period: Literal["daily", "weekly", "monthly"] = Query("monthly"),
    year: Optional[int] = Query(None, ge=1970, le=2100),
    month: Optional[int] = Query(None, ge=1, le=12),
    target_date: Optional[date] = Query(None),
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> CashFlowReportResponse:
    """Return structured Operating, Investing, and Financing cash flows with prior comparison."""

    reference = target_date or today_in(current_user.timezone)
    if period == "daily":
        current_range = today_range(reference)
        prev_ref = reference - timedelta(days=1)
        prev_range = today_range(prev_ref)
        title = (
            f"Arus Kas Harian ({reference.day} {_MONTH_NAMES_ID[reference.month - 1]} "
            f"{reference.year})"
        )
        previous_title = (
            f"{prev_ref.day} {_MONTH_NAMES_ID[prev_ref.month - 1]} {prev_ref.year}"
        )
    elif period == "weekly":
        current_range = week_range(reference)
        prev_ref = current_range.start_date - timedelta(days=7)
        prev_range = week_range(prev_ref)
        cs, ce = current_range.start_date, current_range.end_date
        ps, pe = prev_range.start_date, prev_range.end_date
        title = (
            f"Arus Kas Mingguan ({cs.day} {_MONTH_NAMES_ID[cs.month - 1]} - "
            f"{ce.day} {_MONTH_NAMES_ID[ce.month - 1]} {ce.year})"
        )
        previous_title = (
            f"{ps.day} {_MONTH_NAMES_ID[ps.month - 1]} - "
            f"{pe.day} {_MONTH_NAMES_ID[pe.month - 1]} {pe.year}"
        )
    else:
        target_year = year or reference.year
        target_month = month or reference.month
        current_anchor = date(target_year, target_month, 1)
        current_range = month_range(current_anchor)
        prev_anchor = current_anchor - timedelta(days=1)
        prev_range = month_range(prev_anchor)
        title = f"Arus Kas {_MONTH_NAMES_ID[target_month - 1]} {target_year}"
        previous_title = f"{_MONTH_NAMES_ID[prev_anchor.month - 1]} {prev_anchor.year}"

    report = build_cash_flow_comparison(
        db,
        user_id=current_user.id,
        current_range=current_range,
        previous_range=prev_range,
    )
    current_cf = report.current
    prev_cf = report.previous
    comparison = report.comparison

    return CashFlowReportResponse(
        title=title,
        period=period,
        start_date=current_range.start_date.isoformat(),
        end_date=current_range.end_date.isoformat(),
        previous_title=previous_title,
        previous_start_date=prev_range.start_date.isoformat(),
        previous_end_date=prev_range.end_date.isoformat(),
        current=CashFlowSummaryItem(
            operating_inflow=current_cf.operating_inflow,
            operating_outflow=current_cf.operating_outflow,
            operating_net=current_cf.operating_net,
            investing_outflow=current_cf.investing_outflow,
            financing_inflow=current_cf.financing_inflow,
            financing_outflow=current_cf.financing_outflow,
            financing_net=current_cf.financing_net,
            net_cash_flow=current_cf.net_cash_flow,
            saving_rate_pct=current_cf.saving_rate_pct,
            operating_income_breakdown=_to_category_items(current_cf.operating_income_breakdown),
            operating_expense_breakdown=_to_category_items(current_cf.operating_expense_breakdown),
        ),
        previous=CashFlowSnapshotItem(
            operating_inflow=prev_cf.operating_inflow,
            operating_outflow=prev_cf.operating_outflow,
            operating_net=prev_cf.operating_net,
            investing_outflow=prev_cf.investing_outflow,
            financing_net=prev_cf.financing_net,
            net_cash_flow=prev_cf.net_cash_flow,
        ),
        comparison=CashFlowComparisonItem(
            net_delta=comparison.net_delta,
            operating_net_delta=comparison.operating_net_delta,
            operating_inflow_delta_pct=comparison.operating_inflow_delta_pct,
            operating_outflow_delta_pct=comparison.operating_outflow_delta_pct,
        ),
    )
