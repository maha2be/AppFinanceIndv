"""SQL-backed reporting and cash-flow aggregation services."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from ..date_ranges import DateRange
from ..db.transactions import (
    summarize_by_category_in_range,
    summarize_cash_flow_in_range,
    summarize_daily_totals_in_range,
    summarize_investments_in_range,
    summarize_totals_in_range,
)
from ..reports.aggregator import (
    CashFlowSummary,
    CategoryTotal,
    DailyFlowPoint,
    ReportSummary,
)


@dataclass(frozen=True)
class CashFlowComparison:
    """Period-over-period delta summary for personal cash flows."""

    net_delta: int
    operating_net_delta: int
    operating_inflow_delta_pct: float | None
    operating_outflow_delta_pct: float | None


@dataclass(frozen=True)
class CashFlowPeriodReport:
    """Combined current, previous, and comparison cash-flow data."""

    current: CashFlowSummary
    previous: CashFlowSummary
    comparison: CashFlowComparison


def _pct(part: int, whole: int, *, decimals: int = 1) -> float:
    return round((part / whole) * 100, decimals) if whole > 0 else 0.0


def _pct_delta(current: int, previous: int) -> float | None:
    if previous <= 0:
        return None
    return round(((current - previous) / previous) * 100, 1)


def _to_category_totals(rows: list[tuple[str, int]], grand_total: int) -> list[CategoryTotal]:
    return [
        CategoryTotal(
            name=name,
            amount=amount,
            percentage=_pct(amount, grand_total, decimals=1),
        )
        for name, amount in rows
    ]


def build_period_report_data(
    connection: Any,
    *,
    user_id: int,
    date_range: DateRange,
    timeline_range: DateRange | None = None,
) -> tuple[ReportSummary, list[DailyFlowPoint]]:
    """Compute period totals, top expense categories, and daily timeline via SQL."""

    start_iso = date_range.start_date.isoformat()
    end_iso = date_range.end_date.isoformat()
    income, expense, investment, expense_count = summarize_totals_in_range(
        connection,
        user_id=user_id,
        start_date=start_iso,
        end_date=end_iso,
    )
    expense_cats = summarize_by_category_in_range(
        connection,
        user_id=user_id,
        transaction_type="expense",
        start_date=start_iso,
        end_date=end_iso,
    )
    summary = ReportSummary(
        total_income=income,
        total_expense=expense,
        total_investment=investment,
        net=income - expense - investment,
        average_expense=expense // expense_count if expense_count else 0,
        top_expense_categories=_to_category_totals(expense_cats, expense),
        investment_percentage=_pct(investment, income, decimals=2),
    )

    series_span = timeline_range or date_range
    daily_buckets = summarize_daily_totals_in_range(
        connection,
        user_id=user_id,
        start_date=series_span.start_date.isoformat(),
        end_date=series_span.end_date.isoformat(),
    )
    timeline: list[DailyFlowPoint] = []
    running_net = 0
    cursor = series_span.start_date
    while cursor <= series_span.end_date:
        iso = cursor.isoformat()
        day_inc, day_exp, day_inv = daily_buckets.get(iso, (0, 0, 0))
        day_net = day_inc - day_exp - day_inv
        running_net += day_net
        timeline.append(
            DailyFlowPoint(
                date=iso,
                income=day_inc,
                expense=day_exp,
                investment=day_inv,
                net=day_net,
                cumulative_net=running_net,
            )
        )
        cursor += timedelta(days=1)

    return summary, timeline


def build_category_breakdown_data(
    connection: Any,
    *,
    user_id: int,
    category_type: str,
    start_date: str,
    end_date: str,
) -> tuple[list[CategoryTotal], int]:
    """Compute category breakdown percentages using SQL totals."""

    rows = summarize_by_category_in_range(
        connection,
        user_id=user_id,
        transaction_type=category_type,
        start_date=start_date,
        end_date=end_date,
    )
    total = sum(amount for _, amount in rows)
    return _to_category_totals(rows, total), total


def build_investment_report_data(
    connection: Any,
    *,
    user_id: int,
    start_date: str,
    end_date: str,
) -> tuple[list[CategoryTotal], list[CategoryTotal], int, float]:
    """Compute investment allocation and income ratio using SQL totals."""

    by_type_rows, by_asset_rows, total_investment = summarize_investments_in_range(
        connection,
        user_id=user_id,
        start_date=start_date,
        end_date=end_date,
    )
    total_income, _, _, _ = summarize_totals_in_range(
        connection,
        user_id=user_id,
        start_date=start_date,
        end_date=end_date,
    )
    return (
        _to_category_totals(by_type_rows, total_investment),
        _to_category_totals(by_asset_rows, total_investment),
        total_investment,
        _pct(total_investment, total_income, decimals=2),
    )


def _build_cash_flow_summary(
    connection: Any,
    *,
    user_id: int,
    start_date: date,
    end_date: date,
) -> CashFlowSummary:
    rows = summarize_cash_flow_in_range(
        connection,
        user_id=user_id,
        start_date=start_date.isoformat(),
        end_date=end_date.isoformat(),
    )
    operating_inflow = 0
    operating_outflow = 0
    investing_outflow = 0
    financing_inflow = 0
    financing_outflow = 0
    op_income: dict[str, int] = {}
    op_expense: dict[str, int] = {}

    for tx_type, is_financing, cat_name, amount in rows:
        if tx_type == "investment":
            investing_outflow += amount
        elif is_financing:
            if tx_type == "income":
                financing_inflow += amount
            elif tx_type == "expense":
                financing_outflow += amount
        elif tx_type == "income":
            operating_inflow += amount
            op_income[cat_name] = op_income.get(cat_name, 0) + amount
        elif tx_type == "expense":
            operating_outflow += amount
            op_expense[cat_name] = op_expense.get(cat_name, 0) + amount

    operating_net = operating_inflow - operating_outflow
    financing_net = financing_inflow - financing_outflow
    net_cash_flow = operating_net - investing_outflow + financing_net
    saving_rate_pct = _pct(operating_net, operating_inflow, decimals=1)

    sorted_inc = sorted(op_income.items(), key=lambda item: (-item[1], item[0]))
    sorted_exp = sorted(op_expense.items(), key=lambda item: (-item[1], item[0]))
    return CashFlowSummary(
        operating_inflow=operating_inflow,
        operating_outflow=operating_outflow,
        operating_net=operating_net,
        investing_outflow=investing_outflow,
        financing_inflow=financing_inflow,
        financing_outflow=financing_outflow,
        financing_net=financing_net,
        net_cash_flow=net_cash_flow,
        saving_rate_pct=saving_rate_pct,
        operating_income_breakdown=_to_category_totals(sorted_inc, operating_inflow),
        operating_expense_breakdown=_to_category_totals(sorted_exp, operating_outflow),
    )


def build_cash_flow_comparison(
    connection: Any,
    *,
    user_id: int,
    current_range: DateRange,
    previous_range: DateRange,
) -> CashFlowPeriodReport:
    """Compute Operating/Investing/Financing cash flows and prior comparison."""

    current_cf = _build_cash_flow_summary(
        connection,
        user_id=user_id,
        start_date=current_range.start_date,
        end_date=current_range.end_date,
    )
    prev_cf = _build_cash_flow_summary(
        connection,
        user_id=user_id,
        start_date=previous_range.start_date,
        end_date=previous_range.end_date,
    )
    return CashFlowPeriodReport(
        current=current_cf,
        previous=prev_cf,
        comparison=CashFlowComparison(
            net_delta=current_cf.net_cash_flow - prev_cf.net_cash_flow,
            operating_net_delta=current_cf.operating_net - prev_cf.operating_net,
            operating_inflow_delta_pct=_pct_delta(
                current_cf.operating_inflow, prev_cf.operating_inflow
            ),
            operating_outflow_delta_pct=_pct_delta(
                current_cf.operating_outflow, prev_cf.operating_outflow
            ),
        ),
    )
