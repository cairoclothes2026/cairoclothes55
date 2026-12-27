export type CheckId = 'home' | 'catalog' | 'sitemap' | 'stores';
export type CheckResult = { id: CheckId; ms: number; state: 'ok' | 'empty' | 'failed' | 'slow' };
export type Check = { id: CheckId; run: (signal: AbortSignal) => Promise<'ok' | 'empty'> };

// Measurements stay in this administrator's open tab. No visitor telemetry.
export async function runChecks(tasks: Check[], signal: AbortSignal, clock = () => performance.now()): Promise<CheckResult[]> {
  return Promise.all(tasks.map(async ({id, run}): Promise<CheckResult> => {
    const start = clock();
    const duration = () => Math.max(0, Math.round(clock() - start));
    try {
      signal.throwIfAborted();
      const status = await run(signal);
      signal.throwIfAborted();
      const ms = duration();
      return { id, ms, state: status === 'ok' && ms > 3000 ? 'slow' : status };
    } catch {
      // Never expose raw database responses, user details, links or stack traces.
      return { id, ms: duration(), state: 'failed' };
    }
  }));
}

export function checkDocument(id: Exclude<CheckId, 'catalog'>, content: string): 'ok' {
  const valid = id === 'sitemap'
    ? /<sitemapindex\b/.test(content) && content.includes('</sitemapindex>')
      && content.includes('<loc>https://cairoclothes.com/sitemap/pages.xml</loc>')
    : /<html\b/i.test(content) && !/Internal Server Error|Application error:|تعذّر تحميل المنتجات/.test(content)
      && (id === 'home' ? content.includes('id="discover"') : content.includes('المحلات'));
  if (!valid) throw new Error('invalid_document');
  return 'ok';
}

export function percentiles(samples: number[]) {
  const sorted = samples.filter(ms => Number.isFinite(ms) && ms >= 0).sort((a,b) => a-b);
  const at = (q: number) => sorted[Math.ceil(sorted.length * q) - 1];
  return { count: sorted.length, median: sorted.length ? at(.5) : null,
    p95: sorted.length >= 20 ? at(.95) : null, p99: sorted.length >= 100 ? at(.99) : null };
}
