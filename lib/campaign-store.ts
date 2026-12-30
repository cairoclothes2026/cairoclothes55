import { activeCampaign, DEFAULT_CAMPAIGN, parseCampaign, type HomeCampaign } from '@/lib/home-campaign';

// The application can read and replace one document. It never gets the namespace.
export interface CampaignDocument {
  read(): Promise<string | null>;
  replace(value: string): Promise<void>;
}

export function createCampaignStore(document: CampaignDocument, now = Date.now, deadline = 120) {
  let snapshot: HomeCampaign | undefined;
  let retryAt = 0, staleAt = 0, revision = 0;
  let pending: Promise<void> | undefined;

  function remember(config: HomeCampaign) {
    snapshot = config;
    retryAt = now() + 60_000;
    staleAt = now() + 5 * 60_000;
  }

  async function read() {
    const raw = await document.read();
    if (raw === null) return DEFAULT_CAMPAIGN;
    const config = raw.length <= 1024 && parseCampaign(JSON.parse(raw));
    if (!config) throw new Error('Invalid campaign document');
    return config;
  }

  async function refresh() {
    const seen = revision;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        read(),
        new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), deadline); }),
      ]);
      if (seen !== revision) return;
      if (result) remember(result);
      else retryAt = now() + 15_000;
    } catch {
      if (seen === revision) retryAt = now() + 15_000;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    // Editors must see a real storage error rather than unknowingly replacing a fallback.
    read,
    async save(input: HomeCampaign) {
      const config = parseCampaign(input);
      if (!config) throw new Error('Invalid campaign');
      await document.replace(JSON.stringify(config));
      revision++;
      remember(config);
      return config;
    },
    async visible() {
      if (now() >= retryAt) {
        pending ??= refresh().finally(() => { pending = undefined; });
        await pending;
      }
      return snapshot && now() < staleAt ? activeCampaign(snapshot, now()) : null;
    },
  };
}
