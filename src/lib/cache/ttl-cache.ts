type Entry = { at: number; value?: unknown; pending?: Promise<unknown> };
const store: Map<string, Entry> = ((globalThis as { __finekartsTtl?: Map<string, Entry> }).__finekartsTtl ??= new Map());

/**
 * Keeps the result of a read for a short time in this server instance, so every page view does not repeat the same
 * database reads. Simultaneous callers share one read. A failed read is never kept. Public content only.
 */
export async function ttlCached<T>(key: string, ttlMs: number, read: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = store.get(key);
  if (hit?.pending) return hit.pending as Promise<T>;
  if (hit && "value" in hit && now - hit.at < ttlMs) return hit.value as T;
  const pending = read().then(
    (value) => {
      store.set(key, { at: Date.now(), value });
      return value;
    },
    (error) => {
      store.delete(key);
      throw error;
    },
  );
  store.set(key, { at: now, pending });
  return pending;
}

export function clearTtlCache(prefix = "") {
  for (const k of [...store.keys()]) if (k.startsWith(prefix)) store.delete(k);
}
