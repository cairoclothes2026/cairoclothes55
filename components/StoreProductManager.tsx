'use client';

import { EmailPreference } from './EmailPreference';
import { reportFieldError, storeFormIssue, submitOnce } from '@/lib/form-submit';
import { parseMapLocation } from '@/lib/map-location';
import { locationAttempt } from '@/lib/location-attempt';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Check, Eye, EyeOff, ImagePlus, LogOut, Minus, Package, Pencil, Plus, RefreshCw, Settings, Store, Trash2 } from 'lucide-react';
import type { Locale } from '@/lib/catalog';
import { attributeKeys, emptyAttributes, type Attributes } from '@/lib/garment-attributes';
import { GarmentSelect } from '@/components/GarmentSelect';
import { formatDate, formatNumber, salePrice } from '@/lib/number-format';
import { getCurrentMapLocation } from '@/lib/browser-location';
import { compressProductImage } from '@/lib/product-image';
import { pendingFormIntent } from '@/lib/store-application-intent';
import { countListingImages, storeImageLimit, storeFileLimit, type PhotoSummary } from '@/lib/store-image-quota';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase';
import { AuthProviderButtons } from '@/components/AuthProviderButtons';
import { AccountDeletion } from '@/components/AccountDeletion';
import { legalRegistrationStatus, registrationContinuationPath } from '@/lib/legal-registration';
import { priceStep } from '@/lib/price-step';
import { StoreAddressForm } from '@/components/StoreAddressForm';
import { StorePhoneForm } from '@/components/StorePhoneForm';
import { PageBrand } from '@/components/PageBrand';

type StoreRow = { area_id: string; id: string; slug: string; name_ar: string; name_en: string; address_ar: string; address_en: string; whatsapp: string | null; phone: string | null; status: string; location_url: string | null; latitude: number | null; longitude: number | null; member_role: 'owner' | 'manager' };
type ProductRow = {
  clicks?: number | null;
  piece_type: string | null; pattern: string | null; fabric: string | null; colors: string[];
  id: string;
  store_id: string;
  name_ar: string;
  name_en: string;
  description_ar: string | null;
  description_en: string | null;
  category: 'women' | 'men' | 'kids';
  price_egp: number | string;
  discount_percent: number | string;
  sizes: string[];
  images: string[];
  available: boolean;
  updated_at: string;
};
type Draft = {
  attributes: Attributes;
  name_ar: string;
  name_en: string;
  description_ar: string;
  description_en: string;
  category: ProductRow['category'];
  price_egp: string;
  discount_percent: string;
  sizes: string;
  image_url: string;
  available: boolean;
};

const blankDraft: Draft = {
  attributes: emptyAttributes,
  name_ar: '', name_en: '', description_ar: '', description_en: '',
  category: 'women', price_egp: '', discount_percent: '0', sizes: '', image_url: '', available: true,
};
const SIZE_OPTIONS = ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL+'];

function translate(locale: Locale, arabic: string, english: string) {
  return locale === 'ar' ? arabic : english;
}

function StoreApplicationStatus({ store, locale }: { store: StoreRow; locale: Locale }) {
  const tx = (ar: string, en: string) => translate(locale, ar, en);
  const name = locale === 'ar' ? store.name_ar || store.name_en : store.name_en || store.name_ar;
  let heading, detail;
  switch (store.status) {
    case 'pending':
      heading = tx('طلب المحل قيد المراجعة', 'Store application under review');
      detail = tx('لن يظهر المحل للزوار قبل الموافقة على الطلب.', 'Your store will appear to visitors after approval.');
      break;
    case 'active':
      heading = tx('تم اعتماد المحل', 'Store approved');
      detail = tx('يمكنك الآن إضافة المنتجات وتحديثها.', 'You can now add and update products.');
      break;
    case 'rejected':
      heading = tx('تم رفض طلب المحل', 'Store application rejected');
      detail = tx('تواصل مع إدارة الموقع للاستفسار عن الطلب.', 'Contact site support about your application.');
      break;
    case 'paused':
      heading = tx('المحل موقوف مؤقتًا', 'Store paused');
      detail = tx('المحل مخفي عن الزوار. تواصل مع إدارة الموقع للمساعدة.', 'Your store is hidden from visitors. Contact site support for help.');
      break;
    default:
      return null;
  }
  const state = store.status === 'active' ? ' is-success' : store.status === 'rejected' ? ' is-error' : '';
  return <div className={'admin-state merchant-application-status' + state} role="status" aria-atomic="true">
    <strong><bdi>{name}</bdi> · {heading}</strong>
    <p>{detail}</p>
  </div>;
}

function copyProduct(product: ProductRow): Draft {
  return {
    attributes: { piece_type: product.piece_type ?? '', color: product.colors?.[0] ?? '', pattern: product.pattern ?? '', fabric: product.fabric ?? '' },
    name_ar: product.name_ar,
    name_en: product.name_en,
    description_ar: product.description_ar ?? '',
    description_en: product.description_en ?? '',
    category: product.category,
    price_egp: String(product.price_egp),
    discount_percent: String(product.discount_percent ?? 0),
    sizes: (product.sizes ?? []).join(', '),
    image_url: product.images?.[0] ?? '',
    available: product.available,
  };
}

export function StoreProductManager({ locale }: { locale: Locale }) {
  const ar = locale === 'ar';
  const configured = isSupabaseConfigured();
  const [access, setAccess] = useState<'checking' | 'not-configured' | 'signed-out' | 'ready'>(() => configured ? 'checking' : 'not-configured');
  const [userEmail, setUserEmail] = useState('');
  const [accountId, setAccountId] = useState('');
  const [connectedProviders, setConnectedProviders] = useState<string[]>([]);
  const [stores, setStores] = useState<StoreRow[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState('');
  const [locationDraft, setLocationDraft] = useState('');
  const [locationJob] = useState(locationAttempt);
  useEffect(() => () => locationJob.cancel(), [locationJob]);
  const [savingLocation, setSavingLocation] = useState(false);
  const [detectingLocation, setDetectingLocation] = useState(false);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [storage, setStorage] = useState<{ storeId: string; usage: PhotoSummary } | null>(null);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [draft, setDraft] = useState<Draft>(blankDraft);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [editing, setEditing] = useState<{ id: string; updatedAt: string; stale?: boolean } | null>(null);
  const editingId = editing?.id;
  const [showForm, setShowForm] = useState(false);
  const [pause, setPause] = useState<{ until: number; upload: boolean; seconds: number } | null>(null);
  const paused = pause && (!pause.upload || imageFile) ? pause.seconds : 0;

  useEffect(() => {
    if (!pause) return;
    const timer = window.setTimeout(() => {
      const seconds = Math.ceil((pause.until - Date.now()) / 1000);
      setPause(seconds > 0 ? { ...pause, seconds } : null);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [pause]);

  const [dashboardView, setDashboardView] = useState<'manage' | 'details' | 'preview'>('manage');
  const [accountSettingsOpen, setAccountSettingsOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const priceRequest = useRef<AbortController | null>(null);
  const pendingPhoto = useRef<{ source: File; upload: File; digest: number[] } | null>(null);
  const [savingPriceId, setSavingPriceId] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [productRefresh, setProductRefresh] = useState(0);

  const tx = (arabic: string, english: string) => ar ? arabic : english;
  const selectedStore = stores.find((store) => store.id === selectedStoreId);
  const activeStores = useMemo(() => stores.filter((store) => store.status === 'active'), [stores]);
  const imageCount = countListingImages(products);
  const imageLimitReached = imageCount >= storeImageLimit;
  const usage = storage?.storeId === selectedStoreId ? storage.usage : null;
  const storageFull = tx(
    'امتلأت مساحة الملفات المؤقتة. انتظر اكتمال الرفع ثم حدّث القائمة. إذا استمرت المشكلة تواصل مع الدعم لمراجعة الملفات.',
    'No upload space is available. Wait for pending uploads, then refresh. Contact support if the folder stays full.',
  );
  const imageRequirements = tx(
    'اختر صورة JPG أو PNG أو WebP بحجم أقصاه 20 ميجابايت قبل الضغط و5 ميجابايت بعده.',
    'Choose a JPG, PNG, or WebP image up to 20 MB before compression and 5 MB after.',
  );
  const imageLimitMessage = tx(
    `وصل المحل إلى حدّ الصور المسموح به (${storeImageLimit} صورة). يمكنك تعديل المنتجات واستبدال صورها الحالية.`,
    `This store has reached its ${storeImageLimit}-image limit. You can still edit products and replace existing images.`,
  );

  useEffect(() => {
    let active = true;
    async function loadStores() {
      if (!configured) return;
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user }, error } = await supabase.auth.getUser();
        if (!active) return;
        if (error || !user) { setAccess('signed-out'); return; }
        const legal = await legalRegistrationStatus(supabase);
        if (!active) return;
        if (legal.required) { window.location.replace(registrationContinuationPath(locale)); return; }
        setAccountId(user.id);
        setUserEmail(user.email ?? '');
        setConnectedProviders((user.identities ?? []).map((identity) => identity.provider));

        const response = await fetch('/api/merchant/products?stores_only=1', { cache: 'no-store' });
        const result = await response.json() as { stores?: StoreRow[] };
        if (!response.ok || !result.stores) throw new Error('stores_unavailable');
        if (!active) return;
        if (result.stores.length === 0) {
          const { data: profile, error: profileError } = await supabase.from('profiles')
            .select('account_type,role')
            .eq('id', user.id)
            .maybeSingle();
          if (!active) return;
          if (!profileError && profile?.account_type === 'merchant' && profile.role !== 'admin') {
            window.location.replace(`/${locale}/join-store`);
            return;
          }
        }
        setStores(result.stores);
        const firstStore = result.stores.find((store) => store.status === 'active') ?? result.stores[0];
        locationJob.cancel();
        setDetectingLocation(false);
        setSavingLocation(false);
        setSelectedStoreId(firstStore?.id ?? '');
        setLocationDraft(firstStore?.location_url ?? '');
        setAccess('ready');
      } catch {
        if (active) {
          setLoadError(translate(locale, 'تعذر تحميل المحلات المرتبطة بهذا الحساب. تحقق من تسجيل الدخول وتشغيل ترحيل صلاحيات البيانات.', 'Could not load stores for this account. Check the sign-in and apply the data-access migration.'));
          setAccess('ready');
        }
      }
    }
    void loadStores();
    return () => { active = false; };
  }, [configured, reloadKey, locale, locationJob]);

  useEffect(() => {
    let active = true;
    async function loadProducts() {
      if (access !== 'ready' || !selectedStoreId) { setProducts([]); return; }
      const store = stores.find((item) => item.id === selectedStoreId);
      if (!store || store.status !== 'active') { setProducts([]); return; }
      setLoadingProducts(true);
      setLoadError('');
      try {
        const response = await fetch(`/api/merchant/products?store_id=${encodeURIComponent(selectedStoreId)}`, { cache: 'no-store' });
        const result = await response.json() as { products?: ProductRow[]; photoSummary?: PhotoSummary | null };
        if (!response.ok || !result.products) throw new Error('products_unavailable');
        if (active) {
          setProducts(result.products);
          setStorage(result.photoSummary ? { storeId: selectedStoreId, usage: result.photoSummary } : null);
        }
      } catch {
        if (active) {
          setProducts([]);
          setLoadError(translate(locale, 'تعذر تحميل المنتجات. حدّث الصفحة بعد التأكد من إعدادات قاعدة البيانات.', 'Could not load products. Refresh after checking the database setup.'));
        }
      } finally {
        if (active) setLoadingProducts(false);
      }
    }
    void loadProducts();
    return () => {
      active = false;
      priceRequest.current?.abort();
    };
  }, [access, selectedStoreId, stores, locale, productRefresh]);

  // A timeout may hide a successful save. Reconcile once after writes settle,
  // retaining the current draft and never guessing which file can be deleted.
  const needsRecheck = Boolean(usage?.unlinked) || notice?.kind === 'error';
  useEffect(() => {
    if (!needsRecheck || access !== 'ready' || !selectedStoreId) return;
    const timer = window.setTimeout(() => setProductRefresh(value => value + 1), 30000);
    return () => window.clearTimeout(timer);
  }, [needsRecheck, access, selectedStoreId]);

  async function updateAccountPassword(event: FormEvent<HTMLFormElement>) {
    if (passwordBusy) return;
    if (newPassword.length < 8 || newPassword !== confirmPassword) {
      const text = newPassword.length < 8 ? tx('كلمة المرور يجب أن تكون 8 أحرف على الأقل.', 'Password must be at least 8 characters.') : tx('كلمتا المرور غير متطابقتين.', 'Passwords do not match.');
      reportFieldError(event.currentTarget, newPassword.length < 8 ? '#store-password-1' : '#store-password-2', text);
      setNotice({ kind: 'error', text });
      return;
    }
    setPasswordBusy(true);
    setNotice(null);
    try {
      const { error } = await createSupabaseBrowserClient().auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNotice({ kind: 'success', text: tx('تم حفظ كلمة المرور للحساب.', 'Account password saved.') });
      setNewPassword('');
      setConfirmPassword('');
      setAccountSettingsOpen(false);
    } catch {
      setNotice({ kind: 'error', text: tx('تعذر حفظ كلمة المرور. حاول مرة أخرى.', 'Could not save the password. Try again.') });
    } finally {
      setPasswordBusy(false);
    }
  }

  async function signOut() {
    locationJob.cancel();
    await createSupabaseBrowserClient().auth.signOut();
    setAccess('signed-out');
    setProducts([]);
    setStores([]);
    setSelectedStoreId('');
    setAccountId('');
    setUserEmail('');
    setNotice(null);
  }

  async function saveStoreLocation(event: FormEvent<HTMLFormElement>) {
    if (!selectedStore || detectingLocation || savingLocation) return;
    if (parseMapLocation(locationDraft) === false) {
      const text = tx('أدخل رابط مشاركة من خرائط Google أو اترك الخانة فارغة.', 'Enter a Google Maps share link or leave this field empty.');
      reportFieldError(event.currentTarget, '#store-location-url', text);
      setNotice({ kind: 'error', text });
      return;
    }
    const job = locationJob.begin(selectedStore.id);
    setSavingLocation(true);
    setNotice(null);
    try {
      const response = await fetch('/api/merchant/store-location', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        signal: job.signal,
        body: JSON.stringify({ store_id: selectedStoreId, location_url: locationDraft, previous_location_url: selectedStore.location_url }),
      });
      if (!job.current()) return;
      if (response.status === 409) {
        setNotice({ kind: 'error', text: tx('تغيّر موقع المحل. انسخ تعديلاتك واضغط تحديث لمراجعة آخر رابط قبل الحفظ.', 'The location changed. Copy your edits and refresh to review the latest link before saving.') });
        return;
      }
      const issue = storeFormIssue(response, locale);
      if (issue) {
        setNotice({ kind: 'error', text: issue });
        return;
      }
      if (!response.ok) throw new Error('location_not_saved');
      const result = await response.json() as Pick<StoreRow, 'id' | 'location_url' | 'latitude' | 'longitude'>;
      if (!job.current(result.id)) return;
      setStores((current) => current.map((store) => store.id === result.id ? { ...store, location_url: result.location_url, latitude: result.latitude, longitude: result.longitude } : store));
      setLocationDraft(result.location_url ?? '');
      setNotice({ kind: 'success', text: result.location_url
        ? tx('تم حفظ رابط المحل.', 'Store link saved.')
        : tx('تمت إزالة رابط الموقع والإحداثيات.', 'Location link and coordinates removed.') });
    } catch {
      if (!job.current()) return;
      setNotice({ kind: 'error', text: tx('تعذر حفظ الموقع. تحقق من رابط Google Maps وحاول مرة أخرى.', 'Could not save the location. Check the Google Maps link and try again.') });
    } finally {
      if (job.current()) setSavingLocation(false);
    }
  }

  async function detectStoreLocation() {
    if (!selectedStore || detectingLocation || savingLocation) return;
    const job = locationJob.begin(selectedStore.id);
    setDetectingLocation(true);
    setNotice(null);
    try {
      const link = await getCurrentMapLocation();
      if (!job.current()) return;
      setLocationDraft(link);
      setNotice({ kind: 'success', text: tx('تم تحديد الموقع. اضغط «حفظ الموقع» لإظهاره للزوار.', 'Location found. Press “Save location” to show it to visitors.') });
    } catch (error) {
      if (!job.current()) return;
      const code = error instanceof Error ? error.message : '';
      setNotice({ kind: 'error', text: code === 'location_denied'
        ? tx('لم تسمح للمتصفح بالوصول إلى الموقع. فعّل إذن الموقع أو أدخل رابط Google Maps يدويًا.', 'Location permission was denied. Allow location access or paste a Google Maps link instead.')
        : code === 'location_unsupported'
          ? tx('تحديد الموقع غير مدعوم في هذا المتصفح. أدخل رابط Google Maps يدويًا.', 'This browser does not support location detection. Paste a Google Maps link instead.')
          : tx('تعذر تحديد الموقع. تأكد من تفعيل خدمة الموقع وحاول مرة أخرى.', 'Could not detect your location. Check that location services are on and try again.') });
    } finally {
      if (job.current()) setDetectingLocation(false);
    }
  }

  function beginCreate() {
    pendingPhoto.current = null;
    setEditing(null);
    setDraft(blankDraft);
    setImageFile(null);
    setShowForm(true);
    setNotice(null);
  }

  function beginEdit(product: ProductRow) {
    pendingPhoto.current = null;
    setEditing({ id: product.id, updatedAt: product.updated_at });
    setDraft(copyProduct(product));
    setImageFile(null);
    setShowForm(true);
    setNotice(null);
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    if (!selectedStoreId || busy || paused || editing?.stale) return;
    const submittedForm = event.currentTarget;
    if (!editingId && imageLimitReached) {
      setNotice({ kind: 'error', text: imageLimitMessage });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const payload = {
        ...draft,
        store_id: selectedStoreId,
        ...(editing ? { product_id: editing.id, previous_updated_at: editing.updatedAt } : {}),
        price_egp: Number(draft.price_egp),
        discount_percent: Number(draft.discount_percent),
        sizes: draft.sizes.split(',').map((size) => size.trim()).filter(Boolean),
      };
      const json = JSON.stringify(payload);
      // Reuse the encoded bytes across retries. Only a digest and a random
      // key survive a tab reload, never the photo or the listing details.
      let uploadImage = null;
      let creation = null;
      if (imageFile && !editing) {
        if (pendingPhoto.current?.source !== imageFile) {
          const upload = await compressProductImage(imageFile);
          const hash = await crypto.subtle.digest('SHA-256', await upload.arrayBuffer());
          pendingPhoto.current = { source: imageFile, upload, digest: Array.from(new Uint8Array(hash)) };
        }
        uploadImage = pendingPhoto.current.upload;
        creation = await pendingFormIntent('product', accountId, [json, pendingPhoto.current.digest]);
      } else if (imageFile) uploadImage = await compressProductImage(imageFile);
      const form = uploadImage ? new FormData() : null;
      if (form && uploadImage) {
        form.set('product', json);
        form.set('image', uploadImage);
      }
      const response = await fetch('/api/merchant/products', {
        method: editingId ? 'PATCH' : 'POST',
        headers: creation ? { 'Idempotency-Key': creation.id } : form ? undefined : { 'Content-Type': 'application/json' },
        body: form ?? json,
      });
      const result = await response.json() as { error?: string; retry_after?: number };
      if (response.status === 429 && result.error === 'product_write_rate_limit') {
        const wait = Number(response.headers.get('Retry-After') ?? result.retry_after);
        const seconds = Number.isInteger(wait) && wait > 0 && wait <= 60 ? wait : 60;
        setPause({ until: Date.now() + seconds * 1000, seconds, upload: Boolean(uploadImage) });
        return;
      }
      if (!response.ok) {
        // A confirmed rejection can leave the previous path claimed for cleanup.
        if (result.error === 'product_save_failed' || result.error === 'store_image_limit' || result.error === 'product_deleted') {
          creation?.complete();
        }
        throw new Error(result.error ?? 'save_failed');
      }
      creation?.complete();
      pendingPhoto.current = null;
      setNotice({ kind: 'success', text: editingId ? tx('تم تحديث المنتج.', 'Product updated.') : tx('تمت إضافة المنتج.', 'Product added.') });
      setShowForm(false);
      setEditing(null);
      setDraft(blankDraft);
      setImageFile(null);
      setProductRefresh((value) => value + 1);
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (!editing && code === 'product_deleted') {
        setShowForm(false);
        pendingPhoto.current = null;
        setNotice({ kind: 'error', text: tx(
          'حُذف المنتج بعد إضافته. راجع قائمة المنتجات قبل إضافة منتج جديد.',
          'This product was deleted after it was added. Review the list before adding a new product.',
        ) });
        setProductRefresh(value => value + 1);
        return;
      }
      if (editing && (code === 'product_changed' || code === 'missing_product_revision')) {
        // Keep the draft for copying. Never rebase it onto the refreshed row automatically.
        setEditing({ ...editing, stale: true });
        setNotice({ kind: 'error', text: tx(
          'تغيّرت بيانات المنتج. لم نحفظ تعديلاتك. انسخ ما تريد الاحتفاظ به، ثم أغلق النموذج وافتح المنتج من جديد لمراجعة آخر تحديث.',
          'This product changed. Your edits were not saved. Copy anything you want to keep, then close the form and reopen the product to review the latest version.',
        ) });
        setProductRefresh(value => value + 1);
        return;
      }
      if (code === 'store_storage_full') {
        setNotice({ kind: 'error', text: storageFull });
        setProductRefresh(value => value + 1);
        return;
      }
      if (code === 'store_image_limit') {
        setNotice({ kind: 'error', text: imageLimitMessage });
        setProductRefresh((value) => value + 1);
        return;
      }
      const message = code === 'store_not_active'
        ? tx('يمكن إضافة المنتجات بعد اعتماد المحل.', 'Products can be added after the store is approved.')
        : code === 'invalid_image'
          ? imageRequirements
          : code === 'image_upload_failed'
            ? tx('تعذر رفع الصورة. حاول مرة أخرى، وإذا استمر الخطأ تواصل مع دعم الموقع.', 'Could not upload the image. Try again or contact site support.')
            : code === 'authentication_required' || code === 'store_access_denied'
              ? tx('جلسة الدخول الحالية لا تملك صلاحية تعديل هذا المحل. سجّل الدخول بحساب مالك المحل أو مديره.', 'Sign in with the store owner or manager account to edit this store.')
              : tx('تعذّر تأكيد الحفظ. بياناتك ما زالت في النموذج. تحقق من الاتصال وأعد المحاولة.', 'We could not confirm the save. Your edits are still in this form. Check your connection and try again.');
      if (code === 'invalid_image') reportFieldError(submittedForm, '[type="file"]', message);
      setNotice({ kind: 'error', text: message });
    } finally {
      setBusy(false);
    }
  }

  function confirmStep(product: ProductRow, direction: -1 | 1) {
    const result = priceStep(Number(product.price_egp), Number(product.discount_percent), direction);
    if (!result || priceRequest.current || busy) return;
    const money = (n: number) => n.toLocaleString('en-US');
    const prompt = tx(
      `تغيير سعر بيع «${product.name_ar}» من ${money(result.sale)} إلى ${money(result.next)} جنيه؟ السعر قبل الخصم هيبقى ${money(result.base)} جنيه بنفس نسبة الخصم.`,
      `Change the sale price of “${product.name_en}” from ${money(result.sale)} to ${money(result.next)} EGP? The list price will be ${money(result.base)} EGP at the same discount.`,
    );
    if (window.confirm(prompt)) void savePrice(product, result.base);
  }

  async function savePrice(product: ProductRow, nextPrice: number) {
    if (priceRequest.current || product.store_id !== selectedStoreId || loadingProducts) return;
    const previousPrice = Number(product.price_egp);
    const controller = new AbortController();
    priceRequest.current = controller;
    setSavingPriceId(product.id);
    setNotice(null);
    try {
      const response = await fetch('/api/merchant/products', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          action: 'price',
          store_id: product.store_id,
          product_id: product.id,
          price_egp: nextPrice,
          previous_price_egp: previousPrice,
          previous_discount_percent: Number(product.discount_percent),
        }),
      });
      const result = await response.json() as { product?: ProductRow; error?: string };
      if (controller.signal.aborted) return;
      const changed = response.status === 409 && result.error === 'price_changed';
      const saved = result.product;
      if ((!response.ok && !changed) || saved?.id !== product.id || saved.store_id !== product.store_id) {
        throw new Error('price_save_failed');
      }
      setProducts((current) => current.map((item) => item.id === saved.id ? { ...item, ...saved } : item));
      if (changed) {
        setNotice({ kind: 'error', text: tx('تغيّر السعر أثناء التعديل. راجع السعر الحالي ثم حاول مرة أخرى.', 'The price changed. Review the current price and try again.') });
      }
    } catch {
      if (!controller.signal.aborted) {
        setNotice({ kind: 'error', text: tx('تعذر تأكيد حفظ السعر. حدّث الصفحة للتحقق من السعر الحالي.', 'Could not confirm the price change. Refresh to check the current price.') });
      }
    } finally {
      priceRequest.current = null;
      setSavingPriceId('');
    }
  }

  async function deleteProduct(product: ProductRow) {
    if (busy || loadingProducts || product.store_id !== selectedStoreId) return;
    if (!window.confirm(tx('هل تريد حذف هذا المنتج؟', 'Delete this product?'))) return;
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch('/api/merchant/products', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ store_id: selectedStoreId, product_id: product.id, previous_updated_at: product.updated_at }),
      });
      if (!response.ok) {
        const { error } = await response.json() as { error?: string };
        if (error === 'product_changed' || error === 'missing_product_revision' || error === 'product_not_found') {
          setNotice({ kind: 'error', text: error === 'product_not_found'
            ? tx('لم يعد المنتج موجودًا في المحل.', 'This product is no longer in the store.')
            : tx('تغيّرت بيانات المنتج، فلم نحذفه. راجع آخر تحديث قبل محاولة الحذف مرة أخرى.',
              'This product changed and was not deleted. Review the latest version before trying again.') });
          setProductRefresh(value => value + 1);
          return;
        }
        throw new Error('delete_failed');
      }
      setNotice({ kind: 'success', text: tx('تم حذف المنتج.', 'Product deleted.') });
      setProductRefresh((value) => value + 1);
    } catch {
      setNotice({ kind: 'error', text: tx('تعذر حذف المنتج. حاول مرة أخرى.', 'Could not delete the product. Try again.') });
    } finally {
      setBusy(false);
    }
  }

  const dateText = (value: string) => formatDate(value, locale);

  if (access === 'checking') return <main className="onboarding-page" dir={ar ? 'rtl' : 'ltr'}><section className="onboarding-card"><p role="status">{tx('جارٍ التحقق من تسجيل الدخول…', 'Checking your sign-in…')}</p></section></main>;
  if (access === 'not-configured') return <main className="onboarding-page" dir={ar ? 'rtl' : 'ltr'}><section className="onboarding-card"><div className="onboarding-message error">{tx('إدارة المنتجات غير متاحة في النسخة التجريبية.', 'Product management is unavailable in the demo version.')}</div></section></main>;
  if (access === 'signed-out') return (
    <main className="onboarding-page" dir={ar ? 'rtl' : 'ltr'}>
      <header className="cc-merchant-bar">
        <a href={ar ? '/' : '/en'} aria-label={tx('مساحة التاجر، العودة للرئيسية', 'Merchant space, back to home')}>{tx('مساحة التاجر', 'Merchant space')}</a>
        <a className="cc-merchant-join" href={`/${locale}/join-store`}>{tx('انضم كمحل', 'Join as a store')} <span aria-hidden="true">{ar ? '↖' : '↗'}</span></a>
      </header>
      <section className="onboarding-card cc-merchant-login">
        <div className="cc-merchant-heading">
          <div>{tx('تسجيل دخول موحد', 'ONE SIGN-IN')}</div>
          <h1>{tx('تسجيل الدخول', 'Sign in')}</h1>
        </div>
        <p>{tx('استخدم صفحة الدخول الموحدة؛ سنحوّلك تلقائيًا إلى مساحة المحل أو حساب المتسوق.', 'Use the unified sign-in page. We will direct you to the store space or shopper account.')}</p>
        <a className="primary-btn sign-in-submit" href={`/${locale}/login`}>{tx('الانتقال إلى تسجيل الدخول', 'Go to sign in')} ↗</a><a className="outline-btn new-account-link" href={`/${locale}/register`}>{tx('حساب جديد', 'Create an account')}</a>
      </section>
    </main>
  );

  return (
    <main className="dash-shell merchant-products-page" dir={ar ? 'rtl' : 'ltr'}>
      <aside className="dash-sidebar">
        <PageBrand locale={locale} subtitle={tx('مساحة التاجر', 'MERCHANT SPACE')} />
        <div className="merchant-card"><div className="merchant-avatar"><Store size={17}/></div><div><b dir="ltr">{userEmail}</b><small>{tx('مساحة المحل', 'Store space')}</small></div></div>
        <nav className="merchant-nav" aria-label={tx('مساحة المحل', 'Store space')}>
          <button type="button" className="side-link" aria-pressed={dashboardView === 'manage'} onClick={() => setDashboardView('manage')}><Package size={17}/>{tx('المنتجات', 'Products')}</button>
          <button type="button" className="side-link" aria-pressed={dashboardView === 'details'} onClick={() => { setDashboardView('details'); setNotice(null); }}><Store size={17}/>{tx('بيانات المحل', 'Store details')}</button>
          <button type="button" className="side-link" aria-pressed={dashboardView === 'preview'} onClick={() => setDashboardView('preview')}><Eye size={17}/>{tx('معاينة صفحة المحل', 'Store page preview')}</button>
          <a className="side-link" href={`/${locale}`}>{tx('العودة إلى الموقع', 'Back to website')}</a>
        </nav>
        <button className="merchant-logout" type="button" onClick={signOut}><LogOut size={16}/>{tx('تسجيل الخروج', 'Sign out')}</button>
      </aside>
      <section className="dash-main">
        <header className="dash-header">
          <span>{dashboardView === 'preview' ? tx('معاينة صفحة المحل', 'Store page preview') : tx('مساحة المحل', 'Store space')}</span>

        </header>
        <div className="dash-content">
          {selectedStore && !loadError && <StoreApplicationStatus store={selectedStore} locale={locale} />}
          {dashboardView === 'preview' ? <section className="merchant-preview-section"><div className="eyebrow dark"><span/> {tx('معاينة للعرض فقط', 'READ-ONLY PREVIEW')}</div><h1>{selectedStore ? (ar ? selectedStore.name_ar : selectedStore.name_en) : tx('معاينة صفحة المحل', 'Store page preview')}</h1><p>{tx('هكذا ستظهر المنتجات للزوار في صفحة المحل.', 'This is how the products appear to visitors on your store page.')}</p>{!products.length ? <p className="admin-state">{tx('لا توجد منتجات لعرضها بعد.', 'No products to preview yet.')}</p> : <div className="merchant-preview-grid">{products.map((product) => { const discount = Number(product.discount_percent ?? 0); const price = Number(product.price_egp); const image = product.images?.[0]; return <article className="merchant-preview-card" key={product.id}><div className="merchant-preview-photo">{image ? <div role="img" aria-label={ar ? product.name_ar : product.name_en} style={{ backgroundImage: `url("${image.replace(/["\\]/g, "")}")` }} /> : <ImagePlus size={24}/>} {discount > 0 && <span data-high-discount={discount > 30 || undefined}>{ar ? `خصم ${formatNumber(discount, locale)}٪` : `${formatNumber(discount, locale)}% OFF`}</span>}</div><div className="merchant-preview-info"><small>{tx(product.category === 'men' ? 'رجال' : product.category === 'women' ? 'نساء' : 'أطفال', product.category === 'men' ? 'Men' : product.category === 'women' ? 'Women' : 'Kids')}</small><h2>{ar ? product.name_ar : product.name_en}</h2><div className="merchant-preview-price">{discount > 0 ? <><del>{formatNumber(price, locale)} {tx('جنيه', 'EGP')}</del><b>{formatNumber(salePrice(price, discount), locale)} {tx('جنيه', 'EGP')}</b></> : <b>{formatNumber(price, locale)} {tx('جنيه', 'EGP')}</b>}</div>{product.sizes?.length > 0 && <div className="merchant-preview-sizes">{product.sizes.map((size) => <span key={size}>{size}</span>)}</div>}<span className={product.available ? 'merchant-availability' : 'merchant-availability off'}>{product.available ? tx('متاح', 'Available') : tx('غير متاح', 'Unavailable')}</span></div></article>; })}</div>}</section> : <>
          <div className="dash-title-row"><div><h1>{dashboardView === 'details' ? tx('بيانات المحل', 'Store details') : tx('إدارة المنتجات', 'Manage products')}</h1>{dashboardView === 'manage' && <p>{tx('أضف القطع المتاحة في محلك أو حدّث أسعارها ومقاساتها.', 'Add the pieces available in your store or update their prices and sizes.')}</p>}</div>
            {dashboardView === 'details' && <button className="outline-btn" type="button" onClick={() => { setNotice(null); setAccountSettingsOpen(true); }}><Settings size={16}/>{tx('تغيير كلمة مرور الحساب', 'Change account password')}</button>}
            {dashboardView === 'manage' && activeStores.length > 0 && selectedStore?.status === 'active' && <button className="primary-btn" type="button" disabled={busy || loadingProducts || Boolean(loadError) || imageLimitReached} onClick={beginCreate}><Plus size={16}/>{tx('أضف منتجًا', 'Add a product')}</button>}
          </div>

          {notice && <div className={`onboarding-message ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</div>}
          {loadError && <div className="onboarding-message error" role="alert">{loadError}</div>}
          {stores.length === 0 && !loadError && <section className="admin-panel merchant-empty"><h2>{tx('لا يوجد محل مرتبط بهذا الحساب', 'No store is linked to this account')}</h2><p>{tx('استخدم بريد مالك المحل أو مديره. إذا أرسلت طلبًا للتو، سجّل الدخول بالبريد نفسه بعد تأكيده.', 'Sign in with the store owner or manager email. If you just submitted an application, use the same email after confirming it.')}</p></section>}

          {stores.length > 0 && <>
            <div className="merchant-store-picker"><label htmlFor="merchant-store">{tx('المحل', 'Store')}</label><select id="merchant-store" value={selectedStoreId} onChange={(event) => { const nextId = event.target.value; const nextStore = stores.find((store) => store.id === nextId); locationJob.cancel(); setDetectingLocation(false); setSavingLocation(false); setNotice(null); setProducts([]); setSelectedStoreId(nextId); setLocationDraft(nextStore?.location_url ?? ''); }}>{stores.map((store) => <option key={store.id} value={store.id}>{ar ? store.name_ar : store.name_en} · {store.status === 'active' ? tx('معتمد', 'Approved') : store.status === 'pending' ? tx('قيد المراجعة', 'Pending') : store.status === 'paused' ? tx('موقوف', 'Paused') : tx('مرفوض', 'Rejected')}</option>)}</select><button className="outline-btn" type="button" onClick={() => { locationJob.cancel(); setSavingLocation(false); setDetectingLocation(false); setReloadKey((value) => value + 1); }}><RefreshCw size={14}/>{tx('تحديث', 'Refresh')}</button></div>
            {dashboardView === 'details' && <>
            {selectedStore && <div className="admin-panel merchant-location-panel">
              <strong><bdi>{ar ? selectedStore.name_ar || selectedStore.name_en : selectedStore.name_en || selectedStore.name_ar}</bdi></strong>
              <p>{tx('لتعديل الاسم أو الوصف تواصل مع الإدارة', 'To change the store name or description, contact the administrator')} (<a href="mailto:cairoclothes2026@gmail.com" dir="ltr">cairoclothes2026@gmail.com</a>).</p>
            </div>}
            {selectedStore && <section className="admin-panel merchant-location-panel"><div className="panel-heading"><div><h2>LOCATION · {tx('موقع المحل', 'Store location')}</h2><p>{tx('أضف رابط Google Maps ليصل الزوار إلى موقعك مباشرة.', 'Add your Google Maps link so visitors can open your location directly.')}</p></div></div><form className="merchant-location-form" aria-busy={savingLocation} onSubmit={event => submitOnce(event, saveStoreLocation)}><label htmlFor="store-location-url">{tx('رابط الموقع', 'Location link')}</label><input id="store-location-url" disabled={savingLocation || detectingLocation} type="url" inputMode="url" placeholder="https://maps.google.com/..." maxLength={1000} value={locationDraft} onChange={(event) => setLocationDraft(event.target.value)} /><small>{tx('يمكنك تحديد الموقع من الجهاز بعد الوقوف داخل المحل، أو لصق رابط المشاركة من Google Maps. اترك الحقل فارغًا لإزالة الموقع.', 'Detect your device location while at the store, or paste a Google Maps share link. Leave it empty to remove the location.')}</small><button className="outline-btn" type="button" disabled={detectingLocation || savingLocation} onClick={() => void detectStoreLocation()}>{detectingLocation ? tx('جارٍ تحديد الموقع…', 'Finding location…') : tx('تحديد موقعي تلقائيًا', 'Detect my location')}</button><button className="primary-btn" type="submit" disabled={savingLocation || detectingLocation}>{savingLocation ? tx('جارٍ الحفظ…', 'Saving…') : tx('حفظ الموقع', 'Save location')}</button></form>
              {selectedStore.location_url && <p role="status">{Number.isFinite(selectedStore.latitude) && Number.isFinite(selectedStore.longitude)
                ? tx('الموقع المحفوظ له إحداثيات للبحث القريب بعد الاعتماد.', 'Saved coordinates are ready for nearby search once approved.')
                : tx('الرابط محفوظ دون إحداثيات. من داخل المحل حدّد موقعك ثم احفظه للظهور في البحث القريب.', 'Link saved without coordinates. Detect your location at the store and save to appear in nearby searches.')}</p>}
            </section>}
            {selectedStore && <StoreAddressForm
              key={selectedStore.id}
              locale={locale}
              store={selectedStore}
              onSave={(storeId, addresses) => setStores((current) => current.map((store) =>
                store.id === storeId ? { ...store, ...addresses } : store
              ))}
            />}
            {selectedStore && <StorePhoneForm
              key={`phone-${selectedStore.id}`}
              locale={locale}
              store={selectedStore}
              onSave={(storeId, phone) => setStores((current) => current.map((store) =>
                store.id === storeId ? { ...store, phone, whatsapp: phone?.slice(1) ?? null } : store
              ))}
            />}
            </>}
            {dashboardView === 'manage' && selectedStore?.status === 'active' && <section className="admin-panel merchant-products-panel">
              <div className="panel-heading"><div><h2>{ar ? selectedStore.name_ar : selectedStore.name_en}</h2>
                {!loadingProducts && !loadError && <p role="status">{tx(
                  `${formatNumber(products.length, locale)} منتج · ${formatNumber(imageCount, locale)} من ${storeImageLimit} صورة`,
                  `${formatNumber(products.length, locale)} products · ${formatNumber(imageCount, locale)} of ${storeImageLimit} images`,
                )}</p>}
              </div></div>
              {selectedStore?.member_role === 'owner' && products.length > 0 && <p className="admin-state">{tx(
                'الضغطات المسجّلة تقديرية، وقد تقل عند انقطاع الاتصال أو تكرار الضغط من نفس الشبكة. لا تعبّر عن عدد الزوار أو المبيعات.',
                'Recorded clicks are estimates. Offline visits or repeated clicks on one network may be missed. These are not unique visitors or sales.',
              )}</p>}
              {!loadingProducts && !loadError && usage && <p className="admin-state">{tx(
                `الملفات المخزّنة ${usage.stored} من ${storeFileLimit}، منها ${usage.unlinked} غير مرتبطة بمنتج. تشمل السعة مكانين مؤقتين لاستبدال الصور.`,
                `Stored files ${usage.stored} of ${storeFileLimit}, including ${usage.unlinked} unlinked. Two slots are reserved for replacements.`,
              )}{usage.review > 0 && tx(
                ` يوجد ${usage.review} من الملفات غير المرتبطة مرّ على رفعها يوم. تواصل مع الدعم لمراجعتها.`,
                ` Support can review ${usage.review} unlinked files uploaded over a day ago.`,
              )}</p>}
              {!loadingProducts && !loadError && (usage && usage.stored >= storeFileLimit
                ? <p role="status" className="admin-state">{storageFull}</p>
                : imageLimitReached && <p className="admin-state">{imageLimitMessage}</p>)}
              {loadingProducts && <p className="admin-state" role="status">{tx('جارٍ تحميل المنتجات…', 'Loading products…')}</p>}
              {!loadingProducts && !loadError && products.length === 0 && <p className="admin-state">{tx('لا توجد منتجات بعد. أضف أول منتج ليظهر في ملف المحل.', 'No products yet. Add the first product to show it on the store profile.')}</p>}
              <div className="merchant-product-list">{products.map((product) => {
                const image = product.images?.[0];
                return <article className="merchant-product-card" key={product.id}>
                  <div className="merchant-product-image" style={image ? { backgroundImage: `url("${image.replace(/["\\]/g, '')}")` } : undefined}>{!image && <ImagePlus size={22}/>}</div>
                  <div className="merchant-product-copy"><div className="merchant-product-title"><h3>{ar ? product.name_ar : product.name_en}</h3><span className={product.available ? 'merchant-availability' : 'merchant-availability off'}>{product.available ? tx('متاح', 'Available') : tx('غير متاح', 'Unavailable')}</span></div><div className="merchant-price-adjust">
                    <button type="button" className="price-step-btn" aria-label={tx('إنقاص سعر البيع 10 جنيهات', 'Decrease sale price by 10 EGP')} disabled={busy || loadingProducts || !!savingPriceId || !priceStep(Number(product.price_egp), Number(product.discount_percent), -1)} onClick={() => confirmStep(product, -1)}><Minus size={14}/></button>
                    <output>{Number(product.price_egp).toLocaleString('en-US')} {tx('جنيه قبل الخصم', 'EGP before discount')}</output>
                    <button type="button" className="price-step-btn" aria-label={tx('زيادة سعر البيع 10 جنيهات', 'Increase sale price by 10 EGP')} disabled={busy || loadingProducts || !!savingPriceId || !priceStep(Number(product.price_egp), Number(product.discount_percent), 1)} onClick={() => confirmStep(product, 1)}><Plus size={14}/></button>
                    <button type="button" className="outline-btn" disabled={busy || !!savingPriceId} onClick={() => beginEdit(product)}>{tx('تعديل السعر', 'Edit price')}</button>
                    {savingPriceId === product.id && <small role="status">{tx('حفظ…', 'Saving…')}</small>}
                  </div><div className="merchant-product-size-summary"><small>{tx('المقاسات:', 'Sizes:')}</small>{(product.sizes ?? []).length ? product.sizes.map((size) => <span key={size}>{size}</span>) : <small>{tx('غير محددة', 'Not set')}</small>}</div>{selectedStore.member_role === 'owner' && <section className="product-click-count"><strong>{tx('الإحصائيات', 'Statistics')}</strong><div>{tx('عدد الضغطات على المنتج', 'Product clicks')} · {product.clicks == null ? tx('غير متاح', 'Unavailable') : formatNumber(product.clicks, locale)}</div></section>}<small>{tx('آخر تحديث', 'Updated')} · {dateText(product.updated_at)}</small></div>
                  <div className="merchant-product-actions"><button type="button" className="outline-btn" disabled={busy || savingPriceId === product.id} onClick={() => beginEdit(product)}><Pencil size={14}/>{tx('تعديل', 'Edit')}</button><button type="button" className="outline-btn delete-product-btn" disabled={busy || loadingProducts || savingPriceId === product.id} onClick={() => void deleteProduct(product)}><Trash2 size={14}/>{tx('حذف', 'Delete')}</button></div>
                </article>;
              })}</div>
            </section>}
          </>}

          {dashboardView === 'manage' && <p className="merchant-products-note">{locale === 'ar' ? <>يمكن لمالك المحل ومديره فقط تعديل المنتجات. تظل منتجات المحلات غير المعتمدة مخفية عن دليل <span className="cc-wordmark">CAIRO CLOTHES</span>.</> : <>Only store owners and managers can change products. Products from unapproved stores remain hidden from the <span className="cc-wordmark">CAIRO CLOTHES</span> directory.</>}</p>}
          </>}
        </div>
      </section>

      {accountSettingsOpen && <div className="modal-backdrop" onClick={() => { if (!passwordBusy) setAccountSettingsOpen(false); }}><form className="product-modal merchant-product-form account-password-form" aria-busy={passwordBusy} onSubmit={event => submitOnce(event, updateAccountPassword)} onClick={(event) => event.stopPropagation()}><button type="button" className="modal-close" aria-label={tx('إغلاق', 'Close')} disabled={passwordBusy} onClick={() => setAccountSettingsOpen(false)}>×</button><div className="eyebrow dark"><span/> {tx('إعدادات الحساب', 'ACCOUNT SETTINGS')}</div><h2>{tx('إعدادات تسجيل الدخول', 'Sign-in settings')}</h2><EmailPreference locale={locale}/><div className="account-link-settings"><h3>{tx('ربط حساب اجتماعي', 'Connect a social account')}</h3><p>{tx('استخدم أحد الحسابات الاجتماعية المرتبطة لتسجيل الدخول إلى مساحة المحل.', 'Use a connected social account to sign in to your store space.')}</p><AuthProviderButtons locale={locale} mode="link" redirectPath={`/${locale}/store-dashboard`} connectedProviders={connectedProviders}/></div><p>{tx('أضف كلمة مرور من 8 أحرف على الأقل لتسجيل الدخول بالبريد وكلمة المرور.', 'Set a password of at least 8 characters to sign in with your email and password.')}</p><label>{tx('كلمة المرور الجديدة', 'New password')}<span className="auth-password-field"><input id="store-password-1" disabled={passwordBusy} required type={showNewPassword ? 'text' : 'password'} minLength={8} autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)}/><button type="button" className="auth-password-toggle" onClick={() => setShowNewPassword((value) => !value)} aria-label={showNewPassword ? tx('إخفاء كلمة المرور', 'Hide password') : tx('إظهار كلمة المرور', 'Show password')}>{showNewPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></span></label><label>{tx('تأكيد كلمة المرور', 'Confirm password')}<span className="auth-password-field"><input id="store-password-2" disabled={passwordBusy} required type={showConfirmPassword ? 'text' : 'password'} minLength={8} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)}/><button type="button" className="auth-password-toggle" onClick={() => setShowConfirmPassword((value) => !value)} aria-label={showConfirmPassword ? tx('إخفاء كلمة المرور', 'Hide password') : tx('إظهار كلمة المرور', 'Show password')}>{showConfirmPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></span></label>{notice && <div className={`onboarding-message ${notice.kind}`} role="alert">{notice.text}</div>}<button className="primary-btn" type="submit" disabled={passwordBusy}>{passwordBusy ? tx('جارٍ الحفظ…', 'Saving…') : tx('حفظ كلمة المرور', 'Save password')}</button>
        <AccountDeletion locale={locale} accountType="merchant" />
      </form></div>}
      {showForm && <div className="modal-backdrop" onClick={() => { if (!busy) setShowForm(false); }}><form className="product-modal merchant-product-form" aria-busy={busy} onSubmit={event => submitOnce(event, saveProduct)} onClick={(event) => event.stopPropagation()}>
        <button type="button" className="modal-close" aria-label={tx('إغلاق', 'Close')} disabled={busy} onClick={() => setShowForm(false)}>×</button>
        <div className="eyebrow dark"><span/> {tx('إدارة قائمة المحل', 'MANAGE STORE LISTINGS')}</div>
        <h2>{editingId ? tx('تعديل المنتج', 'Edit product') : tx('إضافة منتج جديد', 'Add a new product')}</h2>
        <label>{tx('صورة المنتج', 'Product image')}
          <input type="file" required={!draft.image_url.trim()} accept="image/jpeg,image/png,image/webp" onChange={(event) => setImageFile(event.target.files?.[0] ?? null)}/>
          {imageFile ? <small>{imageFile.name}</small> : draft.image_url && <small>{tx('اختر صورة جديدة لاستبدال الصورة الحالية.', 'Choose a new image to replace the current one.')}</small>}
          <small>{imageRequirements}</small>
        </label>
        <label>{tx('اسم المنتج بالعربية', 'Product name in Arabic')}<input required pattern=".*\S.*" maxLength={120} value={draft.name_ar} onChange={(event) => setDraft({ ...draft, name_ar: event.target.value })}/></label>
        <label>{tx('اسم المنتج بالإنجليزية', 'Product name in English')}<input required pattern=".*\S.*" maxLength={120} value={draft.name_en} onChange={(event) => setDraft({ ...draft, name_en: event.target.value })}/></label>
        <div className="modal-fields"><label>{tx('السعر الأصلي بالجنيه', 'Original price in EGP')}<input type="number" min="0" max="10000000" step="0.01" required value={draft.price_egp} onChange={(event) => setDraft({ ...draft, price_egp: event.target.value })}/></label><label>{tx('نسبة الخصم ٪ (اختياري)', 'Discount percent (optional)')}<input type="number" min="0" max="100" step="0.01" value={draft.discount_percent} onChange={(event) => setDraft({ ...draft, discount_percent: event.target.value })}/><small>{tx('يُقرّب سعر البيع بعد الخصم إلى أقرب 10 جنيهات. أقل سعر موجب 10 جنيهات.', 'Sale prices are rounded to the nearest 10 EGP after discount. The minimum positive price is 10 EGP.')}</small></label></div>
        <label>{tx('الفئة', 'Category')}<select value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value as Draft['category'] })}><option value="men">{tx('رجال', 'Men')}</option><option value="women">{tx('نساء', 'Women')}</option><option value="kids">{tx('أطفال', 'Kids')}</option></select></label>
        <fieldset className="merchant-size-picker">
          <legend>{tx('المقاسات المتاحة', 'Available sizes')}</legend>
          <div>{SIZE_OPTIONS.map((size) => {
            const current = draft.sizes.split(',').map(item => item.trim()).filter(Boolean);
            const selected = current.includes(size);
            return <label key={size} className={selected ? 'is-selected' : ''}>
              <input type="checkbox" checked={selected} onChange={() => {
                const next = selected ? current.filter(item => item !== size) : [...current, size];
                // Preserve numeric or store-specific sizes on an existing product.
                const ordered = [...SIZE_OPTIONS.filter(item => next.includes(item)), ...next.filter(item => !SIZE_OPTIONS.includes(item))];
                setDraft({ ...draft, sizes: ordered.join(', ') });
              }}/>
              {size === '5XL+' ? tx('أكبر من 4XL', 'Larger than 4XL') : size}
            </label>;
          })}</div>
        </fieldset>
        <div className="garment-fields">{attributeKeys.map(field => <GarmentSelect key={field} field={field} locale={locale}
          required={!editingId || Object.values(draft.attributes).some(Boolean)} value={draft.attributes[field]}
          onChange={value => setDraft({ ...draft, attributes: { ...draft.attributes, [field]: value } })} />)}</div>
        <label className="onboarding-consent"><input type="checkbox" checked={draft.available} onChange={(event) => setDraft({ ...draft, available: event.target.checked })}/>{tx('المنتج متاح حاليًا في المحل', 'The product is currently available in store')}</label>
        {notice?.kind === 'error' && <p className="onboarding-message error" role="alert">{notice.text}</p>}
        {paused > 0 && <p role="status" className="onboarding-message">
          {tx('وصلت إلى حدّ المحاولات خلال دقيقة. احتفظنا باختياراتك في النموذج.', 'Too many saves in one minute. Your entries are still in this form.')}
        </p>}
        <button className="primary-btn" type="submit" disabled={busy || paused > 0 || editing?.stale}>{paused > 0
          ? tx(`إعادة المحاولة بعد ${formatNumber(paused, locale)} ث`, `Try again in ${paused}s`)
          : busy ? tx('جارٍ الحفظ…', 'Saving…') : <><Check size={15}/>{editingId ? tx('حفظ التعديلات', 'Save changes') : tx('إضافة المنتج', 'Add product')}</>}</button>
      </form></div>}
    </main>
  );
}
