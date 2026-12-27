import type { SupabaseClient } from '@supabase/supabase-js';
import { sharePublicRead } from './catalog-pending';
import { readCatalog, readStore } from './catalog-reader';

// Keep initial client recovery as narrow as the server read. Never download
// unrelated stores, inventory or offers after a failed server render.
export type CatalogScope = 'discovery' | `store:${string}`;

export function recoverCatalog(scope: CatalogScope, signal: AbortSignal, client: () => SupabaseClient) {
  return sharePublicRead(scope, signal, shared => scope === 'discovery'
    ? readCatalog(client(), scope, shared)
    : readStore(client(), scope.slice('store:'.length), shared));
}
