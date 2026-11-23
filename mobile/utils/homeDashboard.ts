/** Pure presentation helpers for the Beranda (Home) dashboard. */

export const MASKED_AMOUNT = 'Rp ••••••';

export const QUICK_INPUT_SUGGESTIONS = [
  'makan 25rb',
  'kopi 18rb',
  'gaji 5jt',
  'crypto xrp 150rb',
] as const;

export function getTimeGreeting(hour = new Date().getHours()): string {
  if (hour >= 4 && hour < 11) return 'Selamat pagi';
  if (hour >= 11 && hour < 15) return 'Selamat siang';
  if (hour >= 15 && hour < 19) return 'Selamat sore';
  return 'Selamat malam';
}

export interface CashflowMeter {
  hasFlow: boolean;
  incomePct: number;
  expensePct: number;
  investmentPct: number;
  summaryText: string;
}

export function computeCashflowMeter(
  income: number,
  expense: number,
  investment: number
): CashflowMeter {
  const safeIncome = Math.max(0, income || 0);
  const safeExpense = Math.max(0, expense || 0);
  const safeInvestment = Math.max(0, investment || 0);
  const total = safeIncome + safeExpense + safeInvestment;

  if (total <= 0) {
    return {
      hasFlow: false,
      incomePct: 0,
      expensePct: 0,
      investmentPct: 0,
      summaryText: 'Belum ada aktivitas kas di periode ini',
    };
  }

  const incomePct = Math.round((safeIncome / total) * 100);
  const expensePct = Math.round((safeExpense / total) * 100);
  const investmentPct = Math.max(0, 100 - incomePct - expensePct);

  let summaryText = 'Pemasukan belum tercatat di periode ini';
  if (safeIncome > 0) {
    const spentPct = Math.round((safeExpense / safeIncome) * 100);
    const invPct = Math.round((safeInvestment / safeIncome) * 100);
    summaryText =
      safeInvestment > 0
        ? `${spentPct}% terpakai · ${invPct}% investasi`
        : `${spentPct}% dari pemasukan terpakai`;
  }

  return {
    hasFlow: true,
    incomePct,
    expensePct,
    investmentPct,
    summaryText,
  };
}
