import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PeriodReport } from '../types';
import { Fonts, Radius, Space } from '../utils/theme';
import { createThemedStyles, useTheme } from '../services/theme';
import { amountFontSize, formatRupiah } from '../utils/formatRupiah';
import { computeCashflowMeter, MASKED_AMOUNT } from '../utils/homeDashboard';
import { Card } from './ui/Card';
import { Amount } from './ui/Amount';
import { Skeleton } from './ui/Skeleton';

interface ReportSummaryCardProps {
  report: PeriodReport | null;
  periodLabel?: string;
  onTogglePeriod?: () => void;
  periodLoading?: boolean;
  masked?: boolean;
  onPressDetails?: () => void;
}

/** Hero balance block: serif net figure, allocation meter, and three semantic columns. */
export function ReportSummaryCard({
  report,
  periodLabel,
  onTogglePeriod,
  periodLoading = false,
  masked = false,
  onPressDetails,
}: ReportSummaryCardProps) {
  const theme = useTheme();
  const { colors, type } = theme;
  const styles = useStyles(theme);

  const periodToggle =
    periodLabel && onTogglePeriod ? (
      <Pressable
        onPress={onTogglePeriod}
        disabled={false}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`Periode laporan ${periodLabel}`}
        accessibilityHint="Ketuk untuk mengubah periode laporan antara Hari, Minggu, dan Bulan"
        accessibilityState={{ busy: periodLoading }}
        style={({ pressed }) => [
          styles.periodButton,
          pressed && styles.periodButtonPressed,
        ]}
      >
        {periodLoading ? (
          <ActivityIndicator size="small" color={colors.inkSoft} />
        ) : (
          <Ionicons name="calendar-outline" size={13} color={colors.inkSoft} />
        )}
        <Text style={styles.periodButtonText}>{periodLabel}</Text>
        <Ionicons name="swap-horizontal" size={12} color={colors.inkMuted} />
      </Pressable>
    ) : null;

  if (!report) {
    return (
      <Card style={styles.card}>
        <View style={styles.headerRow}>
          <Skeleton width="38%" height={11} />
          {periodToggle}
        </View>
        <Skeleton width="62%" height={40} style={styles.skeletonAmount} />
        <Skeleton width="100%" height={6} radius={3} style={styles.skeletonMeter} />
        <View style={styles.statsRow}>
          {[0, 1, 2].map((index) => (
            <View key={index} style={styles.stat}>
              <Skeleton width="70%" height={10} />
              <Skeleton width="88%" height={14} style={styles.skeletonStat} />
            </View>
          ))}
        </View>
      </Card>
    );
  }

  const net = report.net ?? 0;
  const positive = net >= 0;
  const sign = net > 0 ? '+' : net < 0 ? '−' : '';
  const figure = masked ? MASKED_AMOUNT : `${sign}${formatRupiah(Math.abs(net))}`;
  const meter = computeCashflowMeter(
    report.total_income,
    report.total_expense,
    report.total_investment
  );

  return (
    <Card style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.eyebrow} numberOfLines={1}>
          {report.title}
        </Text>
        {periodToggle}
      </View>

      <Text style={styles.netCaption}>Sisa arus kas bersih</Text>
      <Text
        style={[
          type.hero,
          {
            fontSize: masked ? 34 : amountFontSize(figure),
            lineHeight: (masked ? 34 : amountFontSize(figure)) + 4,
          },
          { color: masked ? colors.ink : positive ? colors.income : colors.expense },
        ]}
        numberOfLines={1}
        accessibilityLabel={masked ? 'Sisa bersih disembunyikan' : `Sisa bersih ${figure}`}
      >
        {figure}
      </Text>

      <View style={styles.meterWrap}>
        <View style={styles.meterTrack}>
          {meter.hasFlow && meter.incomePct > 0 ? (
            <View
              style={[
                styles.meterSeg,
                { flex: meter.incomePct, backgroundColor: colors.income },
              ]}
            />
          ) : null}
          {meter.hasFlow && meter.expensePct > 0 ? (
            <View
              style={[
                styles.meterSeg,
                { flex: meter.expensePct, backgroundColor: colors.expense },
              ]}
            />
          ) : null}
          {meter.hasFlow && meter.investmentPct > 0 ? (
            <View
              style={[
                styles.meterSeg,
                { flex: meter.investmentPct, backgroundColor: colors.investment },
              ]}
            />
          ) : null}
          {!meter.hasFlow ? (
            <View style={[styles.meterSeg, { flex: 1, backgroundColor: colors.line }]} />
          ) : null}
        </View>
        <Text style={styles.meterCaption} numberOfLines={1}>
          {masked ? 'Mode privasi aktif' : meter.summaryText}
        </Text>
      </View>

      <View style={styles.statsRow}>
        <Stat
          label="Pemasukan"
          value={report.total_income}
          tone="income"
          dotColor={colors.income}
          masked={masked}
          styles={styles}
        />
        <View style={styles.divider} />
        <Stat
          label="Pengeluaran"
          value={report.total_expense}
          tone="expense"
          dotColor={colors.expense}
          masked={masked}
          styles={styles}
        />
        <View style={styles.divider} />
        <Stat
          label="Investasi"
          value={report.total_investment}
          tone="investment"
          dotColor={colors.investment}
          masked={masked}
          styles={styles}
        />
      </View>

      {onPressDetails ? (
        <Pressable
          onPress={onPressDetails}
          disabled={false}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Buka analisis laporan lengkap"
          style={({ pressed }) => [styles.detailsRow, pressed && styles.detailsPressed]}
        >
          <Text style={styles.detailsText}>Lihat arus kas & grafik lengkap</Text>
          <Ionicons name="arrow-forward" size={14} color={colors.inkSoft} />
        </Pressable>
      ) : null}
    </Card>
  );
}

function Stat({
  label,
  value,
  tone,
  dotColor,
  masked,
  styles,
}: {
  label: string;
  value: number;
  tone: 'income' | 'expense' | 'investment';
  dotColor: string;
  masked: boolean;
  styles: ReturnType<typeof useStyles>;
}) {
  return (
    <View style={styles.stat}>
      <View style={styles.statLabelRow}>
        <View style={[styles.statDot, { backgroundColor: dotColor }]} />
        <Text style={styles.statLabel} numberOfLines={1}>
          {label}
        </Text>
      </View>
      <Amount
        value={value}
        tone={tone}
        size="large"
        masked={masked}
        style={{ fontSize: masked ? 13 : amountFontSize(formatRupiah(value), 16, 10) }}
      />
    </View>
  );
}

const useStyles = createThemedStyles(({ colors, type }) => StyleSheet.create({
  card: {
    paddingVertical: Space.lg + 2,
    paddingHorizontal: Space.lg,
    marginBottom: Space.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
    marginBottom: Space.sm,
  },
  eyebrow: {
    ...type.micro,
    textTransform: 'uppercase',
    flex: 1,
    minWidth: 0,
  },
  periodButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: Space.sm + 4,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surfaceAlt,
    flexShrink: 0,
  },
  periodButtonPressed: {
    opacity: 0.75,
  },
  periodButtonText: {
    fontFamily: Fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.ink,
  },
  netCaption: {
    ...type.caption,
    color: colors.inkMuted,
    marginBottom: 2,
  },
  meterWrap: {
    marginTop: Space.md,
    gap: 6,
  },
  meterTrack: {
    flexDirection: 'row',
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    backgroundColor: colors.surfaceAlt,
    gap: 2,
  },
  meterSeg: {
    height: '100%',
    borderRadius: 3,
  },
  meterCaption: {
    ...type.micro,
    letterSpacing: 0,
    color: colors.inkSoft,
  },
  skeletonAmount: {
    marginBottom: Space.md,
  },
  skeletonMeter: {
    marginBottom: Space.sm,
  },
  skeletonStat: {
    marginTop: Space.sm,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: Space.md,
    marginTop: Space.md,
  },
  stat: {
    flex: 1,
    minWidth: 0,
  },
  statLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: Space.xs,
  },
  statDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    flexShrink: 0,
  },
  statLabel: {
    fontFamily: Fonts.regular,
    fontSize: 11,
    lineHeight: 15,
    color: colors.inkMuted,
    flexShrink: 1,
  },
  divider: {
    width: 1,
    backgroundColor: colors.line,
    marginHorizontal: Space.sm + 2,
  },
  detailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: colors.line,
    marginTop: Space.md,
    paddingTop: Space.sm + 2,
    minHeight: 32,
  },
  detailsPressed: {
    opacity: 0.7,
  },
  detailsText: {
    fontFamily: Fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.inkSoft,
  },
}));
