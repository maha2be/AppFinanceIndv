import { useCallback, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { AppAlert as Alert } from '../services/appAlert';
import { ShoppingListDetail, ShoppingListItem } from '../types';
import { shoppingListApi } from '../services/shoppingLists';
import { describeApiError } from '../services/auth';
import { CACHE_KEYS, fetchWithCache, getCachedEntry } from '../services/queryCache';
import { formatRupiah } from '../utils/formatRupiah';
import { localTodayIso } from '../utils/date';
import {
  DEFAULT_SHOPPING_GROUPS,
  groupShoppingItems,
  parseOptionalAmountInput,
} from '../utils/shoppingLists';

export function useShoppingListDetail(listId: number, validId: boolean) {
  const [detail, setDetail] = useState<ShoppingListDetail | null>(() =>
    validId
      ? getCachedEntry<ShoppingListDetail>(CACHE_KEYS.shoppingListDetail(listId))?.data ?? null
      : null
  );
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [recording, setRecording] = useState(false);
  const [duplicating, setDuplicating] = useState(false);

  const [itemSheetOpen, setItemSheetOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ShoppingListItem | null>(null);
  const [itemGroup, setItemGroup] = useState('Kebutuhan Dapur');
  const [itemName, setItemName] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemError, setItemError] = useState<string | null>(null);
  const [itemSaving, setItemSaving] = useState(false);

  const [metaSheetOpen, setMetaSheetOpen] = useState(false);
  const [metaTitle, setMetaTitle] = useState('');
  const [metaBudget, setMetaBudget] = useState('');
  const [metaNotes, setMetaNotes] = useState('');
  const [metaError, setMetaError] = useState<string | null>(null);
  const [metaSaving, setMetaSaving] = useState(false);

  const actionBusyRef = useRef(false);

  const loadDetail = useCallback(async () => {
    if (!validId) {
      setError('Daftar belanja tidak valid.');
      return;
    }
    try {
      const next = await fetchWithCache(
        CACHE_KEYS.shoppingListDetail(listId),
        () => shoppingListApi.get(listId),
        { force: true }
      );
      setDetail(next);
      setError(null);
    } catch (err) {
      setError(describeApiError(err, 'Gagal memuat detail daftar belanja.'));
    }
  }, [listId, validId]);

  useFocusEffect(
    useCallback(() => {
      void loadDetail();
    }, [loadDetail])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadDetail();
    setRefreshing(false);
  }, [loadDetail]);

  const handleToggleItem = useCallback(
    async (item: ShoppingListItem) => {
      if (togglingId !== null || recording || itemSaving || metaSaving) return;
      setTogglingId(item.id);
      try {
        await shoppingListApi.updateItem(listId, item.id, {
          is_checked: !item.is_checked,
        });
        await loadDetail();
      } catch (err) {
        Alert.alert('Gagal mengubah item', describeApiError(err, 'Coba lagi.'));
      } finally {
        setTogglingId(null);
      }
    },
    [itemSaving, listId, loadDetail, metaSaving, recording, togglingId]
  );

  const openAddItem = useCallback(
    (presetGroup?: string) => {
      if (actionBusyRef.current) return;
      const existingGroups = detail ? groupShoppingItems(detail.items).map((g) => g.groupName) : [];
      setEditingItem(null);
      setItemGroup(presetGroup ?? existingGroups[0] ?? DEFAULT_SHOPPING_GROUPS[0]);
      setItemName('');
      setItemPrice('');
      setItemError(null);
      setItemSheetOpen(true);
    },
    [detail]
  );

  const openEditItem = useCallback((item: ShoppingListItem) => {
    if (actionBusyRef.current) return;
    setEditingItem(item);
    setItemGroup(item.group_name);
    setItemName(item.name);
    setItemPrice(item.price != null ? String(item.price) : '');
    setItemError(null);
    setItemSheetOpen(true);
  }, []);

  const closeItemSheet = useCallback(() => {
    if (itemSaving) return;
    setItemSheetOpen(false);
    setItemError(null);
  }, [itemSaving]);

  const handleSaveItem = useCallback(async () => {
    if (actionBusyRef.current || itemSaving) return;
    const cleanedName = itemName.trim();
    if (!cleanedName) {
      setItemError('Nama item tidak boleh kosong.');
      return;
    }
    const cleanedGroup = itemGroup.trim() || 'Umum';
    const parsedPrice = parseOptionalAmountInput(itemPrice);

    actionBusyRef.current = true;
    setItemSaving(true);
    setItemError(null);
    try {
      if (editingItem) {
        await shoppingListApi.updateItem(listId, editingItem.id, {
          group_name: cleanedGroup,
          name: cleanedName,
          price: parsedPrice,
        });
      } else {
        await shoppingListApi.addItem(listId, {
          group_name: cleanedGroup,
          name: cleanedName,
          price: parsedPrice,
        });
      }
      setItemSheetOpen(false);
      await loadDetail();
    } catch (err) {
      setItemError(describeApiError(err, 'Gagal menyimpan item belanja.'));
    } finally {
      actionBusyRef.current = false;
      setItemSaving(false);
    }
  }, [editingItem, itemGroup, itemName, itemPrice, itemSaving, listId, loadDetail]);

  const handleDeleteItem = useCallback(() => {
    if (!editingItem || itemSaving) return;
    const target = editingItem;
    Alert.alert('Hapus item', `Hapus "${target.name}" dari daftar belanja?`, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: async () => {
          if (actionBusyRef.current) return;
          actionBusyRef.current = true;
          setItemSaving(true);
          try {
            await shoppingListApi.removeItem(listId, target.id);
            setItemSheetOpen(false);
            await loadDetail();
          } catch (err) {
            Alert.alert('Gagal menghapus', describeApiError(err, 'Coba lagi.'));
          } finally {
            actionBusyRef.current = false;
            setItemSaving(false);
          }
        },
      },
    ]);
  }, [editingItem, itemSaving, listId, loadDetail]);

  const openMetaSheet = useCallback(() => {
    if (!detail || actionBusyRef.current) return;
    setMetaTitle(detail.title);
    setMetaBudget(detail.budget_amount != null ? String(detail.budget_amount) : '');
    setMetaNotes(detail.notes ?? '');
    setMetaError(null);
    setMetaSheetOpen(true);
  }, [detail]);

  const closeMetaSheet = useCallback(() => {
    if (metaSaving) return;
    setMetaSheetOpen(false);
    setMetaError(null);
  }, [metaSaving]);

  const handleSaveMeta = useCallback(async () => {
    if (actionBusyRef.current || metaSaving) return;
    const trimmedTitle = metaTitle.trim();
    if (!trimmedTitle) {
      setMetaError('Judul daftar belanja harus diisi.');
      return;
    }
    const parsedBudget = parseOptionalAmountInput(metaBudget);
    if (metaBudget.trim() && (parsedBudget === null || parsedBudget <= 0)) {
      setMetaError('Target budget harus lebih dari 0.');
      return;
    }

    actionBusyRef.current = true;
    setMetaSaving(true);
    setMetaError(null);
    try {
      const updated = await shoppingListApi.update(listId, {
        title: trimmedTitle,
        budget_amount: parsedBudget,
        notes: metaNotes.trim() || null,
      });
      setDetail(updated);
      setMetaSheetOpen(false);
    } catch (err) {
      setMetaError(describeApiError(err, 'Gagal menyimpan perubahan daftar.'));
    } finally {
      actionBusyRef.current = false;
      setMetaSaving(false);
    }
  }, [listId, metaBudget, metaNotes, metaSaving, metaTitle]);

  const handleDuplicate = useCallback(async () => {
    if (!detail || actionBusyRef.current || duplicating) return;
    actionBusyRef.current = true;
    setDuplicating(true);
    try {
      const cloned = await shoppingListApi.duplicate(detail.id);
      router.replace(`/shopping-list/${cloned.id}`);
    } catch (err) {
      Alert.alert('Gagal menyalin', describeApiError(err, 'Coba lagi sebentar lagi.'));
    } finally {
      actionBusyRef.current = false;
      setDuplicating(false);
    }
  }, [detail, duplicating]);

  const handleDeleteList = useCallback(() => {
    if (!detail || actionBusyRef.current) return;
    Alert.alert(
      'Hapus daftar belanja',
      `Hapus "${detail.title}"? Transaksi pengeluaran yang sudah tercatat tetap aman.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: async () => {
            if (actionBusyRef.current) return;
            actionBusyRef.current = true;
            try {
              await shoppingListApi.remove(detail.id);
              router.back();
            } catch (err) {
              Alert.alert('Gagal menghapus', describeApiError(err, 'Coba lagi.'));
            } finally {
              actionBusyRef.current = false;
            }
          },
        },
      ]
    );
  }, [detail]);

  const handleRecordExpense = useCallback(() => {
    if (!detail || detail.unrecorded_checked_total <= 0 || actionBusyRef.current || recording) {
      return;
    }
    const amountText = formatRupiah(detail.unrecorded_checked_total);
    Alert.alert(
      'Catat ke pengeluaran',
      `Catat ${amountText} dari item yang sudah dicentang sebagai transaksi kategori Belanja?`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Catat sekarang',
          onPress: async () => {
            if (actionBusyRef.current || recording) return;
            actionBusyRef.current = true;
            setRecording(true);
            try {
              const res = await shoppingListApi.recordExpense(detail.id, localTodayIso());
              setDetail(res.shopping_list);
              Alert.alert(
                'Tercatat ke pengeluaran',
                `Transaksi Belanja sebesar ${formatRupiah(res.transaction.amount)} berhasil disimpan.`
              );
            } catch (err) {
              Alert.alert('Gagal mencatat', describeApiError(err, 'Coba lagi sebentar lagi.'));
            } finally {
              actionBusyRef.current = false;
              setRecording(false);
            }
          },
        },
      ]
    );
  }, [detail, recording]);

  return {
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
  };
}
