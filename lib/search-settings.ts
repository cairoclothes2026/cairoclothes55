'use client';

import { useSyncExternalStore } from 'react';
import { createSupabaseBrowserClient, isSupabaseConfigured } from './supabase';

export type SearchSettings = { weekly_limit: boolean; hide_guest_search: boolean };
const fields = 'weekly_limit,hide_guest_search';

// Coalesce focus + visibility refresh, never cache a settled permissions decision.
let pendingRead: Promise<SearchSettings> | undefined;
export function readSearchSettings(): Promise<SearchSettings> {
  if (pendingRead) return pendingRead;
  const job = fetchSettings().finally(() => { if (pendingRead === job) pendingRead = undefined; });
  pendingRead = job;
  return job;
}

async function fetchSettings(): Promise<SearchSettings> {
  const { data, error } = await createSupabaseBrowserClient().from('catalog_search_settings').select(fields).eq('id', 1).abortSignal(AbortSignal.timeout(10000)).single();
  if (error || !data) throw new Error('settings_unavailable');
  return data;
}

export async function saveSearchSetting(key: keyof SearchSettings, value: boolean): Promise<SearchSettings> {
  const { data, error } = await createSupabaseBrowserClient().from('catalog_search_settings')
    .update({ [key]: value }).eq('id', 1).select(fields).single();
  if (error || !data) throw new Error('settings_not_saved');
  window.dispatchEvent(new CustomEvent('search-settings-changed', { detail: data }));
  return data;
}

type Snapshot = { settings: SearchSettings | null; failed: boolean };
const listeners = new Set<() => void>();
const empty = { settings: null, failed: false };
let snapshot: Snapshot = empty;
let stop: (() => void) | undefined;

export function refreshDelay(failures: number, jitter = Math.random()) {
  return Math.round((120000 + 40000 * (jitter - .5)) * 2 ** Math.min(3, failures));
}

function watch() {
  let generation = 0, failures = 0, running = false, nextTry = 0;
  let timer: ReturnType<typeof setTimeout>;
  function publish(value: Snapshot) {
    snapshot = value;
    for (const listener of listeners) listener();
    clearTimeout(timer);
    const delay = refreshDelay(failures);
    nextTry = Date.now() + (failures ? delay : 3000);
    timer = setTimeout(refresh, delay);
  }
  async function refresh() {
    if (document.hidden || running || Date.now() < nextTry) return;
    running = true;
    const id = ++generation;
    try {
      const settings = await readSearchSettings();
      if (id !== generation) return;
      failures = 0;
      publish({ settings, failed: false });
    } catch {
      if (id !== generation) return;
      failures++;
      publish({ ...snapshot, failed: true });
    } finally {
      if (id === generation) running = false;
    }
  }
  function onChange(event: Event) {
    generation++;
    running = false;
    pendingRead = undefined;
    nextTry = failures = 0;
    if (event instanceof CustomEvent && event.detail) publish({ settings: event.detail, failed: false });
    else void refresh();
  }
  window.addEventListener('focus', refresh);
  window.addEventListener('search-settings-changed', onChange);
  document.addEventListener('visibilitychange', refresh);
  void refresh();
  return () => {
    generation++;
    clearTimeout(timer);
    window.removeEventListener('focus', refresh);
    window.removeEventListener('search-settings-changed', onChange);
    document.removeEventListener('visibilitychange', refresh);
  };
}

function subscribe(listener: () => void) {
  if (!isSupabaseConfigured()) return () => {};
  listeners.add(listener);
  stop ??= watch();
  return () => {
    listeners.delete(listener);
    if (!listeners.size) { stop?.(); stop = undefined; snapshot = empty; }
  };
}

export function useSearchSettings() {
  return useSyncExternalStore(subscribe, () => snapshot, () => empty);
}
