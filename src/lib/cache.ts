import type { Language } from './language';

const dbName = 'ooze-cache';
const dbVersion = 1;
const storeName = 'pages';

export const maxCachedPages = 100;
export const cacheTtlMs = 7 * 24 * 60 * 60 * 1000;

export interface PageCacheRecord {
  key: string;
  updatedAt: number;
  entries: Record<string, string>;
}

export interface CacheStore {
  touch(key: string, now: number, ttlMs: number): Promise<Record<string, string>>;
  merge(
    key: string,
    entries: Record<string, string>,
    now: number,
    ttlMs: number,
    maxPages: number,
  ): Promise<void>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
}

export function cacheKey(url: string, target: Language) {
  return `${target}\n${url.split('#')[0]!}`;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function finish(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function createIndexedDbStore(): CacheStore {
  let dbPromise: Promise<IDBDatabase> | undefined;

  function openDb() {
    if (!dbPromise) {
      dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(dbName, dbVersion);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (db.objectStoreNames.contains(storeName)) db.deleteObjectStore(storeName);
          const store = db.createObjectStore(storeName, { keyPath: 'key' });
          store.createIndex('updatedAt', 'updatedAt');
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onversionchange = () => {
            db.close();
            dbPromise = undefined;
          };
          resolve(db);
        };
        req.onerror = () => {
          dbPromise = undefined;
          reject(req.error);
        };
      });
    }
    return dbPromise;
  }

  return {
    async touch(key, now, ttlMs) {
      const db = await openDb();
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const record = await request(store.get(key) as IDBRequest<PageCacheRecord | undefined>);
      if (!record) {
        await finish(tx);
        return {};
      }
      if (now - record.updatedAt > ttlMs) {
        store.delete(key);
        await finish(tx);
        return {};
      }
      store.put({ ...record, updatedAt: now });
      await finish(tx);
      return record.entries;
    },
    async merge(key, entries, now, ttlMs, maxPages) {
      const db = await openDb();
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const existing = await request(store.get(key) as IDBRequest<PageCacheRecord | undefined>);
      const base = existing && now - existing.updatedAt <= ttlMs ? existing.entries : {};
      store.put({ key, updatedAt: now, entries: { ...base, ...entries } });

      const total = await request(store.count());
      let overflow = total - maxPages;
      if (overflow > 0) {
        const index = store.index('updatedAt');
        await new Promise<void>((resolve, reject) => {
          const cursorReq = index.openCursor();
          cursorReq.onsuccess = () => {
            const cursor = cursorReq.result;
            if (!cursor || overflow <= 0) return resolve();
            cursor.delete();
            overflow--;
            cursor.continue();
          };
          cursorReq.onerror = () => reject(cursorReq.error);
        });
      }
      await finish(tx);
    },
    async delete(key) {
      const db = await openDb();
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      await finish(tx);
    },
    async clear() {
      const db = await openDb();
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).clear();
      await finish(tx);
    },
  };
}

export function createPageCache(
  store: CacheStore,
  options: { maxPages?: number; ttlMs?: number; now?: () => number } = {},
) {
  const maxPages = options.maxPages ?? maxCachedPages;
  const ttlMs = options.ttlMs ?? cacheTtlMs;
  const now = options.now ?? (() => Date.now());

  return {
    read(url: string, target: Language): Promise<Record<string, string>> {
      return store.touch(cacheKey(url, target), now(), ttlMs);
    },
    async write(url: string, target: Language, entries: Record<string, string>): Promise<void> {
      if (!Object.keys(entries).length) return;
      await store.merge(cacheKey(url, target), entries, now(), ttlMs, maxPages);
    },
    async remove(url: string, target: Language): Promise<void> {
      await store.delete(cacheKey(url, target));
    },
    async clear(): Promise<void> {
      await store.clear();
    },
  };
}

export const pageCache = createPageCache(createIndexedDbStore());
