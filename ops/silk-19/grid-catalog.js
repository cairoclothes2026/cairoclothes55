// The client allows same-site paths under /images/. Never accept a storage path from the browser.
function publishedImage(storeId,id,url) {
  const match=typeof url==="string" && /^https:\/\/njngevsrmxecrpwfhzdx\.supabase\.co\/storage\/v1\/object\/public\/product-images\/([0-9a-f-]{36})\/[0-9a-f-]{36}\.(webp|png|jpg|jpeg)$/.exec(url);
  return match && match[1]===storeId && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)
    ? "/images/cc-grid-"+id+"."+match[2] : undefined;
}

export function gridCatalog(catalog) {
  if (catalog?.source !== "database" || !Array.isArray(catalog.products)) return catalog;
  const covers=new Map();
  const products=catalog.products.map(product=>{
    const url=product.image;
    const image=publishedImage(product.storeId,product.id,url);
    if(!image)return product;
    covers.set(product.storeId+"|"+url,image);
    return {...product,image}
  });
  const stores=catalog.stores.map(store=>{
    const image=publishedImage(store.id,store.coverId,store.image) || covers.get(store.id+"|"+store.image);
    return image ? {...store,image} : store
  });
  return {...catalog,products,stores}
}
