export const CAMPAIGN_TILES = ['men', 'women', 'kids', 'stores'] as const;
export const CAMPAIGN_TEMPLATES = ['discover', 'season', 'family'] as const;
export const CAMPAIGN_PALETTES = ['ink', 'cream', 'orange'] as const;

export type HomeCampaign = {
  version: 1;
  enabled: boolean;
  template: typeof CAMPAIGN_TEMPLATES[number];
  palette: typeof CAMPAIGN_PALETTES[number];
  startsAt: string | null;
  endsAt: string | null;
  tiles: typeof CAMPAIGN_TILES[number][];
};

export const DEFAULT_CAMPAIGN: HomeCampaign = {
  version: 1, enabled: false, template: 'discover', palette: 'ink',
  startsAt: null, endsAt: null, tiles: ['men', 'women', 'kids'],
};

function allowed<T extends string>(values: readonly T[], value: unknown): value is T {
  return values.some(item => item === value);
}

function validTime(value: unknown): value is string | null {
  return value === null || (typeof value === 'string' && value.length === 24 &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value);
}

// Only data selectors cross the wire. Text, images, URLs and styles live in the application.
export function parseCampaign(input: unknown): HomeCampaign | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const keys = Object.keys(input);
  if (keys.length !== 7 || !keys.every(key => Object.hasOwn(DEFAULT_CAMPAIGN, key))) return null;
  const { version, enabled, template, palette, startsAt, endsAt, tiles } = input as Record<string, unknown>;
  if (version !== 1 || typeof enabled !== 'boolean' ||
    !allowed(CAMPAIGN_TEMPLATES, template) || !allowed(CAMPAIGN_PALETTES, palette) ||
    !validTime(startsAt) || !validTime(endsAt) || (startsAt && endsAt && startsAt >= endsAt) ||
    !Array.isArray(tiles) || tiles.length < 1 || tiles.length > 3) return null;
  const ordered: HomeCampaign['tiles'] = [];
  for (const tile of tiles) {
    if (!allowed(CAMPAIGN_TILES, tile) || ordered.includes(tile)) return null;
    ordered.push(tile);
  }
  return { version, enabled, template, palette, startsAt, endsAt, tiles: ordered };
}

export function activeCampaign(config: HomeCampaign, now: number): HomeCampaign | null {
  const campaign = parseCampaign(config);
  if (!campaign?.enabled || !Number.isFinite(now) ||
    (campaign.startsAt && now < Date.parse(campaign.startsAt)) ||
    (campaign.endsAt && now >= Date.parse(campaign.endsAt))) return null;
  return campaign;
}
