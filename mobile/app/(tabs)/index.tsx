import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Fonts, Radius, Space } from '../../utils/theme';
import { createThemedStyles, useTheme } from '../../services/theme';
import { BudgetOverview, Debt, DebtSummary, PeriodReport, Transaction, User } from '../../types';
import { ReportSummaryCard } from '../../components/ReportSummaryCard';
import { QuickInputBar } from '../../components/QuickInputBar';
import { TransactionCard } from '../../components/TransactionCard';
import { DebtSummaryCard } from '../../components/DebtSummaryCard';
import { Card } from '../../components/ui/Card';
import { Progress } from '../../components/ui/Progress';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Screen } from '../../components/ui/Screen';
import { FadeIn } from '../../components/ui/FadeIn';
import { TutorialTarget } from '../../components/tutorial/TutorialTarget';
import { reportApi } from '../../services/reports';
import { budgetApi } from '../../services/budgets';
import { transactionApi } from '../../services/transactions';
import { authApi, describeApiError } from '../../services/auth';
import { debtApi } from '../../services/debts';
import { syncInstallmentReminders } from '../../services/installmentNotifications';
import { findUrgentInstallments } from '../../utils/installmentReminders';
import {
  budgetStatusLabel,
  clampedBudgetPercent,
  summarizeBudgetAlertBanner,
} from '../../utils/budgets';
import { getTimeGreeting, MASKED_AMOUNT } from '../../utils/homeDashboard';
import { formatDateIndo, formatRupiah } from '../../utils/formatRupiah';
import { localTodayIso } from '../../utils/date';

type HomeReportPeriod = 'daily' | 'weekly' | 'monthly';

const PERIOD_LABEL: Record<HomeReportPeriod, string> = {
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

export default function DashboardScreen() {
  const [user, setUser] = useState<User | null>(null);
  const [report, setReport] = useState<PeriodReport | null>(null);
  const [reportPeriod, setReportPeriod] = useState<HomeReportPeriod>('daily');
  const [periodLoading, setPeriodLoading] = useState(false);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [debtSummary, setDebtSummary] = useState<DebtSummary | null>(null);
  const [activeDebts, setActiveDebts] = useState<Debt[]>([]);
  const [budgetOverview, setBudgetOverview] = useState<BudgetOverview | null>(null);
  const [amountsHidden, setAmountsHidden] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);
  const reportSeqRef = useRef(0);
  const reportPeriodRef = useRef<HomeReportPeriod>('daily');
  const { width, fontScale } = useWindowDimensions();
  const compactShortcuts = width < 360 || fontScale > 1.3;
  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles(theme);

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
    const fetchActiveDebts =
      typeof debtApi.getDebts === 'function'
        ? debtApi.getDebts({ type: 'debt', status: 'active', limit: 100 })
        : Promise.resolve<Debt[]>([]);
    const fetchBudgets =
      typeof budgetApi?.getOverview === 'function'
        ? budgetApi.getOverview()
        : Promise.resolve<BudgetOverview | null>(null);
    const [profileResult, reportResult, txResult, debtResult, activeDebtsResult, budgetResult] = await Promise.allSettled([
      authApi.getProfile(),
      fetchReportByPeriod(activePeriod),
      transactionApi.getTransactions({ limit: 10 }),
      debtApi.getSummary(),
      fetchActiveDebts,
      fetchBudgets,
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
    const seq = ++reportSeqRef.current;
    setPeriodLoading(true);
    try {
      const nextReport = await fetchReportByPeriod(nextPeriod);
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

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const urgentInstallments = findUrgentInstallments(activeDebts, localTodayIso());
  const topUrgent = urgentInstallments[0] ?? null;
  const budgetAlert =
    typeof summarizeBudgetAlertBanner === 'function'
      ? summarizeBudgetAlertBanner(budgetOverview, formatRupiah)
      : null;

  const initial = user?.first_name?.trim().charAt(0).toUpperCase();
  const timeGreeting = getTimeGreeting();
  const budgetIssuesCount =
    (budgetOverview?.warning_count ?? 0) + (budgetOverview?.exceeded_count ?? 0);
  const dueSoonCount = debtSummary?.due_soon_count ?? 0;

  const featuredBudget =
    budgetOverview?.overall_budget ?? budgetOverview?.category_budgets?.[0] ?? null;
  const featuredBudgetTone = featuredBudget
    ? featuredBudget.status === 'exceeded'
      ? colors.expense
      : featuredBudget.status === 'warning'
      ? colors.investment
      : colors.income
    : colors.income;

  const shortcuts: ReadonlyArray<{
    key: string;
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    route: string;
    badge?: string;
    badgeAlert?: boolean;
  }> = [
    {
      key: 'budgets',
      label: 'Anggaran',
      icon: 'pie-chart-outline',
      route: '/budgets',
      badge: budgetIssuesCount > 0 ? String(budgetIssuesCount) : undefined,
      badgeAlert: (budgetOverview?.exceeded_count ?? 0) > 0,
    },
    {
      key: 'shopping',
      label: 'Belanja',
      icon: 'cart-outline',
      route: '/shopping-lists',
    },
    {
      key: 'debts',
      label: 'Hutang',
      icon: 'swap-horizontal-outline',
      route: '/debts',
      badge: dueSoonCount > 0 ? String(dueSoonCount) : undefined,
      badgeAlert: urgentInstallments.some((item) => item.urgency === 'overdue'),
    },
    {
      key: 'recurring',
      label: 'Berulang',
      icon: 'repeat-outline',
      route: '/recurring',
    },
  ];

  return (
    <Screen tutorialScrollId="home" refreshing={refreshing} onRefresh={onRefresh}>
      <FadeIn>
        <View style={styles.headerBar}>
          <Pressable
            onPress={() => router.push('/(tabs)/me')}
            disabled={false}
            accessibilityRole="button"
            accessibilityLabel="Buka profil saya"
            style={({ pressed }) => [styles.avatarButton, pressed && styles.pressed]}
          >
            {user?.avatar_url ? (
              <Image
                source={{ uri: user.avatar_url }}
                style={styles.avatarImage}
                resizeMode="cover"
              />
            ) : initial ? (
              <Text style={styles.avatarInitial}>{initial}</Text>
            ) : (
              <Ionicons name="person-outline" size={18} color={colors.inkSoft} />
            )}
          </Pressable>

          <View style={styles.headerText}>
            <Text style={styles.date} numberOfLines={1}>
              {`${timeGreeting} · ${formatDateIndo(localTodayIso())}`}
            </Text>
            <Text style={styles.greeting} numberOfLines={1}>
              {`Halo, ${user?.first_name || 'Pengguna'}`}
            </Text>
          </View>

          <Pressable
            onPress={() => setAmountsHidden((prev) => !prev)}
            disabled={false}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={amountsHidden ? 'Tampilkan nominal' : 'Sembunyikan nominal'}
            accessibilityState={{ selected: amountsHidden }}
            style={({ pressed }) => [styles.eyeButton, pressed && styles.pressed]}
          >
            <Ionicons
              name={amountsHidden ? 'eye-off-outline' : 'eye-outline'}
              size={18}
              color={colors.inkSoft}
            />
          </Pressable>
        </View>
      </FadeIn>

      <FadeIn delay={50}>
        {error ? <ErrorState message={error} onRetry={loadData} /> : null}
        <TutorialTarget id="home.summary" trimBottom={Space.lg}>
          <ReportSummaryCard
            report={report}
            periodLabel={PERIOD_LABEL[reportPeriod]}
            onTogglePeriod={handleTogglePeriod}
            periodLoading={periodLoading}
            masked={amountsHidden}
            onPressDetails={() => router.push('/(tabs)/reports')}
          />
        </TutorialTarget>
      </FadeIn>

      <FadeIn delay={90}>
        <TutorialTarget id="home.quickInput" trimBottom={Space.lg}>
          <SectionHeader
            title="Catat cepat"
            actionLabel="Form lengkap"
            onAction={() => router.push('/(tabs)/add')}
          />
          <QuickInputBar onSuccess={loadData} />
        </TutorialTarget>
      </FadeIn>

      <FadeIn delay={120}>
        <View style={[styles.shortcutsGrid, compactShortcuts && styles.shortcutsGridCompact]}>
          {shortcuts.map((item) => (
            <Pressable
              key={item.key}
              onPress={() => router.push(item.route as never)}
              disabled={false}
              accessibilityRole="button"
              accessibilityLabel={`Buka ${item.label}`}
              style={({ pressed }) => [
                styles.shortcutTile,
                compactShortcuts && styles.shortcutTileCompact,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.shortcutIconWrap}>
                <Ionicons name={item.icon} size={18} color={colors.ink} />
                {item.badge ? (
                  <View
                    style={[
                      styles.shortcutBadge,
                      { backgroundColor: item.badgeAlert ? colors.danger : colors.investment },
                    ]}
                  >
                    <Text style={styles.shortcutBadgeText}>{item.badge}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.shortcutLabel} numberOfLines={1}>
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </FadeIn>

      {topUrgent || budgetAlert ? (
        <FadeIn delay={150}>
          <View style={styles.alertsStack}>
            {topUrgent ? (
              <Pressable
                onPress={() => router.push('/debts')}
                disabled={false}
                accessibilityRole="button"
                accessibilityLabel="Notifikasi segera bayar cicilan"
                accessibilityHint={topUrgent.detail}
                style={({ pressed }) => [
                  styles.alertBanner,
                  topUrgent.urgency === 'overdue' && styles.alertBannerOverdue,
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.alertAccent,
                    {
                      backgroundColor:
                        topUrgent.urgency === 'overdue' ? colors.danger : colors.investment,
                    },
                  ]}
                />
                <View style={styles.alertIconWrap}>
                  <Ionicons
                    name="notifications-outline"
                    size={17}
                    color={topUrgent.urgency === 'overdue' ? colors.danger : colors.investment}
                  />
                </View>
                <View style={styles.alertBody}>
                  <Text
                    style={[
                      styles.alertTitle,
                      topUrgent.urgency === 'overdue' && styles.alertTitleOverdue,
                    ]}
                  >
                    {urgentInstallments.length > 1
                      ? `Segera bayar ${urgentInstallments.length} cicilan`
                      : 'Segera bayar cicilan'}
                  </Text>
                  <Text style={styles.alertDetail} numberOfLines={2}>
                    {topUrgent.detail}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.inkMuted} />
              </Pressable>
            ) : null}

            {budgetAlert ? (
              <Pressable
                onPress={() => router.push('/budgets')}
                disabled={false}
                accessibilityRole="button"
                accessibilityLabel={budgetAlert.title}
                accessibilityHint={budgetAlert.detail}
                style={({ pressed }) => [
                  styles.alertBanner,
                  budgetAlert.tone === 'exceeded' && styles.alertBannerOverdue,
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.alertAccent,
                    {
                      backgroundColor:
                        budgetAlert.tone === 'exceeded' ? colors.danger : colors.investment,
                    },
                  ]}
                />
                <View style={styles.alertIconWrap}>
                  <Ionicons
                    name="pie-chart-outline"
                    size={17}
                    color={budgetAlert.tone === 'exceeded' ? colors.danger : colors.investment}
                  />
                </View>
                <View style={styles.alertBody}>
                  <Text
                    style={[
                      styles.alertTitle,
                      budgetAlert.tone === 'exceeded' && styles.alertTitleOverdue,
                    ]}
                  >
                    {budgetAlert.title}
                  </Text>
                  <Text style={styles.alertDetail} numberOfLines={2}>
                    {budgetAlert.detail}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.inkMuted} />
              </Pressable>
            ) : null}
          </View>
        </FadeIn>
      ) : null}

      {featuredBudget ? (
        <FadeIn delay={170}>
          <SectionHeader
            title="Anggaran bulan ini"
            actionLabel="Kelola"
            onAction={() => router.push('/budgets')}
          />
          <Pressable
            onPress={() => router.push('/budgets')}
            disabled={false}
            accessibilityRole="button"
            accessibilityLabel="Buka anggaran pribadi"
            style={({ pressed }) => (pressed ? styles.pressed : null)}
          >
            <Card style={styles.budgetCard}>
              <View style={styles.budgetTopRow}>
                <Text style={styles.budgetName} numberOfLines={1}>
                  {featuredBudget.category_name || 'Total pengeluaran bulanan'}
                </Text>
                <Text style={[styles.budgetBadge, { color: featuredBudgetTone }]}>
                  {`${Math.round(featuredBudget.percentage)}% · ${budgetStatusLabel(featuredBudget.status)}`}
                </Text>
              </View>
              <Progress
                value={clampedBudgetPercent(featuredBudget.percentage)}
                color={featuredBudgetTone}
              />
              <View style={styles.budgetMetaRow}>
                <Text style={styles.budgetMeta}>
                  {amountsHidden
                    ? `${MASKED_AMOUNT} / ${MASKED_AMOUNT}`
                    : `${formatRupiah(featuredBudget.spent)} / ${formatRupiah(featuredBudget.amount)}`}
                </Text>
                <Text style={[styles.budgetRemaining, { color: featuredBudgetTone }]}>
                  {amountsHidden
                    ? 'Tersembunyi'
                    : featuredBudget.remaining >= 0
                    ? `Sisa ${formatRupiah(featuredBudget.remaining)}`
                    : `Lebih ${formatRupiah(Math.abs(featuredBudget.remaining))}`}
                </Text>
              </View>
            </Card>
          </Pressable>
        </FadeIn>
      ) : null}

      <FadeIn delay={190}>
        <SectionHeader
          title="Hutang & Piutang"
          actionLabel="Lihat"
          onAction={() => router.push('/debts')}
        />
        <Pressable
          onPress={() => router.push('/debts')}
          accessibilityRole="button"
          accessibilityLabel="Buka hutang dan piutang"
          style={({ pressed }) => (pressed ? styles.pressed : null)}
        >
          <DebtSummaryCard summary={debtSummary} masked={amountsHidden} />
        </Pressable>
      </FadeIn>

      <FadeIn delay={220}>
        <SectionHeader
          title="Transaksi terbaru"
          actionLabel="Seluruh Transaksi"
          actionUnderlined
          onAction={() => router.push('/transactions')}
        />

        {transactions.length === 0 ? (
          <EmptyState
            icon="receipt-outline"
            title="Belum ada transaksi tercatat"
            message='Ketik "makan 25rb" di kolom catat cepat untuk mulai mencatat.'
            actionLabel="Catat manual"
            onAction={() => router.push('/(tabs)/add')}
          />
        ) : (
          <Card style={styles.ledgerCard} padded={false}>
            {transactions.map((transaction, index) => (
              <TransactionCard
                key={transaction.id}
                transaction={transaction}
                masked={amountsHidden}
                last={index === transactions.length - 1}
                onPress={() => router.push(`/transaction/${transaction.id}`)}
              />
            ))}
          </Card>
        )}

        <Pressable
          onPress={() => router.push('/transaction-history')}
          disabled={false}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Riwayat perubahan"
          style={({ pressed }) => [styles.auditLinkRow, pressed ? styles.pressed : null]}
        >
          <Ionicons name="time-outline" size={16} color={colors.inkSoft} />
          <Text style={styles.auditLinkText}>Riwayat perubahan</Text>
          <Ionicons name="chevron-forward" size={15} color={colors.inkMuted} />
        </Pressable>
      </FadeIn>
    </Screen>
  );
}

const useStyles = createThemedStyles(({ colors, type }) => StyleSheet.create({
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    marginBottom: Space.lg,
  },
  avatarButton: {
    width: 44,
    height: 44,
    borderRadius: Radius.pill,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitial: {
    fontFamily: Fonts.serif,
    fontSize: 22,
    color: colors.ink,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  date: {
    ...type.micro,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  greeting: {
    ...type.h2,
  },
  eyeButton: {
    width: 40,
    height: 40,
    borderRadius: Radius.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  shortcutsGrid: {
    flexDirection: 'row',
    gap: Space.sm,
    marginBottom: Space.xl,
  },
  shortcutsGridCompact: {
    flexWrap: 'wrap',
  },
  shortcutTile: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: Space.md,
    paddingHorizontal: Space.xs,
    borderRadius: Radius.block,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  shortcutTileCompact: {
    flexBasis: '48%',
    flexGrow: 1,
  },
  shortcutIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutBadge: {
    position: 'absolute',
    top: -3,
    right: -4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutBadgeText: {
    fontFamily: Fonts.semibold,
    fontSize: 10,
    lineHeight: 12,
    color: '#FFFFFF',
  },
  shortcutLabel: {
    fontFamily: Fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.ink,
  },
  alertsStack: {
    gap: Space.sm,
    marginBottom: Space.xl,
  },
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm + 2,
    paddingVertical: Space.md,
    paddingRight: Space.md,
    paddingLeft: Space.sm,
    borderRadius: Radius.block,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  alertBannerOverdue: {
    borderColor: colors.dangerBorder,
    backgroundColor: colors.dangerTint,
  },
  alertAccent: {
    width: 3,
    alignSelf: 'stretch',
    borderRadius: 2,
  },
  alertIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  alertBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  alertTitle: {
    fontFamily: Fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.investment,
  },
  alertTitleOverdue: {
    color: colors.danger,
  },
  alertDetail: {
    ...type.caption,
    color: colors.ink,
  },
  budgetCard: {
    marginBottom: Space.xl,
    gap: Space.sm,
  },
  budgetTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  budgetName: {
    ...type.bodyStrong,
    flex: 1,
    minWidth: 0,
  },
  budgetBadge: {
    fontFamily: Fonts.semibold,
    fontSize: 11,
    lineHeight: 15,
    fontVariant: ['tabular-nums'],
  },
  budgetMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  budgetMeta: {
    ...type.caption,
    fontVariant: ['tabular-nums'],
  },
  budgetRemaining: {
    fontFamily: Fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  ledgerCard: {
    paddingHorizontal: Space.lg,
    marginBottom: Space.sm,
  },
  auditLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    minHeight: 44,
    paddingVertical: Space.sm,
    marginTop: Space.xs,
  },
  auditLinkText: {
    fontFamily: Fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkSoft,
    flex: 1,
  },
  pressed: {
    opacity: 0.8,
  },
}));
