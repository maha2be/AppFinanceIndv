import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Transaction } from '../../types';
import { formatDateIndo } from '../../utils/formatRupiah';
import { createThemedStyles, useTheme } from '../../services/theme';
import { Radius, Space } from '../../utils/theme';
import { Button } from '../ui/Button';
import { FadeIn } from '../ui/FadeIn';

export function ReadOnlyRow({
  label,
  value,
  last = false,
}: {
  label: string;
  value: string;
  last?: boolean;
}) {
  const theme = useTheme();
  const styles = useStyles(theme);
  return (
    <View style={[styles.readOnlyRow, last && styles.readOnlyRowLast]}>
      <Text style={styles.readOnlyLabel}>{label}</Text>
      <Text style={styles.readOnlyValue}>{value}</Text>
    </View>
  );
}

export function DerivedTransactionLockCard({
  transaction,
  onOpenDebts,
}: {
  transaction: Transaction;
  onOpenDebts: () => void;
}) {
  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles(theme);

  return (
    <FadeIn delay={60}>
      <View style={styles.lockedBlock}>
        <View style={styles.lockedHeader}>
          <Ionicons name="swap-horizontal-outline" size={18} color={colors.debt} />
          <Text style={styles.lockedTitle}>Terkait Hutang & Piutang</Text>
        </View>
        <Text style={styles.lockedBody}>
          Transaksi kas ini dibuat otomatis dari pencatatan atau pembayaran hutang/piutang.
          Untuk mengubah nominal atau menghapus catatan, kelola langsung melalui menu Hutang & Piutang.
        </Text>

        <View style={styles.readOnlyList}>
          <ReadOnlyRow label="Kategori" value={transaction.category_name || 'Tanpa kategori'} />
          <ReadOnlyRow label="Tanggal" value={formatDateIndo(transaction.transaction_date)} />
          {transaction.asset_name ? (
            <ReadOnlyRow label="Nama aset" value={transaction.asset_name} />
          ) : null}
          <ReadOnlyRow label="Catatan" value={transaction.note || 'Tidak ada catatan'} last />
        </View>

        <Button
          title="Buka Hutang & Piutang"
          variant="secondary"
          icon="open-outline"
          onPress={onOpenDebts}
        />
      </View>
    </FadeIn>
  );
}

const useStyles = createThemedStyles(({ colors, type }) => StyleSheet.create({
  lockedBlock: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: Radius.block,
    padding: Space.lg,
    gap: Space.md,
  },
  lockedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
  },
  lockedTitle: {
    ...type.title,
  },
  lockedBody: {
    ...type.body,
    color: colors.inkSoft,
  },
  readOnlyList: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    marginTop: Space.xs,
  },
  readOnlyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.md,
    paddingVertical: Space.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  readOnlyRowLast: {
    borderBottomWidth: 0,
  },
  readOnlyLabel: {
    ...type.caption,
    color: colors.inkSoft,
  },
  readOnlyValue: {
    ...type.bodyStrong,
    flexShrink: 1,
    textAlign: 'right',
  },
}));
