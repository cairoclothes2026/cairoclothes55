export const productImageBucket = 'product-images';
export const productImageMaxBytes = 5 * 1024 * 1024;
const productImageSourceMaxBytes = 20 * 1024 * 1024;
const productImageTargetBytes = 310 * 1024;
const productImageMaxDimension = 1400;
const qualities = [0.82, 0.72, 0.62, 0.52];

function imageExtensionWithinLimit(image: Blob, maxBytes: number) {
  if (image.size < 1 || image.size > maxBytes) return null;
  switch (image.type) {
    case 'image/jpeg': return 'jpg';
    case 'image/png': return 'png';
    case 'image/webp': return 'webp';
    default: return null;
  }
}

/** Validate the file sent to the server, including uncompressed fallbacks. */
export function productImageExtension(image: Blob) {
  return imageExtensionWithinLimit(image, productImageMaxBytes);
}

// Do not decode several phone-camera bitmaps at once. The four slots
// include the current photo. A failed job must not block the next one.
let queued = 0;
let previous = Promise.resolve();

function checkedUpload(file: File) {
  if (!productImageExtension(file)) throw new Error('invalid_image');
  return file;
}

/** Resize and encode product photos in the browser before upload. */
export async function compressProductImage(file: File): Promise<File> {
  if (!imageExtensionWithinLimit(file, productImageSourceMaxBytes)) throw new Error('invalid_image');
  if (typeof createImageBitmap !== 'function') return checkedUpload(file);
  if (queued >= 4) throw new Error('image_queue_full');
  queued++;
  const job = previous.then(() => encodeProductImage(file)).then(checkedUpload);
  const release = () => { queued--; };
  previous = job.then(release, release);
  return job;
}

function webpFile(file: File, blob: Blob) {
  return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.webp`, { type: 'image/webp', lastModified: file.lastModified });
}

// null means no smaller file. undefined means the worker could not encode
// this photo and we should try the browser's HTML canvas instead.
function encodeOffThread(file: File) {
  return new Promise<Blob | null | undefined>(resolve => {
    let worker: Worker | undefined;
    const timeout = setTimeout(() => finish(undefined), 15000);
    function finish(value: Blob | null | undefined) {
      clearTimeout(timeout);
      worker?.terminate();
      resolve(value);
    }
    try {
      worker = new Worker('/product-photo-worker.js');
      worker.onmessage = ({ data }) => finish(data);
      worker.onmessageerror = worker.onerror = () => finish(undefined);
      worker.postMessage({ file, qualities, dimension: productImageMaxDimension, target: productImageTargetBytes });
    } catch {
      finish(undefined);
    }
  });
}

// Probe only a small prefix before allocating a full camera bitmap. An incomplete
// or unusual header still goes to the codec and the server's structural checks.
async function checkCanvasBudget(file: File) {
  const view = new DataView(await file.slice(0, 65536).arrayBuffer());
  const check = (width: number, height: number) => {
    if (width > 16384 || height > 16384 || width * height > 64000000) throw new Error('invalid_image');
  };
  if (view.byteLength < 30) return;
  if (view.getUint32(0) === 0x89504e47) return check(view.getUint32(16), view.getUint32(20));
  if (view.getUint32(0) === 0x52494646 && view.getUint32(8) === 0x57454250) {
    switch (view.getUint32(12)) {
      case 0x56503858: return check(1 + (view.getUint32(24, true) & 0xffffff), 1 + (view.getUint32(26, true) >>> 8));
      case 0x56503820: return check(view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
      case 0x5650384c: return check(1 + (view.getUint32(21, true) & 0x3fff), 1 + ((view.getUint32(21, true) >>> 14) & 0x3fff));
    }
  }
  if (view.getUint16(0) !== 0xffd8) return;
  for (let offset = 2; offset + 9 <= view.byteLength && view.getUint8(offset) === 0xff;) {
    const marker = view.getUint8(offset + 1);
    if (marker >= 0xc0 && marker <= 0xc2) return check(view.getUint16(offset + 7), view.getUint16(offset + 5));
    const size = view.getUint16(offset + 2);
    if (marker === 0xda || size < 2) return;
    offset += size + 2;
  }
}

async function encodeProductImage(file: File): Promise<File> {
  await checkCanvasBudget(file);
  if (typeof Worker === 'function' && typeof OffscreenCanvas === 'function' &&
      typeof OffscreenCanvas.prototype.convertToBlob === 'function') {
    const blob = await encodeOffThread(file);
    if (blob === null) return file;
    if (blob instanceof Blob && blob.type === 'image/webp' && blob.size > 0 && blob.size < file.size) {
      return webpFile(file, blob);
    }
  }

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
    for (const quality of qualities) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
      if (!blob?.size || blob.type !== 'image/webp') break;
      if (blob.size < smallest.size) smallest = blob;
      if (smallest.size <= productImageTargetBytes) break;
    }
    if (smallest === file) return file;
    return webpFile(file, smallest);
  } finally {
    canvas.width = canvas.height = 0;
  }
}
