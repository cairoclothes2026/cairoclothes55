import type { SupabaseClient } from '@supabase/supabase-js';
import { sharePublicRead } from './catalog-pending';
import { readCatalog, readProduct, readStore } from './catalog-reader';

// Keep initial client recovery as narrow as the server read. Never download
// unrelated stores, inventory or offers after a failed server render.
export type CatalogScope = 'discovery' | `store:${string}` | `product:${string}`;

export function recoverCatalog(scope: CatalogScope, signal: AbortSignal, client: () => SupabaseClient) {
  return sharePublicRead(scope, signal, shared => {
    if (scope === 'discovery') return readCatalog(client(), scope, shared);
    if (scope.startsWith('product:')) return readProduct(client(), scope.slice('product:'.length), shared);
    return readStore(client(), scope.slice('store:'.length), shared, 'cards');
  });
}
