import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { BudgetOverview, CashFlowReport, PeriodReport, Transaction } from '../types';
import { reportApi } from '../services/reports';
import { budgetApi } from '../services/budgets';
import { transactionApi } from '../services/transactions';
import { CACHE_KEYS, fetchWithCache, getCachedEntry } from '../services/queryCache';
import { describeApiError } from '../services/auth';

export type ReportPeriod = 'daily' | 'weekly' | 'monthly';

export const REPORT_PERIOD_ITEMS = [
  { key: 'daily' as const, label: 'Hari ini' },
  { key: 'weekly' as const, label: 'Minggu ini' },
  { key: 'monthly' as const, label: 'Bulan ini' },
];

export function useReportsData() {
  const [period, setPeriod] = useState<ReportPeriod>('monthly');
  const [report, setReport] = useState<PeriodReport | null>(
    () => getCachedEntry<PeriodReport>(CACHE_KEYS.reportsPeriod('monthly'))?.data ?? null
  );
  const [cashFlow, setCashFlow] = useState<CashFlowReport | null>(
    () => getCachedEntry<CashFlowReport>(CACHE_KEYS.cashFlow('monthly'))?.data ?? null
  );
  const [budgetOverview, setBudgetOverview] = useState<BudgetOverview | null>(
    () => getCachedEntry<BudgetOverview>(CACHE_KEYS.budgetsOverview())?.data ?? null
  );
  const [transactions, setTransactions] = useState<Transaction[]>(
    () => getCachedEntry<Transaction[]>(CACHE_KEYS.reportsRecent('monthly'))?.data ?? []
  );
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchReport = useCallback(async (force: boolean = true) => {
    const warmReport = getCachedEntry<PeriodReport>(CACHE_KEYS.reportsPeriod(period));
    if (warmReport && mountedRef.current) {
      setReport(warmReport.data);
    }
    const seq = ++requestSeqRef.current;
    try {
      const reportFetcher =
        period === 'daily'
          ? () => reportApi.getDailyReport()
          : period === 'weekly'
            ? () => reportApi.getWeeklyReport()
            : () => reportApi.getMonthlyReport();
      const reportData = await fetchWithCache(
        CACHE_KEYS.reportsPeriod(period),
        reportFetcher,
        { force }
      );
      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return;
      }
      setReport(reportData);

      const [txs, cfResult, budgetResult] = await Promise.all([
        fetchWithCache(
          CACHE_KEYS.reportsRecent(period),
          () =>
            transactionApi.getTransactions({
              start_date: reportData.start_date,
              end_date: reportData.end_date,
              limit: 10,
            }),
          { force }
        ),
        fetchWithCache(
          CACHE_KEYS.cashFlow(period),
          () => reportApi.getCashFlowReport({ period }),
          { force }
        ).catch(() => null),
        fetchWithCache(
          CACHE_KEYS.budgetsOverview(),
          () => budgetApi.getOverview(),
          { force }
        ).catch(() => null),
      ]);
      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return;
      }
      setTransactions(txs);
      setCashFlow(cfResult);
      setBudgetOverview(budgetResult);
      setError(null);
    } catch (err) {
      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return;
      }
      setError(describeApiError(err, 'Gagal memuat laporan.'));
    }
  }, [period]);

  useFocusEffect(
    useCallback(() => {
      fetchReport(true);
    }, [fetchReport])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchReport(true);
    setRefreshing(false);
  }, [fetchReport]);

  return {
    period,
    setPeriod,
    report,
    cashFlow,
    budgetOverview,
    transactions,
    refreshing,
    error,
    fetchReport,
    onRefresh,
  };
}
