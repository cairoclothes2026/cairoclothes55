// One local photo per worker. No credentials, storage access or network requests.
async function compress({ file, dimension, qualities, target }) {
  const bitmap = await createImageBitmap(file);
  let canvas;
  try {
    const scale = Math.min(1, dimension / Math.max(bitmap.width, bitmap.height));
    canvas = new OffscreenCanvas(
      Math.max(1, Math.round(bitmap.width * scale)),
      Math.max(1, Math.round(bitmap.height * scale)),
    );
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    if (scale < 1) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  } finally {
    bitmap.close();
  }

  let best = null;
  for (const quality of qualities) {
    const blob = await canvas.convertToBlob({ type: 'image/webp', quality });
    if (!blob.size || blob.type !== 'image/webp') return best ?? undefined;
    if (blob.size < (best?.size ?? file.size)) best = blob;
    if ((best?.size ?? file.size) <= target) break;
  }
  return best;
}

self.onmessage = async ({ data }) => {
  try {
    self.postMessage(await compress(data));
  } catch {
    // A codec unsupported in this worker may still work with an HTML canvas.
    self.postMessage(undefined);
  }
};
