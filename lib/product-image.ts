export const productImageBucket = 'product-images';
export const productImageMaxBytes = 5 * 1024 * 1024;
const productImageTargetBytes = 350 * 1024;
const productImageMaxDimension = 1400;

/** True when `url` is a public object inside this store's folder of the product-images bucket. */
export function isOwnStoreImage(url: string, storeId: string) {
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabase) return false;
  try {
    const parsed = new URL(url);
    return parsed.origin === new URL(supabase).origin
      && parsed.pathname.startsWith(`/storage/v1/object/public/${productImageBucket}/${storeId}/`)
      && !parsed.search && !parsed.hash;
  } catch {
    return false;
  }
}

export function productImageExtension(image: Blob) {
  if (image.size < 1 || image.size > productImageMaxBytes) return null;
  switch (image.type) {
    case 'image/jpeg': return 'jpg';
    case 'image/png': return 'png';
    case 'image/webp': return 'webp';
    default: return null;
  }
}

/** Resize and encode product photos in the browser before upload. */
export async function compressProductImage(file: File): Promise<File> {
  if (!productImageExtension(file)) throw new Error('invalid_image');
  if (typeof createImageBitmap !== 'function') return file;

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('invalid_image');
  }

  const canvas = document.createElement('canvas');
  try {
    const scale = Math.min(1, productImageMaxDimension / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.width = width;
    canvas.height = height;
    try {
      const context = canvas.getContext('2d');
      if (!context) return file;
      if (scale < 1) context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, width, height);
    } finally {
      // The phone camera's decoded bitmap can dwarf the resized canvas.
      // Release it before waiting for any WebP encodes.
      bitmap.close();
    }

    let smallest: Blob = file;
    for (const quality of [0.82, 0.72, 0.62, 0.52]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
      if (!blob?.size || blob.type !== 'image/webp') break;
      if (blob.size < smallest.size) smallest = blob;
      if (smallest.size <= productImageTargetBytes) break;
    }
    if (smallest === file) return file;
    return new File([smallest], `${file.name.replace(/\.[^.]+$/, '')}.webp`, { type: 'image/webp', lastModified: file.lastModified });
  } finally {
    canvas.width = canvas.height = 0;
  }
}
