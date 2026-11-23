/**
 * Unit and screen tests for the redesigned Beranda (Home) dashboard:
 * time-aware greeting, privacy eye mask, cashflow meter, quick input chips,
 * 4-tile shortcuts, and monthly budget pulse card.
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { createHarness, loadTsModule, mobileRoot, tokenProxy } = require('./support/screen-harness.cjs');

function node(type, props = {}) {
  const children = props.children === undefined ? [] : [props.children].flat(Infinity);
  return { type, props, children };
}

const stub = (type) => (props = {}) => node(type, props);

const homeHelpers = loadTsModule(
  path.join(mobileRoot, 'utils/homeDashboard.ts'),
  (name) => {
    throw new Error(`Unexpected import in utils/homeDashboard.ts: ${name}`);
  }
);

test('homeDashboard helpers produce time-aware greetings and accurate cashflow proportions', () => {
  assert.equal(homeHelpers.getTimeGreeting(7), 'Selamat pagi');
  assert.equal(homeHelpers.getTimeGreeting(13), 'Selamat siang');
  assert.equal(homeHelpers.getTimeGreeting(17), 'Selamat sore');
  assert.equal(homeHelpers.getTimeGreeting(22), 'Selamat malam');

  const meter = homeHelpers.computeCashflowMeter(5_000_000, 2_000_000, 1_000_000);
  assert.equal(meter.hasFlow, true);
  assert.equal(meter.incomePct + meter.expensePct + meter.investmentPct, 100);
  assert.equal(meter.summaryText, '40% terpakai · 20% investasi');

  const empty = homeHelpers.computeCashflowMeter(0, 0, 0);
  assert.equal(empty.hasFlow, false);
  assert.equal(empty.summaryText, 'Belum ada aktivitas kas di periode ini');
});

test('ReportSummaryCard renders cashflow meter, supports privacy masking, and navigates to reports', async () => {
  let detailTaps = 0;
  const harness = createHarness({
    componentPath: 'components/ReportSummaryCard.tsx',
    exportName: 'ReportSummaryCard',
    props: {
      report: {
        title: 'Laporan Harian (23 November 2026)',
        start_date: '2026-11-23',
        end_date: '2026-11-23',
        total_income: 2_000_000,
        total_expense: 500_000,
        total_investment: 500_000,
        net: 1_000_000,
        average_expense: 500_000,
        investment_percentage: 25,
        top_expense_categories: [],
      },
      periodLabel: 'Hari',
      onTogglePeriod: () => {},
      masked: false,
      onPressDetails: () => { detailTaps += 1; },
    },
    modules: {
      './ui/Card': { Card: stub('Card') },
      './ui/Amount': { Amount: (props) => node('Amount', props) },
      './ui/Skeleton': { Skeleton: stub('Skeleton') },
      '../utils/homeDashboard': homeHelpers,
    },
  });

  await harness.mount();
  assert.ok(harness.texts().includes('25% terpakai · 25% investasi'));
  await harness.press('Buka analisis laporan lengkap');
  assert.equal(detailTaps, 1);

  harness.update({
    report: {
      title: 'Laporan Harian (23 November 2026)',
      start_date: '2026-11-23',
      end_date: '2026-11-23',
      total_income: 2_000_000,
      total_expense: 500_000,
      total_investment: 500_000,
      net: 1_000_000,
      average_expense: 500_000,
      investment_percentage: 25,
      top_expense_categories: [],
    },
    periodLabel: 'Hari',
    onTogglePeriod: () => {},
    masked: true,
    onPressDetails: () => { detailTaps += 1; },
  });
  assert.ok(harness.texts().includes(homeHelpers.MASKED_AMOUNT));
  assert.ok(harness.texts().includes('Mode privasi aktif'));
  assert.equal(harness.allByType('Amount').every((el) => el.props.masked === true), true);
});

test('QuickInputBar displays tap-to-fill suggestion chips and previews tapped example', async () => {
  const previewed = [];
  const harness = createHarness({
    componentPath: 'components/QuickInputBar.tsx',
    exportName: 'QuickInputBar',
    props: { onSuccess: () => {} },
    modules: {
      'react-native': { TextInput: 'TextInput' },
      '../utils/homeDashboard': homeHelpers,
      '../services/transactions': {
        transactionApi: {
          previewQuickInput: async (txt) => {
            previewed.push(txt);
            return {
              is_valid: true,
              type: 'expense',
              type_label: 'Pengeluaran',
              category_name: 'Makan & Minum',
              note: 'makan',
              amount: 25_000,
            };
          },
          confirmQuickInput: async () => ({}),
        },
      },
      '../services/auth': { describeApiError: (_e, f) => f },
    },
  });

  await harness.mount();
  assert.ok(harness.byLabel('Contoh input makan 25rb'));
  await harness.press('Contoh input makan 25rb');

  assert.deepEqual(previewed, ['makan 25rb']);
  assert.ok(harness.texts().includes('Makan & Minum'));
  assert.equal(harness.byLabel('Contoh input makan 25rb'), undefined);
});

test('DashboardScreen supports privacy eye mask, shortcuts, budget card, and avatar link', async () => {
  const pushes = [];
  const dimensions = { width: 390, height: 844, scale: 1, fontScale: 1 };

  const harness = createHarness({
    componentPath: 'app/(tabs)/index.tsx',
    modules: {
      'expo-router': {
        router: { push: (route) => pushes.push(route), replace: () => {}, back: () => {} },
        useFocusEffect: (cb) => harness.React.useEffect(() => cb(), [cb]),
      },
      'react-native': {
        useWindowDimensions: () => dimensions,
      },
    },
    moduleFallback: [
      [/components\/ui\/Screen$/, { Screen: stub('Screen') }],
      [/components\/ui\/FadeIn$/, { FadeIn: stub('View') }],
      [/components\/ui\/SectionHeader$/, { SectionHeader: stub('SectionHeader') }],
      [/components\/ui\/Card$/, { Card: stub('Card') }],
      [/components\/ui\/Progress$/, { Progress: stub('Progress') }],
      [/components\/ui\/EmptyState$/, { EmptyState: stub('View') }],
      [/components\/ui\/ErrorState$/, { ErrorState: stub('ErrorState') }],
      [/components\/ReportSummaryCard$/, { ReportSummaryCard: (props) => node('ReportSummaryCard', props) }],
      [/components\/QuickInputBar$/, { QuickInputBar: (props) => node('QuickInputBar', props) }],
      [/components\/DebtSummaryCard$/, { DebtSummaryCard: (props) => node('DebtSummaryCard', props) }],
      [/components\/TransactionCard$/, { TransactionCard: (props) => node('TransactionCard', props) }],
      [/services\/reports$/, {
        reportApi: {
          getDailyReport: async () => ({
            title: 'Laporan Harian',
            start_date: '2026-11-23',
            end_date: '2026-11-23',
            total_income: 100_000,
            total_expense: 50_000,
            total_investment: 0,
            net: 50_000,
            average_expense: 50_000,
            investment_percentage: 0,
            top_expense_categories: [],
          }),
          getWeeklyReport: async () => ({}),
          getMonthlyReport: async () => ({}),
        },
      }],
      [/services\/budgets$/, {
        budgetApi: {
          getOverview: async () => ({
            year: 2026,
            month: 11,
            start_date: '2026-11-01',
            end_date: '2026-11-30',
            total_expense: 1_200_000,
            overall_budget: {
              id: 1,
              user_id: 1,
              category_id: null,
              category_name: null,
              amount: 2_000_000,
              spent: 1_200_000,
              remaining: 800_000,
              percentage: 60,
              alert_threshold: 80,
              status: 'safe',
            },
            category_budgets: [],
            allocated_category_total: 0,
            warning_count: 0,
            exceeded_count: 0,
          }),
        },
      }],
      [/services\/transactions$/, {
        transactionApi: {
          getTransactions: async () => [
            {
              id: 1,
              user_id: 1,
              type: 'expense',
              category_id: 2,
              category_name: 'Makan & Minum',
              amount: 25_000,
              note: 'Nasi goreng',
              transaction_date: '2026-11-23',
            },
          ],
        },
      }],
      [/services\/auth$/, {
        authApi: { getProfile: async () => ({ id: 1, first_name: 'Ayu', currency: 'IDR', timezone: 'Asia/Jakarta' }) },
        describeApiError: (_e, f) => f,
      }],
      [/services\/debts$/, {
        debtApi: {
          getSummary: async () => ({
            total_debt_remaining: 300_000,
            total_receivable_remaining: 0,
            active_debt_count: 1,
            active_receivable_count: 0,
            due_soon_count: 1,
          }),
          getDebts: async () => [],
        },
      }],
    ],
  });

  await harness.mount();

  // Header & privacy toggle
  assert.ok(harness.texts().includes('Halo, Ayu'));
  assert.equal(harness.byType('ReportSummaryCard').props.masked, false);
  await harness.press('Sembunyikan nominal');
  assert.equal(harness.byType('ReportSummaryCard').props.masked, true);
  assert.equal(harness.byType('DebtSummaryCard').props.masked, true);
  assert.equal(harness.byType('TransactionCard').props.masked, true);
  await harness.press('Tampilkan nominal');
  assert.equal(harness.byType('ReportSummaryCard').props.masked, false);

  // Shortcuts & budget card
  await harness.press('Buka Anggaran');
  await harness.press('Buka Belanja');
  await harness.press('Buka Hutang');
  await harness.press('Buka Berulang');
  await harness.press('Buka profil saya');
  assert.deepEqual(pushes, ['/budgets', '/shopping-lists', '/debts', '/recurring', '/(tabs)/me']);
});
