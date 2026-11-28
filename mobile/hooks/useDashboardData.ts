import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { BudgetOverview, Debt, DebtSummary, PeriodReport, Transaction, User } from '../types';
import { reportApi } from '../services/reports';
import { budgetApi } from '../services/budgets';
import { transactionApi } from '../services/transactions';
import { authApi, describeApiError } from '../services/auth';
import { debtApi } from '../services/debts';
import { CACHE_KEYS, fetchWithCache, getCachedEntry } from '../services/queryCache';
import { syncInstallmentReminders } from '../services/installmentNotifications';

export type HomeReportPeriod = 'daily' | 'weekly' | 'monthly';

export const HOME_PERIOD_LABEL: Record<HomeReportPeriod, string> = {
  daily: 'Hari',
  weekly: 'Minggu',
  monthly: 'Bulan',
};

const NEXT_PERIOD: Record<HomeReportPeriod, HomeReportPeriod> = {
  daily: 'weekly',
  weekly: 'monthly',
  monthly: 'daily',
};

function fetchReportByPeriod(period: HomeReportPeriod): Promise<PeriodReport> {
  if (period === 'weekly') return reportApi.getWeeklyReport();
  if (period === 'monthly') return reportApi.getMonthlyReport();
  return reportApi.getDailyReport();
}

export function useDashboardData() {
  const [user, setUser] = useState<User | null>(() =>
    getCachedEntry<User>(CACHE_KEYS.dashboardProfile)?.data ?? null
  );
  const [report, setReport] = useState<PeriodReport | null>(() =>
    getCachedEntry<PeriodReport>(CACHE_KEYS.dashboardReport('daily'))?.data ?? null
  );
  const [reportPeriod, setReportPeriod] = useState<HomeReportPeriod>('daily');
  const [periodLoading, setPeriodLoading] = useState(false);
  const [transactions, setTransactions] = useState<Transaction[]>(() =>
    getCachedEntry<Transaction[]>(CACHE_KEYS.dashboardRecent)?.data ?? []
  );
  const [debtSummary, setDebtSummary] = useState<DebtSummary | null>(() =>
    getCachedEntry<DebtSummary>(`${CACHE_KEYS.debtsPrefix}summary`)?.data ?? null
  );
  const [activeDebts, setActiveDebts] = useState<Debt[]>(() =>
    getCachedEntry<Debt[]>(CACHE_KEYS.dashboardDebts)?.data ?? []
  );
  const [budgetOverview, setBudgetOverview] = useState<BudgetOverview | null>(() =>
    getCachedEntry<BudgetOverview>(CACHE_KEYS.budgetsOverview())?.data ?? null
  );
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);
  const reportSeqRef = useRef(0);
  const reportPeriodRef = useRef<HomeReportPeriod>('daily');

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadData = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    const reportSeq = ++reportSeqRef.current;
    const activePeriod = reportPeriodRef.current;

    const [profileResult, reportResult, txResult, debtResult, activeDebtsResult, budgetResult] =
      await Promise.allSettled([
        fetchWithCache(CACHE_KEYS.dashboardProfile, () => authApi.getProfile(), { force: true }),
        fetchWithCache(
          CACHE_KEYS.dashboardReport(activePeriod),
          () => fetchReportByPeriod(activePeriod),
          { force: true }
        ),
        fetchWithCache(
          CACHE_KEYS.dashboardRecent,
          () => transactionApi.getTransactions({ limit: 10 }),
          { force: true }
        ),
        fetchWithCache(`${CACHE_KEYS.debtsPrefix}summary`, () => debtApi.getSummary(), {
          force: true,
        }),
        fetchWithCache(
          CACHE_KEYS.dashboardDebts,
          () => debtApi.getDebts({ type: 'debt', status: 'active', limit: 100 }),
          { force: true }
        ),
        fetchWithCache(CACHE_KEYS.budgetsOverview(), () => budgetApi.getOverview(), {
          force: true,
        }),
      ]);

    if (!mountedRef.current || seq !== requestSeqRef.current) {
      return;
    }

    if (profileResult.status === 'fulfilled') setUser(profileResult.value);
    if (reportResult.status === 'fulfilled' && reportSeq === reportSeqRef.current) {
      setReport(reportResult.value);
      setPeriodLoading(false);
    }
    if (txResult.status === 'fulfilled') setTransactions(txResult.value);
    if (debtResult.status === 'fulfilled') setDebtSummary(debtResult.value);
    if (activeDebtsResult.status === 'fulfilled') {
      setActiveDebts(activeDebtsResult.value);
      void syncInstallmentReminders(activeDebtsResult.value);
    }
    if (budgetResult.status === 'fulfilled' && budgetResult.value) {
      setBudgetOverview(budgetResult.value);
    }

    const failures = [profileResult, reportResult, txResult, debtResult].filter(
      (result) => result.status === 'rejected'
    );

    if (failures.length === 0) {
      setError(null);
      return;
    }

    const firstFailure = failures[0] as PromiseRejectedResult;
    const allFailed = failures.length === 4;
    setError(
      allFailed
        ? describeApiError(firstFailure.reason, 'Gagal memuat data. Tarik ke bawah untuk mencoba lagi.')
        : 'Sebagian data gagal dimuat. Tarik ke bawah untuk mencoba lagi.'
    );
  }, []);

  const handleTogglePeriod = useCallback(async () => {
    const nextPeriod = NEXT_PERIOD[reportPeriodRef.current];
    reportPeriodRef.current = nextPeriod;
    setReportPeriod(nextPeriod);
    const warm = getCachedEntry<PeriodReport>(CACHE_KEYS.dashboardReport(nextPeriod));
    if (warm) {
      setReport(warm.data);
    }
    const seq = ++reportSeqRef.current;
    setPeriodLoading(true);
    try {
      const nextReport = await fetchWithCache(
        CACHE_KEYS.dashboardReport(nextPeriod),
        () => fetchReportByPeriod(nextPeriod),
        { force: true }
      );
      if (!mountedRef.current || seq !== reportSeqRef.current) {
        return;
      }
      setReport(nextReport);
      setError(null);
    } catch (err) {
      if (!mountedRef.current || seq !== reportSeqRef.current) {
        return;
      }
      setError(
        describeApiError(err, 'Gagal memuat laporan. Tarik ke bawah untuk mencoba lagi.')
      );
    } finally {
      if (mountedRef.current && seq === reportSeqRef.current) {
        setPeriodLoading(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, [loadData]);

  return {
    user,
    report,
    reportPeriod,
    periodLoading,
    transactions,
    debtSummary,
    activeDebts,
    budgetOverview,
    refreshing,
    error,
    loadData,
    handleTogglePeriod,
    onRefresh,
  };
}
