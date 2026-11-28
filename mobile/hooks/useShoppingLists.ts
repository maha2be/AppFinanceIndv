import { useCallback, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { AppAlert as Alert } from '../services/appAlert';
import { ShoppingListSummary } from '../types';
import { shoppingListApi } from '../services/shoppingLists';
import { describeApiError } from '../services/auth';
import { CACHE_KEYS, fetchWithCache, getCachedEntry } from '../services/queryCache';
import { defaultMonthlyListTitle, parseOptionalAmountInput } from '../utils/shoppingLists';

const LISTS_CACHE_KEY = `${CACHE_KEYS.shoppingListsPrefix}all`;

export function useShoppingLists() {
  const [lists, setLists] = useState<ShoppingListSummary[] | null>(
    () => getCachedEntry<ShoppingListSummary[]>(LISTS_CACHE_KEY)?.data ?? null
  );
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [budgetInput, setBudgetInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState<number | null>(null);

  const busyRef = useRef(false);

  const loadData = useCallback(async () => {
    try {
      const data = await fetchWithCache(LISTS_CACHE_KEY, () => shoppingListApi.list(), {
        force: true,
      });
      setLists(data);
      setError(null);
    } catch (err) {
      setError(describeApiError(err, 'Gagal memuat daftar belanja.'));
    }
  }, []);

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

  const openCreateSheet = useCallback(() => {
    if (busyRef.current) return;
    setTitle(defaultMonthlyListTitle());
    setBudgetInput('');
    setNotesInput('');
    setFormError(null);
    setCreateOpen(true);
  }, []);

  const closeCreateSheet = useCallback(() => {
    if (saving) return;
    setCreateOpen(false);
    setFormError(null);
  }, [saving]);

  const handleCreate = useCallback(async () => {
    if (busyRef.current || saving) return;
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Judul daftar belanja harus diisi.');
      return;
    }
    const parsedBudget = parseOptionalAmountInput(budgetInput);
    if (budgetInput.trim() && (parsedBudget === null || parsedBudget <= 0)) {
      setFormError('Target budget harus lebih dari 0.');
      return;
    }

    busyRef.current = true;
    setSaving(true);
    setFormError(null);
    try {
      const created = await shoppingListApi.create({
        title: trimmedTitle,
        budget_amount: parsedBudget,
        notes: notesInput.trim() || null,
      });
      setCreateOpen(false);
      await loadData();
      router.push(`/shopping-list/${created.id}`);
    } catch (err) {
      setFormError(describeApiError(err, 'Gagal membuat daftar belanja.'));
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  }, [budgetInput, loadData, notesInput, saving, title]);

  const handleDuplicate = useCallback(
    async (item: ShoppingListSummary) => {
      if (busyRef.current || duplicatingId !== null) return;
      busyRef.current = true;
      setDuplicatingId(item.id);
      try {
        const cloned = await shoppingListApi.duplicate(item.id);
        await loadData();
        router.push(`/shopping-list/${cloned.id}`);
      } catch (err) {
        Alert.alert('Gagal menyalin', describeApiError(err, 'Coba lagi sebentar lagi.'));
      } finally {
        busyRef.current = false;
        setDuplicatingId(null);
      }
    },
    [duplicatingId, loadData]
  );

  return {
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
  };
}
