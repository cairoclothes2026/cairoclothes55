// Applies to small JSON forms only. Multipart product uploads have their own limits.
export async function readStoreForm(request: Request, maxBytes = 32 * 1024): Promise<unknown> {
  const headers = { 'Cache-Control': 'private, no-store' };
  const invalid = () => Response.json({ error: 'invalid_request' }, { status: 400, headers });
  const tooLarge = () => Response.json({ error: 'form_too_large' }, { status: 413, headers });
  if (Number(request.headers.get('content-length')) > maxBytes) return tooLarge();
  if (!request.body) return invalid();

  const reader = request.body.getReader();
  try {
    const bytes = new Uint8Array(maxBytes);
    let offset = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.byteLength > maxBytes - offset) {
        reader.cancel().catch(() => {});
        return tooLarge();
      }
      bytes.set(value, offset);
      offset += value.byteLength;
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, offset)));
  } catch {
    return invalid();
  } finally {
    reader.releaseLock();
  }
}

// Per server instance. Entries expire after one quiet minute, or sooner under
// pressure. Never retain form contents, access tokens, email addresses or IPs.
export function storeWriteBudget(limit: number) {
  const recent = new Map<string, number[]>();
  return (userId: string, now = Date.now()) => {
    const cutoff = now - 60_000;
    const oldest = recent.entries().next().value;
    if (oldest && oldest[1][oldest[1].length - 1] <= cutoff) recent.delete(oldest[0]);
    const hits = (recent.get(userId) ?? []).filter(time => time > cutoff);
    if (hits.length >= limit) {
      const seconds = Math.max(1, Math.ceil((hits[0] - cutoff) / 1000));
      return Response.json({ error: 'retry_later', retry_after: seconds }, {
        status: 429, headers: { 'Retry-After': String(seconds), 'Cache-Control': 'private, no-store' },
      });
    }
    recent.delete(userId);
    if (recent.size >= 4096) recent.delete(recent.keys().next().value!);
    hits.push(now);
    recent.set(userId, hits);
    return null;
  };
}

// Call only with the user returned by auth.getUser(), before loading membership
// or contacting the geocoder. Profile edits do not consume application attempts.
export const limitApplications = storeWriteBudget(12);
export const limitStoreEdits = storeWriteBudget(30);

// Allow a full page of 50 shoppers or 25 shops to be processed individually.
// Bulk actions and photo rechecks must not exhaust other workflows.
export const limitAdminShoppers = storeWriteBudget(60);
export const limitAdminStores = storeWriteBudget(60);
export const limitAdminBulk = storeWriteBudget(3);
export const limitAdminRechecks = storeWriteBudget(30);
