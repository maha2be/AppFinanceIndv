import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { TransactionHistoryEntry, TransactionType } from '../../types';
import { createThemedStyles, useTheme } from '../../services/theme';
import { Fonts, Radius, Space } from '../../utils/theme';
import { formatDateIndo } from '../../utils/formatRupiah';
import {
  describeHistoryChanges,
  formatAuditTimestamp,
  historyActionLabel,
  historyReasonLabel,
  historySourceLabel,
  snapshotPrimaryTitle,
  transactionTypeLabel,
} from '../../utils/transactions';
import { Amount } from '../ui/Amount';

const TYPE_TONE: Record<TransactionType, 'income' | 'expense' | 'investment'> = {
  income: 'income',
  expense: 'expense',
  investment: 'investment',
};

function SnapshotDetailLine({
  label,
  value,
  styles,
}: {
  label: string;
  value: string;
  styles: ReturnType<typeof useStyles>;
}) {
  return (
    <View style={styles.snapshotLine}>
      <Text style={styles.snapshotLabel}>{label}</Text>
      <Text style={styles.snapshotValue}>{value}</Text>
    </View>
  );
}

export function TransactionHistoryRow({
  entry,
  userTimezone,
  onOpenTransaction,
}: {
  entry: TransactionHistoryEntry;
  userTimezone: string | null;
  onOpenTransaction?: () => void;
}) {
  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles(theme);
  const snapshot = entry.after ?? entry.before;
  const isDelete = entry.action === 'delete';
  const changes = describeHistoryChanges(entry);
  const title = snapshotPrimaryTitle(snapshot);
  const tone = TYPE_TONE[snapshot.type] ?? 'expense';
  const sign = snapshot.type === 'income' ? 1 : snapshot.type === 'expense' ? -1 : 1;

  return (
    <View style={styles.row}>
      <View style={styles.rowTop}>
        <View style={styles.badgeGroup}>
          <View
            style={[
              styles.actionBadge,
              { backgroundColor: isDelete ? colors.dangerTint : colors.inkTint },
            ]}
          >
            <Text
              style={[
                styles.actionBadgeText,
                { color: isDelete ? colors.danger : colors.ink },
              ]}
            >
              {historyActionLabel(entry.action).toUpperCase()}
            </Text>
          </View>
          <Text style={styles.sourceMeta}>
            {historySourceLabel(entry.source)} · {historyReasonLabel(entry.reason)}
          </Text>
        </View>
        <Text style={styles.timestamp}>
          {formatAuditTimestamp(entry.created_at, userTimezone)}
        </Text>
      </View>

      <View style={styles.summaryRow}>
        <View style={styles.summaryMain}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.rowSub}>
            {[
              transactionTypeLabel(snapshot.type),
              snapshot.asset_name,
              formatDateIndo(snapshot.transaction_date),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
        <Amount value={sign * snapshot.amount} tone={tone} signed />
      </View>

      {isDelete ? (
        <View style={styles.snapshotBox}>
          <Text style={styles.snapshotHeading}>Data terakhir sebelum dihapus</Text>
          <SnapshotDetailLine
            label="Kategori"
            value={entry.before.category_name?.trim() || 'Tanpa kategori'}
            styles={styles}
          />
          <SnapshotDetailLine
            label="Tanggal"
            value={formatDateIndo(entry.before.transaction_date)}
            styles={styles}
          />
          {entry.before.asset_name ? (
            <SnapshotDetailLine label="Aset" value={entry.before.asset_name} styles={styles} />
          ) : null}
          {entry.before.note ? (
            <SnapshotDetailLine label="Catatan" value={entry.before.note} styles={styles} />
          ) : null}
        </View>
      ) : changes.length > 0 ? (
        <View style={styles.diffBox}>
          {changes.map((change) => (
            <View key={change.field} style={styles.diffLine}>
              <Text style={styles.diffLabel}>{change.label}</Text>
              <Text style={styles.diffValues}>
                <Text style={styles.diffBefore}>{change.before}</Text>
                <Text style={styles.diffArrow}> ke </Text>
                <Text style={styles.diffAfter}>{change.after}</Text>
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {onOpenTransaction ? (
        <Pressable
          onPress={onOpenTransaction}
          hitSlop={6}
          style={({ pressed }) => [styles.openLink, pressed ? styles.pressed : null]}
          accessibilityRole="button"
          accessibilityLabel={`Buka detail transaksi ${title}`}
        >
          <Text style={styles.openLinkText}>Buka transaksi</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.inkSoft} />
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles(({ colors, type }) =>
  StyleSheet.create({
    row: {
      paddingVertical: Space.lg,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
      gap: Space.sm,
    },
    rowTop: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: Space.sm,
      flexWrap: 'wrap',
    },
    badgeGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space.sm,
      flexShrink: 1,
      flexWrap: 'wrap',
    },
    actionBadge: {
      paddingHorizontal: Space.sm,
      paddingVertical: 2,
      borderRadius: Radius.control,
    },
    actionBadgeText: {
      fontFamily: Fonts.semibold,
      fontSize: 10,
      lineHeight: 14,
      letterSpacing: 0.06,
    },
    sourceMeta: {
      ...type.caption,
      color: colors.inkSoft,
    },
    timestamp: {
      ...type.micro,
      letterSpacing: 0,
    },
    summaryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Space.md,
    },
    summaryMain: {
      flex: 1,
      minWidth: 0,
    },
    rowTitle: {
      ...type.bodyStrong,
    },
    rowSub: {
      ...type.caption,
      marginTop: 2,
    },
    diffBox: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: Radius.control,
      paddingHorizontal: Space.md,
      paddingVertical: Space.sm,
      gap: Space.xs,
    },
    diffLine: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: Space.md,
    },
    diffLabel: {
      ...type.caption,
      color: colors.inkSoft,
      minWidth: 68,
    },
    diffValues: {
      ...type.caption,
      color: colors.ink,
      flex: 1,
      textAlign: 'right',
    },
    diffBefore: {
      color: colors.inkMuted,
    },
    diffArrow: {
      color: colors.inkMuted,
    },
    diffAfter: {
      fontFamily: Fonts.medium,
      color: colors.ink,
    },
    snapshotBox: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: Radius.control,
      paddingHorizontal: Space.md,
      paddingVertical: Space.sm,
      gap: Space.xs,
    },
    snapshotHeading: {
      ...type.micro,
      letterSpacing: 0.04,
      marginBottom: 2,
    },
    snapshotLine: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: Space.md,
    },
    snapshotLabel: {
      ...type.caption,
      color: colors.inkSoft,
    },
    snapshotValue: {
      ...type.caption,
      color: colors.ink,
      flex: 1,
      textAlign: 'right',
    },
    openLink: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 4,
      minHeight: 36,
      paddingVertical: Space.xs,
    },
    openLinkText: {
      fontFamily: Fonts.medium,
      fontSize: 12,
      lineHeight: 16,
      color: colors.inkSoft,
    },
    pressed: {
      opacity: 0.7,
    },
  })
);
