// Short-lived, memory-only, one-account cache. No persistent health storage.
export function createSnapshotCache<T>(ttl = 30000) {
  let entry: { userId: string; expires: number; value?: T; pending?: Promise<T> } | undefined;
  return {
    clear(userId?: string) { if (!userId || entry?.userId === userId) entry = undefined; },
    read(userId: string, loader: () => Promise<T>, preferCached = false): Promise<T> {
      if (entry?.userId === userId) {
        if (entry.pending) return entry.pending;
        if (preferCached && entry.value !== undefined && entry.expires > Date.now()) return Promise.resolve(entry.value);
      }
      const current: NonNullable<typeof entry> = { userId, expires: 0 };
      entry = current;
      current.pending = loader().then((value) => {
        if (entry === current) { current.value = value; current.expires = Date.now() + ttl; }
        return value;
      }).finally(() => { current.pending = undefined; });
      return current.pending;
    },
  };
}
