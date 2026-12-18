const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function isProductImageId(id: string) {
  return uuid.test(id);
}

// Only accept the exact layout written by the merchant upload handler. The
// browser never supplies a Storage path to the media endpoint.
export function productImagePath(id: string, image: string | undefined, storeId?: string): string | undefined {
  const configured = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!configured || !isProductImageId(id) || !image) return;
  try {
    const origin = new URL(configured);
    if (origin.protocol !== 'https:' || origin.username || origin.password) return;
    const prefix = `${origin.origin}/storage/v1/object/public/product-images/`;
    if (!image.startsWith(prefix)) return;
    const [folder, file, extra] = image.slice(prefix.length).split('/');
    if (!uuid.test(folder) || (storeId !== undefined && folder !== storeId) || !file || extra !== undefined) return;
    const [key, ext, suffix] = file.split('.');
    if (!uuid.test(key) || !/^(?:jpg|jpeg|png|webp)$/.test(ext) || suffix !== undefined) return;
    return `/media/products/${id}`;
  } catch {
    return;
  }
}
