/**
 * Lightweight in-memory stale-while-revalidate query cache and invalidation bus.
 *
 * Keeps React Native screens responsive on tab focus transitions while ensuring
 * mutations immediately invalidate affected domain keys without adding external
 * state-management dependencies.
 */

export const DEFAULT_CACHE_TTL_MS = 15_000;

export const CACHE_KEYS = {
  dashboardPrefix: 'dashboard:',
  dashboardReportPrefix: 'dashboard:report:',
  dashboardReport: (period: string) => `dashboard:report:${period}`,
  dashboardRecent: 'dashboard:recent',
  dashboardDebts: 'dashboard:debts',
  dashboardBudgets: 'dashboard:budgets',
  dashboardProfile: 'dashboard:profile',
  reportsPrefix: 'reports:',
  reportsPeriod: (period: string) => `reports:period:${period}`,
  reportsRecent: (period: string) => `reports:recent:${period}`,
  cashFlowPrefix: 'cashFlow:',
  cashFlow: (period: string) => `cashFlow:${period}`,
  budgetsPrefix: 'budgets:',
  budgetsOverview: (year?: number, month?: number) =>
    `budgets:overview:${year ?? 'current'}:${month ?? 'current'}`,
  debtsPrefix: 'debts:',
  transactionsPrefix: 'transactions:',
  transactionDetailPrefix: 'transaction:',
  shoppingListsPrefix: 'shoppingLists:',
  shoppingListDetail: (id: number) => `shoppingLists:detail:${id}`,
  categoriesPrefix: 'categories:',
} as const;

interface CacheEntry<T> {
  data: T;
  updatedAt: number;
}

const cacheStore = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();
const subscribers = new Set<(prefixes: readonly string[]) => void>();

export function getCachedEntry<T>(
  key: string,
  ttlMs: number = DEFAULT_CACHE_TTL_MS
): { data: T; isFresh: boolean; updatedAt: number } | null {
  const entry = cacheStore.get(key) as CacheEntry<T> | undefined;
  if (!entry) {
    return null;
  }
  const ageMs = Date.now() - entry.updatedAt;
  return {
    data: entry.data,
    isFresh: ttlMs > 0 && ageMs < ttlMs,
    updatedAt: entry.updatedAt,
  };
}

export function setCachedEntry<T>(key: string, data: T): T {
  cacheStore.set(key, { data, updatedAt: Date.now() });
  return data;
}

export async function fetchWithCache<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: { ttlMs?: number; force?: boolean } = {}
): Promise<T> {
  const ttlMs = options.ttlMs ?? DEFAULT_CACHE_TTL_MS;
  if (!options.force) {
    const cached = getCachedEntry<T>(key, ttlMs);
    if (cached && cached.isFresh) {
      return cached.data;
    }
  }

  const existingInflight = inflightRequests.get(key) as Promise<T> | undefined;
  if (existingInflight) {
    return existingInflight;
  }

  let rawPromise: Promise<T>;
  try {
    rawPromise = Promise.resolve(fetcher());
  } catch (error) {
    return Promise.reject(error);
  }

  const promise = rawPromise
    .then((result) => {
      cacheStore.set(key, { data: result, updatedAt: Date.now() });
      return result;
    })
    .finally(() => {
      inflightRequests.delete(key);
    });

  inflightRequests.set(key, promise);
  return promise;
}

export function invalidateCache(prefixes: string | readonly string[]): void {
  const list = typeof prefixes === 'string' ? [prefixes] : prefixes;
  if (list.length === 0) {
    return;
  }

  for (const key of Array.from(cacheStore.keys())) {
    if (list.some((prefix) => key === prefix || key.startsWith(prefix))) {
      cacheStore.delete(key);
    }
  }

  for (const listener of subscribers) {
    listener(list);
  }
}

export function subscribeCache(
  listener: (prefixes: readonly string[]) => void
): () => void {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
}

export function clearQueryCache(): void {
  cacheStore.clear();
  inflightRequests.clear();
  for (const listener of subscribers) {
    listener(['']);
  }
}
