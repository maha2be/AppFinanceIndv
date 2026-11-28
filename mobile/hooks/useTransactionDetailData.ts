import { useCallback, useEffect, useRef, useState } from 'react';
import { Category, Transaction, TransactionType } from '../types';
import { transactionApi } from '../services/transactions';
import { categoryApi } from '../services/categories';
import { describeApiError } from '../services/auth';
import { CACHE_KEYS, fetchWithCache } from '../services/queryCache';
import { canEditTransaction } from '../utils/transactions';

export function useTransactionDetailData(transactionId: number, validId: boolean) {
  const [transaction, setTransaction] = useState<Transaction | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);

  const [amount, setAmount] = useState('');
  const [transactionDate, setTransactionDate] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [assetName, setAssetName] = useState('');

  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const draftHydratedForIdRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const hydrateDraft = useCallback((tx: Transaction) => {
    setAmount(String(tx.amount));
    setTransactionDate(tx.transaction_date);
    setSelectedCategoryId(tx.category_id ?? null);
    setNote(tx.note ?? '');
    setAssetName(tx.asset_name ?? '');
    draftHydratedForIdRef.current = tx.id;
  }, []);

  const loadCategories = useCallback(async (type: TransactionType) => {
    const currentRequest = requestIdRef.current;
    setLoadingCategories(true);
    setCategoryError(null);
    try {
      const items = await fetchWithCache(
        `${CACHE_KEYS.categoriesPrefix}${type}`,
        () => categoryApi.getCategories(type),
        { force: true }
      );
      if (!mountedRef.current || currentRequest !== requestIdRef.current) return;
      setCategories(items);
    } catch (err) {
      if (!mountedRef.current || currentRequest !== requestIdRef.current) return;
      setCategoryError(describeApiError(err, 'Gagal memuat daftar kategori.'));
    } finally {
      if (mountedRef.current && currentRequest === requestIdRef.current) {
        setLoadingCategories(false);
      }
    }
  }, []);

  const loadDetail = useCallback(
    async (options?: { forceResetDraft?: boolean }) => {
      if (!validId) {
        setLoading(false);
        setLoadError('ID transaksi tidak valid.');
        return;
      }

      const currentRequest = ++requestIdRef.current;
      setLoading(true);
      setLoadError(null);

      try {
        const tx = await fetchWithCache(
          `${CACHE_KEYS.transactionDetailPrefix}${transactionId}`,
          () => transactionApi.getTransaction(transactionId),
          { force: true }
        );
        if (!mountedRef.current || currentRequest !== requestIdRef.current) {
          return;
        }
        setTransaction(tx);

        if (options?.forceResetDraft || draftHydratedForIdRef.current !== tx.id) {
          hydrateDraft(tx);
        }

        if (canEditTransaction(tx)) {
          await loadCategories(tx.type);
        }
      } catch (err) {
        if (!mountedRef.current || currentRequest !== requestIdRef.current) {
          return;
        }
        setLoadError(
          describeApiError(
            err,
            'Gagal memuat detail transaksi. Periksa koneksi lalu coba lagi.'
          )
        );
      } finally {
        if (mountedRef.current && currentRequest === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [hydrateDraft, loadCategories, transactionId, validId]
  );

  useEffect(() => {
    draftHydratedForIdRef.current = null;
    loadDetail({ forceResetDraft: true });
  }, [loadDetail]);

  return {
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
  };
}
