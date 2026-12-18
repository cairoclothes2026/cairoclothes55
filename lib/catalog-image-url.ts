const UNSPLASH_IMAGE_BASE = 'https://images.unsplash.com/';
export const IMAGE_FALLBACK = '/images/product-placeholder.svg';

/** Product photos must come from our own Supabase Storage bucket (or the Unsplash demo host). */
function isTrustedImageHost(source: string) {
  try {
    const url = new URL(source);
    if (url.username || url.password) return false;
    if (url.origin === 'https://images.unsplash.com') return true;
    const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL;
    return Boolean(supabase) && url.origin === new URL(supabase as string).origin
      && url.pathname.startsWith('/storage/v1/object/public/product-images/');
  } catch {
    return false;
  }
}

export function catalogImageUrl(image: string | null | undefined, width: number) {
  const source = image?.trim();
  if (!source) return IMAGE_FALLBACK;

  if (/^https:\/\//i.test(source)) return isTrustedImageHost(source) ? source : IMAGE_FALLBACK;
  if (/^(?:https?:)?\/\//i.test(source)) return IMAGE_FALLBACK;
  if (source.startsWith('/')) return /^\/images\/[a-z0-9_-][a-z0-9_.-]*\.(?:webp|avif|png|jpe?g|svg)$/i.test(source) ? source : IMAGE_FALLBACK;

  // Only the built-in demo catalog uses bare Unsplash IDs. Never send text
  // from an invalid product image field to a third-party host.
  if (!/^photo-\d+-[a-z0-9]+$/i.test(source)) return IMAGE_FALLBACK;
  return `${UNSPLASH_IMAGE_BASE}${source}?auto=format&fit=crop&w=${width}&q=85`;
}
