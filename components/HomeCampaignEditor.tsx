'use client';

import { lazy, Suspense } from 'react';
import type { Locale } from '@/lib/catalog';

const Editor = lazy(() => import('./HomeCampaignForm').catch(() => ({
  default: function LoadError({ locale }: { locale: Locale }) {
    return <p role="alert">{locale === 'ar'
      ? 'تعذّر تحميل محرر الواجهة. حدّث الصفحة وحاول مرة أخرى.'
      : 'Could not load the editor. Reload this page and try again.'}</p>;
  },
})));

export function HomeCampaignEditor({ locale }: { locale: Locale }) {
  return (
    <Suspense fallback={<p role="status">{locale === 'ar' ? 'جارٍ تحميل المحرر…' : 'Loading editor…'}</p>}>
      <Editor locale={locale} />
    </Suspense>
  );
}
