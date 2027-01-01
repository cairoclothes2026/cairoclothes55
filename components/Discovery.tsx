'use client';

import { AreaSelect } from './AreaSelect';
import { ProductLink } from './ProductLink';
import { WhatsAppLink } from './WhatsAppLink';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CompareScale } from '@/components/CompareScale';
import { Heart, Home as HomeIcon, MapPin, Menu, Search, ShoppingBag, SlidersHorizontal, Store as StoreIcon, X, Tag, Navigation, Check, LocateFixed } from 'lucide-react';
import dynamic from 'next/dynamic';
import { comparisonIds, COMPARE_KEY, DISPLAY_BATCH, editBudget, isProductKey, MAX_COMPARE, MAX_PRICE, isPriceOrder, toggleId, type PageBookmark, type PriceOrder } from '@/lib/discovery-state';
import { CatalogPlaceholder } from './home/CatalogPlaceholder';
import { VisitQuestions } from './home/VisitQuestions';
import { catalogSizes, CATEGORY_IDS, CATEGORY_LABEL, orderProducts, searchCatalog } from '@/lib/discovery-results';
import { attributeKeys, emptyAttributes } from '@/lib/garment-attributes';
import { GarmentSelect } from '@/components/GarmentSelect';
import { CatalogImage } from '@/components/CatalogImage';
import { t, type Area, type CatalogData, type Locale, type Product, type Store } from '@/lib/catalog';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase';
import { useSavedPieces } from '@/lib/use-saved-pieces';
import { useWeeklySearch } from '@/lib/use-weekly-search';
import { useSearchSettings } from '@/lib/search-settings';
import { homePath } from '@/lib/home-path';
import { useDiscoveryHistory } from '@/lib/use-discovery-history';
import { publicPins } from '@/lib/public-pins';
import { prepareSearch, useComparisonRecords, useDiscoveryPage } from '@/lib/use-discovery-page';
import { useCatalog } from '@/lib/catalog-client';
import { formatNumber, numberLocale, salePrice } from '@/lib/number-format';
import { mapCoordinates } from '@/lib/map-location';
import { getCurrentCoordinates } from '@/lib/browser-location';
import { Brand, DemoNotice, GoIcon, Hero, JourneyStrip, SiteFooter, VisitSection } from '@/components/home/HomeSections';
import { SearchExampleInput } from '@/components/home/SearchExampleInput';
import { CampaignBanner } from './HomeCampaign';
import type { HomeCampaign } from '@/lib/home-campaign';
import { flyToComparison, pulseComparisonCount, pulseHeart } from '@/components/home/product-motion';
import './home/discovery-tools.css';

const ComparisonPanel = dynamic(() => import('./home/ComparisonPanel').then(m => m.ComparisonPanel), {
  loading: () => <div className="cc-comparison-loading" aria-busy="true" />,
});

type Category = Product['category'];
const AREA_KEY = 'cc-area';
const AREA_EVENT = 'cc-area-change';
const NEARBY_RADIUS_KM = 25;
const EMPTY_AREAS: Area[] = [];
const EMPTY_PRODUCTS: Product[] = [];
const EMPTY_STORES: Store[] = [];
const EMPTY_DISTANCES = new Map<string, number>();

// Keep store rows aligned with the responsive product grid.
function subscribeGridWidth(notify: () => void) {
  const queries = ['(max-width: 600px)', '(max-width: 860px)', '(max-width: 1100px)'].map(query => window.matchMedia(query));
  queries.forEach(query => query.addEventListener('change', notify));
  return () => queries.forEach(query => query.removeEventListener('change', notify));
}
function gridColumns() {
  if (window.matchMedia('(max-width: 600px)').matches) return 3;
  if (window.matchMedia('(max-width: 860px)').matches) return 2;
  return window.matchMedia('(max-width: 1100px)').matches ? 3 : 5;
}

/* ---- remembered area (hydration-safe external store) ---- */
function subscribeArea(cb: () => void) {
  window.addEventListener('storage', cb);
  window.addEventListener(AREA_EVENT, cb);
  return () => {
    window.removeEventListener('storage', cb);
    window.removeEventListener(AREA_EVENT, cb);
  };
}
function readArea(): string | null {
  try { return window.localStorage.getItem(AREA_KEY); } catch { return null; }
}
function writeArea(id: string) {
  try { window.localStorage.setItem(AREA_KEY, id); } catch { /* storage unavailable: keep UI working */ }
  window.dispatchEvent(new Event(AREA_EVENT));
}

function storeCoordinates(store: Store): { latitude: number; longitude: number } | null {
  if (Number.isFinite(store.latitude) && Number.isFinite(store.longitude)) {
    return { latitude: store.latitude!, longitude: store.longitude! };
  }
  return store.locationUrl ? mapCoordinates(store.locationUrl) : null;
}

function distanceKm(from: { latitude: number; longitude: number }, to: { latitude: number; longitude: number }) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latDelta = radians(to.latitude - from.latitude);
  const lonDelta = radians(to.longitude - from.longitude);
  const a = Math.sin(latDelta / 2) ** 2
    + Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(lonDelta / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// The server renders the catalog before event handlers are attached.
const subscribeToHydration = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

export function Discovery({ locale, initialArea, initialCatalog = null, campaign = null }: { locale: Locale; initialArea?: string; initialCatalog?: CatalogData | null; campaign?: HomeCampaign | null }) {
  const ar = locale === 'ar';
  const filtersReady = useSyncExternalStore(subscribeToHydration, clientReady, serverReady);
  const { data: catalog, loading: catalogLoading, error: initialError, retry: retryInitial } = useCatalog(initialCatalog, 'discovery');
  const areas = catalog?.areas ?? EMPTY_AREAS;
  const initialProducts = catalog?.products ?? EMPTY_PRODUCTS;
  const initialStores = catalog?.stores ?? EMPTY_STORES;
  const isDemo = catalog?.source === 'demo';
  const nf = useMemo(() => new Intl.NumberFormat(numberLocale(locale)), [locale]);
  const money = (n: number) => `${nf.format(n)} ${ar ? 'ج.م' : 'EGP'}`;

  const storedArea = useSyncExternalStore(subscribeArea, readArea, () => null);
  const validArea = (id: string | null | undefined) => (id && (id === 'all' || areas.some((a) => a.id === id)) ? id : null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const { settings: searchSettings, failed: settingsFailed } = useSearchSettings();
  const showSearch = isDemo || Boolean(accountId) || (authReady && searchSettings?.hide_guest_search === false);
  // Until the guest setting arrives, empty rows hold the search's place so the page does not jump.
  const searchPending = !showSearch && !settingsFailed && !(authReady && searchSettings);
  const area = showSearch ? validArea(storedArea) ?? validArea(initialArea) ?? 'all' : 'all';

  const [category, setCategory] = useState<Category | null>(null);
  const [priceText, setPriceText] = useState(String(MAX_PRICE));
  const [budgetRejected, setBudgetRejected] = useState(false);
  const max = !showSearch || priceText === '' ? MAX_PRICE : Number(priceText);
  const [selectedAttributes, setAttributes] = useState(emptyAttributes);
  const attributes = showSearch ? selectedAttributes : emptyAttributes;
  const [availabilityChecked, setOnlyAvailable] = useState(false);
  const onlyAvailable = showSearch && availabilityChecked;
  const [selectedSize, setSize] = useState('');
  const size = showSearch ? selectedSize : '';
  const [selectedOrder, setOrder] = useState<PriceOrder>('featured');
  const order = showSearch ? selectedOrder : 'featured';
  const [allSizesRequested, setAllSizesRequested] = useState(false);
  const [selectedIds, setCompare] = useState<string[]>([]);
  const compareSource = useRef<HTMLButtonElement | null>(null);
  const compareCount = useRef<HTMLSpanElement>(null);
  const compareToggle = useRef<HTMLButtonElement>(null);
  const userToggled = useRef(false);
  useEffect(() => {
    if (!userToggled.current) return;
    userToggled.current = false;
    const source = compareSource.current;
    compareSource.current = null;
    const stopPulse = compareCount.current && pulseComparisonCount(compareCount.current);
    const stopFlight = source && flyToComparison(source);
    return () => { stopPulse?.(); stopFlight?.(); };
  }, [selectedIds]);
  const [selectionReady, setSelectionReady] = useState(false);
  const [comparisonNotice, setComparisonNotice] = useState('');
  const [bookmark, setBookmark] = useState<PageBookmark>();
  const [returnLimit, setReturnLimit] = useState<number | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [productPage, setProductPage] = useState<{ key: string; limit: number }>({ key: '', limit: DISPLAY_BATCH });
  const [guestSaved, setGuestSaved] = useState<string[]>([]);
  const [wardrobeAccount, setWardrobeAccount] = useState<string | null>(null);
  const search = useWeeklySearch(accountId, searchSettings?.weekly_limit, isDemo);
  const query = showSearch ? search.term : '';
  const [selectedLocation, setNearbyLocation] = useState<{ distances: Map<string, number> } | null>(null);
  const nearbyLocation = showSearch ? selectedLocation : null;
  const [locationAreaId, setLocationAreaId] = useState<string | null>(null);
  const [locationBusy, setLocationBusy] = useState(false);
  const [locationFeedback, setLocationFeedback] = useState('');
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const navMarker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const toolbar = document.querySelector<HTMLElement>('.cc-home .cc-mobile-toolbar');
    if (!toolbar) return;
    const sync = () => {
      document.documentElement.style.setProperty('--mobile-toolbar-height', toolbar.offsetHeight + 'px');
    };
    const observer = new ResizeObserver(sync);
    observer.observe(toolbar);
    sync();
    return () => { observer.disconnect(); document.documentElement.style.removeProperty('--mobile-toolbar-height'); };
  }, []);
  const navContainer = useRef<HTMLDivElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const [navPinned, setNavPinned] = useState(false);
  useEffect(() => {
    const marker = navMarker.current;
    if (!marker) return;
    const observer = new IntersectionObserver(([entry]) => setNavPinned(entry.boundingClientRect.bottom <= 0));
    observer.observe(marker);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!mobileMoreOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!navContainer.current?.contains(event.target as Node)) setMobileMoreOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setMobileMoreOpen(false); moreButton.current?.focus(); }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [mobileMoreOpen]);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const filtersButton = useRef<HTMLButtonElement>(null);
  const filtersPanel = useRef<HTMLFieldSetElement>(null);
  function dismissFilters() {
    setMobileFiltersOpen(false);
    filtersButton.current?.focus({ preventScroll: true });
    filtersButton.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }
  const hasAccountSession = Boolean(accountId);
  const accountPath = `/${locale}/account`;
  const favoritesPath = `/${locale}/favorites`;
  const accountFavorites = useSavedPieces(catalog?.source === 'database' ? accountId : null, true);
  const saveToAccount = Boolean(accountId && catalog?.source === 'database');

  const nearbyRequest = useRef<AbortController | null>(null);
  const locationHint = t(locale, 'نحسب المسافة للمحلات على جهازك. تقدر تختار المنطقة يدويًا من غير إذن الموقع.', 'Distances are calculated on your device. You can choose an area without sharing your location.');
  useEffect(() => () => nearbyRequest.current?.abort(), []);
  const storeDistances = nearbyLocation?.distances ?? EMPTY_DISTANCES;
  const nearbyStoreIds = useMemo(() => new Set(
    [...storeDistances].filter(([, distance]) => distance <= NEARBY_RADIUS_KM).map(([id]) => id),
  ), [storeDistances]);
  const showNearbyStores = useCallback(async () => {
    nearbyRequest.current?.abort();
    const controller = new AbortController();
    nearbyRequest.current = controller;
    setLocationBusy(true);
    setLocationFeedback('');
    try {
      const coords = await getCurrentCoordinates();
      controller.signal.throwIfAborted();
      const pins = isDemo ? initialStores.flatMap(store => {
        const position = storeCoordinates(store);
        return position ? [{ id: store.id, areaId: store.areaId, ...position }] : [];
      }) : await publicPins(controller.signal, coords, NEARBY_RADIUS_KM);
      controller.signal.throwIfAborted();
      const ordered = pins.map(pin => ({ ...pin, distance: distanceKm(coords, pin) }))
        .sort((a, b) => a.distance - b.distance);
      setNearbyLocation({ distances: new Map(ordered.map(pin => [pin.id, pin.distance])) });
      setLocationAreaId(ordered[0]?.areaId ?? null);
    } catch (error) {
      if (controller.signal.aborted) return;
      setNearbyLocation(null);
      const reason = error instanceof Error ? error.message : 'location_unavailable';
      setLocationFeedback(reason === 'location_denied'
        ? t(locale, 'لم تسمح بتحديد موقعك. يمكنك اختيار المنطقة يدويًا أو عرض كل المحلات.', 'Location permission was denied. Choose an area manually or view all stores.')
        : reason === 'location_unsupported'
          ? t(locale, 'تحديد الموقع غير متاح في هذا المتصفح. اختر المنطقة يدويًا أو اعرض كل المحلات.', 'Location is unavailable in this browser. Choose an area manually or view all stores.')
          : t(locale, 'تعذر تحديد موقعك الآن. اختر المنطقة يدويًا أو حاول مرة أخرى.', 'Could not determine your location. Choose an area manually or try again.'));
    } finally {
      if (!controller.signal.aborted) setLocationBusy(false);
    }
  }, [locale, isDemo, initialStores]);

  function clearNearby() {
    nearbyRequest.current?.abort();
    setLocationBusy(false);
    setNearbyLocation(null);
    setLocationAreaId(null);
    setLocationFeedback('');
  }

  function chooseArea(id: string) {
    nearbyRequest.current?.abort();
    setLocationBusy(false);
    setNearbyLocation(null);
    setLocationAreaId(null);
    setLocationFeedback('');
    writeArea(id);
  }

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    const supabase = createSupabaseBrowserClient();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setAccountId(session?.user.id ?? null);
      setAuthReady(true);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!accountId) return;
    let active = true;
    void createSupabaseBrowserClient().from('profiles').select('role,account_type').eq('id', accountId).maybeSingle()
      .then(({data}) => {
        if (active) setWardrobeAccount(data?.account_type === 'customer' && data.role !== 'admin' ? accountId : null);
      });
    return () => { active = false; };
  }, [accountId]);

  const areaIndex = useMemo(() => new Map(areas.map(item => [item.id, item])), [areas]);
  const savedIds = useMemo(() => new Set(saveToAccount ? accountFavorites.pieces.map(p => p.product_id) : guestSaved), [saveToAccount, accountFavorites.pieces, guestSaved]);
  const areaName = (id: string) => {
    const a = areaIndex.get(id);
    return a ? (ar ? a.ar : a.en) : '';
  };

  // The server starts with the phone's three columns: there the first rows are on screen at once,
  // while wider screens open on the hero and re-order the rows below it.
  const columns = useSyncExternalStore(subscribeGridWidth, gridColumns, () => 3);
  const maxPrice = max < MAX_PRICE ? max : undefined;
  const hasActiveFilters = Boolean(category || size || maxPrice !== undefined || onlyAvailable ||
    attributeKeys.some(k => attributes[k]) || query.trim() || nearbyLocation || area !== 'all' || order !== 'featured');
  const productFilterKey = useMemo(() => JSON.stringify({
    area: nearbyLocation ? 'all' : area, category, query, order, columns, size, onlyAvailable, maxPrice,
    attributes: attributeKeys.some(k => attributes[k]) ? attributes : undefined,
    nearby: nearbyLocation ? [...nearbyStoreIds] : undefined, metadata: !catalog?.discovery?.sizes,
  }), [area, category, query, order, columns, size, onlyAvailable, maxPrice, attributes, nearbyLocation, nearbyStoreIds, catalog]);
  const visibleProductLimit = returnLimit ?? (productPage.key === productFilterKey ? productPage.limit : DISPLAY_BATCH);
  // Column count affects only the two promoted lanes (cursor bucket 0).
  // If both lanes fit in the first page, reuse that SSR page and its cursor.
  const useInitial = !hasActiveFilters && !allSizesRequested && Boolean(catalog?.discovery) &&
    (columns === 5 || catalog?.discovery?.after?.[0] !== 0);
  const resume = bookmark?.key === productFilterKey ? bookmark : undefined;
  if (bookmark && !resume) setBookmark(undefined);
  const results = useDiscoveryPage(catalog, productFilterKey, useInitial && !resume,
    visibleProductLimit, search.refresh, search.prepared, resume);
  function submitSearch() {
    cancelRestore();
    setReturnLimit(null);
    setBookmark(undefined);
    setProductPage({ key: '', limit: DISPLAY_BATCH });
    void search.submit(term => prepareSearch(productFilterKey, term));
  }
  // Keep public SSR cards visible while loading a width-specific first page.
  // Never show them as a response to a search or an active filter.
  const page = results.data ?? (!resume && !hasActiveFilters && results.loading ? catalog : null);
  const products = page?.products ?? EMPTY_PRODUCTS;
  const stores = page?.stores ?? EMPTY_STORES;
  const selectedMissing = catalog?.source === 'database' && !results.loading && !results.error
    ? selectedIds.filter(id => !products.some(p => p.id === id) && !initialProducts.some(p => p.id === id))
    : [];
  const comparison = useComparisonRecords(selectedMissing);
  const extra = comparison.data;
  const storeIndex = useMemo(() => new Map([...initialStores, ...(extra?.stores ?? []), ...stores].map(item => [item.id, item])),
    [initialStores, extra, stores]);
  const productIndex = useMemo(() => new Map([...initialProducts, ...(extra?.products ?? []), ...products].map(item => [item.id, item])),
    [initialProducts, extra, products]);
  const compare = selectedIds.filter(id => productIndex.has(id));
  const storeById = (id: string) => storeIndex.get(id)!;
  const productById = (id: string) => productIndex.get(id)!;
  const metadata = catalog?.discovery?.sizes ? catalog.discovery : results.data?.discovery;
  const sizes = useMemo(() => catalogSizes(metadata?.sizes ? [{ sizes: metadata.sizes }] : products), [metadata, products]);

  // Isolated, offline demo fixtures retain the in-memory filter. Live rows
  // are already filtered, sorted and counted by the anonymous database RPC.
  const { visible, matchingCounts } = useMemo(() => {
    if (!isDemo) return { visible: products, matchingCounts: new Map(stores.map(item => [item.id, item.products])) };
    return searchCatalog(products, { stores: storeIndex, areas: areaIndex }, {
      area, category, attributes, query, size, order, onlyAvailable,
      nearby: nearbyLocation ? nearbyStoreIds : null, maxPrice,
    });
  }, [area, areaIndex, attributes, category, maxPrice, nearbyLocation, nearbyStoreIds, onlyAvailable, order, products, query, size, storeIndex, isDemo, stores]);
  const orderedProducts = useMemo(() => results.data?.discovery && (!useInitial || columns === 5)
    ? visible : orderProducts(visible, stores, columns, order), [visible, stores, columns, order, results.data, useInitial]);
  const visibleProducts = orderedProducts.slice(0, visibleProductLimit);
  const total = page?.discovery?.total ?? visible.length;

  const relatedStores = useMemo(() => {
    const list = stores.filter((store) => nearbyLocation
      ? nearbyStoreIds.has(store.id)
      : area === 'all' || store.areaId === area);
    return nearbyLocation
      ? list.sort((a, b) => (storeDistances.get(a.id) ?? Infinity) - (storeDistances.get(b.id) ?? Infinity))
      : list;
  }, [area, nearbyLocation, nearbyStoreIds, storeDistances, stores]);

  const publishedCategories = CATEGORY_IDS.filter(id =>
    metadata?.categories?.includes(id) ?? products.some(product => product.category === id));
  const publishedAreas = areas.filter(a =>
    metadata?.publishedAreas?.includes(a.id) ?? stores.some(store => store.areaId === a.id));
  const hasMore = Boolean(page?.discovery?.after);
  const loadingMore = results.loading;
  const catalogError = initialError || results.error;
  const retry = initialError ? retryInitial : results.retry;

  // Keep public product IDs in this tab only. A deep link never drops a prior pick.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      let ids: string[] = [];
      try { ids = comparisonIds(JSON.parse(sessionStorage.getItem(COMPARE_KEY) ?? '[]')); } catch { /* optional storage */ }
      const url = new URL(window.location.href);
      const pendingId = url.searchParams.get('compare');
      if (isProductKey(pendingId) && !ids.includes(pendingId)) {
        if (ids.length < MAX_COMPARE) ids.push(pendingId);
        else setComparisonNotice(t(locale, 'احذف قطعة من المقارنة لإضافة قطعة أخرى.', 'Remove a piece before adding another.'));
      }
      if (pendingId !== null) {
        url.searchParams.delete('compare');
        history.replaceState(history.state, '', url);
      }
      setCompare(ids);
      setSelectionReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [locale]);

  useEffect(() => {
    if (!selectionReady) return;
    const valid = catalog && !loadingMore && comparison.ready && !catalogError ? selectedIds.filter(id => productIndex.has(id)) : selectedIds;
    try { sessionStorage.setItem(COMPARE_KEY, JSON.stringify(valid)); } catch { /* optional storage */ }
    if (valid.length === selectedIds.length) return;
    const frame = requestAnimationFrame(() => {
      setCompare(current => current === selectedIds ? valid : current);
      setComparisonNotice(t(locale, 'بعض القطع لم تعد منشورة.', 'Some pieces are no longer listed.'));
    });
    return () => cancelAnimationFrame(frame);
  }, [selectionReady, selectedIds, catalog, loadingMore, comparison.ready, catalogError, productIndex, locale]);

  const cancelRestore = useDiscoveryHistory({
    ready: Boolean(catalog && (!isSupabaseConfigured() || (authReady && (accountId || searchSettings)))),
    loading: loadingMore, pieces: visibleProducts, nearby: Boolean(nearbyLocation),
    filters: { account: accountId, category, size, order, price: priceText, available: onlyAvailable,
      attributes, limit: visibleProductLimit, term: query, searchRequestId: search.requestId },
    bookmarks: results.bookmarks, resume, restoring: returnLimit,
    apply(saved) {
      setCategory(saved.category);
      if (showSearch) {
        setSize(saved.size);
        setOrder(saved.order ?? 'featured');
        setAttributes(saved.attributes);
        setPriceText(saved.price);
        setOnlyAvailable(saved.available);
        search.restoreTerm(saved.term, saved.searchRequestId);
      }
      setBookmark(saved.bookmark);
      setReturnLimit(saved.limit);
    },
    finish(limit) {
      setProductPage({ key: productFilterKey, limit });
      setReturnLimit(null);
    },
  });

  const resetFilters = () => {
    cancelRestore();
    setReturnLimit(null);
    setProductPage({ key: '', limit: DISPLAY_BATCH });
    setBookmark(undefined);
    clearNearby();
    setAttributes(emptyAttributes);
    setSize('');
    setOrder('featured');
    setAllSizesRequested(false);
    writeArea('all');
    search.clear();
    setCategory(null);
    setPriceText(String(MAX_PRICE));
    setBudgetRejected(false);
    setOnlyAvailable(false);
  };
  const toggleCategory = (id: Category) => setCategory((c) => (c === id ? null : id));
  const mobileCategories = (
    <div className="cc-mobile-filter-categories cc-chips" role="group" aria-label={t(locale, 'الفئات', 'Categories')}>
      <button type="button" aria-pressed={category === null} className={category === null ? 'is-active' : ''} onClick={() => setCategory(null)}>
        {category === null && <Check size={12} aria-hidden="true" />}
        {t(locale, 'الكل', 'All')}
      </button>
      {CATEGORY_IDS.map(id => (
        <button key={id} type="button" aria-pressed={category === id} className={category === id ? 'is-active' : ''} onClick={() => toggleCategory(id)}>
          {category === id && <Check size={12} aria-hidden="true" />}
          {CATEGORY_LABEL[id][locale]}
        </button>
      ))}
    </div>
  );
  function toggleSaved(id: string, isSaved: boolean) {
    if (saveToAccount) void accountFavorites.setSaved(id, !isSaved);
    else setGuestSaved((items) => isSaved ? items.filter((item) => item !== id) : [...items, id]);
  }
  const toggleCompare = (id: string) => {
    userToggled.current = true;
    setComparisonNotice('');
    setCompare(ids => toggleId(ids, id));
    if (compare.includes(id) && compare.length <= 2) setCompareOpen(false);
  };
  const removeCompare = toggleCompare;
  const clearCompare = () => { setCompare([]); setCompareOpen(false); setComparisonNotice(''); };

  const otherLocale = ar ? 'en' : 'ar';
  const selectedArea = nearbyLocation && locationAreaId && areas.some((item) => item.id === locationAreaId)
    ? locationAreaId
    : area;

  const areaSelect = (id: string, className: string) => (
    <AreaSelect id={id} className={className} locale={locale} areas={areas} value={selectedArea} onChange={chooseArea} />
  );

  const balanceText = typeof search.remaining === 'number'
    ? t(locale, `باقي ${search.remaining} محاولات بحث`, `${search.remaining} ${search.remaining === 1 ? 'search' : 'searches'} left`)
    : search.remaining === null
      ? t(locale, 'بحث غير محدود', 'Unlimited searches')
      : search.balanceFailed
        ? t(locale, 'تعذّر تحميل رصيد البحث', 'Search balance unavailable')
        : t(locale, 'جارٍ تحميل الرصيد…', 'Loading balance…');

  function searchField(id: string) {
    return <label className="cc-query-field" htmlFor={id} dir={ar ? 'rtl' : 'ltr'}>
      {accountId && <span id={id + '-balance'} className="cc-search-balance" role="status">{balanceText}</span>}
      <SearchExampleInput id={id} locale={locale} value={search.draft} onChange={search.setDraft}
        describedBy={accountId ? id + '-balance' : undefined} disabled={!filtersReady} />
    </label>;
  }

  return (
    <main className="cc-home" dir={ar ? 'rtl' : 'ltr'} lang={locale} data-filtered={hasActiveFilters || undefined}>
      <a className="cc-skip" href="#discover">{t(locale, 'تخطَّ إلى الاكتشاف', 'Skip to discovery')}</a>
      <div className="cc-home-first-screen">
      <DemoNotice locale={locale} isDemo={isDemo} />
      {catalogLoading && <p className="cc-data-message" role="status">{t(locale, 'جارٍ تحميل بيانات المحلات والمنتجات…', 'Loading stores and products…')}</p>}
      {catalogError && !catalog && <p className="cc-data-message is-error" role="alert">
        {t(locale, 'تعذر تحميل بيانات المحلات والمنتجات.', 'Could not load stores and products.')}
        {' '}<button type="button" className="cc-chip-clear" onClick={retry}>{t(locale, 'إعادة المحاولة', 'Retry')}</button>
      </p>}

      <div className="cc-mobile-header">
        <div className="cc-mobile-toolbar">
          {showSearch && areaSelect('area-search-mobile', 'cc-area-search-mobile')}
          <div className="cc-mobile-toolbar-actions">
            {!hasAccountSession && <a className="cc-mobile-auth-link" href={`/${locale}/login`}>{t(locale, 'تسجيل الدخول', 'Sign in')}</a>}
            <a className={`cc-mobile-auth-link is-primary${hasAccountSession ? '' : ' cc-signup-attention'}` } href={hasAccountSession ? accountPath : `/${locale}/register`}>
              {hasAccountSession ? t(locale, 'حسابي', 'My account') : t(locale, 'إنشاء حساب', 'Create account')}
            </a>
            <button type="button" className="ccu-trigger" popoverTarget="catalog-updates" aria-label={t(locale, 'القائمة', 'Menu')} aria-haspopup="dialog">
              <Menu size={23} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <section id="catalog-updates" popover="auto" role="dialog" dir={ar ? 'rtl' : 'ltr'} aria-labelledby="catalog-updates-title">
              <header>
                <h2 id="catalog-updates-title">{t(locale, 'القائمة', 'Menu')}</h2>
                <button type="button" popoverTarget="catalog-updates" popoverTargetAction="hide" aria-label={t(locale, 'إغلاق', 'Close')}><X size={18} /></button>
              </header>
              <nav aria-label={t(locale, 'التنقل الرئيسي', 'Main navigation')}>
                <a href={homePath(otherLocale)} lang={otherLocale} hrefLang={otherLocale}>{ar ? 'English' : 'العربية'}</a>
                <a href={`/${locale}/stores`}>{t(locale, 'دليل المحلات', 'Store directory')}</a>
                <a href={favoritesPath}>{t(locale, 'المفضلة', 'Favorites')}</a>
                <a href={`/${locale}/join-store`}>{t(locale, 'تسجيل محل', 'List your store')}</a>
              </nav>
            </section>
          </div>
        </div>
        <div className="cc-mobile-brand"><Brand locale={locale} /></div>
      </div>

      <header className="cc-header">
        <Brand locale={locale} />
        <nav className="cc-nav" aria-label={t(locale, 'التنقل الرئيسي', 'Main navigation')}>
          {!hasAccountSession && <a className="cc-dashboard-link cc-auth-login" href={`/${locale}/login`}>{t(locale, 'تسجيل الدخول', 'Sign in')}</a>}
          <div className="cc-nav-account-tools">
            <a className={`cc-dashboard-link${hasAccountSession ? '' : ' cc-signup-attention'}`} href={hasAccountSession ? accountPath : `/${locale}/register`}>{hasAccountSession ? t(locale, 'حسابي', 'My account') : t(locale, 'إنشاء حساب', 'Create account')}</a>
            <a className="cc-lang" href={homePath(otherLocale)} lang={otherLocale} hrefLang={otherLocale} aria-label={ar ? 'Switch to English' : 'التبديل إلى العربية'}>
              {ar ? 'EN' : 'عربي'}
            </a>
          </div>
        </nav>
      </header>

      <div className="cc-nav-slot">
        <span ref={navMarker} className="cc-nav-marker" aria-hidden="true" />
        <div ref={navContainer} className={navPinned ? 'cc-site-navigation is-pinned' : 'cc-site-navigation'}>
          <nav className="cc-mobile-tabbar" aria-label={t(locale, 'أقسام الموقع', 'Site navigation')}>
            <a className="is-current" href={homePath(locale)} aria-current="page"><HomeIcon size={21} aria-hidden="true" /><span>{t(locale, 'الرئيسية', 'Home')}</span></a>
            <a href="#discover" onClick={() => setMobileMoreOpen(false)}><Search size={21} aria-hidden="true" /><span>{t(locale, 'البحث', 'Search')}</span></a>
            <a href={favoritesPath}><Heart size={21} aria-hidden="true" /><span>{t(locale, 'المفضلة', 'Favorites')}</span></a>
            <a href={`/${locale}/stores`}><StoreIcon size={21} aria-hidden="true" /><span>{t(locale, 'المحلات', 'Stores')}</span></a>
            <a href={`/${locale}/online-stores`} aria-label={t(locale, 'المتاجر الأونلاين', 'Online stores')}><ShoppingBag size={21} aria-hidden="true" /><span className="cc-nav-short">{t(locale, 'أونلاين', 'Online')}</span><span className="cc-nav-full">{t(locale, 'المتاجر الأونلاين', 'Online stores')}</span></a>
            <button ref={moreButton} type="button" aria-expanded={mobileMoreOpen} aria-controls="cc-mobile-more" onClick={() => setMobileMoreOpen((open) => !open)}>
              <Menu size={21} aria-hidden="true" /><span>{t(locale, 'المزيد', 'More')}</span>
            </button>
          </nav>
          <nav id="cc-mobile-more" className="cc-mobile-more" hidden={!mobileMoreOpen} inert={!mobileMoreOpen} aria-label={t(locale, 'المزيد من الروابط', 'More links')}>
            {hasAccountSession
              ? <a href={accountPath}>{t(locale, 'حسابي', 'My account')}</a>
              : <>
                  <a href={`/${locale}/login`}>{t(locale, 'تسجيل الدخول', 'Sign in')}</a>
                  <a href={`/${locale}/register`}>{t(locale, 'إنشاء حساب', 'Create account')}</a>
                </>}
            {accountId && wardrobeAccount === accountId && <a href={accountPath + '#wardrobe'}>{t(locale, 'دولابي', 'My wardrobe')}</a>}
            <a href={`/${locale}/subscriptions`}>{t(locale, 'الاشتراكات', 'Subscriptions')}</a>
            <a href={`/${locale}/join-store`}>{t(locale, 'لأصحاب المحلات', 'For store owners')}</a>
            <a href={homePath(otherLocale)} lang={otherLocale} hrefLang={otherLocale}>{ar ? 'English' : 'العربية'}</a>
          </nav>
        </div>
      </div>
      <Hero locale={locale} />
      <JourneyStrip locale={locale} />
      </div>

      {searchPending && <div className="cc-mobile-search" aria-hidden="true" />}
      {showSearch && <form className="cc-mobile-search" role="search" onSubmit={(e) => { e.preventDefault(); submitSearch(); document.getElementById('discover')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); }}>
        <button type="submit" className="cc-submit-search" aria-busy={search.busy} disabled={!filtersReady || search.busy}>{t(locale, 'بحث', 'Search')}</button>
        {searchField('cc-q-mobile')}
        <button ref={filtersButton} type="button" aria-label={mobileFiltersOpen ? t(locale, 'إغلاق التصفية', 'Close filters') : t(locale, 'التصفية', 'Filters')} disabled={!filtersReady} aria-expanded={mobileFiltersOpen} aria-controls="cc-filters" onClick={event => {
          // A second tap can arrive before React has committed the first.
          setMobileFiltersOpen(open => !open);
          const keyboard = event.detail === 0;
          requestAnimationFrame(() => {
            const panel = filtersPanel.current;
            if (!panel?.classList.contains('is-mobile-open')) {
              if (keyboard) filtersButton.current?.focus({ preventScroll: true });
              return;
            }
            if (keyboard) panel.focus({ preventScroll: true });
            panel.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
          });
        }}>
          {mobileFiltersOpen ? <X size={19} aria-hidden="true" /> : <SlidersHorizontal size={19} aria-hidden="true" />}
        </button>
      </form>}

      {campaign?.enabled && <CampaignBanner campaign={campaign} locale={locale} />}

      <section id="discover" className="cc-discover" aria-labelledby="discover-title">
        <div className="cc-section-head">
          <p className="cc-eyebrow cc-eyebrow-dark"><span aria-hidden="true" />{t(locale, 'الاكتشاف', 'Discover')}</p>
          <h2 id="discover-title">{t(locale, 'ابحث وقارن واختر محلك', 'Search, compare, pick your store')}</h2>
          <p>{isDemo
            ? t(locale, 'تصفح قطعًا من محلات القاهرة، وتأكد من السعر والتوفر مع المحل.', 'Browse pieces from Cairo stores. Confirm prices and availability with the store.')
            : t(locale, 'اكتشف المنتجات التي نشرتها المحلات المشاركة في مناطق القاهرة المختلفة، وتأكد من السعر والتوفر قبل الزيارة.', 'Explore products published by participating stores across Cairo, and confirm price and availability before you visit.')}</p>
        </div>

        {showSearch && <><form className="cc-controls" role="search" onKeyDown={(e) => {
          if (e.key === 'Enter' && e.target instanceof HTMLInputElement && e.target.type !== 'search') e.preventDefault();
        }} onSubmit={(e) => { e.preventDefault(); submitSearch(); }}>
          <div className="cc-search">
            <button type="submit" className="cc-submit-search" aria-busy={search.busy} disabled={!filtersReady || search.busy}>{t(locale, 'بحث', 'Search')}</button>
            {searchField('cc-q')}
            {(query || search.draft) && (
              <button type="button" className="cc-icon-btn" onClick={search.clear} aria-label={t(locale, 'مسح البحث', 'Clear search')}><X size={16} aria-hidden="true" /></button>
            )}
          </div>
          <div className="cc-location-controls">
            {areaSelect('area-search', 'cc-area-search')}
          </div>
          <fieldset disabled={!filtersReady} id="cc-filters" className={`cc-filters${mobileFiltersOpen ? ' is-mobile-open' : ''}`}
            ref={filtersPanel} tabIndex={-1} onKeyDown={e => {
              if (e.key === 'Escape' && mobileFiltersOpen && filtersButton.current?.offsetWidth) dismissFilters();
            }}>
            <legend><SlidersHorizontal size={15} aria-hidden="true" /> {t(locale, 'تصفية', 'Filters')}</legend>
            {mobileCategories}
            <div className="cc-price">
              <label htmlFor="cc-price-value">{t(locale, 'أقصى سعر (ج.م)', 'Max price (EGP)')}</label>
              <div className="cc-price-controls">
                <input type="range" aria-label={t(locale, 'أقصى سعر بالجنيه', 'Maximum price in EGP')} min={0} max={MAX_PRICE} step={1} value={max} onChange={(e) => { setPriceText(e.target.value); setBudgetRejected(false); }} />
                <input id="cc-price-value" type="text" dir="ltr" inputMode="numeric" value={priceText === '' ? '' : nf.format(max)}
                  aria-describedby={budgetRejected ? 'cc-budget-hint' : undefined}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => {
                    const field = e.currentTarget;
                    const edit = editBudget(field.value, field.selectionStart, (e.nativeEvent as InputEvent).inputType);
                    setBudgetRejected(!edit);
                    if (!edit) return;
                    field.value = edit.display;
                    field.setSelectionRange(edit.caret, edit.caret);
                    setPriceText(edit.raw);
                  }}
                  onBlur={() => { setBudgetRejected(false); if (priceText === '') setPriceText(String(MAX_PRICE)); }} />
              </div>
            </div>
            {budgetRejected && <p id="cc-budget-hint" role="status">{t(locale, 'اكتب مبلغًا صحيحًا مثل 1,250. لم نغيّر السعر المحدد.', 'Enter a whole amount such as 1,250. Your limit is unchanged.')}</p>}
            <div className="garment-fields">{attributeKeys.map(field => <GarmentSelect key={field} field={field} locale={locale} filter
              value={attributes[field]} onChange={value => setAttributes(current => ({ ...current, [field]: value }))} />)}</div>
            <div className="cc-filter-actions">
              <label className="cc-check">
                <input type="checkbox" checked={onlyAvailable} onChange={(e) => setOnlyAvailable(e.target.checked)} />
                <span>{t(locale, 'المتاح فقط', 'Available only')}</span>
              </label>
              <div className="cc-nearby-tools">
                <button type="button" className={`cc-nearby-button${nearbyLocation ? ' is-active' : ''}`} aria-pressed={Boolean(nearbyLocation)} onClick={() => nearbyLocation ? clearNearby() : void showNearbyStores()} disabled={locationBusy}>
                  <LocateFixed size={16} aria-hidden="true" />
                  {locationBusy ? t(locale, 'جارٍ التحديد…', 'Locating…') : locationFeedback ? t(locale, 'إعادة المحاولة', 'Try again') : nearbyLocation ? t(locale, 'إلغاء فلتر القرب', 'Clear nearby filter') : t(locale, 'المحلات القريبة مني', 'Stores near me')}
                </button>
              </div>
            </div>
            {locationFeedback ? <p role="status">{locationFeedback}</p>
              : !nearbyLocation && <small className="cc-location-hint">{locationHint}</small>}
            <button type="button" className="cc-filters-close" onClick={dismissFilters}>{t(locale, 'إغلاق التصفية', 'Close filters')}</button>
          </fieldset>
        </form>
        <div className="cc-search-feedback" role="status" aria-live="polite">
          {search.message === 'login' && <a href={`/${locale}/login`}>{t(locale, 'سجّل الدخول لاستخدام رصيد البحث الأسبوعي', 'Sign in to use your weekly searches')}</a>}
          {search.message === 'long' && t(locale, 'اكتب عبارة بحث لا تتجاوز ٥٠٠ حرف.', 'Use up to 500 characters for your search.')}
          {search.message === 'error' && t(locale, 'تعذّر إتمام البحث. حاول مجددًا.', 'Could not complete your search. Please retry.')}
          {searchSettings?.weekly_limit && search.message === 'limit' && t(locale, 'استخدمت عمليات البحث الخمس. يتجدد رصيدك يوم السبت بتوقيت القاهرة.', 'You have used all five searches. Your balance resets on Saturday, Cairo time.')}
        </div></>}

        {/* Guests can still browse categories when the search controls are disabled. */}
        {!showSearch && !searchPending && (
          <details className="cc-category-filter-only">
            <summary>{t(locale, 'تصفية حسب الفئة', 'Filter by category')}</summary>
            {mobileCategories}
          </details>
        )}
        <div className="cc-chips" role="group" aria-label={t(locale, 'الفئات', 'Categories')}>
          {CATEGORY_IDS.map((id) => (
            <button key={id} type="button" className={category === id ? 'is-active' : ''} aria-pressed={category === id} onClick={() => toggleCategory(id)}>
              {category === id && <Check size={15} aria-hidden="true" />}
              {ar ? CATEGORY_LABEL[id].ar : CATEGORY_LABEL[id].en}
            </button>
          ))}
          {hasActiveFilters && <button type="button" className="cc-chip-clear" onClick={resetFilters}>{t(locale, 'مسح التصفية', 'Clear filters')}</button>}
        </div>

        {searchPending && <div className="cc-size-row" aria-hidden="true" />}
        {showSearch && (
          <div className="cc-size-row">
            {(hasMore || sizes.length > 0 || size) && (
              <select id="cc-size" aria-label={t(locale, 'المقاس', 'Size')}
                value={size} onChange={e => setSize(e.target.value)} disabled={!filtersReady}>
                <option value="">{t(locale, 'كل المقاسات', 'All sizes')}</option>
                {size && !sizes.includes(size) && <option value={size}>{size}</option>}
                {sizes.map(value => <option key={value} value={value}>{value === '5XL+' ? t(locale, 'أكبر من 4XL', 'Over 4XL') : value}</option>)}
              </select>
            )}
            <select id="cc-price-order" aria-label={t(locale, 'ترتيب القطع حسب السعر بعد الخصم', 'Sort by price after discount')}
              value={order} disabled={!filtersReady} onChange={e => {
                if (isPriceOrder(e.target.value)) setOrder(e.target.value);
              }}>
              <option value="featured">{t(locale, 'ترتيب العرض', 'Default order')}</option>
              <option value="ascending">{t(locale, 'الأقل سعرًا', 'Lowest price')}</option>
              <option value="descending">{t(locale, 'الأعلى سعرًا', 'Highest price')}</option>
            </select>
            {hasMore && !metadata?.sizes && !catalogError && !loadingMore && (
              <button type="button" className="cc-load-sizes" disabled={!filtersReady} onClick={() => setAllSizesRequested(true)}>
                {t(locale, 'تحميل كل المقاسات', 'Load all sizes')}
              </button>
            )}
            {hasActiveFilters && <button type="button" onClick={resetFilters}>{t(locale, 'مسح التصفية', 'Clear filters')}</button>}
          </div>
        )}
        {comparison.loading && <p className="cc-data-message" role="status">
          {t(locale, 'جارٍ تحميل قطع المقارنة…', 'Loading comparison pieces…')}
        </p>}
        {comparison.error && <p className="cc-data-message is-error" role="alert">
          {t(locale, 'تعذر تحميل بعض قطع المقارنة.', 'Some comparison pieces could not load.')}
          {' '}<button type="button" className="cc-chip-clear" onClick={comparison.retry}>{t(locale, 'إعادة المحاولة', 'Retry')}</button>
        </p>}
        {comparisonNotice && <p className="cc-data-message" role="status">{comparisonNotice}</p>}
        <p className="cc-count" role="status" aria-live="polite">
          {!catalog ? null : search.busy || (loadingMore && !visible.length)
            ? t(locale, 'جارٍ البحث…', 'Searching…')
            : loadingMore
            ? t(locale, 'جارٍ تحميل بقية النتائج…', 'Loading more results…')
            : hasMore && !results.data?.discovery ? t(locale, `تم تحميل ${nf.format(visible.length)} قطعة حتى الآن`, `${formatNumber(visible.length, locale)} pieces loaded so far`)
            : ar ? `${nf.format(total)} قطعة` : `${formatNumber(total, locale)} piece${total === 1 ? '' : 's'}`}
          {nearbyLocation ? <> · {t(locale, 'في نطاق 25 كم', 'Within 25 km')}</> : area !== 'all' && <> · {areaName(area)}</>}
        </p>

        {((!accountId && guestSaved.length > 0) || accountFavorites.loadError || accountFavorites.writeError) && (
          <div className="cc-saved-controls">
            {!accountId && guestSaved.length > 0 && (
              <a className="cc-saved-link" href={`/${locale}/login`}>{t(locale, 'سجّل الدخول لحفظ القطع في حسابك', 'Sign in to save pieces to your account')}</a>
            )}
            {accountFavorites.loadError && <>
              <span role="alert">{t(locale, 'تعذر تحميل المفضلة.', 'Could not load your favourites.')}</span>
              <button className="cc-chip-clear" type="button" onClick={accountFavorites.retry}>{t(locale, 'إعادة المحاولة', 'Retry')}</button>
            </>}
            {accountFavorites.writeError && !visibleProducts.some(p => p.id === accountFavorites.failedId) && <span role="alert">{t(locale, 'تعذر تحديث المفضلة. حاول مرة أخرى.', 'Could not update your favourites. Try again.')}</span>}
          </div>
        )}

        {resume && <button type="button" className="cc-btn cc-btn-ghost cc-btn-dark" onClick={() => {
          setBookmark(undefined);
          setProductPage({ key: '', limit: DISPLAY_BATCH });
        }}>{t(locale, 'العودة لأول النتائج', 'Back to first results')}</button>}
        {(catalogLoading || (loadingMore && !visible.length)) && <CatalogPlaceholder />}
        {visible.length > 0 ? (
          <ul className="cc-grid">
            {visibleProducts.map((p, position) => {
              const s = storeById(p.storeId);
              const isSaved = savedIds.has(p.id);
              const isCompared = compare.includes(p.id);
              const full = !isCompared && selectedIds.length >= MAX_COMPARE;
              const name = ar ? p.ar : p.en;
              return (
                <li key={p.id} data-piece={p.id} className="cc-card">
                  <div className="cc-card-media">
                    <ProductLink className="cc-product-image-link" href={`/${locale}/products/${p.id}`} aria-label={ar ? `تفاصيل ${name}` : `Details for ${name}`}><CatalogImage nearViewport={position >= 6} image={p.image} width={700} height={525} alt={name} /></ProductLink>
                    {(p.discountPercent ?? 0) > 0 && <span className="cc-discount-ribbon" data-high-discount={(p.discountPercent ?? 0) > 30 || undefined}>{ar ? `خصم ${nf.format(p.discountPercent!)}٪` : `${p.discountPercent}% OFF`}</span>}
                    {p.offer ? <span className="cc-badge cc-badge-offer" data-high-discount={isDemo && p.offer > 30 || undefined}><Tag size={12} aria-hidden="true" />{isDemo ? (ar ? `خصم ${nf.format(p.offer)}٪` : `${p.offer}% off`) : t(locale, 'عرض من المحل', 'Store offer')}</span> : null}
                    <button type="button" className={`cc-heart ${isSaved ? 'is-saved' : ''}`} aria-pressed={isSaved} aria-busy={accountFavorites.pendingIds.has(p.id)} disabled={saveToAccount && (accountFavorites.loading || accountFavorites.loadError || accountFavorites.pendingIds.has(p.id))} onClick={(event) => {
                      toggleSaved(p.id, isSaved);
                      if (!isSaved) pulseHeart(event.currentTarget);
                    }} aria-label={ar ? `${isSaved ? 'إزالة' : 'حفظ'} ${name} ${isSaved ? 'من المفضلة' : 'في المفضلة'}` : `${isSaved ? 'Remove' : 'Save'} ${name} ${isSaved ? 'from' : 'to'} favourites`}>
                      <Heart size={18} fill={isSaved ? 'currentColor' : 'none'} aria-hidden="true" />
                    </button>
                    {accountFavorites.failedId === p.id && <span className="cc-heart-error" role="alert">{t(locale, 'تعذّر الحفظ. حاول مجددًا.', 'Update failed. Retry.')}</span>}
                  </div>
                  <div className="cc-card-body">
                    <p className="cc-card-cat">{ar ? CATEGORY_LABEL[p.category].ar : CATEGORY_LABEL[p.category].en}<span className="cc-phone-area" title={areaName(s.areaId)}><MapPin size={11} aria-hidden="true" /><span>{areaName(s.areaId)}</span></span></p>
                    <div className="cc-card-title">
                      <h3>{name}</h3>
                      <span className="cc-price-tag">{(p.discountPercent ?? 0) > 0 ? <><del>{money(p.price)}</del><b>{money(salePrice(p.price, p.discountPercent))}</b></> : money(p.price)}</span>
                    </div>
                    {p.sizes.length > 0 && (
                      <p className="cc-card-sizes"><span>{t(locale, 'المقاسات', 'Sizes')}</span> <bdi dir="ltr">{p.sizes.join(' · ')}</bdi></p>
                    )}
                    <a className="cc-store-line" href={`/${locale}/stores/${s.slug}`}>
                      <StoreIcon size={14} aria-hidden="true" /><b>{ar ? s.ar : s.en}</b>
                      <span className="cc-store-area"><span aria-hidden="true">·</span>
                      <MapPin size={13} aria-hidden="true" />{areaName(s.areaId)}</span>
                    </a>
                    <div className="cc-contact-row">
                      <p className={`cc-avail ${p.available ? 'is-on' : 'is-off'}`}>
                        <i aria-hidden="true" />
                        <span className="cc-status-full">{p.available ? t(locale, 'متاح حسب آخر تحديث', 'Available per latest update') : t(locale, 'غير متاح حاليًا', 'Currently unavailable')}</span>
                        <span className="cc-status-short">{p.available ? t(locale, 'متاح', 'In stock') : t(locale, 'غير متاح', 'Sold out')}</span>
                      </p>
                      <WhatsAppLink product={p} phone={s.phone} number={s.whatsapp} locale={locale} compact shortLabel={t(locale, 'راسل المحل', 'Message')} />
                    </div>
                    <div className="cc-card-actions">
                      <button type="button" className={`cc-compare-btn ${isCompared ? 'is-active' : ''}`} aria-pressed={isCompared} disabled={full || !selectionReady} onClick={(event) => {
                        if (!isCompared) compareSource.current = event.currentTarget;
                        toggleCompare(p.id);
                      }} title={full ? t(locale, 'يمكن مقارنة ثلاث قطع كحد أقصى', 'You can compare up to three pieces') : undefined}>
                        {isCompared ? <Check size={15} aria-hidden="true" /> : <CompareScale size={17} />}
                        <span className="cc-status-full">{isCompared ? t(locale, 'ضمن المقارنة', 'Comparing') : t(locale, 'قارن', 'Compare')}</span>
                        <span className="cc-status-short">{isCompared ? t(locale, 'مضافة', 'Added') : t(locale, 'قارن', 'Compare')}</span>
                        <span className="cc-sr"> {name}</span>
                      </button>
                      <a className="cc-store-link" href={`/${locale}/stores/${s.slug}`}>
                        {t(locale, 'صفحة المحل', 'View store')}<GoIcon locale={locale} size={15} />
                        <span className="cc-sr"> {ar ? s.ar : s.en}</span>
                      </a>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : catalog && !hasMore && !loadingMore && !catalogError && (
          <div className="cc-empty">
            <p><b>{t(locale, 'لا توجد قطع تطابق اختياراتك.', 'No pieces match your choices.')}</b></p>
            <p>{t(locale, 'جرّب منطقة أو فئة أخرى، أو ارفع حد السعر.', 'Try another area or category, or raise the price limit.')}</p>
            <button type="button" className="cc-btn cc-btn-primary" onClick={resetFilters}>{t(locale, 'عرض كل القطع', 'Show everything')}</button>
          </div>
        )}
        {catalogError && catalog && (
          <p className="cc-data-message is-error" role="alert">
            {t(locale, 'تعذر تحميل بقية النتائج.', 'Could not load the remaining results.')}
            {' '}<button type="button" className="cc-chip-clear" onClick={retry}>{t(locale, 'إعادة المحاولة', 'Retry')}</button>
          </p>
        )}
        {(visible.length > visibleProductLimit || (hasMore && !catalogError)) && (
          <div className="cc-load-more-wrap">
            <button
              type="button"
              className="cc-btn cc-btn-ghost cc-btn-dark"
              disabled={loadingMore && visible.length <= visibleProductLimit}
              onClick={() => setProductPage({ key: productFilterKey, limit: visibleProductLimit + DISPLAY_BATCH })}
            >
              {loadingMore && visible.length <= visibleProductLimit
                ? t(locale, 'جارٍ التحميل…', 'Loading…')
                : t(locale, 'عرض المزيد من القطع', 'Load more pieces')}
            </button>
          </div>
        )}
      </section>

      <section className="cc-mobile-featured-stores" aria-labelledby="cc-mobile-stores-title">
        <div className="cc-mobile-shelf-heading">
          <div>
            <p>{t(locale, 'المحلات', 'Stores')}</p>
            <h2 id="cc-mobile-stores-title">{nearbyLocation ? t(locale, 'محلات قريبة منك', 'Stores near you') : t(locale, 'محلات مرتبطة باختياراتك', 'Stores behind your results')}</h2>
          </div>
          {showSearch && <button type="button" onClick={() => nearbyLocation ? clearNearby() : void showNearbyStores()} disabled={locationBusy}>
            <MapPin size={14} aria-hidden="true" />{nearbyLocation ? t(locale, 'إلغاء فلتر القرب', 'Clear nearby filter') : t(locale, 'المحلات القريبة مني', 'Stores near me')}
          </button>}
        </div>
        {showSearch && (locationFeedback ? <p className="cc-mobile-location-feedback" role="status">{locationFeedback}</p>
          : !nearbyLocation && <small className="cc-location-hint">{locationHint}</small>)}
        <div className="cc-mobile-store-rail">
          {relatedStores.slice(0, 6).map((store) => (
            <a key={store.id} className="cc-mobile-store-card" href={`/${locale}/stores/${store.slug}`}>
              <CatalogImage nearViewport image={store.image} width={420} height={280} alt={ar ? store.ar : store.en} />
              <span>{ar ? store.ar : store.en}</span>
              <small><MapPin size={12} aria-hidden="true" />{areaName(store.areaId)}</small>
            </a>
          ))}
        </div>
      </section>

      <section className="cc-stores" aria-labelledby="stores-title">
        <div className="cc-section-head cc-section-head-row">
          <div>
            <p className="cc-eyebrow cc-eyebrow-dark"><span aria-hidden="true" />{t(locale, 'المحلات', 'Stores')}</p>
            <h2 id="stores-title">{nearbyLocation ? t(locale, 'محلات قريبة منك', 'Stores near you') : t(locale, 'محلات مرتبطة باختياراتك', 'Stores behind your results')}</h2>
          </div>
          <a className="cc-btn cc-btn-ghost cc-btn-dark" href={`/${locale}/stores`}>{t(locale, 'دليل المحلات الكامل', 'Full store directory')}<GoIcon locale={locale} /></a>
        </div>
        <ul className="cc-store-grid">
          {relatedStores.map((s) => {
            const n = matchingCounts.get(s.id) ?? 0;
            const address = ar ? s.addressAr : s.addressEn;
            return (
              <li key={s.id} className="cc-store-card">
                <CatalogImage nearViewport image={s.image} width={700} height={525} alt={ar ? s.ar : s.en} />
                <div>
                  <p className="cc-card-cat">{areaName(s.areaId)}</p>
                  <h3><a href={`/${locale}/stores/${s.slug}`}>{ar ? s.ar : s.en}</a></h3>
                  <p className="cc-store-desc">{ar ? s.descriptionAr : s.descriptionEn}</p>
                  <p className="cc-store-addr"><MapPin size={14} aria-hidden="true" />{address}</p>
                  {nearbyLocation && storeDistances.has(s.id) && <p className="cc-store-distance">{t(locale, `على بُعد ${nf.format(Math.round(storeDistances.get(s.id)! * 10) / 10)} كم`, `${formatNumber(Math.round(storeDistances.get(s.id)! * 10) / 10, locale)} km away`)}</p>}
                  {!hasMore && <p className="cc-store-count">{n > 0
                    ? t(locale, `${nf.format(n)} من نتائجك`, `${formatNumber(n, locale)} of your results`)
                    : isDemo
                      ? t(locale, 'محل في المنطقة', 'Store in this area')
                      : t(locale, `${nf.format(s.products)} قطعة منشورة`, `${formatNumber(s.products, locale)} published pieces`)}</p>}
                  <div className="cc-store-actions">
                    <a href={`/${locale}/stores/${s.slug}`}>{t(locale, 'عرض المحل', 'View store')}<GoIcon locale={locale} size={15} /></a>
                    <a href={s.locationUrl || `https://maps.google.com/?q=${encodeURIComponent(address)}`} target="_blank" rel="noreferrer">
                      <Navigation size={14} aria-hidden="true" />{t(locale, 'الاتجاهات', 'Directions')}
                      <span className="cc-sr"> {t(locale, '(تفتح في نافذة جديدة)', '(opens in a new tab)')}</span>
                    </a>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {catalog?.source === 'database' && (publishedCategories.length > 0 || publishedAreas.length > 0) && (
        <nav className="cc-browse-links" aria-labelledby="browse-catalog-title">
          <h2 id="browse-catalog-title">{t(locale, 'تصفّح الملابس حسب الفئة والمنطقة', 'Browse clothing by category and area')}</h2>
          <ul>
            {publishedCategories.map(id => (
              <li key={id}><a href={'/' + locale + '/' + id}>{CATEGORY_LABEL[id][locale]}</a></li>
            ))}
            {publishedAreas.map(a => (
              <li key={a.id}><a href={'/' + locale + '/locations/' + encodeURIComponent(a.id)}>
                {ar ? 'ملابس في ' + a.ar : 'Clothing in ' + a.en}
              </a></li>
            ))}
          </ul>
        </nav>
      )}

      <VisitSection locale={locale} />
      <VisitQuestions locale={locale} />
      <SiteFooter locale={locale} isDemo={isDemo} />

      {compare.length > 0 && (
        <aside className="cc-compare" aria-label={t(locale, 'مقارنة القطع', 'Compare pieces')} onKeyDown={event => {
          if (compareOpen && event.key === 'Escape') {
            setCompareOpen(false);
            compareToggle.current?.focus({ preventScroll: true });
          }
        }}>
          {compareOpen && compare.length >= 2 && (
            <ComparisonPanel {...{ compare, productById, storeById, areaName, locale, isDemo }} categoryLabels={CATEGORY_LABEL} />
          )}
          <div className="cc-compare-bar">
            {compare.length === MAX_COMPARE && <small role="status">{t(locale, 'لاستبدال قطعة، احذفها من المقارنة أولًا.', 'Remove a piece to replace it.')}</small>}
            <p className="cc-compare-title">
              <CompareScale size={17} />
              <b>{t(locale, 'المقارنة', 'Compare')}</b>
              <span ref={compareCount} className="cc-compare-count" aria-live="polite" aria-atomic="true">
                {nf.format(compare.length)}{t(locale, ' من ', ' of ')}{nf.format(MAX_COMPARE)}
              </span>
            </p>
            <ul>
              {compare.map((id) => {
                const p = productById(id);
                return (
                  <li key={id}>
                    <span>{ar ? p.ar : p.en}</span>
                    <button type="button" onClick={() => removeCompare(id)} aria-label={t(locale, `إزالة ${p.ar} من المقارنة`, `Remove ${p.en} from comparison`)}><X size={14} aria-hidden="true" /></button>
                  </li>
                );
              })}
            </ul>
            <button ref={compareToggle} type="button" className="cc-btn cc-btn-primary cc-compare-go" disabled={compare.length < 2} aria-expanded={compareOpen} onClick={() => setCompareOpen((o) => !o)}>
              {compare.length < 2 ? t(locale, 'اختر قطعة أخرى', 'Pick one more') : compareOpen ? t(locale, 'إخفاء المقارنة', 'Hide comparison') : t(locale, 'اعرض المقارنة', 'Show comparison')}
            </button>
            <button type="button" className="cc-icon-btn" onClick={clearCompare} aria-label={t(locale, 'مسح المقارنة', 'Clear comparison')}><X size={18} aria-hidden="true" /></button>
          </div>
        </aside>
      )}
    </main>
  );
}
