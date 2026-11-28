import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Fonts, Space } from '../utils/theme';
import { createThemedStyles, useTheme } from '../services/theme';
import { TransactionHistoryEntry } from '../types';
import { transactionApi } from '../services/transactions';
import { authApi, describeApiError } from '../services/auth';
import { mergeHistoryPages } from '../utils/transactions';
import { Screen } from '../components/ui/Screen';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { SkeletonRows } from '../components/ui/Skeleton';
import { FadeIn } from '../components/ui/FadeIn';
import { TransactionHistoryRow } from '../components/transactions/TransactionHistoryRow';

const PAGE_LIMIT = 50;

export default function TransactionHistoryScreen() {
  const params = useLocalSearchParams<{ transaction_id?: string | string[] }>();
  const rawTxId = Array.isArray(params.transaction_id)
    ? params.transaction_id[0]
    : params.transaction_id;
  const parsedTxId = Number.parseInt(String(rawTxId ?? ''), 10);
  const filterTransactionId =
    Number.isSafeInteger(parsedTxId) && parsedTxId > 0 ? parsedTxId : undefined;

  const [entries, setEntries] = useState<TransactionHistoryEntry[] | null>(null);
  const [userTimezone, setUserTimezone] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const loadingInitialRef = useRef(false);
  const nextOffsetRef = useRef(0);
  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles(theme);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadInitial = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    loadingInitialRef.current = true;
    loadingMoreRef.current = false;
    setLoadingMore(false);
    setLoadMoreError(null);

    const [historyResult, profileResult] = await Promise.allSettled([
      transactionApi.getTransactionHistory({
        transaction_id: filterTransactionId,
        limit: PAGE_LIMIT,
        offset: 0,
      }),
      authApi.getProfile(),
    ]);

    if (!mountedRef.current || seq !== requestSeqRef.current) {
      return;
    }
    loadingInitialRef.current = false;

    if (profileResult.status === 'fulfilled' && profileResult.value?.timezone) {
      setUserTimezone(profileResult.value.timezone);
    }

    if (historyResult.status === 'fulfilled') {
      const page = historyResult.value;
      const deduped = mergeHistoryPages([], page);
      setEntries(deduped);
      nextOffsetRef.current = page.length;
      setHasMore(page.length >= PAGE_LIMIT);
      setError(null);
    } else {
      setError(
        describeApiError(
          historyResult.reason,
          'Gagal memuat riwayat perubahan transaksi.'
        )
      );
    }
  }, [filterTransactionId]);

  useFocusEffect(
    useCallback(() => {
      loadInitial();
    }, [loadInitial])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadInitial();
    if (mountedRef.current) {
      setRefreshing(false);
    }
  };

  const handleLoadMore = async () => {
    if (loadingInitialRef.current || loadingMoreRef.current || !hasMore || entries === null) {
      return;
    }

    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadMoreError(null);
    const seq = requestSeqRef.current;
    const requestedOffset = nextOffsetRef.current;

    try {
      const nextPage = await transactionApi.getTransactionHistory({
        transaction_id: filterTransactionId,
        limit: PAGE_LIMIT,
        offset: requestedOffset,
      });

      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return;
      }

      setEntries((prev) => mergeHistoryPages(prev ?? [], nextPage));
      nextOffsetRef.current = requestedOffset + nextPage.length;
      setHasMore(nextPage.length >= PAGE_LIMIT);
    } catch (err) {
      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return;
      }
      setLoadMoreError(describeApiError(err, 'Gagal memuat halaman berikutnya.'));
    } finally {
      if (mountedRef.current && seq === requestSeqRef.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  };

  const deletedTransactionIds = new Set<number>();
  if (entries) {
    for (const item of entries) {
      if (item.action === 'delete') {
        deletedTransactionIds.add(item.transaction_id);
      }
    }
  }

  return (
    <Screen bottomInset refreshing={refreshing} onRefresh={onRefresh}>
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
        <View style={styles.headerTitles}>
          <Text style={styles.title} numberOfLines={1}>
            Riwayat perubahan
          </Text>
          {filterTransactionId ? (
            <Text style={styles.subtitle}>Transaksi #{filterTransactionId}</Text>
          ) : null}
        </View>
        {filterTransactionId ? (
          <Pressable
            onPress={() => router.replace('/transaction-history')}
            hitSlop={8}
            style={styles.allAction}
            accessibilityRole="button"
            accessibilityLabel="Lihat semua riwayat perubahan"
          >
            <Text style={styles.allActionText}>Semua</Text>
          </Pressable>
        ) : null}
      </View>

      <FadeIn>
        <Text style={styles.intro}>
          Catatan perubahan dan penghapusan transaksi tersimpan secara berurutan. Catatan yang
          sudah dihapus tetap tampil di sini sebagai jejak buku kas.
        </Text>
      </FadeIn>

      {error ? <ErrorState message={error} onRetry={loadInitial} /> : null}

      {entries === null && !error ? (
        <View style={styles.loadingBlock}>
          <SkeletonRows count={5} />
        </View>
      ) : entries && entries.length === 0 ? (
        <EmptyState
          icon="time-outline"
          title="Belum ada riwayat perubahan"
          message={
            filterTransactionId
              ? 'Transaksi ini belum pernah diubah atau dihapus.'
              : 'Perubahan atau penghapusan transaksi akan tercatat otomatis di halaman ini.'
          }
        />
      ) : entries ? (
        <View style={styles.list}>
          {entries.map((entry) => {
            const isDeletedNow =
              entry.action === 'delete' || deletedTransactionIds.has(entry.transaction_id);
            const canOpenDetail = !filterTransactionId && !isDeletedNow;

            return (
              <TransactionHistoryRow
                key={entry.id}
                entry={entry}
                userTimezone={userTimezone}
                onOpenTransaction={
                  canOpenDetail
                    ? () => router.push(`/transaction/${entry.transaction_id}`)
                    : undefined
                }
              />
            );
          })}

          {loadMoreError ? (
            <View style={styles.loadMoreErrorWrap}>
              <ErrorState message={loadMoreError} onRetry={handleLoadMore} />
            </View>
          ) : null}

          {hasMore ? (
            <View style={styles.moreWrap}>
              <Button
                title="Muat lagi"
                variant="secondary"
                loading={loadingMore}
                disabled={loadingMore}
                onPress={handleLoadMore}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}

const useStyles = createThemedStyles(({ colors, type }) => StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    marginBottom: Space.sm,
  },
  back: {
    width: 44,
    height: 44,
    alignItems: 'flex-start',
    justifyContent: 'center',
    marginLeft: -Space.sm,
  },
  headerTitles: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    ...type.h2,
  },
  subtitle: {
    ...type.caption,
    marginTop: 2,
  },
  allAction: {
    minHeight: 44,
    paddingHorizontal: Space.sm,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  allActionText: {
    fontFamily: Fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkSoft,
  },
  intro: {
    ...type.caption,
    marginBottom: Space.lg,
  },
  loadingBlock: {
    paddingTop: Space.lg,
  },
  list: {
    gap: 0,
  },
  loadMoreErrorWrap: {
    marginTop: Space.md,
  },
  moreWrap: {
    paddingTop: Space.lg,
    paddingBottom: Space.md,
  },
}));
