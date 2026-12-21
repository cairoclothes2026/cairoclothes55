// Use the same two-decimal units and half-up sale calculation as lib/number-format.
// The suggestion is never sent separately. The merchant's normal save persists it.
function saleCents(base,keep){
  return Math.round(base*keep/10000);
}
export function priceProposal(price,percentage=0){
  if(!Number.isFinite(price)||price<0||price>10000000||
     !Number.isFinite(percentage)||percentage<0||percentage>100)return null;
  const base=Math.round(price*100),discount=Math.round(percentage*100);
  if(Math.abs(price-base/100)>1e-9||Math.abs(percentage-discount/100)>1e-9)return null;
  const keep=10000-discount,current=saleCents(base,keep);
  const rounded=Math.round(current/5000)*5000;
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
  let undo=null;
  function snapshot(){
    if(!price.validity.valid||!discount.validity.valid)return null;
    return priceProposal(price.valueAsNumber,discount.value===''?0:discount.valueAsNumber);
  }
  function refresh(){
    const p=snapshot();
    box.hidden=!p;
    if(!p){undo=null;return}
    if(undo&&(undo.base!==p.base||undo.discount!==p.discount))undo=null;
    const offer=p.proposedBase!==undefined;
    now.textContent=tr('سعر البيع الحالي ','Current selling price ')+money(p.current);
    proposed.hidden=!offer;
    proposed.textContent=offer?tr('المقترح لأقرب 50 جنيهًا ','Nearest 50 EGP ')+money(p.rounded):'';
    let message='';
    if(offer||undo){
      const value=offer?p.proposedBase:p.base;
      message=(offer?tr('السعر الأصلي المقترح ','Proposed list price '):tr('السعر الأصلي في المسودة ','List price in draft '))+
        money(value)+tr(' · الخصم ثابت ',' · Discount stays at ')+digits.format(p.discount/100)+'%';
      if(undo)message+=tr(' · احفظ المنتج لتأكيد التغيير.',' · Save the product to confirm.');
    }else if(p.unavailable){
      message=tr('التقريب يتجاوز الحد المسموح للسعر الأصلي.','Rounding would exceed the list price limit.');
    }else if(p.current>0&&p.current<2500){
      message=tr('لن يُقرّب هذا السعر إلى صفر.','This price will not be rounded down to zero.');
    }
    note.textContent=message;
    note.hidden=!message;
    action.hidden=!offer&&!undo;
    action.disabled=price.disabled||discount.disabled||!!price.form?.querySelector('button[type="submit"]:disabled');
    action.textContent=undo?tr('تراجع','Undo'):tr('تطبيق التقريب على المسودة','Apply to draft');
  }
  function edited(event){
    if(event.isTrusted)undo=null;
    refresh();
  }
  action.addEventListener('click',()=>{
    const p=snapshot();
    if(!p||price.disabled||discount.disabled||price.form?.querySelector('button[type="submit"]:disabled'))return;
    const revert=undo&&undo.base===p.base&&undo.discount===p.discount;
    if(!revert&&p.proposedBase===undefined){refresh();return}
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

let watching=false;
export function initPrice(){
  if(watching)return;
  watching=true;
  document.querySelectorAll(panelSelector).forEach(wirePrice);
  new MutationObserver(changes=>{
    for(const change of changes)for(const node of change.addedNodes){
      if(node.nodeType!==1)continue;
      if(node.matches(panelSelector))wirePrice(node);
      else node.querySelectorAll(panelSelector).forEach(wirePrice);
    }
  }).observe(document.body,{childList:true,subtree:true});
}
