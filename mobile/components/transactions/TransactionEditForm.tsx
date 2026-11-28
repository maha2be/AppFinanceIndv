import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Category, Transaction } from '../../types';
import { createThemedStyles, useTheme } from '../../services/theme';
import { Fonts, Space } from '../../utils/theme';
import { MAX_ASSET_NAME_LENGTH, MAX_TRANSACTION_NOTE_LENGTH } from '../../utils/transactions';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { ErrorState } from '../ui/ErrorState';
import { FadeIn } from '../ui/FadeIn';
import { Input } from '../ui/Input';
import { Skeleton } from '../ui/Skeleton';

interface TransactionEditFormProps {
  transaction: Transaction;
  editable: boolean;
  deletable: boolean;
  busy: boolean;
  deleting: boolean;
  formError: string | null;
  amount: string;
  transactionDate: string;
  selectedCategoryId: number | null;
  note: string;
  assetName: string;
  categories: Category[];
  loadingCategories: boolean;
  categoryError: string | null;
  onChangeAmount: (value: string) => void;
  onChangeDate: (value: string) => void;
  onSelectCategory: (categoryId: number | null) => void;
  onChangeAssetName: (value: string) => void;
  onChangeNote: (value: string) => void;
  onRetryCategories: () => void;
  onConfirmDelete: () => void;
}

export function TransactionEditForm({
  transaction,
  editable,
  deletable,
  busy,
  deleting,
  formError,
  amount,
  transactionDate,
  selectedCategoryId,
  note,
  assetName,
  categories,
  loadingCategories,
  categoryError,
  onChangeAmount,
  onChangeDate,
  onSelectCategory,
  onChangeAssetName,
  onChangeNote,
  onRetryCategories,
  onConfirmDelete,
}: TransactionEditFormProps) {
  const theme = useTheme();
  const styles = useStyles(theme);

  return (
    <FadeIn delay={60}>
      {formError ? (
        <Text style={styles.formError} accessibilityLiveRegion="polite">
          {formError}
        </Text>
      ) : null}

      <Input
        label="Nominal"
        placeholder="0"
        value={amount}
        onChangeText={onChangeAmount}
        keyboardType="numeric"
        leading="Rp"
        editable={editable && !busy}
        fieldStyle={styles.amountField}
      />

      <Input
        label="Tanggal transaksi"
        placeholder="YYYY-MM-DD"
        value={transactionDate}
        onChangeText={onChangeDate}
        keyboardType="numbers-and-punctuation"
        autoCapitalize="none"
        editable={editable && !busy}
        hint="Format YYYY-MM-DD, misalnya 2026-11-09."
      />

      <View style={styles.categorySection}>
        <View style={styles.categoryHeader}>
          <Text style={styles.fieldLabel}>Kategori</Text>
          {selectedCategoryId !== null ? (
            <Pressable
              onPress={() => {
                if (!busy) onSelectCategory(null);
              }}
              disabled={busy}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Kosongkan kategori"
            >
              <Text style={styles.clearLink}>Tanpa kategori</Text>
            </Pressable>
          ) : null}
        </View>

        {categoryError ? (
          <ErrorState message={categoryError} onRetry={onRetryCategories} />
        ) : loadingCategories ? (
          <View style={styles.chips}>
            {[88, 108, 76].map((width) => (
              <Skeleton key={width} width={width} height={44} radius={999} />
            ))}
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
            keyboardShouldPersistTaps="handled"
          >
            <Chip
              label="Tanpa kategori"
              selected={selectedCategoryId === null}
              onPress={() => onSelectCategory(null)}
            />
            {categories.map((cat) => (
              <Chip
                key={cat.id}
                label={cat.name}
                selected={selectedCategoryId === cat.id}
                onPress={() => {
                  if (!busy) onSelectCategory(cat.id);
                }}
              />
            ))}
          </ScrollView>
        )}
      </View>

      {transaction.type === 'investment' ? (
        <View>
          <Input
            label="Nama aset (opsional)"
            placeholder="BTC, BBCA, Emas Antam"
            value={assetName}
            onChangeText={onChangeAssetName}
            maxLength={MAX_ASSET_NAME_LENGTH}
            editable={editable && !busy}
            hint="Kosongkan untuk menghapus nama aset."
          />
          {assetName.trim().length > 0 ? (
            <Pressable
              onPress={() => onChangeAssetName('')}
              disabled={busy}
              hitSlop={8}
              style={styles.inlineClear}
              accessibilityRole="button"
              accessibilityLabel="Hapus nama aset"
            >
              <Text style={styles.clearLink}>Kosongkan nama aset</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <View>
        <Input
          label="Catatan (opsional)"
          placeholder="Catatan tambahan"
          value={note}
          onChangeText={onChangeNote}
          maxLength={MAX_TRANSACTION_NOTE_LENGTH}
          editable={editable && !busy}
          returnKeyType="done"
          hint="Kosongkan untuk menghapus catatan."
        />
        {note.trim().length > 0 ? (
          <Pressable
            onPress={() => onChangeNote('')}
            disabled={busy}
            hitSlop={8}
            style={styles.inlineClear}
            accessibilityRole="button"
            accessibilityLabel="Hapus catatan"
          >
            <Text style={styles.clearLink}>Kosongkan catatan</Text>
          </Pressable>
        ) : null}
      </View>

      {deletable ? (
        <View style={styles.deleteSection}>
          <Button
            title="Hapus transaksi"
            variant="danger"
            icon="trash-outline"
            loading={deleting}
            disabled={busy}
            onPress={onConfirmDelete}
          />
        </View>
      ) : null}
    </FadeIn>
  );
}

const useStyles = createThemedStyles(({ colors }) =>
  StyleSheet.create({
    formError: {
      fontFamily: Fonts.regular,
      fontSize: 13,
      lineHeight: 18,
      color: colors.danger,
      marginBottom: Space.md,
    },
    amountField: {
      fontFamily: Fonts.serif,
      fontSize: 32,
      lineHeight: 38,
      letterSpacing: -0.4,
    },
    categorySection: {
      marginBottom: Space.lg,
    },
    categoryHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Space.xs,
    },
    fieldLabel: {
      fontFamily: Fonts.medium,
      fontSize: 12,
      lineHeight: 16,
      color: colors.inkSoft,
    },
    clearLink: {
      fontFamily: Fonts.medium,
      fontSize: 12,
      lineHeight: 16,
      color: colors.inkSoft,
      textDecorationLine: 'underline',
    },
    inlineClear: {
      alignSelf: 'flex-end',
      marginTop: -Space.sm,
      marginBottom: Space.md,
      minHeight: 32,
      justifyContent: 'center',
    },
    chips: {
      flexDirection: 'row',
      gap: Space.sm,
      paddingVertical: Space.xs,
    },
    deleteSection: {
      marginTop: Space.md,
      paddingTop: Space.lg,
      borderTopWidth: 1,
      borderTopColor: colors.line,
    },
  })
);
