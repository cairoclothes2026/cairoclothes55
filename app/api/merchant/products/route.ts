import { after, NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { matchesImageContent } from '@/lib/image-content';
import { isOwnStoreImage } from '@/lib/product-image-path';
import { productImageBucket, productImageExtension, productImageMaxBytes } from '@/lib/product-image';
import { countListingImages, replacePrimaryImage, storeImageLimit, storeFileLimit, parsePhotoSummary, uploadAdmission } from '@/lib/store-image-quota';

import { attributeKeys, describeAttributes, options, type Attributes } from '@/lib/garment-attributes';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const skipPhotoJob = { 'x-cc-photo-job': 'skip' };
const categories = new Set(['women', 'men', 'kids']);
const productFields = 'id,store_id,name_ar,name_en,description_ar,description_en,category,piece_type,colors,pattern,fabric,price_egp,discount_percent,sizes,images,available,updated_at';

type ProductInput = {
  action?: unknown;
  previous_price_egp?: unknown;
  previous_updated_at?: unknown;
  previous_discount_percent?: unknown;
  attributes?: unknown;
  store_id?: unknown;
  product_id?: unknown;
  name_ar?: unknown;
  name_en?: unknown;
  description_ar?: unknown;
  description_en?: unknown;
  category?: unknown;
  price_egp?: unknown;
  discount_percent?: unknown;
  sizes?: unknown;
  image_url?: unknown;
  available?: unknown;
};

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function isRoundedSale(price: number, discount: number) {
  const cents = Math.round(price * 100);
  const basis = Math.round(discount * 100);
  if (price !== cents / 100 || discount !== basis / 100 || price < 0 || price > 10000000 ||
      discount < 0 || discount > 100) return false;
  const sale = Math.round(cents * (10000 - basis) / 10000);
  return sale === 0 ? cents === 0 || basis === 10000 : sale % 1000 === 0;
}

function validPrice(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 10000000;
}

function numericInput(value: unknown) {
  if (typeof value === 'number') return value;
  return typeof value === 'string' && value.trim() ? Number(value) : NaN;
}

function parseProduct(body: ProductInput) {
  const nameAr = text(body.name_ar);
  const nameEn = text(body.name_en);
  const descriptionAr = text(body.description_ar);
  const descriptionEn = text(body.description_en);
  const category = text(body.category);
  const imageUrl = text(body.image_url);
  const price = numericInput(body.price_egp);
  const discountPercent = body.discount_percent === undefined ? 0 : numericInput(body.discount_percent);
  let normalizedImageUrl = '';
  if (imageUrl) {
    try {
      const parsedUrl = new URL(imageUrl);
      if (parsedUrl.protocol !== 'https:' || parsedUrl.username || parsedUrl.password || parsedUrl.href !== imageUrl) return null;
      normalizedImageUrl = parsedUrl.toString();
    } catch {
      return null;
    }
  }
  const sizes = Array.isArray(body.sizes)
    ? body.sizes.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean).slice(0, 20)
    : [];

  if (!nameAr || nameAr.length > 120 || !nameEn || nameEn.length > 120
    || descriptionAr.length > 500 || descriptionEn.length > 500
    || !categories.has(category) || !validPrice(price)
    || !Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100
    || imageUrl.length > 1000
    || (body.available !== undefined && typeof body.available !== 'boolean')) {
    return null;
  }

  return {
    name_ar: nameAr,
    name_en: nameEn,
    description_ar: descriptionAr || null,
    description_en: descriptionEn || null,
    category,
    price_egp: price,
    discount_percent: discountPercent,
    sizes,
    images: normalizedImageUrl ? [normalizedImageUrl] : [],
    available: body.available ?? true,
    active: true,
  };
}

async function getSignedInUser() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { response: NextResponse.json({ error: 'authentication_required' }, { status: 401 }) };
  return { supabase, user };
}

async function requireStoreManager(storeId: string, session?: Awaited<ReturnType<typeof getSignedInUser>>) {
  if (!uuidPattern.test(storeId)) {
    return { response: NextResponse.json({ error: 'invalid_store' }, { status: 400 }) };
  }

  const access = session ?? await getSignedInUser();
  if ('response' in access) return access;

  const { data: membership, error: membershipError } = await access.supabase
    .from('store_members')
    .select('member_role')
    .eq('store_id', storeId)
    .eq('profile_id', access.user.id)
    .maybeSingle();

  if (membershipError) return { response: NextResponse.json({ error: 'membership_unavailable' }, { status: 503 }) };
  if (!membership || !['owner', 'manager'].includes(membership.member_role)) {
    return { response: NextResponse.json({ error: 'store_access_denied' }, { status: 403 }) };
  }

  const { data: store, error: storeError } = await access.supabase
    .from('stores')
    .select('id,slug,name_ar,name_en,status,location_url')
    .eq('id', storeId)
    .maybeSingle();

  if (storeError) return { response: NextResponse.json({ error: 'store_unavailable' }, { status: 503 }) };
  if (!store) return { response: NextResponse.json({ error: 'store_not_found' }, { status: 404 }) };
  if (store.status !== 'active') {
    return { response: NextResponse.json({ error: 'store_not_active' }, { status: 409 }) };
  }

  return { ...access, store };
}

async function readPayload(request: Request): Promise<ProductInput | null> {
  try {
    const payload: unknown = await request.json();
    return payload && typeof payload === 'object' && !Array.isArray(payload) ? payload as ProductInput : null;
  } catch {
    return null;
  }
}

function checkOrigin(request: NextRequest) {
  const origin = request.headers.get('origin');
  return Boolean(origin && origin === request.nextUrl.origin);
}

// Only run after a confirmed write. The database derives the candidates from
// the committed OLD row and rechecks all references under the Storage policy.
async function removeDetachedImages(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>, storeId: string, productId: string,
) {
  try {
    const { data, error } = await supabase.rpc('list_detached_product_images', {
      p_store_id: storeId, p_product_id: productId,
    });
    if (!error && Array.isArray(data)) {
      if (!data.length) return true;
      const bucket = supabase.storage.from(productImageBucket);
      if (data.every(path => typeof path === 'string' && isOwnStoreImage(bucket.getPublicUrl(path).data.publicUrl, storeId))) {
        const removed = await bucket.remove(data);
        if (!removed.error && removed.data?.length === data.length) return true;
      }
    }
  } catch {
    // A missing migration or Storage outage must not turn a committed save
    // into an apparent failure or trigger a less restricted deletion.
  }
  console.warn('product_image_cleanup_incomplete', { productId });
  return false;
}

// Multipart parsing buffers the body. Enforce the envelope limit even when
// there is no Content-Length, before an oversized body reaches formData().
async function readProductForm(request: Request) {
  const limit = productImageMaxBytes + 64 * 1024;
  if (Number(request.headers.get('content-length')) > limit) return 'too_large';
  if (!request.body) return null;

  const reader = request.body.getReader();
  let received = 0;
  const bounded = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) return controller.close();
      received += value.byteLength;
      if (received > limit) {
        controller.error(new Error('image_form_too_large'));
        await reader.cancel();
        return;
      }
      controller.enqueue(value);
    },
    cancel(reason) { return reader.cancel(reason); },
  });
  const headers = { 'Content-Type': request.headers.get('content-type')! };
  const form = await new Response(bounded, { headers }).formData().catch(() => null);
  return received > limit ? 'too_large' : form;
}

async function readPhotoSummary(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>, storeId: string) {
  try {
    const { data, error } = await supabase.rpc('owner_photo_summary', { p_store_id: storeId });
    return error ? null : parsePhotoSummary(data);
  } catch {
    // An unavailable count cannot block edits or imply that a file can be removed.
    return null;
  }
}

export async function GET(request: NextRequest) {
  try {
    const access = await getSignedInUser();
    if ('response' in access) return access.response;

    const { data: memberships, error: membershipsError } = await access.supabase
      .from('store_members')
      .select('store_id,member_role')
      .eq('profile_id', access.user.id)
      .in('member_role', ['owner', 'manager']);

    if (membershipsError) return NextResponse.json({ error: 'membership_unavailable' }, { status: 503 });
    const storeIds = (memberships ?? []).map((membership) => membership.store_id);
    if (storeIds.length === 0) return NextResponse.json({ stores: [], products: [] }, { headers: { 'Cache-Control': 'private, no-store' } });

    const { data: stores, error: storesError } = await access.supabase
      .from('stores')
      .select('id,slug,name_ar,name_en,status,location_url,latitude,longitude,area_id,address_ar,address_en,phone,whatsapp')
      .in('id', storeIds)
      .order('created_at', { ascending: false });
    if (storesError) return NextResponse.json({ error: 'stores_unavailable' }, { status: 503 });

    const roleByStore = new Map((memberships ?? []).map((membership) => [membership.store_id, membership.member_role]));
    const storesWithRole = (stores ?? []).map((store) => ({
      ...store,
      member_role: roleByStore.get(store.id) === 'owner' ? 'owner' : 'manager',
    }));

    const requestedStoreId = request.nextUrl.searchParams.get('store_id');
    if (requestedStoreId && !storeIds.includes(requestedStoreId)) {
      return NextResponse.json({ error: 'store_access_denied' }, { status: 403 });
    }
    if (!requestedStoreId && request.nextUrl.searchParams.get('stores_only') === '1') {
      return NextResponse.json({ stores: storesWithRole, products: [] }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    const selectedIds = requestedStoreId ? [requestedStoreId] : storeIds;
    const activeIds = (stores ?? []).filter((store) => store.status === 'active' && selectedIds.includes(store.id)).map((store) => store.id);
    if (activeIds.length === 0) return NextResponse.json({ stores: storesWithRole, products: [] }, { headers: { 'Cache-Control': 'private, no-store' } });

    const productQuery = access.supabase
      .from('products')
      .select('id,store_id,name_ar,name_en,description_ar,description_en,category,piece_type,colors,pattern,fabric,price_egp,discount_percent,sizes,images,available,updated_at')
      .in('store_id', activeIds)
      .order('updated_at', { ascending: false });

    const [{ data: products, error: productsError }, photoSummary] = await Promise.all([
      productQuery, requestedStoreId ? readPhotoSummary(access.supabase, requestedStoreId) : null,
    ]);
    if (productsError) return NextResponse.json({ error: 'products_unavailable' }, { status: 503 });
    if (requestedStoreId && roleByStore.get(requestedStoreId) === 'owner') {
      const countsStarted = Date.now();
      const counts = await access.supabase.rpc('owner_product_click_counts', { p_store_id: requestedStoreId });
      const countsDuration = Math.max(0, Date.now() - countsStarted);
      const byProduct = new Map((counts.data ?? []).map((row: { product_id: string; clicks: number }) => [row.product_id, row.clicks]));
      return NextResponse.json({ stores: storesWithRole, photoSummary, products: (products ?? []).map(p => ({
        ...p, clicks: byProduct.get(p.id) ?? null,
      })) }, { headers: { 'Cache-Control': 'private, no-store', 'Server-Timing': 'clicks;dur=' + countsDuration } });
    }
    return NextResponse.json({ stores: storesWithRole, photoSummary, products: products ?? [] }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return NextResponse.json({ error: 'service_unavailable' }, { status: 503 });
  }
}

function refreshDiscovery() {
  if (typeof caches === 'undefined') return;
  try {
    after(async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const { warmDiscovery } = await import('@/lib/catalog-server');
          if (await warmDiscovery()) {
            console.info(attempt ? 'arrivals_recovered' : 'arrivals_ready');
            return;
          }
        } catch { /* retry once */ }
        if (!attempt) await new Promise(resolve => setTimeout(resolve, 350));
      }
      console.warn('refresh_failed');
    });
  } catch { /* A cache refresh must not cancel a committed edit. */ }
}

// Neither the raw request key nor the actor ID belongs in a public URL. Bind
// the path to the exact upload and keep the UUID shape required by cleanup.
async function creationImageId(store: string, actor: string, key: string, image: Blob) {
  const input = new Blob([store, '/', actor, '/', key, '/', image]);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await input.arrayBuffer()));
  digest[6] = (digest[6] & 15) | 64;
  digest[8] = (digest[8] & 63) | 128;
  const hex = Array.from(digest.subarray(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const reserveUpload = uploadAdmission();

async function saveProduct(request: NextRequest, editing: boolean) {
  if (!checkOrigin(request)) return NextResponse.json({ error: 'invalid_origin' }, { status: 403 });
  const session = await getSignedInUser();
  if ('response' in session) return session.response;
  const multipart = request.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data');
  const release = multipart ? reserveUpload() : undefined;
  if (release === null) {
    return NextResponse.json({ error: 'product_write_rate_limit', retry_after: 3 }, { status: 429, headers: { 'Retry-After': '3' } });
  }
  try {
    return await saveAdmittedProduct(request, editing, session);
  } finally {
    release?.();
  }
}

async function saveAdmittedProduct(request: NextRequest, editing: boolean, session: Extract<Awaited<ReturnType<typeof getSignedInUser>>, { user: object }>) {
  let body: ProductInput | null;
  let image: Blob | null = null;
  if (request.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data')) {
    const form = await readProductForm(request);
    if (form === 'too_large') {
      return NextResponse.json({ error: 'invalid_image' }, { status: 413 });
    }
    const payload = form?.get('product');
    if (typeof payload !== 'string' || payload.length > 16 * 1024) {
      return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
    }
    body = await readPayload(new Request(request.url, { method: 'POST', body: payload }));
    const file = form?.get('image');
    if (!(file instanceof Blob) || !productImageExtension(file)) {
      return NextResponse.json({ error: 'invalid_image' }, { status: 400 });
    }
    image = file;
  } else {
    body = await readPayload(request);
  }
  if (!body) return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  const storeId = text(body.store_id);
  const productId = text(body.product_id);
  if (editing && body.action === 'price') {
    if (image || !uuidPattern.test(productId) || !validPrice(body.price_egp) || !validPrice(body.previous_price_egp)) {
      return NextResponse.json({ error: 'invalid_product' }, { status: 400 });
    }
    try {
      const access = await requireStoreManager(storeId, session);
      if (!('store' in access)) return access.response;
      const before = await access.supabase.from('products').select(productFields)
        .eq('id', productId).eq('store_id', access.store.id).maybeSingle();
      if (before.error) return NextResponse.json({ error: 'products_unavailable' }, { status: 503 });
      if (!before.data) return NextResponse.json({ error: 'product_not_found' }, { status: 404 });
      const rate = Number(before.data.discount_percent);
      if (body.previous_discount_percent !== undefined && body.previous_discount_percent !== rate) {
        return NextResponse.json({ error: 'price_changed', product: before.data }, { status: 409 });
      }
      if (!isRoundedSale(body.price_egp, rate)) return NextResponse.json({ error: 'invalid_product' }, { status: 400 });
      // Match both the price and the discount that were used for validation.
      const { data, error } = await access.supabase.from('products')
        .update({ price_egp: body.price_egp }).eq('discount_percent', rate)
        .eq('id', productId).eq('store_id', access.store.id).eq('price_egp', body.previous_price_egp)
        .select(productFields).maybeSingle();
      if (error) return NextResponse.json({ error: 'product_update_failed' }, { status: 400 });
      if (data) { refreshDiscovery(); return NextResponse.json({ product: data }, { headers: skipPhotoJob }); }

      const latest = await access.supabase.from('products').select(productFields)
        .eq('id', productId).eq('store_id', access.store.id).maybeSingle();
      if (latest.error) return NextResponse.json({ error: 'products_unavailable' }, { status: 503 });
      if (!latest.data) return NextResponse.json({ error: 'product_not_found' }, { status: 404 });
      return NextResponse.json({ error: 'price_changed', product: latest.data }, { status: 409 });
    } catch {
      return NextResponse.json({ error: 'service_unavailable' }, { status: 503 });
    }
  }
  if (!editing && !image) return NextResponse.json({ error: 'image_required' }, { status: 400 });
  // Refuse a legacy create before it can upload or insert an untracked copy.
  const requestId = editing ? null : request.headers.get('Idempotency-Key')?.toLowerCase();
  if (!editing && requestId == null) return NextResponse.json({ error: 'refresh_required' }, { status: 409 });
  if (requestId != null && !uuidPattern.test(requestId)) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }
  // The edit token must be the exact version seen when the form was opened.
  // Keep PostgreSQL microseconds intact. A JavaScript Date would truncate them.
  const previousUpdatedAt = text(body.previous_updated_at);
  if (editing && !previousUpdatedAt) {
    return NextResponse.json({ error: 'missing_product_revision' }, { status: 400 });
  }
  const product = parseProduct(body);
  const supplied = body.attributes;
  let metadata: { piece_type: string; colors: string[]; pattern: string; fabric: string } | undefined;
  if (supplied !== undefined || !editing) {
    if (!supplied || typeof supplied !== 'object' || Array.isArray(supplied)) {
      return NextResponse.json({ error: 'invalid_product' }, { status: 400 });
    }
    const values = supplied as Attributes;
    const legacyEdit = editing && attributeKeys.every(key => values[key] === '');
    if (!legacyEdit) {
      if (!attributeKeys.every(key => typeof values[key] === 'string' && Object.hasOwn(options[key], values[key]))) {
        return NextResponse.json({ error: 'invalid_product' }, { status: 400 });
      }
      metadata = { piece_type: values.piece_type, colors: [values.color], pattern: values.pattern, fabric: values.fabric };
      if (product) {
        product.description_ar = describeAttributes(values, 'ar');
        product.description_en = describeAttributes(values, 'en');
      }
    }
  }
  if (!product || (editing && !uuidPattern.test(productId))) {
    return NextResponse.json({ error: 'invalid_product' }, { status: 400 });
  }

  try {
    const access = await requireStoreManager(storeId, session);
    if (!('store' in access)) return access.response;
    const exact = isRoundedSale(product.price_egp, product.discount_percent);
    if (!editing && !exact) return NextResponse.json({ error: 'invalid_product' }, { status: 400 });
    const creation = requestId ? { p_store_id: access.store.id, p_request_id: requestId } : null;
    const lookupCreation = (args: NonNullable<typeof creation>) =>
      access.supabase.rpc('merchant_create_product', args).select(productFields).maybeSingle();
    const replay = async () => {
      if (!creation) return null;
      const { data, error } = await lookupCreation(creation);
      if (error?.message === 'product_deleted') return NextResponse.json({ error: 'product_deleted' }, { status: 409 });
      if (error) return NextResponse.json({ error: 'products_unavailable' }, { status: 503 });
      return data ? NextResponse.json({ product: data }, { headers: skipPhotoJob }) : null;
    };
    // A committed retry succeeds even if that listing filled the last slot.
    const existingCreation = await replay();
    if (existingCreation) return existingCreation;
    let previousImages: string[] = [];
    let unchangedPhoto = false;
    if (editing) {
      const { data: existing, error } = await access.supabase.from('products').select('id,images,updated_at,price_egp,discount_percent,available,active')
        .eq('id', productId).eq('store_id', storeId).maybeSingle();
      if (error) return NextResponse.json({ error: 'products_unavailable' }, { status: 503 });
      if (!existing) return NextResponse.json({ error: 'product_not_found' }, { status: 404 });
      if (existing.updated_at !== previousUpdatedAt) {
        return NextResponse.json({ error: 'product_changed' }, { status: 409 });
      }
      if (!exact && (Number(existing.price_egp) !== product.price_egp || Number(existing.discount_percent) !== product.discount_percent)) {
        return NextResponse.json({ error: 'invalid_product' }, { status: 400 });
      }
      previousImages = existing.images ?? [];
      if (!image && !existing.images?.[0]?.trim()) return NextResponse.json({ error: 'image_required' }, { status: 400 });
      if (!image) {
        const kept = product.images[0];
        if (!kept || kept === previousImages[0]) product.images = previousImages;
        else if (!isOwnStoreImage(kept, access.store.id)) {
          return NextResponse.json({ error: 'invalid_product' }, { status: 400 });
        } else product.images = replacePrimaryImage(previousImages, kept);
        unchangedPhoto = existing.active && existing.available === product.available && product.images[0] === previousImages[0];
      }
    }
    // Reject an exhausted attachment quota before spending an upload slot.
    if (image && previousImages.length === 0) {
      const usage = await access.supabase.from('products').select('images')
        .eq('store_id', access.store.id).not('images', 'eq', '{}').limit(storeImageLimit);
      if (usage.error || !usage.data) return NextResponse.json({ error: 'products_unavailable' }, { status: 503 });
      if (countListingImages(usage.data) >= storeImageLimit) {
        return await replay() ?? NextResponse.json({ error: 'store_image_limit' }, { status: 409 });
      }
    }

    // Charge only validated full saves. The database identifies the user from
    // their session, then serializes attempts across Workers and managed stores.
    const { data: wait, error: limitError } = await access.supabase.rpc('reserve_merchant_product_write', {
      p_store_id: access.store.id,
      p_upload: Boolean(image),
    });
    if (limitError?.code === '42501') return NextResponse.json({ error: 'store_access_denied' }, { status: 403 });
    if (limitError || typeof wait !== 'number' || !Number.isInteger(wait) || wait < 0 || wait > 60) {
      return NextResponse.json({ error: 'service_unavailable' }, { status: 503 });
    }
    if (wait > 0) {
      return await replay() ?? NextResponse.json({ error: 'product_write_rate_limit', retry_after: wait }, {
        status: 429, headers: { 'Retry-After': String(wait), 'Cache-Control': 'private, no-store' },
      });
    }

    const bucket = access.supabase.storage.from(productImageBucket);
    let uploadedPath = '';
    if (image) {
      if (!await matchesImageContent(image)) return NextResponse.json({ error: 'invalid_image' }, { status: 400 });
      const fileId = requestId ? await creationImageId(access.store.id, session.user.id, requestId, image) : crypto.randomUUID();
      const path = `${access.store.id}/${fileId}.${productImageExtension(image)}`;
      const { error } = await bucket.upload(path, image, { cacheControl: '3600', contentType: image.type, upsert: false });
      // Another request may already have uploaded the same bytes but not yet
      // committed. The RPC verifies ownership and serializes both inserts.
      const duplicate = error && creation && (error.status === 409 || error.statusCode === '409'
        || error.statusCode === 'Duplicate' || error.statusCode === 'ResourceAlreadyExists');
      if (error && !duplicate) {
        const completed = await replay();
        if (completed) return completed;
        const summary = await readPhotoSummary(access.supabase, access.store.id);
        if (summary && summary.stored >= storeFileLimit) return NextResponse.json({ error: 'store_storage_full' }, { status: 409 });
        return NextResponse.json({ error: 'image_upload_failed' }, { status: 502 });
      }
      if (!error) uploadedPath = path;
      product.images = replacePrimaryImage(previousImages, bucket.getPublicUrl(path).data.publicUrl);
    }
    const products = access.supabase.from('products');
    const updateProduct = () => {
      // Do not restore a stale gallery or skip cleanup if another manager
      // replaced a photo between reading this row and completing an upload.
      const query = products.update({ ...product, ...metadata }).eq('id', productId)
        .eq('store_id', storeId).eq('updated_at', previousUpdatedAt);
      // An untouched legacy pair is allowed only while it is still the stored pair.
      if (!exact) query.eq('price_egp', product.price_egp).eq('discount_percent', product.discount_percent);
      return query.select(productFields).maybeSingle();
    };
    const write = creation
      ? await access.supabase.rpc('merchant_create_product', { ...creation, p_product: { ...product, ...metadata } })
        .select(productFields).maybeSingle()
      : await updateProduct();
    const concurrentReplay = creation && !write.error && !write.data;
    const { data, error, status } = concurrentReplay ? await lookupCreation(creation) : write;
    if (concurrentReplay && (error || !data)) {
      // A failed lookup says nothing about the upload attached by the winner.
      return NextResponse.json({ error: 'products_unavailable' }, { status: 503 });
    }
    // An ambiguous response may arrive after a successful write. Only request
    // cleanup on an explicit rejection or an edit that matched no row.
    const rejected = error ? [400, 403, 404, 409, 422].includes(status) : editing && !data && status === 200;
    // A competing commit can return an existing listing with a different
    // gallery. A claim still checks all references before releasing our upload.
    const unused = creation && data && Array.isArray(data.images) && !data.images.includes(product.images[0]);
    if (uploadedPath && (rejected || unused)) {
      try {
        const claim = await access.supabase.rpc('request_failed_upload_cleanup', {
          p_store_id: access.store.id, p_path: uploadedPath,
        });
        if (claim.error) console.warn('failed_upload_claim_unavailable');
        if (!claim.error && claim.data === true) {
          const removed = await bucket.remove([uploadedPath]);
          if (removed.error || removed.data?.length !== 1) console.warn('failed_upload_cleanup_incomplete');
        }
      } catch {
        // Preserve the original save failure; never try a broader deletion.
        console.warn('failed_upload_cleanup_unavailable');
      }
    }
    if (creation && error) {
      if (error.message === 'product_deleted') return NextResponse.json({ error: 'product_deleted' }, { status: 409 });
      if (!rejected || error.code === '23505') {
        return await replay() ?? NextResponse.json({ error: 'service_unavailable' }, { status: 503 });
      }
    }
    if (error?.code === '23514' && error.message === 'store_image_limit') {
      return NextResponse.json({ error: 'store_image_limit' }, { status: 409 });
    }
    if (error) return NextResponse.json({ error: editing ? 'product_update_failed' : 'product_save_failed' }, { status: 400 });
    if (editing && !data && status === 200) {
      return NextResponse.json({ error: 'product_changed' }, { status: 409 });
    }
    if (!data) return NextResponse.json({ error: 'product_not_found' }, { status: 404 });
    if (concurrentReplay) return NextResponse.json({ product: data }, { headers: skipPhotoJob });
    const cleanupFailed = editing && Array.isArray(data.images) && previousImages.some(url => !data.images.includes(url))
      && !(await removeDetachedImages(access.supabase, access.store.id, data.id));
    refreshDiscovery();
    return NextResponse.json({ product: data }, { status: editing ? 200 : 201, headers: {
      ...(unchangedPhoto ? skipPhotoJob : {}), ...(cleanupFailed ? { 'x-cc-cleanup-failed': data.id } : {}),
    } });
  } catch {
    return NextResponse.json({ error: 'service_unavailable' }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  return saveProduct(request, false);
}

export async function PATCH(request: NextRequest) {
  return saveProduct(request, true);
}

export async function DELETE(request: NextRequest) {
  if (!checkOrigin(request)) return NextResponse.json({ error: 'invalid_origin' }, { status: 403 });
  const body = await readPayload(request);
  if (!body) return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  const storeId = text(body.store_id);
  const productId = text(body.product_id);
  if (!uuidPattern.test(productId)) return NextResponse.json({ error: 'invalid_product' }, { status: 400 });
  const previousUpdatedAt = text(body.previous_updated_at);
  if (!previousUpdatedAt) return NextResponse.json({ error: 'missing_product_revision' }, { status: 400 });

  try {
    const access = await requireStoreManager(storeId);
    if (!('store' in access)) return access.response;
    const { data, error } = await access.supabase
      .from('products')
      .delete()
      .eq('id', productId)
      .eq('store_id', storeId)
      .eq('updated_at', previousUpdatedAt)
      .select('id')
      .maybeSingle();
    if (error) return NextResponse.json({ error: 'product_delete_failed' }, { status: 400 });
    if (!data) {
      const latest = await access.supabase.from('products').select('id')
        .eq('id', productId).eq('store_id', storeId).maybeSingle();
      if (latest.error) return NextResponse.json({ error: 'products_unavailable' }, { status: 503 });
      return latest.data
        ? NextResponse.json({ error: 'product_changed' }, { status: 409 })
        : NextResponse.json({ error: 'product_not_found' }, { status: 404 });
    }
    const cleaned = await removeDetachedImages(access.supabase, access.store.id, data.id);
    refreshDiscovery();
    return NextResponse.json({ deleted: true }, { headers: cleaned ? {} : { 'x-cc-cleanup-failed': data.id } });
  } catch {
    return NextResponse.json({ error: 'service_unavailable' }, { status: 503 });
  }
}
