/** Counts slots on all of a store's listings, including temporarily unavailable ones. */
export const storeImageLimit = 20;
export const storeFileLimit = storeImageLimit + 2;
export type PhotoSummary = { stored: number; unlinked: number; review: number };

export function parsePhotoSummary(value: unknown): PhotoSummary | null {
  if (!value || typeof value !== 'object') return null;
  const { stored, unlinked, review } = value as PhotoSummary;
  if (![stored, unlinked, review].every(Number.isSafeInteger) || review < 0 || review > unlinked || unlinked > stored) return null;
  return { stored, unlinked, review };
}

// Per worker instance, in addition to (not instead of) the database write quotas.
export function uploadAdmission(limit = 2) {
  let active = 0;
  return () => {
    if (active >= limit) return null;
    active++;
    let released = false;
    return () => {
      if (!released) active--;
      released = true;
    };
  };
}

export function countListingImages(products: ReadonlyArray<{ images: readonly string[] | null }>) {
  return products.reduce((total, product) => total + (product.images?.length ?? 0), 0);
}

/** Replacing the first image must not silently remove the rest of a gallery. */
export function replacePrimaryImage(previous: readonly string[], url: string) {
  return [url, ...previous.slice(1)];
}
