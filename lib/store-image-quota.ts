/** Counts slots on all of a store's listings, including temporarily unavailable ones. */
export const storeImageLimit = 20;

export function countListingImages(products: ReadonlyArray<{ images: readonly string[] | null }>) {
  return products.reduce((total, product) => total + (product.images?.length ?? 0), 0);
}

/** Replacing the first image must not silently remove the rest of a gallery. */
export function replacePrimaryImage(previous: readonly string[], url: string) {
  return [url, ...previous.slice(1)];
}
