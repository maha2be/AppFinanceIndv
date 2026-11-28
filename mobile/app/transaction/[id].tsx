import { AppAlert as Alert } from '../../services/appAlert';
import React, { useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Fonts, Radius, Space } from '../../utils/theme';
import { createThemedStyles, useTheme } from '../../services/theme';
import { TransactionType } from '../../types';
import { transactionApi } from '../../services/transactions';
import { describeApiError } from '../../services/auth';
import { useTransactionDetailData } from '../../hooks/useTransactionDetailData';
import { amountFontSize, formatDateIndo, formatRupiah } from '../../utils/formatRupiah';
import {
  buildTransactionUpdatePayload,
  canDeleteTransaction,
  canEditTransaction,
  hasTransactionChanges,
  transactionTypeLabel,
  validateTransactionDraft,
} from '../../utils/transactions';
import { Screen } from '../../components/ui/Screen';
import { Button } from '../../components/ui/Button';
import { Amount } from '../../components/ui/Amount';
import { ErrorState } from '../../components/ui/ErrorState';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { FadeIn } from '../../components/ui/FadeIn';
import { DerivedTransactionLockCard } from '../../components/transactions/TransactionDetailSections';
import { TransactionEditForm } from '../../components/transactions/TransactionEditForm';

export default function TransactionDetailScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  const transactionId = Number.parseInt(String(rawId ?? ''), 10);
  const validId = Number.isSafeInteger(transactionId) && transactionId > 0;

  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles(theme);
  const typeMeta: Record<
    TransactionType,
    {
      tone: 'income' | 'expense' | 'investment';
      color: string;
      tint: string;
      icon: keyof typeof Ionicons.glyphMap;
    }
  > = {
    income: {
      tone: 'income',
      color: colors.income,
      tint: colors.incomeTint,
      icon: 'arrow-down',
    },
    expense: {
      tone: 'expense',
      color: colors.expense,
      tint: colors.expenseTint,
      icon: 'arrow-up',
    },
    investment: {
      tone: 'investment',
      color: colors.investment,
      tint: colors.investmentTint,
      icon: 'trending-up',
    },
  };

  const {
    mountedRef,
    transaction,
    setTransaction,
    categories,
    loading,
    loadingCategories,
    loadError,
    categoryError,
    amount,
    transactionDate,
    selectedCategoryId,
    note,
    assetName,
    setAmount,
    setTransactionDate,
    setSelectedCategoryId,
    setNote,
    setAssetName,
    hydrateDraft,
    loadCategories,
    loadDetail,
  } = useTransactionDetailData(transactionId, validId);

  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const savingRef = useRef(false);
  const deletingRef = useRef(false);

  const editable = canEditTransaction(transaction);
  const deletable = canDeleteTransaction(transaction);
  const busy = saving || deleting;

  const handleOpenHistory = () => {
    if (!validId) return;
    router.push({
      pathname: '/transaction-history',
      params: { transaction_id: String(transactionId) },
    });
  };

  const handleSave = async () => {
    if (!transaction || loadError || loading || !editable || savingRef.current || deletingRef.current) {
      return;
    }

    const draft = {
      amount,
      transactionDate,
      categoryId: selectedCategoryId,
      note,
      assetName,
      type: transaction.type,
    };

    const validationError = validateTransactionDraft(draft);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    const payload = buildTransactionUpdatePayload(transaction, draft);
    if (!hasTransactionChanges(payload)) {
      setFormError('Belum ada perubahan untuk disimpan.');
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setFormError(null);

    try {
      const updated = await transactionApi.updateTransaction(transaction.id, payload);
      if (!mountedRef.current) return;
      setTransaction(updated);
      hydrateDraft(updated);
      Alert.alert('Tersimpan', 'Perubahan transaksi berhasil disimpan.', [
        {
          text: 'OK',
          onPress: () => {
            if (mountedRef.current) {
              router.back();
            }
          },
        },
      ]);
    } catch (err) {
      if (!mountedRef.current) return;
      setFormError(describeApiError(err, 'Gagal menyimpan perubahan transaksi.'));
    } finally {
      savingRef.current = false;
      if (mountedRef.current) {
        setSaving(false);
      }
    }
  };

  const performDelete = async () => {
    if (!transaction || loadError || loading || !deletable || savingRef.current || deletingRef.current) {
      return;
    }

    deletingRef.current = true;
    setDeleting(true);
    setFormError(null);

    try {
      await transactionApi.deleteTransaction(transaction.id);
      if (!mountedRef.current) return;
      router.back();
    } catch (err) {
      if (!mountedRef.current) return;
      setFormError(describeApiError(err, 'Gagal menghapus transaksi.'));
    } finally {
      deletingRef.current = false;
      if (mountedRef.current) {
        setDeleting(false);
      }
    }
  };

  const handleConfirmDelete = () => {
    if (!transaction || !deletable || savingRef.current || deletingRef.current) {
      return;
    }

    const label =
      transaction.category_name ||
      transaction.asset_name ||
      transactionTypeLabel(transaction.type);

    Alert.alert(
      'Hapus transaksi',
      `Hapus transaksi "${label}" sebesar ${formatRupiah(transaction.amount)}? Catatan dihapus dari laporan aktif tetapi tetap tercatat di riwayat perubahan.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: () => {
            void performDelete();
          },
        },
      ]
    );
  };

  const meta = transaction ? typeMeta[transaction.type] : typeMeta.expense;
  const heroText = transaction ? formatRupiah(transaction.amount) : 'Rp0';
  const heroSize = amountFontSize(heroText, 40, 24);

  return (
    <Screen
      bottomInset
      keyboardBehavior="padding"
      footer={
        transaction && editable && !loadError ? (
          <View style={styles.footer}>
            <Button
              title="Simpan perubahan"
              loading={saving}
              disabled={busy}
              onPress={handleSave}
              size="lg"
              icon="checkmark"
            />
          </View>
        ) : undefined
      }
    >
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={8}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel="Kembali"
        >
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>
          Detail transaksi
        </Text>
        {validId ? (
          <Pressable
            onPress={handleOpenHistory}
            hitSlop={8}
            style={({ pressed }) => [styles.historyAction, pressed ? styles.pressed : null]}
            accessibilityRole="button"
            accessibilityLabel="Lihat riwayat perubahan transaksi ini"
          >
            <Ionicons name="time-outline" size={16} color={colors.inkSoft} />
            <Text style={styles.historyActionText}>Riwayat</Text>
          </Pressable>
        ) : null}
      </View>

      {loadError ? (
        <View style={styles.errorWrap}>
          <ErrorState
            message={loadError}
            onRetry={() => loadDetail({ forceResetDraft: false })}
          />
          {validId ? (
            <Button
              title="Lihat riwayat transaksi ini"
              variant="secondary"
              icon="time-outline"
              onPress={handleOpenHistory}
            />
          ) : null}
        </View>
      ) : null}

      {loading && !transaction ? (
        <View style={styles.loadingBlock}>
          <SkeletonRows count={5} />
        </View>
      ) : null}

      {transaction ? (
        <>
          <FadeIn>
            <View style={styles.heroBlock}>
              <View style={styles.badgeRow}>
                <View style={[styles.typeBadge, { backgroundColor: meta.tint }]}>
                  <Ionicons name={meta.icon} size={14} color={meta.color} />
                  <Text style={[styles.typeBadgeText, { color: meta.color }]}>
                    {transactionTypeLabel(transaction.type).toUpperCase()}
                  </Text>
                </View>
                <Text style={styles.ImmutableHint}>Jenis tetap</Text>
              </View>

              <Amount
                value={transaction.amount}
                tone={meta.tone}
                style={[
                  styles.heroAmount,
                  { fontSize: heroSize, lineHeight: heroSize + 4 },
                ]}
              />

              <View style={styles.heroMetaRow}>
                <Text style={styles.heroMetaLabel}>
                  {transaction.category_name || 'Tanpa kategori'}
                </Text>
                <Text style={styles.heroMetaDate}>
                  {formatDateIndo(transaction.transaction_date)}
                </Text>
              </View>
            </View>
          </FadeIn>

          {!editable && !deletable ? (
            <DerivedTransactionLockCard
              transaction={transaction}
              onOpenDebts={() => router.push('/debts')}
            />
          ) : (
            <TransactionEditForm
              transaction={transaction}
              editable={editable}
              deletable={deletable}
              busy={busy}
              deleting={deleting}
              formError={formError}
              amount={amount}
              transactionDate={transactionDate}
              selectedCategoryId={selectedCategoryId}
              note={note}
              assetName={assetName}
              categories={categories}
              loadingCategories={loadingCategories}
              categoryError={categoryError}
              onChangeAmount={setAmount}
              onChangeDate={setTransactionDate}
              onSelectCategory={setSelectedCategoryId}
              onChangeAssetName={setAssetName}
              onChangeNote={setNote}
              onRetryCategories={() => loadCategories(transaction.type)}
              onConfirmDelete={handleConfirmDelete}
            />
          )}
        </>
      ) : null}
    </Screen>
  );
}

const useStyles = createThemedStyles(({ colors, type }) => StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    marginBottom: Space.md,
  },
  back: {
    width: 44,
    height: 44,
    alignItems: 'flex-start',
    justifyContent: 'center',
    marginLeft: -Space.sm,
  },
  title: {
    ...type.h2,
    flex: 1,
  },
  historyAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    minHeight: 44,
    paddingHorizontal: Space.sm,
  },
  historyActionText: {
    fontFamily: Fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkSoft,
  },
  pressed: {
    opacity: 0.75,
  },
  errorWrap: {
    gap: Space.sm,
    marginBottom: Space.lg,
  },
  loadingBlock: {
    paddingTop: Space.lg,
  },
  heroBlock: {
    paddingBottom: Space.lg,
    marginBottom: Space.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Space.sm,
  },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.sm,
    paddingVertical: 4,
    borderRadius: Radius.control,
  },
  typeBadgeText: {
    fontFamily: Fonts.semibold,
    fontSize: 11,
    lineHeight: 15,
    letterSpacing: 0.06,
  },
  ImmutableHint: {
    ...type.micro,
  },
  heroAmount: {
    fontFamily: Fonts.serif,
    letterSpacing: -0.5,
  },
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.md,
    marginTop: Space.sm,
  },
  heroMetaLabel: {
    ...type.bodyStrong,
    color: colors.inkSoft,
    flex: 1,
  },
  heroMetaDate: {
    ...type.caption,
  },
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
  footer: {
    paddingHorizontal: Space.gutter,
    paddingTop: Space.md,
    paddingBottom: Space.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.paper,
  },
}));
