import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Fonts, Radius, Space } from '../../utils/theme';
import { createThemedStyles, useTheme } from '../../services/theme';
import { useShoppingListDetail } from '../../hooks/useShoppingListDetail';
import { formatRupiah } from '../../utils/formatRupiah';
import {
  computeBudgetProgress,
  DEFAULT_SHOPPING_GROUPS,
  groupShoppingItems,
} from '../../utils/shoppingLists';
import { Screen } from '../../components/ui/Screen';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Progress } from '../../components/ui/Progress';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { FadeIn } from '../../components/ui/FadeIn';
import {
  ShoppingListItemSheet,
  ShoppingListMetaSheet,
} from '../../components/shopping/ShoppingListSheets';
import { ShoppingListGroupCard } from '../../components/shopping/ShoppingListGroupCard';

export default function ShoppingListDetailScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  const listId = Number.parseInt(String(rawId ?? ''), 10);
  const validId = Number.isSafeInteger(listId) && listId > 0;

  const {
    detail,
    refreshing,
    error,
    togglingId,
    recording,
    duplicating,
    itemSheetOpen,
    editingItem,
    itemGroup,
    itemName,
    itemPrice,
    itemError,
    itemSaving,
    metaSheetOpen,
    metaTitle,
    metaBudget,
    metaNotes,
    metaError,
    metaSaving,
    setItemGroup,
    setItemName,
    setItemPrice,
    setMetaTitle,
    setMetaBudget,
    setMetaNotes,
    loadDetail,
    onRefresh,
    handleToggleItem,
    openAddItem,
    openEditItem,
    closeItemSheet,
    handleSaveItem,
    handleDeleteItem,
    openMetaSheet,
    closeMetaSheet,
    handleSaveMeta,
    handleDuplicate,
    handleDeleteList,
    handleRecordExpense,
  } = useShoppingListDetail(listId, validId);

  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles(theme);

  const groups = detail ? groupShoppingItems(detail.items) : [];
  const budget = detail
    ? computeBudgetProgress(detail.planned_total, detail.budget_amount)
    : computeBudgetProgress(0, null);
  const groupSuggestions = Array.from(
    new Set([
      ...groups.map((g) => g.groupName),
      ...DEFAULT_SHOPPING_GROUPS,
    ])
  );

  return (
    <Screen
      bottomInset
      refreshing={refreshing}
      onRefresh={onRefresh}
      footer={
        detail ? (
          <View style={styles.footer}>
            {detail.unrecorded_checked_total > 0 ? (
              <Button
                title={`Catat ke pengeluaran (${formatRupiah(detail.unrecorded_checked_total)})`}
                icon="checkmark-done-outline"
                loading={recording}
                onPress={handleRecordExpense}
                size="lg"
              />
            ) : null}
            <Button
              title="Tambah item"
              variant={detail.unrecorded_checked_total > 0 ? 'secondary' : 'primary'}
              icon="add"
              onPress={() => openAddItem()}
              disabled={recording}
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
        <Text style={styles.title} numberOfLines={2}>
          {detail?.title || 'Daftar belanja'}
        </Text>
        {detail ? (
          <View style={styles.headerActions}>
            <Pressable
              onPress={openMetaSheet}
              hitSlop={8}
              style={styles.iconBtn}
              accessibilityRole="button"
              accessibilityLabel="Edit info daftar"
            >
              <Ionicons name="create-outline" size={19} color={colors.inkSoft} />
            </Pressable>
            <Pressable
              onPress={handleDuplicate}
              disabled={duplicating}
              hitSlop={8}
              style={styles.iconBtn}
              accessibilityRole="button"
              accessibilityLabel="Salin daftar"
              accessibilityState={{ busy: duplicating }}
            >
              {duplicating ? (
                <ActivityIndicator size="small" color={colors.inkSoft} />
              ) : (
                <Ionicons name="copy-outline" size={18} color={colors.inkSoft} />
              )}
            </Pressable>
            <Pressable
              onPress={handleDeleteList}
              hitSlop={8}
              style={styles.iconBtn}
              accessibilityRole="button"
              accessibilityLabel="Hapus daftar"
            >
              <Ionicons name="trash-outline" size={18} color={colors.danger} />
            </Pressable>
          </View>
        ) : null}
      </View>

      {error ? <ErrorState message={error} onRetry={loadDetail} /> : null}

      {detail === null && !error ? (
        <View style={styles.loadingBlock}>
          <SkeletonRows count={5} />
        </View>
      ) : detail ? (
        <>
          <FadeIn>
            <Card style={styles.summaryCard}>
              <View style={styles.summaryTop}>
                <View style={styles.summaryCol}>
                  <Text style={styles.summaryLabel}>Total rencana</Text>
                  <Text style={styles.summaryFigure}>{formatRupiah(detail.planned_total)}</Text>
                </View>
                <View style={styles.summaryColRight}>
                  <Text style={styles.summaryLabel}>Sudah dibeli</Text>
                  <Text style={styles.summaryChecked}>{formatRupiah(detail.checked_total)}</Text>
                </View>
              </View>

              {budget.hasBudget && detail.budget_amount ? (
                <View style={styles.budgetSection}>
                  <Progress
                    value={budget.percent}
                    color={budget.overBudget ? colors.expense : colors.income}
                  />
                  <View style={styles.budgetLabels}>
                    <Text style={styles.budgetCaption}>
                      Target budget {formatRupiah(detail.budget_amount)}
                    </Text>
                    <Text
                      style={[
                        styles.budgetStatus,
                        { color: budget.overBudget ? colors.expense : colors.income },
                      ]}
                    >
                      {budget.overBudget
                        ? `Lebih ${formatRupiah(budget.difference)}`
                        : `Sisa ${formatRupiah(budget.difference)}`}
                    </Text>
                  </View>
                </View>
              ) : null}

              {detail.recorded_total > 0 ? (
                <View style={styles.recordedBanner}>
                  <Ionicons name="checkmark-circle-outline" size={15} color={colors.income} />
                  <Text style={styles.recordedText}>
                    Sudah masuk transaksi Belanja: {formatRupiah(detail.recorded_total)}
                  </Text>
                </View>
              ) : null}
            </Card>
          </FadeIn>

          {groups.length === 0 ? (
            <EmptyState
              icon="list-outline"
              title="Belum ada item belanja"
              message="Tambahkan item seperti Beras 10 kg, Detergen, atau Sabun muka sesuai kategori kebutuhan."
              actionLabel="Tambah item pertama"
              onAction={() => openAddItem()}
            />
          ) : (
            groups.map((group) => (
              <ShoppingListGroupCard
                key={group.groupName}
                groupName={group.groupName}
                subtotal={group.subtotal}
                items={group.items}
                togglingId={togglingId}
                onToggleItem={handleToggleItem}
                onEditItem={openEditItem}
              />
            ))
          )}

          <Card variant="inset" style={styles.notesCard}>
            <View style={styles.notesHeader}>
              <Text style={styles.notesTitle}>Catatan</Text>
              <Pressable
                onPress={openMetaSheet}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Ubah catatan"
              >
                <Text style={styles.notesEdit}>Ubah</Text>
              </Pressable>
            </View>
            <Text style={styles.notesBody}>
              {detail.notes || 'Belum ada catatan stok atau budget.'}
            </Text>
          </Card>
        </>
      ) : null}

      <ShoppingListItemSheet
        visible={itemSheetOpen}
        isEditing={Boolean(editingItem)}
        itemGroup={itemGroup}
        itemName={itemName}
        itemPrice={itemPrice}
        itemError={itemError}
        saving={itemSaving}
        groupSuggestions={groupSuggestions}
        onChangeGroup={setItemGroup}
        onChangeName={setItemName}
        onChangePrice={setItemPrice}
        onSave={handleSaveItem}
        onDelete={handleDeleteItem}
        onClose={closeItemSheet}
      />

      <ShoppingListMetaSheet
        visible={metaSheetOpen}
        title={metaTitle}
        budget={metaBudget}
        notes={metaNotes}
        error={metaError}
        saving={metaSaving}
        onChangeTitle={setMetaTitle}
        onChangeBudget={setMetaBudget}
        onChangeNotes={setMetaNotes}
        onSave={handleSaveMeta}
        onClose={closeMetaSheet}
      />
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
    minWidth: 0,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconBtn: {
    width: 38,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingBlock: {
    paddingTop: Space.lg,
  },
  summaryCard: {
    marginBottom: Space.xl,
    gap: Space.md,
  },
  summaryTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Space.md,
  },
  summaryCol: {
    flex: 1,
    gap: 2,
  },
  summaryColRight: {
    flex: 1,
    alignItems: 'flex-end',
    gap: 2,
  },
  summaryLabel: {
    ...type.micro,
    textTransform: 'uppercase',
  },
  summaryFigure: {
    fontFamily: Fonts.serif,
    fontSize: 28,
    lineHeight: 32,
    color: colors.ink,
  },
  summaryChecked: {
    fontFamily: Fonts.semibold,
    fontSize: 18,
    lineHeight: 24,
    color: colors.income,
    fontVariant: ['tabular-nums'],
  },
  budgetSection: {
    gap: Space.xs,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: Space.sm,
  },
  budgetLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  budgetCaption: {
    ...type.caption,
  },
  budgetStatus: {
    fontFamily: Fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  recordedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.incomeTint,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radius.control,
  },
  recordedText: {
    fontFamily: Fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.income,
    flex: 1,
  },
  groupSection: {
    marginBottom: Space.lg,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Space.xs,
  },
  groupTitle: {
    ...type.caption,
    fontFamily: Fonts.semibold,
    color: colors.ink,
  },
  groupSubtotal: {
    fontFamily: Fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.inkSoft,
    fontVariant: ['tabular-nums'],
  },
  groupCard: {
    overflow: 'hidden',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  checkHit: {
    width: 48,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: Radius.control - 2,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBoxChecked: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  itemBody: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
    paddingRight: Space.md,
    paddingVertical: Space.sm,
  },
  itemNameCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  itemName: {
    ...type.body,
  },
  itemNameChecked: {
    color: colors.inkMuted,
    textDecorationLine: 'line-through',
  },
  itemBadge: {
    fontFamily: Fonts.medium,
    fontSize: 10,
    lineHeight: 14,
    color: colors.income,
  },
  itemPrice: {
    fontFamily: Fonts.semibold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.ink,
    fontVariant: ['tabular-nums'],
  },
  itemPriceMuted: {
    color: colors.inkMuted,
    fontFamily: Fonts.regular,
  },
  notesCard: {
    marginTop: Space.sm,
    marginBottom: Space.md,
    gap: Space.xs,
  },
  notesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  notesTitle: {
    ...type.caption,
    fontFamily: Fonts.semibold,
    color: colors.ink,
  },
  notesEdit: {
    fontFamily: Fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.inkSoft,
    textDecorationLine: 'underline',
  },
  notesBody: {
    ...type.body,
    color: colors.inkSoft,
  },
  footer: {
    paddingHorizontal: Space.gutter,
    paddingTop: Space.md,
    paddingBottom: Space.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.paper,
    gap: Space.sm,
  },
  sheetScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  formError: {
    ...type.caption,
    color: colors.danger,
    marginBottom: Space.md,
  },
  chipLabel: {
    fontFamily: Fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.inkSoft,
    marginBottom: Space.xs,
  },
  chips: {
    flexDirection: 'row',
    gap: Space.sm,
    paddingBottom: Space.md,
  },
}));
