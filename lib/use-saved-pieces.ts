'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
type Owner = { profileId: string | null; attempt: number; idsOnly: boolean };
type Snapshot = { owner: Owner; pieces: SavedPiece[]; failed: boolean; failedIds?: ReadonlySet<string> };
type Change = SavedChange & { owner: Owner };
const EMPTY: SavedPiece[] = [];
const NO_ERRORS: ReadonlySet<string> = new Set();

function apply(rows: SavedPiece[], change: SavedChange) {
  return applySaved(rows, change, { product_id: change.productId, product: null });
}

export function useSavedPieces(profileId: string | null, idsOnly = false) {
  const [attempt, setAttempt] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [pending, setPending] = useState<Change[]>([]);
  const [writes] = useState(createSaveQueue);
  // Include the request's identity so A → B → A cannot revive an older A snapshot.
  const owner = useMemo(() => ({ profileId, attempt, idsOnly }), [profileId, attempt, idsOnly]);
  const current = snapshot?.owner === owner ? snapshot : undefined;
  const activeOwner = useRef<Owner | null>(null);
  useLayoutEffect(() => {
    activeOwner.current = owner;
    return () => { activeOwner.current = null; };
  }, [owner]);

  useEffect(() => {
    if (!profileId) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load(id: string) {
      try {
        await writes.wait(id);
        signal.throwIfAborted();
        const db = createSupabaseBrowserClient();
        const rows = new Map<string, SavedPiece>();
        const fields = idsOnly ? 'product_id'
          : 'product_id, product:products(id,name_ar,name_en,images,price_egp,discount_percent,store_id,store:stores!products_store_id_fkey(whatsapp,phone))';
        // The home grid needs just the ID set. Full cards use one joined read
        // per page on the favorites screen, never a request per saved product.
        for (let start = 0; ; ) {
          const query = db.from('favorites').select(fields).eq('profile_id', id);
          if (!idsOnly) query.order('created_at', { ascending: false });
          const { data, error } = await query.order('product_id').range(start, start + 499)
            .abortSignal(signal).overrideTypes<SavedPiece[], { merge: false }>();
          signal.throwIfAborted();
          if (error || !data) throw error;
          for (const row of data) rows.set(row.product_id, { ...row, product: row.product ?? null });
          if (data.length < 500) break;
          start += data.length;
        }
        setSnapshot({ owner, pieces: [...rows.values()], failed: false });
      } catch {
        if (!signal.aborted) setSnapshot({ owner, pieces: [], failed: true });
      }
    }
    void load(profileId);
    return () => controller.abort();
  }, [profileId, idsOnly, owner, writes]);

  async function setSaved(productId: string, save: boolean) {
    if (!profileId || !current || current.failed || activeOwner.current !== owner) return false;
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
    if (!task) return false;
    const change = { owner, productId, save };
    setPending(items => [...items, change]);
    setSnapshot(value => {
      if (value?.owner !== owner || !value.failedIds?.has(productId)) return value;
      const failedIds = new Set(value.failedIds);
      failedIds.delete(productId);
      return { ...value, failedIds };
    });
    try {
      await task;
      // A response for a previous account must never animate the current grid.
      if (activeOwner.current !== owner) return false;
      setSnapshot(value => value?.owner === owner ? { ...value, pieces: apply(value.pieces, change) } : value);
      return true;
    } catch {
      setSnapshot(value => value?.owner === owner
        ? { ...value, failedIds: new Set(value.failedIds).add(productId) }
        : value);
      return false;
    } finally {
      setPending(items => items.filter(item => item !== change));
    }
  }

  // A rejected change drops out of the overlay without rolling back other saves.
  const active = pending.filter(change => change.owner === owner);
  const pieces = active.reduce(apply, current?.pieces ?? EMPTY);
  const failedIds = current?.failedIds ?? NO_ERRORS;

  return {
    pieces,
    loading: Boolean(profileId && !current),
    loadError: current?.failed ?? false,
    writeError: failedIds.size > 0,
    failedIds,
    pendingIds: new Set(active.map(change => change.productId)),
    retry: () => setAttempt(value => value + 1),
    setSaved,
  };
}
