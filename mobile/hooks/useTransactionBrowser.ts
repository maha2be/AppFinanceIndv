import { useCallback, useEffect, useRef, useState } from 'react';
import * as ExpoRouter from 'expo-router';
import {
  Category,
  Transaction,
  TransactionBrowserFilters,
  TransactionSort,
} from '../types';
import {
  SORT_OPTIONS,
  buildTransactionPageQuery,
  hasActiveFilters,
  resolveIncomingDateFilters,
  serializeQuerySignature,
} from '../utils/transactionBrowser';
import { transactionApi } from '../services/transactions';
import { categoryApi } from '../services/categories';
import { describeApiError } from '../services/auth';

const SEARCH_DEBOUNCE_MS = 300;
const DEFAULT_PAGE_SIZE = 20;

export function useTransactionBrowser(rawStartDate: unknown, rawEndDate: unknown) {
  const incomingFilters = resolveIncomingDateFilters(rawStartDate, rawEndDate);
  const incomingScopeKey = `${incomingFilters.start_date ?? ''}|${incomingFilters.end_date ?? ''}`;

  const [searchText, setSearchText] = useState('');
  const [filters, setFilters] = useState<TransactionBrowserFilters>(() => incomingFilters);
  const [sort, setSort] = useState<TransactionSort>('date_desc');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<Transaction[]>([]);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [totalPages, setTotalPages] = useState(0);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [sortSheetOpen, setSortSheetOpen] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [categoryError, setCategoryError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const focusedRef = useRef(true);
  const requestGenRef = useRef(0);
  const categoryGenRef = useRef(0);
  const loadingRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const searchTextRef = useRef('');
  const filtersRef = useRef<TransactionBrowserFilters>(incomingFilters);
  const sortRef = useRef<TransactionSort>('date_desc');
  const pageRef = useRef(1);
  const lastDispatchedSignatureRef = useRef<string>('');
  const lastScopeKeyRef = useRef(incomingScopeKey);
  const listRef = useRef<{ scrollToOffset?: (params: { offset: number; animated?: boolean }) => void } | null>(null);

  const clearDebounce = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      focusedRef.current = false;
      requestGenRef.current += 1;
      categoryGenRef.current += 1;
      loadingRef.current = false;
      clearDebounce();
    };
  }, [clearDebounce]);

  const loadCategories = useCallback(async () => {
    const gen = ++categoryGenRef.current;
    setLoadingCategories(true);
    setCategoryError(null);
    try {
      const list = await categoryApi.getCategories();
      if (!mountedRef.current || gen !== categoryGenRef.current) return;
      setCategories(Array.isArray(list) ? list : []);
    } catch (err) {
      if (!mountedRef.current || gen !== categoryGenRef.current) return;
      setCategoryError(describeApiError(err, 'Gagal memuat daftar kategori.'));
    } finally {
      if (mountedRef.current && gen === categoryGenRef.current) {
        setLoadingCategories(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const executeFetch = useCallback(
    async (
      targetFilters: TransactionBrowserFilters,
      targetSort: TransactionSort,
      targetPage: number,
      options?: {
        clearRows?: boolean;
        resetTotals?: boolean;
        scrollToTop?: boolean;
        isRefresh?: boolean;
      }
    ) => {
      const gen = ++requestGenRef.current;
      loadingRef.current = true;
      lastDispatchedSignatureRef.current = serializeQuerySignature(
        targetFilters,
        targetSort,
        targetPage
      );

      if (options?.isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      if (options?.clearRows) {
        setItems([]);
      }
      if (options?.resetTotals) {
        setTotal(0);
        setTotalPages(0);
      }

      const query = buildTransactionPageQuery(targetFilters, targetSort, targetPage);

      try {
        const result = await transactionApi.getTransactionPage(query);
        if (!mountedRef.current || !focusedRef.current || gen !== requestGenRef.current) {
          return;
        }

        const nextItems = Array.isArray(result?.items) ? result.items : [];
        const nextTotal = typeof result?.total === 'number' ? result.total : 0;
        const nextPageSize =
          typeof result?.page_size === 'number' && result.page_size > 0
            ? result.page_size
            : DEFAULT_PAGE_SIZE;
        const nextTotalPages =
          typeof result?.total_pages === 'number' ? result.total_pages : 0;
        const effectivePage =
          typeof result?.page === 'number' && result.page >= 1 ? result.page : targetPage;

        pageRef.current = effectivePage;
        setPage(effectivePage);
        setItems(nextItems);
        setTotal(nextTotal);
        setPageSize(nextPageSize);
        setTotalPages(nextTotalPages);
        setError(null);
        lastDispatchedSignatureRef.current = serializeQuerySignature(
          targetFilters,
          targetSort,
          effectivePage
        );

        if (options?.scrollToTop && listRef.current) {
          listRef.current.scrollToOffset?.({ offset: 0, animated: true });
        }
      } catch (err) {
        if (!mountedRef.current || !focusedRef.current || gen !== requestGenRef.current) {
          return;
        }
        setItems([]);
        setError(describeApiError(err, 'Gagal memuat daftar transaksi.'));
      } finally {
        if (mountedRef.current && focusedRef.current && gen === requestGenRef.current) {
          loadingRef.current = false;
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (incomingScopeKey === lastScopeKeyRef.current) {
      return;
    }
    lastScopeKeyRef.current = incomingScopeKey;
    clearDebounce();
    const nextFilters = resolveIncomingDateFilters(rawStartDate, rawEndDate);
    searchTextRef.current = '';
    filtersRef.current = nextFilters;
    sortRef.current = 'date_desc';
    pageRef.current = 1;
    setSearchText('');
    setFilters(nextFilters);
    setSort('date_desc');
    setPage(1);
    void executeFetch(nextFilters, 'date_desc', 1, {
      clearRows: true,
      resetTotals: true,
      scrollToTop: true,
    });
  }, [clearDebounce, executeFetch, incomingScopeKey, rawEndDate, rawStartDate]);

  ExpoRouter.useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      void executeFetch(filtersRef.current, sortRef.current, pageRef.current, {
        clearRows: false,
        resetTotals: false,
        scrollToTop: false,
      });

      return () => {
        focusedRef.current = false;
        requestGenRef.current += 1;
        loadingRef.current = false;
        clearDebounce();
      };
    }, [clearDebounce, executeFetch])
  );

  const handleSearchChange = (text: string) => {
    searchTextRef.current = text;
    setSearchText(text);
    clearDebounce();

    requestGenRef.current += 1;
    loadingRef.current = true;
    pageRef.current = 1;
    setPage(1);
    setLoading(true);
    setError(null);
    setItems([]);
    setTotal(0);
    setTotalPages(0);

    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      if (!mountedRef.current || !focusedRef.current) return;
      const trimmed = searchTextRef.current.trim();
      const nextFilters: TransactionBrowserFilters = { ...filtersRef.current };
      if (trimmed) {
        nextFilters.q = trimmed;
      } else {
        delete nextFilters.q;
      }
      filtersRef.current = nextFilters;
      setFilters(nextFilters);
      pageRef.current = 1;
      setPage(1);
      void executeFetch(nextFilters, sortRef.current, 1, {
        clearRows: true,
        resetTotals: true,
        scrollToTop: true,
      });
    }, SEARCH_DEBOUNCE_MS);
  };

  const handleSearchSubmit = () => {
    clearDebounce();
    const trimmed = searchTextRef.current.trim();
    const nextFilters: TransactionBrowserFilters = { ...filtersRef.current };
    if (trimmed) {
      nextFilters.q = trimmed;
    } else {
      delete nextFilters.q;
    }
    filtersRef.current = nextFilters;
    setFilters(nextFilters);
    pageRef.current = 1;
    setPage(1);
    void executeFetch(nextFilters, sortRef.current, 1, {
      clearRows: true,
      resetTotals: true,
      scrollToTop: true,
    });
  };

  const handleClearSearch = () => {
    clearDebounce();
    searchTextRef.current = '';
    setSearchText('');
    const nextFilters: TransactionBrowserFilters = { ...filtersRef.current };
    delete nextFilters.q;
    filtersRef.current = nextFilters;
    setFilters(nextFilters);
    pageRef.current = 1;
    setPage(1);
    void executeFetch(nextFilters, sortRef.current, 1, {
      clearRows: true,
      resetTotals: true,
      scrollToTop: true,
    });
  };

  const handleOpenFilters = () => {
    if (categories.length === 0 && !loadingCategories) {
      void loadCategories();
    }
    setFilterSheetOpen(true);
  };

  const handleApplyFilters = (nextFilters: TransactionBrowserFilters) => {
    clearDebounce();
    setFilterSheetOpen(false);
    const nextSearch = nextFilters.q ?? '';
    searchTextRef.current = nextSearch;
    setSearchText(nextSearch);
    filtersRef.current = nextFilters;
    setFilters(nextFilters);
    pageRef.current = 1;
    setPage(1);

    const nextSig = serializeQuerySignature(nextFilters, sortRef.current, 1);
    if (loadingRef.current && nextSig === lastDispatchedSignatureRef.current) {
      return;
    }

    void executeFetch(nextFilters, sortRef.current, 1, {
      clearRows: true,
      resetTotals: true,
      scrollToTop: true,
    });
  };

  const handleResetAll = () => {
    clearDebounce();
    const emptyFilters: TransactionBrowserFilters = {};
    searchTextRef.current = '';
    filtersRef.current = emptyFilters;
    sortRef.current = 'date_desc';
    pageRef.current = 1;

    setSearchText('');
    setFilters(emptyFilters);
    setSort('date_desc');
    setPage(1);

    void executeFetch(emptyFilters, 'date_desc', 1, {
      clearRows: true,
      resetTotals: true,
      scrollToTop: true,
    });
  };

  const handleSelectSort = (nextSort: TransactionSort) => {
    clearDebounce();
    setSortSheetOpen(false);
    sortRef.current = nextSort;
    setSort(nextSort);
    pageRef.current = 1;
    setPage(1);
    void executeFetch(filtersRef.current, nextSort, 1, {
      clearRows: true,
      resetTotals: true,
      scrollToTop: true,
    });
  };

  const handleSelectPage = (nextPage: number) => {
    if (loadingRef.current) {
      return;
    }
    if (nextPage === pageRef.current || nextPage < 1) {
      return;
    }
    if (totalPages > 0 && nextPage > totalPages) {
      return;
    }
    clearDebounce();
    pageRef.current = nextPage;
    setPage(nextPage);
    void executeFetch(filtersRef.current, sortRef.current, nextPage, {
      clearRows: true,
      resetTotals: false,
      scrollToTop: true,
    });
  };

  const handleRefresh = async () => {
    clearDebounce();
    await executeFetch(filtersRef.current, sortRef.current, pageRef.current, {
      clearRows: false,
      resetTotals: false,
      scrollToTop: false,
      isRefresh: true,
    });
  };

  const handleRetry = () => {
    clearDebounce();
    void executeFetch(filtersRef.current, sortRef.current, pageRef.current, {
      clearRows: true,
      resetTotals: false,
      scrollToTop: false,
    });
  };

  const currentSortLabel =
    SORT_OPTIONS.find((item) => item.key === sort)?.label ?? 'Terbaru';
  const filtersActive = hasActiveFilters(filters);
  const canResetAny = filtersActive || sort !== 'date_desc';

  return {
    searchText,
    filters,
    sort,
    page,
    items,
    total,
    pageSize,
    totalPages,
    loading,
    refreshing,
    error,
    filterSheetOpen,
    sortSheetOpen,
    categories,
    loadingCategories,
    categoryError,
    listRef,
    currentSortLabel,
    filtersActive,
    canResetAny,
    setFilterSheetOpen,
    setSortSheetOpen,
    loadCategories,
    handleSearchChange,
    handleSearchSubmit,
    handleClearSearch,
    handleOpenFilters,
    handleApplyFilters,
    handleResetAll,
    handleSelectSort,
    handleSelectPage,
    handleRefresh,
    handleRetry,
  };
}
