import { createCampaignStore } from '@/lib/campaign-store';

// Plain Next.js has no persistent binding. Keep the normal home and never report a fake save.
// The Workers build resolves this module to ops/silk-19/campaign-provider.js.
async function unavailable(): Promise<never> {
  throw new Error('Campaign storage unavailable');
}
export const campaignStore = createCampaignStore({ read: unavailable, replace: unavailable });
