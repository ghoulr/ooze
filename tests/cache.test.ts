import { expect, test } from 'bun:test';
import { createPageCache, type CacheStore, type PageCacheRecord } from '../src/lib/cache';

function memoryStore(): CacheStore {
  const records = new Map<string, PageCacheRecord>();
  return {
    async touch(key, now, ttlMs) {
      const record = records.get(key);
      if (!record) return {};
      if (now - record.updatedAt > ttlMs) {
        records.delete(key);
        return {};
      }
      records.set(key, { ...record, updatedAt: now });
      return record.entries;
    },
    async merge(key, entries, now, ttlMs, maxPages) {
      const existing = records.get(key);
      const base = existing && now - existing.updatedAt <= ttlMs ? existing.entries : {};
      records.set(key, { key, updatedAt: now, entries: { ...base, ...entries } });
      if (records.size > maxPages) {
        const oldest = [...records.values()].sort((a, b) => a.updatedAt - b.updatedAt);
        for (const item of oldest.slice(0, records.size - maxPages)) records.delete(item.key);
      }
    },
    async delete(key) {
      records.delete(key);
    },
    async clear() {
      records.clear();
    },
  };
}

test('caches entries by URL without hash and target language, merging incremental writes', async () => {
  const cache = createPageCache(memoryStore());
  await cache.write('https://example.org/post#top', 'zh-CN', { Hello: '你好' });
  await cache.write('https://example.org/post#section', 'zh-CN', { World: '世界' });
  await cache.write('https://example.org/post', 'ja', { Hello: 'こんにちは' });

  expect(await cache.read('https://example.org/post', 'zh-CN')).toEqual({ Hello: '你好', World: '世界' });
  expect(await cache.read('https://example.org/post', 'ja')).toEqual({ Hello: 'こんにちは' });

  await cache.remove('https://example.org/post#bottom', 'zh-CN');
  expect(await cache.read('https://example.org/post', 'zh-CN')).toEqual({});
  expect(await cache.read('https://example.org/post', 'ja')).toEqual({ Hello: 'こんにちは' });

  await cache.clear();
  expect(await cache.read('https://example.org/post', 'ja')).toEqual({});
});

test('expires stale entries by TTL and evicts least-recently-used pages past the limit', async () => {
  let clock = 1_000;
  const cache = createPageCache(memoryStore(), { maxPages: 2, ttlMs: 5_000, now: () => clock });

  await cache.write('https://example.org/a', 'zh-CN', { A: '甲' });
  clock += 100;
  await cache.write('https://example.org/b', 'zh-CN', { B: '乙' });
  clock += 100;
  // Touch /a so /b becomes the least-recently-used page.
  expect(await cache.read('https://example.org/a', 'zh-CN')).toEqual({ A: '甲' });
  clock += 100;
  await cache.write('https://example.org/c', 'zh-CN', { C: '丙' });

  expect(await cache.read('https://example.org/b', 'zh-CN')).toEqual({});
  expect(await cache.read('https://example.org/a', 'zh-CN')).toEqual({ A: '甲' });
  expect(await cache.read('https://example.org/c', 'zh-CN')).toEqual({ C: '丙' });

  clock += 6_000;
  expect(await cache.read('https://example.org/a', 'zh-CN')).toEqual({});
});
