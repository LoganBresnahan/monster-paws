/**
 * A per-process cache that answers from its last value and refreshes it behind the caller once it is older
 * than `ttlMs`, so only a key's first request ever waits on `load`. Two waiting callers share one load, and a
 * refresh that fails keeps the old value and tries again on the next request. It holds at most `maxEntries`
 * keys, dropping the least recently used.
 */
export interface StaleCache<T> {
  get(key: string, load: () => Promise<T>): Promise<T>;
  clear(): void;
  readonly size: number;
}

interface Entry<T> {
  value: T;
  at: number;
  refreshing: boolean;
}

export function staleWhileRevalidate<T>({
  ttlMs,
  maxEntries,
  now = Date.now,
  onRefreshError = () => {},
}: {
  ttlMs: number;
  maxEntries: number;
  now?: () => number;
  onRefreshError?: (err: unknown) => void;
}): StaleCache<T> {
  const entries = new Map<string, Entry<T>>();
  const firstLoads = new Map<string, Promise<T>>();

  const store = (key: string, value: T) => {
    entries.delete(key);
    entries.set(key, { value, at: now(), refreshing: false });
    while (entries.size > maxEntries) entries.delete(entries.keys().next().value!);
  };

  return {
    get(key, load) {
      const entry = entries.get(key);
      if (entry) {
        entries.delete(key);
        entries.set(key, entry);
        if (!entry.refreshing && now() - entry.at >= ttlMs) {
          entry.refreshing = true;
          load().then(
            (value) => store(key, value),
            (err: unknown) => {
              entry.refreshing = false;
              onRefreshError(err);
            },
          );
        }
        return Promise.resolve(entry.value);
      }
      const pending = firstLoads.get(key);
      if (pending) return pending;
      const first = load().then(
        (value) => {
          firstLoads.delete(key);
          store(key, value);
          return value;
        },
        (err: unknown) => {
          firstLoads.delete(key);
          throw err;
        },
      );
      firstLoads.set(key, first);
      return first;
    },
    clear() {
      entries.clear();
      firstLoads.clear();
    },
    get size() {
      return entries.size;
    },
  };
}
