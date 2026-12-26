export const applicationIdPattern = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

// Keep an unresolved form retryable in this tab even after a reload. Browser
// storage only receives a digest and a random UUID, never merchant details.
const pending = new Map<string, string>();

export function storeApplicationIntent(account: string, payload: Record<string, string | boolean>) {
  const fields = Object.entries(payload).map(([field, value]) => [field, typeof value === 'string' ? value.trim() : value]);
  return pendingFormIntent('application', account, fields);
}

export async function pendingFormIntent(scope: 'application' | 'product', account: string, fields: unknown) {
  const input = new TextEncoder().encode(JSON.stringify([account, fields]));
  const digest = await crypto.subtle.digest('SHA-256', input);
  const key = 'cc.store.' + scope + '.' + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  let id = pending.get(key);
  if (!id) {
    try {
      const saved = sessionStorage.getItem(key);
      if (saved && applicationIdPattern.test(saved)) id = saved;
    } catch { /* Private browsing may block storage. */ }
    id ??= crypto.randomUUID();
    pending.set(key, id);
    try { sessionStorage.setItem(key, id); } catch { /* The in-memory key still works. */ }
  }
  return {
    id,
    complete() {
      if (pending.get(key) !== id) return;
      pending.delete(key);
      try { sessionStorage.removeItem(key); } catch { /* Storage is optional. */ }
    },
  };
}
