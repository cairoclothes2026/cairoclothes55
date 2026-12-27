export function enforceSale(source) {
  function replaceOnce(from,to){
    if(source.split(from).length!==2)throw Error("Unexpected merchant route: "+from.slice(0,30));
    source=source.replace(from,()=>to);
  }
  const rule="function isRoundedSale(price, discount) {\n  const cents = Math.round(price * 100);\n  const basis = Math.round(discount * 100);\n  if (price !== cents / 100 || discount !== basis / 100 || price < 0 || price > 10000000 ||\n      discount < 0 || discount > 100) return false;\n  const sale = Math.round(cents * (10000 - basis) / 10000);\n  return sale === 0 ? cents === 0 || basis === 10000 : sale % 1000 === 0;\n}";
  const invalid="return t.json({error:'invalid_product'},{status:400});";
  replaceOnce("function c(e){",rule+"\nconst ccRefresh=()=>e();\nfunction c(e){");
  replaceOnce("let{data:n,error:r}=await e.supabase.from(`products`).update({price_egp:v.price_egp})",
    "const before=await e.supabase.from('products').select('discount_percent').eq('id',D).eq('store_id',e.store.id).maybeSingle();"+
    "if(before.error)return t.json({error:'products_unavailable'},{status:503});if(!before.data)return t.json({error:'product_not_found'},{status:404});"+
    "const rate=Number(before.data.discount_percent);if(!isRoundedSale(v.price_egp,rate))"+invalid+
    "let{data:n,error:r}=await e.supabase.from(`products`).update({price_egp:v.price_egp}).eq('discount_percent',rate)");
  replaceOnce("if(n)return t.json({product:n});","if(n){ccRefresh();return t.json({product:n})}");
  replaceOnce("let u=[];if(i){","const exact=isRoundedSale(O.price_egp,O.discount_percent);if(!i&&!exact)"+invalid+"let u=[];if(i){");
  replaceOnce(".select(`id,images`)"," .select(`id,images,price_egp,discount_percent`)");
  replaceOnce("if(u=e.images??[]","if(!exact&&(Number(e.price_egp)!==O.price_egp||Number(e.discount_percent)!==O.discount_percent))"+invalid+"if(u=e.images??[]");
  // Constrain legacy rows at write time so a newer update cannot be overwritten with an unrounded pair.
  replaceOnce("let _=n.supabase.from(`products`),","let _=n.supabase.from(`products`),preserve=q=>exact?q:q.eq('price_egp',O.price_egp).eq('discount_percent',O.discount_percent),");
  replaceOnce("await _.update({...O,...A}).eq(`id`,D).eq(`store_id`,E).select(h)","await preserve(_.update({...O,...A}).eq(`id`,D).eq(`store_id`,E)).select(h)");
  return source;
}

export function apply13(mods, assets) {
  const raw=mods.get('silk-assets.js');
  if(!raw?.startsWith('export default {')||!raw.endsWith('};\n')||mods.size!==226)throw Error('Unexpected baseline');
  const artwork=JSON.parse(raw.slice('export default '.length,-2));
  const keys=['/cc-interface-13.css','/cc-interface-13.mjs','/cc-nav-13.mjs','/cc-price-13.mjs'];
  if(Object.keys(artwork).length!==12||!artwork['/cairo-clothes-hanger.png']||!artwork['/cc-auth-12.mjs']||
      Object.keys(assets).length!==4||keys.some(k=>artwork[k]||typeof assets[k]!=='string'||assets[k].length<500))throw Error('Unexpected assets');
  const api='_next/static/route-Bb8oX71d.js';
  mods.set(api,enforceSale(mods.get(api)));
  for(const file of ['_next/static/layout-CP-Swm2_.js','_next/static/worker-entry-_JldUzuT.js']){
    const original=mods.get(file);
    if(original.split('/cc-interface-12.css').length!==2||original.split('/cc-interface-12.mjs').length!==2)throw Error('Unexpected layout');
    mods.set(file,original.replaceAll('/cc-interface-12.','/cc-interface-13.'));
  }
  mods.set('silk-assets.js','export default '+JSON.stringify({...artwork,...assets})+';\n');
  return mods;
}
