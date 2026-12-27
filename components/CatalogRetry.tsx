'use client';

import { useEffect, useState } from 'react';
import styles from './CatalogRetry.module.css';

const copy = {
  product: ['تعذّر تحميل القطعة.', 'This item could not be loaded.'],
  products: ['تعذّر تحميل القطع.', 'These items could not be loaded.'],
  stores: ['تعذّر تحميل المحلات.', 'Stores could not be loaded.'],
  store: ['تعذّر تحميل بيانات المحل.', 'This store could not be loaded.'],
};

export function CatalogRetry({ar, resource, retry}: {
  ar: boolean; resource: keyof typeof copy; retry?: () => void;
}) {
  const [offline, setOffline] = useState(false);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);
  // Only GET pages use reload. Keep query, page, language and fragment intact.
  function attempt() {
    if (pending) return;
    if (retry) return retry();
    setPending(true);
    window.location.reload();
  }
  return <div className={styles.retry} dir={ar ? 'rtl' : 'ltr'} data-catalog-retry={resource}>
    <span role="alert">{offline
      ? (ar ? 'الاتصال بالإنترنت مقطوع. اتصل بالإنترنت وحاول تاني.' : 'You’re offline. Reconnect and try again.')
      : copy[resource][ar ? 0 : 1]}</span>
    <button type="button" disabled={pending} onClick={attempt}>
      {pending ? (ar ? 'جارٍ التحميل…' : 'Loading…') : (ar ? 'إعادة المحاولة' : 'Try again')}
    </button>
  </div>;
}
