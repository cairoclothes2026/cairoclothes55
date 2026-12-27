import { record, validId } from './metrics.js';

// Pending sends sort before the consumer's terminal alerts and application notices.
// Each generation is immutable, so a retry cannot delete a newer failed edit.
const prefix = '!photo:';
const retention = 7 * 86400;
const batchSize = 5;
const cooldown = 60000;
const queues = new WeakMap();

function circuit(env) {
  const key = env.PHOTO_JOBS ?? env;
  if (!queues.has(key)) queues.set(key, { failures: 0, until: 0, retryAfter: 0 });
  return queues.get(key);
}

// A stalled binding must not hold a committed merchant response indefinitely.
// A timeout has an uncertain outcome. The consumer always rechecks publication
// and warms the current photo, making repeated delivery safe.
const timedOut = Symbol('timeout');
async function bounded(operation) {
  let timer;
  try {
    return await Promise.race([
      operation(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(timedOut), 750); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function send(env, id, kind) {
  const state = circuit(env), start = Date.now();
  if (state.until > start) {
    record(env, kind, 'circuit_open', start);
    return false;
  }
  // Admit only one recovery probe in this isolate. Ignore older in-flight
  // completions when deciding whether the probe closed the circuit.
  if (state.until) state.until = start + cooldown;
  const generation = state.until;
  try {
    await bounded(() => env.PHOTO_JOBS.send({ id }));
    if (state.until === generation) {
      if (generation) record(env, kind, 'recovered', start);
      state.failures = state.until = 0;
    }
    record(env, kind, 'enqueued', start);
    return true;
  } catch (error) {
    record(env, kind, error === timedOut ? 'send_timeout' : 'send_failed', start);
    if (state.until === generation && ++state.failures >= 3) {
      state.until = Date.now() + cooldown;
      console.error({ event: 'photo_queue_unavailable', retrySeconds: cooldown / 1000 });
    }
    return false;
  }
}

export async function enqueuePhoto(env, id) {
  if (!validId(id) || await send(env, id, 'producer')) return;
  const start = Date.now();
  try {
    await bounded(() => env.PHOTO_ALERTS.put(prefix + start + ':' + id, '1', { expirationTtl: retention }));
    record(env, 'producer', 'deferred', start);
  } catch {
    record(env, 'producer', 'handoff_unconfirmed', start);
    // Restricted recovery log only. Never include raw exceptions, images,
    // request data or the product ID in the analytics dataset.
    console.error({ event: 'photo_handoff_unconfirmed', productId: id });
  }
}

export function pendingPhoto(name) {
  if (typeof name !== 'string' || !name.startsWith(prefix)) return;
  const [time, productId, ...extra] = name.slice(prefix.length).split(':');
  const at = Number(time), now = Date.now();
  if (extra.length || !validId(productId) || !/^\d{13}$/.test(time)
    || at <= now - retention * 1000 || at > now + 60000) return;
  return { productId, failedAt: new Date(at).toISOString(), pending: true };
}

// Only an explicit authenticated admin POST may inspect and drain this prefix.
// No client-supplied IDs, background scans, probe messages or DLQ replays.
export async function retryPhotos(env, headers) {
  const start = Date.now(), state = circuit(env);
  const wait = Math.max(state.until, state.retryAfter) - start;
  if (wait > 0) {
    headers.set('Retry-After', String(Math.ceil(wait / 1000)));
    return Response.json({ error: 'retry_later' }, { status: 429, headers });
  }
  state.retryAfter = start + cooldown;
  const { keys } = await bounded(() => env.PHOTO_ALERTS.list({ prefix, limit: batchSize }));
  const groups = new Map();
  for (const { name } of keys.slice(0, batchSize)) {
    const item = pendingPhoto(name);
    if (!item) continue;
    if (!groups.has(item.productId)) groups.set(item.productId, []);
    groups.get(item.productId).push(name);
  }
  let queued = 0, incomplete = false;
  for (const [id, names] of groups) {
    if (!await send(env, id, 'photo-retry')) {
      incomplete = true;
      break;
    }
    queued++;
    try {
      await Promise.all(names.map(name => bounded(() => env.PHOTO_ALERTS.delete(name))));
    } catch {
      record(env, 'photo-retry', 'cleanup_failed', start);
      console.error({ event: 'photo_retry_cleanup_failed' });
      incomplete = true;
    }
  }
  return Response.json({ queued, incomplete }, { headers });
}
