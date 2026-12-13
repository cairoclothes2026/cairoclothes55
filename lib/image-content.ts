// Structural checks only. The upload route enforces the byte limit before reading the blob.
function validSize(width: number, height: number) {
  return width > 0 && height > 0 && width <= 16384 && height <= 16384 && width * height <= 64000000;
}

function jpeg(data: DataView) {
  if (data.getUint16(0) !== 0xffd8) return false;
  const bytes = new Uint8Array(data.buffer);
  let frame = false;
  let scan = false;
  let offset = 2;
  while (offset + 1 < bytes.length) {
    if (bytes[offset++] !== 0xff) return false;
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xd9) return scan && offset === bytes.length;
    if (offset + 2 > bytes.length) return false;
    const length = data.getUint16(offset);
    const end = offset + length;
    if (length < 2 || end > bytes.length) return false;

    // Baseline, extended and progressive JPEG, including EXIF and ICC segments.
    if (marker >= 0xc0 && marker <= 0xc2) {
      if (length < 11 || length !== 8 + 3 * bytes[offset + 7]) return false;
      if (!validSize(data.getUint16(offset + 5), data.getUint16(offset + 3))) return false;
      frame = true;
    }
    if (marker === 0xda) {
      if (!frame || length < 8 || length !== 6 + 2 * bytes[offset + 2]) return false;
      scan = true;
      offset = bytes.indexOf(0xff, end);
      // Skip escaped bytes and restart markers inside the compressed scan.
      while (offset >= 0 && (bytes[offset + 1] === 0 || (bytes[offset + 1] >= 0xd0 && bytes[offset + 1] <= 0xd7))) {
        offset = bytes.indexOf(0xff, offset + 2);
      }
      if (offset <= end) return false;
    } else {
      offset = end;
    }
  }
  return false;
}

function png(data: DataView) {
  if (data.byteLength < 45 || data.getUint32(0) !== 0x89504e47 || data.getUint32(4) !== 0x0d0a1a0a) return false;
  if (data.getUint32(8) !== 13 || data.getUint32(12) !== 0x49484452) return false; // IHDR
  if (!validSize(data.getUint32(16), data.getUint32(20))) return false;
  if (data.getUint16(26) !== 0 || data.getUint8(28) > 1) return false;
  let payload = 0;
  for (let offset = 33; offset + 12 <= data.byteLength;) {
    const length = data.getUint32(offset);
    const type = data.getUint32(offset + 4);
    offset += 12 + length;
    if (type === 0x49444154) payload += length; // IDAT
    if (type === 0x49454e44) return payload > 6 && length === 0 && offset === data.byteLength; // IEND
  }
  return false;
}

function webp(data: DataView, frame = false) {
  if (!frame) {
    if (data.byteLength < 26 || data.getUint32(0) !== 0x52494646 || data.getUint32(8) !== 0x57454250) return false;
    if (data.getUint32(4, true) !== data.byteLength - 8) return false;
  }
  let payload = false;
  let animated = false;
  let offset = frame ? 0 : 12;
  while (offset + 8 <= data.byteLength) {
    const type = data.getUint32(offset);
    const length = data.getUint32(offset + 4, true);
    const start = offset + 8;
    offset = start + length + (length % 2);
    if (offset > data.byteLength) return false;
    if (type === 0x56503858) { // VP8X canvas
      if (frame || start !== 20 || length !== 10) return false;
      const width = 1 + (data.getUint32(start + 4, true) & 0xffffff);
      const height = 1 + (data.getUint32(start + 6, true) >>> 8);
      if (!validSize(width, height)) return false;
      animated = Boolean(data.getUint8(start) & 2);
    } else if (type === 0x56503820) { // VP8
      if (payload || animated || length <= 10 || (data.getUint32(start + 2) & 0xffffff) !== 0x9d012a) return false;
      if (!validSize(data.getUint16(start + 6, true) & 0x3fff, data.getUint16(start + 8, true) & 0x3fff)) return false;
      payload = true;
    } else if (type === 0x5650384c) { // VP8L
      if (payload || animated || length <= 5 || data.getUint8(start) !== 0x2f) return false;
      const bits = data.getUint32(start + 1, true);
      if (!validSize((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1)) return false;
      payload = true;
    } else if (type === 0x414e4d46) { // ANMF contains its own VP8 or VP8L chunk.
      if (!animated || length <= 29) return false;
      const width = 1 + (data.getUint32(start + 6, true) & 0xffffff);
      const height = 1 + (data.getUint32(start + 9, true) & 0xffffff);
      if (!validSize(width, height)) return false;
      if (!webp(new DataView(data.buffer, start + 16, length - 16), true)) return false;
      payload = true;
    }
  }
  return payload && offset === data.byteLength;
}

export async function matchesImageContent(image: Blob) {
  if (image.size < 12) return false;
  const data = new DataView(await image.arrayBuffer());
  switch (image.type) {
    case 'image/jpeg': return jpeg(data);
    case 'image/png': return png(data);
    case 'image/webp': return webp(data);
    default: return false;
  }
}
