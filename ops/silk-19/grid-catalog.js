// The client allows same-site paths under /images/. Never accept a storage path from the browser.
function publishedImage(storeId,id,url,origin) {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(origin) || typeof url !== "string") return;
  const prefix = origin.replace(/\/$/, "") + "/storage/v1/object/public/product-images/";
  if (!url.startsWith(prefix)) return;
  const match = /^([0-9a-f-]{36})\/[0-9a-f-]{36}\.(webp|png|jpg|jpeg)$/.exec(url.slice(prefix.length));
  return match && match[1]===storeId && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)
    ? "/images/cc-grid-"+id+"."+match[2] : undefined;
}

export function gridCatalog(catalog, origin = process.env.NEXT_PUBLIC_SUPABASE_URL) {
  if (catalog?.source !== "database" || !Array.isArray(catalog.products)) return catalog;
  const covers=new Map();
  const products=catalog.products.map(product=>{
    const url=product.image;
    const image=publishedImage(product.storeId,product.id,url,origin);
    if(!image)return product;
    covers.set(product.storeId+"|"+url,image);
    return {...product,image}
  });
  const stores=catalog.stores.map(store=>{
    const image=publishedImage(store.id,store.coverId,store.image,origin) || covers.get(store.id+"|"+store.image);
    return image ? {...store,image} : store
  });
  return {...catalog,products,stores}
}
