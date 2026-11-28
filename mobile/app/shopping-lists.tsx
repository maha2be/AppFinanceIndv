import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Fonts, Radius, Space } from '../utils/theme';
import { createThemedStyles, useTheme } from '../services/theme';
import { useShoppingLists } from '../hooks/useShoppingLists';
import { formatRupiah } from '../utils/formatRupiah';
import { computeBudgetProgress } from '../utils/shoppingLists';
import { Screen } from '../components/ui/Screen';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Progress } from '../components/ui/Progress';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { SkeletonRows } from '../components/ui/Skeleton';
import { FadeIn } from '../components/ui/FadeIn';
import { CreateShoppingListSheet } from '../components/shopping/CreateShoppingListSheet';

export default function ShoppingListsScreen() {
  const {
    lists,
    refreshing,
    error,
    createOpen,
    title,
    budgetInput,
    notesInput,
    formError,
    saving,
    duplicatingId,
    setTitle,
    setBudgetInput,
    setNotesInput,
    loadData,
    onRefresh,
    openCreateSheet,
    closeCreateSheet,
    handleCreate,
    handleDuplicate,
  } = useShoppingLists();

  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles(theme);

  return (
    <Screen
      bottomInset
      refreshing={refreshing}
      onRefresh={onRefresh}
      footer={
        <View style={styles.footer}>
          <Button
            title="Buat daftar belanja"
            icon="add"
            size="lg"
            onPress={openCreateSheet}
          />
        </View>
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
        <Text style={styles.title}>Daftar belanja</Text>
      </View>

      <FadeIn>
        <Text style={styles.intro}>
          Rencanakan belanja bulanan berdasarkan kategori kebutuhan, ceklis saat belanja, dan
          catat langsung ke pengeluaran tanpa mengetik ulang.
        </Text>
      </FadeIn>

      {error ? <ErrorState message={error} onRetry={loadData} /> : null}

      {lists === null ? (
        <View style={styles.loadingBlock}>
          <SkeletonRows count={4} />
        </View>
      ) : lists.length === 0 ? (
        <EmptyState
          icon="cart-outline"
          title="Belum ada daftar belanja"
          message="Buat daftar belanja bulanan pertama lengkap dengan target budget dan catatan stok."
          actionLabel="Buat daftar belanja"
          onAction={openCreateSheet}
        />
      ) : (
        <View style={styles.listStack}>
          {lists.map((item) => {
            const budget = computeBudgetProgress(item.planned_total, item.budget_amount);
            const isDuplicating = duplicatingId === item.id;
            return (
              <Card key={item.id} style={styles.card}>
                <Pressable
                  onPress={() => router.push(`/shopping-list/${item.id}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`Buka ${item.title}`}
                  style={({ pressed }) => [styles.cardPress, pressed && styles.pressed]}
                >
                  <View style={styles.cardTop}>
                    <View style={styles.cardMain}>
                      <Text style={styles.cardTitle} numberOfLines={2}>
                        {item.title}
                      </Text>
                      <Text style={styles.cardMeta}>
                        {`${item.checked_count}/${item.item_count} item dibeli`}
                        {item.recorded_total > 0
                          ? ` · Tercatat ${formatRupiah(item.recorded_total)}`
                          : ''}
                      </Text>
                    </View>
                    <Text style={styles.cardTotal}>{formatRupiah(item.planned_total)}</Text>
                  </View>

                  {budget.hasBudget && item.budget_amount ? (
                    <View style={styles.budgetBox}>
                      <Progress
                        value={budget.percent}
                        color={budget.overBudget ? colors.expense : colors.income}
                      />
                      <View style={styles.budgetLabels}>
                        <Text style={styles.budgetCaption}>
                          Budget {formatRupiah(item.budget_amount)}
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

                  {item.notes ? (
                    <Text style={styles.cardNotes} numberOfLines={2}>
                      {item.notes}
                    </Text>
                  ) : null}
                </Pressable>

                <View style={styles.cardActions}>
                  <Pressable
                    onPress={() => void handleDuplicate(item)}
                    disabled={duplicatingId !== null}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={`Salin ${item.title}`}
                    accessibilityState={{ disabled: duplicatingId !== null, busy: isDuplicating }}
                    style={({ pressed }) => [styles.copyAction, pressed && styles.pressed]}
                  >
                    {isDuplicating ? (
                      <ActivityIndicator size="small" color={colors.inkSoft} />
                    ) : (
                      <Ionicons name="copy-outline" size={15} color={colors.inkSoft} />
                    )}
                    <Text style={styles.copyActionText}>Salin daftar</Text>
                  </Pressable>
                </View>
              </Card>
            );
          })}
        </View>
      )}

      <CreateShoppingListSheet
        visible={createOpen}
        title={title}
        budgetInput={budgetInput}
        notesInput={notesInput}
        formError={formError}
        saving={saving}
        onChangeTitle={setTitle}
        onChangeBudget={setBudgetInput}
        onChangeNotes={setNotesInput}
        onCreate={handleCreate}
        onClose={closeCreateSheet}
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
  },
  intro: {
    ...type.caption,
    marginBottom: Space.lg,
  },
  loadingBlock: {
    paddingTop: Space.lg,
  },
  listStack: {
    gap: Space.md,
  },
  card: {
    padding: Space.lg,
    gap: Space.md,
  },
  cardPress: {
    gap: Space.md,
  },
  pressed: {
    opacity: 0.75,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Space.md,
  },
  cardMain: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  cardTitle: {
    ...type.title,
  },
  cardMeta: {
    ...type.caption,
  },
  cardTotal: {
    ...type.amountLarge,
    fontVariant: ['tabular-nums'],
  },
  budgetBox: {
    gap: Space.xs,
  },
  budgetLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  budgetCaption: {
    ...type.micro,
  },
  budgetStatus: {
    fontFamily: Fonts.medium,
    fontSize: 11,
    lineHeight: 15,
    fontVariant: ['tabular-nums'],
  },
  cardNotes: {
    ...type.caption,
    color: colors.inkSoft,
  },
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: Space.sm,
  },
  copyAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: Space.sm,
    borderRadius: Radius.control,
  },
  copyActionText: {
    fontFamily: Fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.inkSoft,
  },
  footer: {
    paddingHorizontal: Space.gutter,
    paddingTop: Space.md,
    paddingBottom: Space.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.paper,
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
}));
