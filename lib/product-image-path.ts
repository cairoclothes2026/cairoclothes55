const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function isProductImageId(id: string) {
  return typeof id === 'string' && uuid.test(id);
}

// One policy for edits, catalog links and the server-side read. Do not parse
// the supplied image as a URL: rebuild it from the trusted project and two IDs.
export function storageImageUrl(image: string | undefined, storeId?: string): string | undefined {
  const configured = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!configured || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(configured)
    || typeof image !== 'string' || image.length > 512) return;
  const prefix = configured.replace(/\/$/, '') + '/storage/v1/object/public/product-images/';
  if (!image.startsWith(prefix)) return;
  const [folder, file] = image.slice(prefix.length).split('/');
  if (!isProductImageId(folder) || (storeId !== undefined && folder !== storeId) || !file) return;
  const [key, ext] = file.split('.');
  if (!isProductImageId(key) || !/^(?:jpg|jpeg|png|webp)$/.test(ext)) return;
  const canonical = prefix + folder + '/' + key + '.' + ext;
  return image === canonical ? canonical : undefined;
}

export function productImagePath(id: string, image: string | undefined, storeId?: string): string | undefined {
  if (isProductImageId(id) && storageImageUrl(image, storeId)) return `/media/products/${id}`;
}

/** True when `url` is a public object inside this store's folder of the product-images bucket. */
export function isOwnStoreImage(url: string, storeId: string) {
  return isProductImageId(storeId) && storageImageUrl(url, storeId) !== undefined;
}
