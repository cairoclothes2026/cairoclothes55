export type SavedChange = { productId: string; save: boolean };
export type SavedRecord = { product_id: string; product?: unknown };

export function applySaved<T extends SavedRecord>(rows: T[], change: SavedChange, placeholder: T): T[] {
  const has = rows.some(item => item.product_id === change.productId);
  if (change.save === has) return rows;
  return change.save ? [placeholder, ...rows] : rows.filter(item => item.product_id !== change.productId);
}

// A double click on one product cannot race a write to that product. A slow
// save must never block a different product, or a different account.
export function createSaveQueue() {
  const pending = new Map<string, Map<string, Promise<void>>>();
  return {
    wait(profileId: string) {
      return Promise.allSettled(pending.get(profileId)?.values() ?? []);
    },
    start(profileId: string, productId: string, write: () => Promise<void>) {
      const saves = pending.get(profileId) ?? new Map<string, Promise<void>>();
      if (saves.has(productId)) return null;
      const task = Promise.resolve().then(write).finally(() => {
        saves.delete(productId);
        if (!saves.size) pending.delete(profileId);
      });
      saves.set(productId, task);
      pending.set(profileId, saves);
      return task;
    },
  };
}
