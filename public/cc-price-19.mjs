// Use the same two-decimal units and half-up sale calculation as lib/number-format.
// Only the confirmed, adjusted base is saved. The API checks the sale independently.
function saleCents(base,keep){
  return Math.round(base*keep/10000);
}
export function priceProposal(price,percentage=0){
  if(!Number.isFinite(price)||price<0||price>10000000||
     !Number.isFinite(percentage)||percentage<0||percentage>100)return null;
  const base=Math.round(price*100),discount=Math.round(percentage*100);
  if(Math.abs(price-base/100)>1e-9||Math.abs(percentage-discount/100)>1e-9)return null;
  const keep=10000-discount,current=saleCents(base,keep);
  const rounded=base>0&&keep>0?Math.max(1,Math.round(current/1000))*1000:0;
  // Never turn a low positive price into a free item, or alter an exact price.
  if(rounded===0||rounded===current)return {base,discount,current};
  const proposedBase=Math.round(rounded*10000/keep);
  if(proposedBase>1000000000||saleCents(proposedBase,keep)!==rounded){
    return {base,discount,current,unavailable:true};
  }
  return {base,discount,current,rounded,proposedBase};
}

const panelSelector='.merchant-products-page form.merchant-product-form .modal-fields';
const attached=new WeakSet();
function wirePrice(row){
  if(attached.has(row))return;
  const price=row.querySelector('input[type="number"][max="10000000"]');
  const discount=row.querySelector('input[type="number"][max="100"]');
  if(!price||!discount||price.form!==discount.form)return;
  attached.add(row);
  const ar=row.closest('.merchant-products-page').dir==='rtl';
  const tr=(a,e)=>ar?a:e;
  const digits=new Intl.NumberFormat(ar?'ar-EG-u-nu-latn':'en-US',{maximumFractionDigits:2});
  const money=cents=>digits.format(cents/100)+tr(' جنيه',' EGP');
  const box=document.createElement('div');
  box.className='cc-price-review';
  const summary=document.createElement('div');
  summary.setAttribute('role','status');
  summary.setAttribute('aria-atomic','true');
  const now=document.createElement('strong');
  const proposed=document.createElement('strong');
  const note=document.createElement('div');
  const action=document.createElement('button');
  action.type='button';
  summary.append(now,proposed,note);
  box.append(summary,action);
  row.append(box);
  const helper=discount.closest('label')?.querySelector('small');
  const rule=tr('يُقرّب سعر البيع بعد الخصم إلى أقرب 10 جنيهات. أقل سعر موجب 10 جنيهات.',
    'Sale prices are rounded to the nearest 10 EGP after discount. The minimum positive price is 10 EGP.');
  if(helper)helper.textContent=rule;
  const original=/^(تعديل المنتج|Edit product)$/i.test(price.form.querySelector('h2')?.textContent.trim()||'')?snapshot():null;
  const unchanged=p=>original&&original.base===p.base&&original.discount===p.discount;
  let undo=null;
  function pending(p){
    return !!p && !unchanged(p) && (p.proposedBase!==undefined || p.unavailable);
  }
  // Intercept both Enter and explicit submission before React begins saving or uploading.
  price.form.addEventListener('submit',event=>{
    const p=snapshot();
    if(p && !pending(p))return;
    event.preventDefault();
    event.stopImmediatePropagation();
    refresh();
    if(p?.proposedBase!==undefined){
      action.focus({preventScroll:true});
      box.scrollIntoView({block:'center',behavior:'instant'});
    }else price.focus();
  },true);
  function snapshot(){
    if(!price.validity.valid||!discount.validity.valid)return null;
    return priceProposal(price.valueAsNumber,discount.value===''?0:discount.valueAsNumber);
  }
  function refresh(){
    const p=snapshot();
    box.hidden=!p;
    if(!p){undo=null;return}
    if(undo&&(undo.base!==p.base||undo.discount!==p.discount))undo=null;
    const offer=pending(p)&&p.proposedBase!==undefined;
    now.textContent=offer?tr('قبل التقريب ','Before rounding ')+money(p.current)
      :tr('سعر البيع ','Selling price ')+money(p.current);
    proposed.hidden=!offer;
    proposed.textContent=offer?tr('سعر البيع بعد التقريب ','Sale price after rounding ')+money(p.rounded):'';
    let message='';
    if(offer){
      message=p.discount
        ?tr('لثبات الخصم عند ','To keep the discount at ')+digits.format(p.discount/100)+
          tr('٪، سيتغيّر السعر الأصلي من ','%, the list price will change from ')+money(p.base)+tr(' إلى ',' to ')+money(p.proposedBase)+'. '
        :'';
      message+=tr('التقريب إلزامي. أكّد السعر أو عدّل البيانات قبل الحفظ.',
                  'Rounding is required. Confirm the price or edit the values before saving.');
    }else if(undo){
      message=tr('تم التأكيد. احفظ المنتج لنشر السعر.','Confirmed. Save the product to publish this price.');
    }else if(pending(p)){
      message=tr('تعذّر التقريب. عدّل السعر أو الخصم قبل الحفظ.','Adjust the price or discount before saving.');
    }else if(unchanged(p)&&p.proposedBase!==undefined){
      message=tr('السعر الحالي محفوظ. سيُطبّق التقريب عند تغيير السعر أو الخصم.',
                 'Your current price stays until you change the price or discount.');
    }
    note.textContent=message;
    note.hidden=!message;
    action.hidden=!offer&&!undo;
    action.disabled=price.disabled||discount.disabled||!!price.form?.querySelector('button[type="submit"]:disabled');
    action.textContent=undo?tr('تراجع','Undo'):tr('تأكيد السعر المقرّب','Confirm rounded price');
  }
  function edited(event){
    if(event.isTrusted)undo=null;
    refresh();
  }
  action.addEventListener('click',()=>{
    const p=snapshot();
    if(!p||price.disabled||discount.disabled||price.form?.querySelector('button[type="submit"]:disabled'))return;
    const revert=undo&&undo.base===p.base&&undo.discount===p.discount;
    if(!revert&&(!pending(p)||p.proposedBase===undefined)){refresh();return}
    const value=revert?undo.original:String(p.proposedBase/100);
    undo=revert?null:{original:price.value,base:p.proposedBase,discount:p.discount};
    // A single native input event updates the controlled draft, never the separate
    // autosaving card field. Saving remains an explicit action in the existing form.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(price,value);
    price.dispatchEvent(new Event('input',{bubbles:true}));
    refresh();
  });
  for(const input of [price,discount])input.addEventListener('input',edited);
  const sync=new MutationObserver(refresh);
  for(const field of [price,discount,price.form.querySelector('button[type="submit"]')]){
    if(field)sync.observe(field,{attributes:true,attributeFilter:['disabled','value']});
  }
  refresh();
}

// The old quick field autosaved on blur without showing the product's discount.
// Reuse the full editor, including its stored discount, before any price change.
const quickSelector='.merchant-products-page .merchant-product-card .merchant-price-adjust';
function wireQuick(row){
  if(attached.has(row))return;
  const card=row.closest('.merchant-product-card');
  const edit=card.querySelector('.merchant-product-actions button.outline-btn:not(.delete-product-btn)');
  const input=row.querySelector('.merchant-price-input');
  if(!edit||!input)return;
  attached.add(row);
  const ar=row.closest('.merchant-products-page').dir==='rtl';
  const open=document.createElement('button');
  open.type='button';
  open.className='cc-price-change';
  open.textContent=ar?'تعديل السعر':'Edit price';
  const sync=()=>{open.disabled=edit.disabled||input.disabled};
  sync();
  const state=new MutationObserver(sync);
  for(const el of [edit,input])state.observe(el,{attributes:true,attributeFilter:['disabled']});
  open.onclick=()=>{
    if(edit.disabled||input.disabled)return;
    edit.click();
    requestAnimationFrame(()=>{
      const field=document.querySelector('.merchant-product-form .modal-fields input[max="10000000"]');
      if(field){field.focus({preventScroll:true});field.scrollIntoView({block:'center',behavior:'instant'})}
    });
  };
  input.readOnly=true;
  input.tabIndex=-1;
  row.append(open);
  row.classList.add('cc-price-checked');
}
let watching=false;
export function initPrice(){
  if(watching)return;
  watching=true;
  const selector=panelSelector+','+quickSelector;
  const wire=row=>row.matches(quickSelector)?wireQuick(row):wirePrice(row);
  document.querySelectorAll(selector).forEach(wire);
  new MutationObserver(changes=>{
    for(const change of changes)for(const node of change.addedNodes){
      if(node.nodeType!==1)continue;
      if(node.matches(selector))wire(node);
      else node.querySelectorAll(selector).forEach(wire);
    }
  }).observe(document.body,{childList:true,subtree:true});
}
