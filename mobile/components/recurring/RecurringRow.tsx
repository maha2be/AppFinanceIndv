import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { RecurringTransaction, TransactionType } from '../../types';
import { createThemedStyles, useTheme } from '../../services/theme';
import { Fonts, Space } from '../../utils/theme';
import { formatDateIndo } from '../../utils/formatRupiah';
import { describeFrequency, recurringTitle, typeLabel } from '../../utils/recurring';
import { Amount } from '../ui/Amount';

const TYPE_TONE: Record<TransactionType, 'income' | 'expense' | 'investment'> = {
  income: 'income',
  expense: 'expense',
  investment: 'investment',
};

export function RecurringRow({
  item,
  busy,
  onPress,
  onToggle,
}: {
  item: RecurringTransaction;
  busy: boolean;
  onPress: () => void;
  onToggle: () => void;
}) {
  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles(theme);
  const typeAccent: Record<TransactionType, string> = {
    income: colors.income,
    expense: colors.expense,
    investment: colors.investment,
  };
  const accent = typeAccent[item.type];
  const active = item.is_active;

  return (
    <View style={styles.row}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${recurringTitle(item.type, item.category_name, item.note)}, ${describeFrequency(item.frequency, item.day_of_week, item.day_of_month)}`}
        style={({ pressed }) => [styles.mainPress, pressed ? styles.pressed : null]}
      >
        <View style={styles.rowMain}>
          <View style={[styles.dot, { backgroundColor: active ? accent : colors.lineStrong }]} />
          <View style={styles.rowBody}>
            <Text style={[styles.rowTitle, !active && styles.inactiveText]} numberOfLines={1}>
              {recurringTitle(item.type, item.category_name, item.note)}
            </Text>
            <Text style={styles.rowMeta} numberOfLines={1}>
              {typeLabel(item.type)} ·{' '}
              {describeFrequency(item.frequency, item.day_of_week, item.day_of_month)}
            </Text>
            <Text style={styles.rowNext}>
              {active
                ? `Berikutnya ${formatDateIndo(item.next_run_date)}`
                : 'Dijeda, tidak membuat transaksi baru'}
            </Text>
          </View>
          <View style={styles.rowAmount}>
            <Amount value={item.amount} tone={TYPE_TONE[item.type]} />
            <Text style={[styles.status, { color: active ? accent : colors.inkMuted }]}>
              {active ? 'Aktif' : 'Nonaktif'}
            </Text>
          </View>
        </View>
      </Pressable>

      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>{active ? 'Jalankan otomatis' : 'Mulai lagi'}</Text>
        <Switch
          value={active}
          onValueChange={onToggle}
          disabled={busy}
          trackColor={{ false: colors.lineStrong, true: colors.inkSoft }}
          thumbColor={colors.surface}
          ios_backgroundColor={colors.lineStrong}
          accessibilityLabel={active ? 'Nonaktifkan jadwal' : 'Aktifkan jadwal'}
        />
      </View>
    </View>
  );
}

const useStyles = createThemedStyles(({ colors }) =>
  StyleSheet.create({
    row: {
      paddingVertical: Space.md,
      gap: Space.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    pressed: {
      opacity: 0.7,
    },
    mainPress: {
      minHeight: 44,
    },
    rowMain: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: Space.sm,
    },
    dot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      marginTop: 7,
    },
    rowBody: {
      flex: 1,
      minWidth: 0,
    },
    rowTitle: {
      fontFamily: Fonts.medium,
      fontSize: 15,
      lineHeight: 20,
      color: colors.ink,
    },
    inactiveText: {
      color: colors.inkSoft,
    },
    rowMeta: {
      fontFamily: Fonts.regular,
      fontSize: 12,
      lineHeight: 16,
      color: colors.inkMuted,
      marginTop: 2,
    },
    rowNext: {
      fontFamily: Fonts.regular,
      fontSize: 11,
      lineHeight: 15,
      color: colors.inkMuted,
      marginTop: 2,
    },
    rowAmount: {
      alignItems: 'flex-end',
    },
    status: {
      fontFamily: Fonts.medium,
      fontSize: 10,
      lineHeight: 14,
      letterSpacing: 0.04,
      marginTop: 2,
    },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingLeft: 14,
      minHeight: 32,
    },
    switchLabel: {
      fontFamily: Fonts.regular,
      fontSize: 11,
      lineHeight: 15,
      color: colors.inkMuted,
    },
  })
);
