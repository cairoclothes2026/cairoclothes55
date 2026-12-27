'use client';

import { useEffect, useMemo, useState } from 'react';
import { applySaved, createSaveQueue, type SavedChange } from './saved-pieces-state';
import { createSupabaseBrowserClient } from '@/lib/supabase';

type SavedProduct = {
  id: string;
  name_ar: string;
  name_en: string;
  images: string[] | null;
  price_egp: number;
  discount_percent: number;
  store_id: string;
  store?: { whatsapp: string | null; phone: string | null } | null;
};

type SavedPiece = { product_id: string; product: SavedProduct | null };
type Owner = { profileId: string | null; idsOnly: boolean };
type Snapshot = { owner: Owner; pieces: SavedPiece[]; failed: boolean; more: boolean; busy?: boolean };
type Change = SavedChange & { owner: Owner };
const EMPTY: SavedPiece[] = [];

function apply(rows: SavedPiece[], change: SavedChange) {
  return applySaved(rows, change, { product_id: change.productId, product: null });
}

export function useSavedPieces(profileId: string | null, idsOnly = false) {
  const [request, setRequest] = useState<Pick<Snapshot, 'owner' | 'pieces'>>();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [pending, setPending] = useState<Change[]>([]);
  const [failedWrite, setFailedWrite] = useState<Change | null>(null);
  const [writes] = useState(createSaveQueue);
  // Include the request's identity so A → B → A cannot revive an older A snapshot.
  const owner = useMemo(() => ({ profileId, idsOnly }), [profileId, idsOnly]);
  const current = snapshot?.owner === owner ? snapshot : undefined;

  useEffect(() => {
    if (!profileId) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load(id: string) {
      // A failed page resumes at the last successful batch for this owner only.
      const seed = request?.owner === owner ? request.pieces : EMPTY;
      const rows = new Map(seed.map(piece => [piece.product_id, piece]));
      const size = idsOnly ? 500 : 24;
      try {
        await writes.wait(id);
        signal.throwIfAborted();
        const db = createSupabaseBrowserClient();
        const fields = idsOnly ? 'product_id'
          : 'product_id, product:products(id,name_ar,name_en,images,price_egp,discount_percent,store_id,store:stores!products_store_id_fkey(whatsapp,phone))';
        // The home grid needs just the ID set. Full cards use one joined read
        // per page on the favorites screen, never a request per saved product.
        for (let start = seed.length; ; ) {
          const query = db.from('favorites').select(fields).eq('profile_id', id);
          if (!idsOnly) query.order('created_at', { ascending: false });
          const { data, error } = await query.order('product_id').range(start, start + size - 1)
            .abortSignal(signal).overrideTypes<SavedPiece[], { merge: false }>();
          signal.throwIfAborted();
          if (error || !data) throw error;
          for (const row of data) rows.set(row.product_id, { ...row, product: row.product ?? null });
          if (!idsOnly || data.length < size) {
            setSnapshot({ owner, pieces: [...rows.values()], failed: false, more: data.length === size });
            return;
          }
          start += data.length;
        }
      } catch {
        if (!signal.aborted) setSnapshot({ owner, pieces: [...rows.values()], failed: true, more: true });
      }
    }
    void load(profileId);
    return () => controller.abort();
  }, [profileId, idsOnly, owner, writes, request]);

  async function setSaved(productId: string, save: boolean) {
    if (!profileId || !current || current.busy || (idsOnly && current.failed)) return;
    const task = writes.start(profileId, productId, async () => {
      const favorites = createSupabaseBrowserClient().from('favorites');
      const result = save
        ? await favorites.upsert({ profile_id: profileId, product_id: productId }, {
            onConflict: 'profile_id,product_id',
            ignoreDuplicates: true,
          })
        : await favorites.delete().eq('profile_id', profileId).eq('product_id', productId);
      if (result.error) throw result.error;
    });
    if (!task) return;
    const change = { owner, productId, save };
    setPending(items => [...items, change]);
    setFailedWrite(null);
    try {
      await task;
      setSnapshot(value => value?.owner === owner ? { ...value, pieces: apply(value.pieces, change) } : value);
    } catch {
      setFailedWrite(change);
    } finally {
      setPending(items => items.filter(item => item !== change));
    }
  }

  // A rejected change drops out of the overlay without rolling back other saves.
  const active = pending.filter(change => change.owner === owner);
  const pieces = active.reduce(apply, current?.pieces ?? EMPTY);

  function nextPage() {
    if (!current || !current.more || current.busy || active.length) return;
    setSnapshot({ ...current, busy: true, failed: false });
    setRequest({ owner, pieces: current.pieces });
  }

  return {
    pieces,
    hasMore: Boolean(current?.more && !current.failed && !idsOnly),
    loadMore: nextPage,
    loading: Boolean(profileId && (!current || current.busy)),
    loadError: current?.failed ?? false,
    writeError: failedWrite?.owner === owner,
    failedId: failedWrite?.owner === owner ? failedWrite.productId : undefined,
    pendingIds: new Set(active.map(change => change.productId)),
    retry: nextPage,
    setSaved,
  };
}
