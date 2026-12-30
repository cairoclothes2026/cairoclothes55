import { env } from 'cloudflare:workers';
import { createCampaignStore } from '@/lib/campaign-store';

// The photo inbox ignores reserved z: keys. Only the server can access this document.
// Resolve the binding inside request handlers, never during worker initialization.
const key = 'z:ui:home:v1';
export const campaignStore = createCampaignStore({
  read: () => env.PHOTO_ALERTS.get(key, { cacheTtl: 60 }),
  replace: value => env.PHOTO_ALERTS.put(key, value),
});
