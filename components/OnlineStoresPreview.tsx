'use client';

import { useEffect, useSyncExternalStore, useState, type FormEvent } from 'react';
import Image from 'next/image';
import { Check, CreditCard, ShoppingBag } from 'lucide-react';
import { StoreAddress } from './StoreAddress';
import { PageBrand } from './PageBrand';
import { StoreAreaSelect } from './StoreAreaSelect';
import type { Area, Locale } from '@/lib/catalog';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase';
import {
  allowedPanel, initialPreview, loadPreview, managedShops, panelOrders, storePreview, subscribePreview,
  type Panel, type PreviewAccess, type PreviewItem, type PreviewShop, type PreviewState,
} from '@/lib/online-preview';

type PageProps = { locale: Locale; shopId?: string; areas: Area[]; area?: string; children?: React.ReactNode };

export function OnlineStoresPreview(props: PageProps) {
  const [access, setAccess] = useState<PreviewAccess | null>(null);
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const { auth } = createSupabaseBrowserClient();
    let active: AbortController | undefined;
    let currentUser: string | undefined;
    function refresh(userId?: string) {
      active?.abort();
      if (!userId || currentUser !== userId) setAccess(null);
      currentUser = userId;
      if (!userId) return;
      active = new AbortController();
      const { signal } = active;
      void fetch('/api/online-stores/access', { cache: 'no-store', signal })
        .then(response => response.ok ? response.json() : null)
        .then((viewer: PreviewAccess | null) => {
          if (!signal.aborted) setAccess(viewer?.userId === userId ? viewer : null);
        })
        .catch(() => { if (!signal.aborted) setAccess(null); });
    }
    const { data: { subscription } } = auth.onAuthStateChange((_event, session) => refresh(session?.user.id));
    const restore = (event: PageTransitionEvent) => { if (event.persisted) refresh(currentUser); };
    const clear = () => { active?.abort(); setAccess(null); };
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', restore);
    return () => {
      active?.abort();
      subscription.unsubscribe();
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', restore);
    };
  }, []);

  return <Storefront key={access ? access.userId + access.role : 'guest'} {...props} access={access} />;
}

function Storefront({ locale, shopId, areas, area, access, children }: PageProps & { access: PreviewAccess | null }) {
  const ar = locale === 'ar';
  const t = (arabic: string, english: string) => ar ? arabic : english;
  const data = useSyncExternalStore(subscribePreview, () => loadPreview(access), () => initialPreview);
  const [panel, setPanel] = useState<Panel>('browse');
  const [merchantId, setMerchantId] = useState('');
  const [purchase, setPurchase] = useState<{ shop: PreviewShop; item: PreviewItem } | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [size, setSize] = useState('M');
  const [message, setMessage] = useState('');
  const base = '/' + locale + '/online-stores';
  const managed = managedShops(access, data.shops);
  const stores = [...initialPreview.shops, ...managed];
  const visibleStores = area ? stores.filter(store => store.areaId === area) : stores;
  const firstStoreWithImage = children ? -1 : visibleStores.findIndex(store => store.items.length > 0);
  const shop = stores.find(s => s.id === shopId);
  const merchant = managed.find(s => s.id === merchantId) ?? managed[0];
  const canTestOrder = access && (access.role !== 'merchant' || managed.some(s => s.id === shop?.id));
  const money = (value: number) => new Intl.NumberFormat(ar ? 'ar-EG-u-nu-latn' : 'en-EG', {style:'currency',currency:'EGP', maximumFractionDigits:2}).format(value);
  function save(next: PreviewState) {
    if (!access) return false;
    try { storePreview(access, next); return true; }
    catch { setMessage(t('تعذّر حفظ المعاينة في المتصفح. تأكد من توفر مساحة أو جرّب صورة أصغر.', 'Unable to save the preview in this browser. Check storage or try a smaller photo.')); return false; }
  }
  function openPanel(next: Panel) {
    if (!allowedPanel(access, next)) return;
    setPanel(next); setPurchase(null); setMessage('');
  }
  function pay() {
    if (!access || !canTestOrder || !purchase || purchase.shop.id !== shop?.id || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) return;
    const order = { id: crypto.randomUUID(), customerId: access.userId, shopId: purchase.shop.id, shop: purchase.shop.name, item: purchase.item.name, size, quantity, unitPrice: purchase.item.price, confirmed: false, date: new Date().toISOString() };
    if (save({...data, orders:[order, ...data.orders]})) {
      if (access.role === 'merchant') setMerchantId(purchase.shop.id);
      openPanel(access.role === 'customer' ? 'orders' : access.role);
      setMessage(t('تمت محاكاة الطلب. لم يُخصم أي مبلغ ولم يُرسل طلب فعلي.', 'Test order saved. No money was charged and no real order was sent.'));
    }
  }
  async function addItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!merchant || !allowedPanel(access, 'merchant')) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const name = {ar:String(fields.get('ar')).trim(),en:String(fields.get('en')).trim()};
    const price = Number(fields.get('price'));
    const file = fields.get('image');
    if (!name.ar || !name.en || !Number.isFinite(price) || price <= 0) return;
    if (!(file instanceof File) || !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 900000) {
      setMessage(t('اختر صورة JPG أو PNG أو WebP أصغر من 900 كيلوبايت.', 'Choose a JPG, PNG or WebP image under 900 KB.')); return;
    }
    const reader = new FileReader();
    reader.onerror = () => setMessage(t('تعذّرت قراءة الصورة.', 'Could not read the photo.'));
    reader.onload = () => {
      const item = {id:crypto.randomUUID(),name,price,image:String(reader.result)};
      if (save({...data, shops:managed.map(s => s.id === merchant.id ? {...s,items:[...s.items,item]} : s)})) {
        form.reset(); setMessage(t('أُضيف المنتج إلى صفحة المتجر.', 'Product added to the storefront.'));
      }
    };
    reader.readAsDataURL(file);
  }
  const sections: [Panel,string][] = [
    ['browse', t('المتاجر','Stores')], ['orders',t('طلباتي','My orders')],
    ['merchant',t('مساحة التاجر','Merchant desk')], ['admin',t('معاينة الإدارة','Admin preview')]
  ];
  const tabs = sections.filter(([key]) => allowedPanel(access, key));
  const visibleOrders = panelOrders(access, panel, data.orders, merchant?.id);
  const listLink = area ? base + '?area=' + encodeURIComponent(area) : base;
  const shopLink = (id: string) => listLink + (area ? '&' : '?') + 'shop=' + encodeURIComponent(id);
  return <main className="online-market" dir={ar ? 'rtl' : 'ltr'} lang={locale}>
    <header><PageBrand locale={locale}/><a href={'/' + (ar ? 'en' : 'ar') + '/online-stores' + (shopId ? '?shop=' + encodeURIComponent(shopId) : '')}>{ar ? 'English' : 'العربية'}</a></header>
    <div className="online-wrap">
      <h1>{t('المتاجر الأونلاين','Online stores')}</h1>
      {panel === 'browse' && !shopId && <>
        <StoreAreaSelect locale={locale} areas={areas} area={area} />
        {children}
        {children && <h2 className="online-samples">{t('متاجر للمعاينة', 'Demo stores')}</h2>}
      </>}
      <p className="online-notice">{access
        ? t('معاينة تجريبية لحسابك في جلسة المتصفح الحالية فقط. لا يُخصم أي مبلغ ولا يُرسل طلب حقيقي إلى التاجر.', 'Preview for this account and browser session only. No payment is taken or real order placed.')
        : t('متاجر تجريبية للعرض فقط. الطلب والدفع غير متاحين حاليًا.', 'Sample storefronts only. Ordering and payments are not available yet.')}</p>
      {tabs.length > 1 && <nav className="online-tabs" aria-label={t('أقسام المعاينة','Preview sections')}>{tabs.map(([key,label]) => <button key={key} aria-pressed={panel === key} onClick={() => openPanel(key)}>{label}</button>)}</nav>}
      {message && <p role="status" className="online-notice">{message}</p>}
        {panel === 'browse' && !purchase && (!shopId ? <>
          {!visibleStores.length && !children && <p role="status">{t('لا توجد متاجر أونلاين في هذه المنطقة حاليًا.', 'No online stores in this area yet.')}</p>}
          <div className="online-grid cc-store-tiles">{visibleStores.map((s, position) => {
            const location = areas.find(item => item.id === s.areaId);
            return <a key={s.id} href={shopLink(s.id)} className="online-card">
              {s.items[0] && <Image src={s.items[0].image} width={420} height={270} unoptimized alt=""
                loading={position === firstStoreWithImage ? 'eager' : 'lazy'} fetchPriority={position === firstStoreWithImage ? 'high' : undefined}/>}
              <div>
                <h2><bdi>{s.name[locale]}</bdi></h2>
                <StoreAddress locale={locale} area={location?.[locale]} />
                <b>{s.items.length} {ar ? 'قطعة' : s.items.length === 1 ? 'piece' : 'pieces'}</b>
              </div>
            </a>;
          })}</div>
        </> : <>
          <a href={listLink}>{t('كل المتاجر','All stores')}</a>
          <h2>{shop ? shop.name[locale] : t('المتجر غير موجود في هذه المعاينة','Store not found in this preview')}</h2>
          {shop && !shop.items.length && <p>{t('لم يضف التاجر منتجات بعد.','This merchant has not listed products yet.')}</p>}
          <div className="online-grid">{shop?.items.map((item, position) => <article className="online-card" key={item.id}>
            <Image src={item.image} width={420} height={270} unoptimized alt={item.name[locale]}
              loading={position === 0 ? 'eager' : 'lazy'} fetchPriority={position === 0 ? 'high' : undefined}/>
            <div><h3>{item.name[locale]}</h3><strong>{money(item.price)}</strong>
              {canTestOrder && <button className="online-action" onClick={() => {setPurchase({shop,item});setQuantity(1);setSize('M');setMessage('');}}><ShoppingBag size={16}/>{t('جرّب الطلب','Try a test order')}</button>}</div>
          </article>)}</div>
        </>)}
        {panel === 'browse' && canTestOrder && purchase && <section className="online-box">
          <h2>{t('إتمام الطلب','Checkout')}</h2><p>{purchase.shop.name[locale]} · {purchase.item.name[locale]}</p>
          <form onSubmit={e => {e.preventDefault();pay();}}>
            <label>{t('المقاس','Size')}<select value={size} onChange={e=>setSize(e.target.value)}>{['S','M','L','XL'].map(s=><option key={s}>{s}</option>)}</select></label>
            <label>{t('الكمية','Quantity')}<input type="number" min="1" max="10" required value={quantity || ''} onChange={e=>setQuantity(Number(e.target.value))}/></label>
            <p>{t('التوصيل في المعاينة مجاني.','Delivery is free in this preview.')}</p>
            <strong>{t('الإجمالي','Total')} · {money(purchase.item.price*quantity)}</strong>
            <button className="online-action"><CreditCard size={18}/>{t('محاكاة دفع ناجح','Simulate successful payment')}</button>
            <button type="button" onClick={()=>setMessage(t('رُفض الدفع التجريبي. لم يُسجَّل طلب. يمكنك المحاولة مجددًا.', 'Test payment declined. No order was placed. You can retry.'))}>{t('تجربة رفض الدفع','Simulate declined payment')}</button>
            <button type="button" onClick={()=>openPanel('browse')}>{t('العودة للمتجر','Back to store')}</button>
          </form>
        </section>}
        {panel === 'merchant' && merchant && allowedPanel(access, panel) && <>
          <section className="online-box">
          {managed.length === 1 ? <h2>{merchant.name[locale]}</h2> :
            <label>{t('متجري','My store')}<select value={merchant.id} onChange={e=>{setMerchantId(e.target.value);setMessage('');}}>{managed.map(s=><option key={s.id} value={s.id}>{s.name[locale]}</option>)}</select></label>}
          <a href={shopLink(merchant.id)}>{t('افتح صفحة المتجر','Open storefront')}</a>
          <details key={merchant.id}><summary>{t('إضافة منتج','Add product')}</summary><form onSubmit={addItem}>
            <label>{t('صورة المنتج','Product photo')}<input type="file" name="image" accept="image/png,image/jpeg,image/webp" required/></label>
            <label>{t('الاسم بالعربية','Product name in Arabic')}<input name="ar" required maxLength={100}/></label>
            <label>{t('الاسم بالإنجليزية','Product name in English')}<input name="en" required maxLength={100}/></label>
            <label>{t('السعر بالجنيه','Price in EGP')}<input type="number" name="price" min="0.01" max="1000000" step="0.01" required/></label>
            <button className="online-action">{t('أضف المنتج','Add product')}</button>
          </form></details></section>
        </>}
        {panel !== 'browse' && allowedPanel(access, panel) && <section className="online-box"><h2>{panel === 'merchant' ? t('طلبات المتجر','Store orders') : panel === 'admin' ? t('كل الطلبات التجريبية في هذه الجلسة','All test orders in this session') : t('طلباتي','My orders')}</h2>
          {!visibleOrders.length && <p>{t('لا توجد طلبات حتى الآن.','No orders yet.')}</p>}
          {visibleOrders.map(o=><article className="online-order" key={o.id}>
            <strong>{o.item[locale]} · {money(o.unitPrice*o.quantity)}</strong><p>{o.shop[locale]} · {o.size} × {o.quantity}</p>
            <small>#{o.id.slice(0,8)} · {new Date(o.date).toLocaleString(ar?'ar-EG':'en-GB')}</small>
            <p>{o.confirmed ? t('تم تأكيد الطلب التجريبي','Test order confirmed') : t('تمت محاكاة الدفع','Test payment complete')}</p>
            {panel==='merchant' && merchant && o.shopId === merchant.id && !o.confirmed && <button onClick={()=>save({...data,orders:data.orders.map(order=>order.id===o.id && order.shopId === merchant.id?{...order,confirmed:true}:order)})}><Check size={16}/>{t('تأكيد الطلب','Confirm order')}</button>}
          </article>)}
        </section>}
    </div>
  </main>;
}

