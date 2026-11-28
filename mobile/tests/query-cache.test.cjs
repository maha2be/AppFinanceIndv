const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadTsModule, mobileRoot } = require('./support/screen-harness.cjs');

const queryCache = loadTsModule(path.join(mobileRoot, 'services/queryCache.ts'), (name) => {
  throw new Error(`Unexpected import in services/queryCache.ts: ${name}`);
});

test('fetchWithCache caches entries, deduplicates in-flight calls, and invalidates by prefix', async () => {
  queryCache.clearQueryCache();

  let fetchCount = 0;
  let resolvePending;
  const pendingPromise = new Promise((resolve) => {
    resolvePending = resolve;
  });

  const first = queryCache.fetchWithCache('dashboard:report:daily', async () => {
    fetchCount += 1;
    return pendingPromise;
  });
  const second = queryCache.fetchWithCache('dashboard:report:daily', async () => {
    fetchCount += 1;
    return { stale: true };
  });

  assert.equal(fetchCount, 1);
  resolvePending({ total_income: 500_000 });
  const [r1, r2] = await Promise.all([first, second]);
  assert.deepEqual(r1, { total_income: 500_000 });
  assert.deepEqual(r2, { total_income: 500_000 });

  const cached = queryCache.getCachedEntry('dashboard:report:daily');
  assert.ok(cached);
  assert.equal(cached.isFresh, true);
  assert.deepEqual(cached.data, { total_income: 500_000 });

  // Warm cache hit avoids re-fetching unless force: true is passed
  const warm = await queryCache.fetchWithCache('dashboard:report:daily', async () => {
    fetchCount += 1;
    return { total_income: 999_999 };
  });
  assert.equal(fetchCount, 1);
  assert.deepEqual(warm, { total_income: 500_000 });

  const invalidatedEvents = [];
  const unsubscribe = queryCache.subscribeCache((prefixes) => invalidatedEvents.push(prefixes));
  queryCache.invalidateCache(['dashboard:']);
  unsubscribe();

  assert.equal(invalidatedEvents.length, 1);
  assert.equal(queryCache.getCachedEntry('dashboard:report:daily'), null);
});
