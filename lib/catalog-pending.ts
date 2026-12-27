import type { CatalogData } from './catalog';

// Public reads only. A page key always includes its complete filter and cursor.
type ReadKey = 'discovery' | 'all' | `store:${string}` | `product:${string}` | `page:${string}` | `compare:${string}`;
type PendingRead = {
  controller: AbortController;
  consumers: number;
  result: Promise<CatalogData>;
};
const pending = new Map<ReadKey, PendingRead>();

export async function sharePublicRead(
  key: ReadKey,
  signal: AbortSignal,
  start: (signal: AbortSignal) => Promise<CatalogData>,
): Promise<CatalogData> {
  signal.throwIfAborted();
  let entry = pending.get(key);
  if (!entry) {
    const controller = new AbortController();
    const result = start(controller.signal).finally(() => {
      if (pending.get(key)?.controller === controller) pending.delete(key);
    });
    entry = { controller, result, consumers: 0 };
    pending.set(key, entry);
  }
  const read = entry;
  read.consumers++;
  let released = false;
  function release() {
    if (released) return;
    released = true;
    if (--read.consumers) return;
    // Let an immediate effect remount take over the same request before aborting it.
    queueMicrotask(() => {
      if (read.consumers === 0 && pending.get(key) === read) {
        pending.delete(key);
        read.controller.abort();
      }
    });
  }
  signal.addEventListener('abort', release, { once: true });
  try {
    const data = await read.result;
    signal.throwIfAborted();
    return data;
  } finally {
    signal.removeEventListener('abort', release);
    release();
  }
}
