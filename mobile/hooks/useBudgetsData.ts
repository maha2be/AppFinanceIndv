import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppAlert as Alert } from '../services/appAlert';
import { BudgetOverview, BudgetProgress, Category } from '../types';
import { budgetApi } from '../services/budgets';
import { categoryApi } from '../services/categories';
import { describeApiError } from '../services/auth';
import { CACHE_KEYS, fetchWithCache, getCachedEntry } from '../services/queryCache';
import { shiftMonth } from '../utils/budgets';
import { parseOptionalAmountInput } from '../utils/shoppingLists';

export function useBudgetsData() {
  const now = new Date();
  const initialPeriod = { year: now.getFullYear(), month: now.getMonth() + 1 };
  const [period, setPeriod] = useState(initialPeriod);
  const [overview, setOverview] = useState<BudgetOverview | null>(
    () =>
      getCachedEntry<BudgetOverview>(
        CACHE_KEYS.budgetsOverview(initialPeriod.year, initialPeriod.month)
      )?.data ?? null
  );
  const [categories, setCategories] = useState<Category[]>(
    () => getCachedEntry<Category[]>(`${CACHE_KEYS.categoriesPrefix}expense`)?.data ?? []
  );
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [amountInput, setAmountInput] = useState('');
  const [threshold, setThreshold] = useState<number>(80);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const busyRef = useRef(false);

  const loadData = useCallback(async () => {
    try {
      const [overviewRes, catsRes] = await Promise.all([
        fetchWithCache(
          CACHE_KEYS.budgetsOverview(period.year, period.month),
          () => budgetApi.getOverview({ year: period.year, month: period.month }),
          { force: true }
        ),
        fetchWithCache(
          `${CACHE_KEYS.categoriesPrefix}expense`,
          () => categoryApi.getCategories('expense'),
          { force: true }
        ),
      ]);
      setOverview(overviewRes);
      setCategories(catsRes);
      setError(null);
    } catch (err) {
      setError(describeApiError(err, 'Gagal memuat anggaran pribadi.'));
    }
  }, [period.month, period.year]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, [loadData]);

  const shiftPeriod = useCallback((delta: number) => {
    setPeriod((prev) => shiftMonth(prev.year, prev.month, delta));
  }, []);

  const openCreateSheet = useCallback(
    (presetCategoryId: number | null = null) => {
      if (busyRef.current) return;
      const existing =
        presetCategoryId === null
          ? overview?.overall_budget ?? null
          : overview?.category_budgets.find((b) => b.category_id === presetCategoryId) ?? null;
      setEditingId(existing?.id ?? null);
      setSelectedCategoryId(presetCategoryId);
      setAmountInput(existing ? String(existing.amount) : '');
      setThreshold(existing?.alert_threshold ?? 80);
      setFormError(null);
      setSheetOpen(true);
    },
    [overview]
  );

  const openEditProgress = useCallback((item: BudgetProgress) => {
    if (busyRef.current) return;
    setEditingId(item.id);
    setSelectedCategoryId(item.category_id ?? null);
    setAmountInput(String(item.amount));
    setThreshold(item.alert_threshold);
    setFormError(null);
    setSheetOpen(true);
  }, []);

  const closeSheet = useCallback(() => {
    if (saving) return;
    setSheetOpen(false);
    setFormError(null);
  }, [saving]);

  const selectTargetCategory = useCallback(
    (categoryId: number | null) => {
      setSelectedCategoryId(categoryId);
      const existing =
        categoryId === null
          ? overview?.overall_budget
          : overview?.category_budgets.find((b) => b.category_id === categoryId);
      setEditingId(existing?.id ?? null);
      if (existing) {
        setAmountInput(String(existing.amount));
        setThreshold(existing.alert_threshold);
      }
    },
    [overview]
  );

  const handleSave = useCallback(async () => {
    if (busyRef.current || saving) return;
    const parsedAmount = parseOptionalAmountInput(amountInput);
    if (!parsedAmount || parsedAmount <= 0) {
      setFormError('Nominal anggaran harus lebih dari 0.');
      return;
    }

    busyRef.current = true;
    setSaving(true);
    setFormError(null);
    try {
      await budgetApi.upsert({
        category_id: selectedCategoryId,
        amount: parsedAmount,
        alert_threshold: threshold,
      });
      setSheetOpen(false);
      await loadData();
    } catch (err) {
      setFormError(describeApiError(err, 'Gagal menyimpan anggaran.'));
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  }, [amountInput, loadData, saving, selectedCategoryId, threshold]);

  const handleDelete = useCallback(() => {
    if (editingId === null || saving) return;
    const targetId = editingId;
    const targetLabel =
      selectedCategoryId === null
        ? 'Total pengeluaran bulanan'
        : categories.find((c) => c.id === selectedCategoryId)?.name || 'kategori ini';
    Alert.alert('Hapus anggaran', `Hapus batas anggaran untuk ${targetLabel}?`, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: async () => {
          if (busyRef.current) return;
          busyRef.current = true;
          setSaving(true);
          try {
            await budgetApi.remove(targetId);
            setSheetOpen(false);
            await loadData();
          } catch (err) {
            Alert.alert('Gagal menghapus', describeApiError(err, 'Coba lagi.'));
          } finally {
            busyRef.current = false;
            setSaving(false);
          }
        },
      },
    ]);
  }, [categories, editingId, loadData, saving, selectedCategoryId]);

  return {
    period,
    overview,
    categories,
    refreshing,
    error,
    sheetOpen,
    editingId,
    selectedCategoryId,
    amountInput,
    threshold,
    formError,
    saving,
    setAmountInput,
    setThreshold,
    loadData,
    onRefresh,
    shiftPeriod,
    openCreateSheet,
    openEditProgress,
    closeSheet,
    selectTargetCategory,
    handleSave,
    handleDelete,
  };
}
