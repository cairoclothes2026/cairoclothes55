// Keep the app's single native control, validation and submit/resend handlers.
// The six visual slots never hold a copy of the code, including in attributes.
const OTP='input[autocomplete="one-time-code"][inputmode="numeric"]';
const portal='.account-portal-card';
const authDigits=s=>s.replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)&15)).replace(/[^0-9]/g,'');
const writeInput=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;

function connectCode(input,host){
  const form=input.form, label=input.closest('label');
  const mail=host.matches(portal);
  const resend=mail && form.querySelector('button.onboarding-text-button[type="button"]');
  const ar=host.closest('[dir]')?.dir==='rtl' || location.pathname.startsWith('/ar/');
  const slots=document.createElement('span');
  slots.className='cc-otp-slots';slots.setAttribute('aria-hidden','true');slots.dir='ltr';
  label.classList.add('cc-otp-label');
  input.classList.add('cc-code-native');
  label.append(slots);
  const ctl=new AbortController(), signal=ctl.signal;
  const on=(el,name,fn)=>el.addEventListener(name,fn,{signal,capture:true});
  let lastSent=null, lastAlert=null, cooldown=0, timer, checking=false;
  const max=input.maxLength>0?input.maxLength:10;
  function paint(){
    const n=Math.max(6,input.value.length);
    if(slots.childElementCount!==n){
      label.style.setProperty('--cc-cells',String(n));
      slots.replaceChildren(...Array.from({length:n},()=>document.createElement('i')));
    }
    const index=Math.min(n-1,input.selectionStart??input.value.length);
    [...slots.children].forEach((cell,i)=>{
      cell.classList.toggle('marked',i<input.value.length);
      cell.classList.toggle('current',i===index);
    });
    // The final letter spacing belongs outside the visible row.
    input.scrollLeft=0;
  }
  function edited(){
    const digits=authDigits(input.value).slice(0,max);
    if(digits!==input.value)writeInput.call(input,digits);
    label.classList.remove('cc-otp-invalid');
    paint();
  }
  function paste(event){
    const raw=event.clipboardData?.getData('text/plain');
    if(!raw)return;
    const digits=authDigits(raw);
    event.preventDefault();
    if(!digits.length||digits.length>max)return;
    const start=digits.length>=6?0:input.selectionStart;
    const end=digits.length>=6?input.value.length:input.selectionEnd;
    const next=input.value.slice(0,start)+digits+input.value.slice(end);
    if(next.length>max)return;
    writeInput.call(input,next);
    input.setSelectionRange(start+digits.length,start+digits.length);
    input.dispatchEvent(new Event('input',{bubbles:true}));
  }
  function tick(){
    clearTimeout(timer);
    const left=Math.ceil((cooldown-Date.now())/1000);
    if(left>0 && resend.isConnected){
      resend.dataset.ccWait=(ar?'بعد ':'in ')+left+(ar?' ث':'s');
      resend.setAttribute('aria-disabled','true');
      timer=setTimeout(tick,1000);
    }else{
      delete resend.dataset.ccWait;
      resend.removeAttribute('aria-disabled');
    }
  }
  function verified(){
    if(!checking || !host.isConnected)return;
    checking=false;
    label.classList.remove('cc-otp-invalid');
    const surface=label.isConnected?label:host;
    surface.classList.add('cc-otp-valid');
    setTimeout(()=>surface.classList.remove('cc-otp-valid'),1400);
  }
  function observe(){
    if(!host.isConnected)return;
    if(!input.isConnected){
      // The admin form is removed after confirmation. The email flow may
      // proceed to the legal consent form without navigating away.
      if(!mail && host.querySelector('[role="status"]')?.textContent.trim().match(/^(Authenticator verified|تم تأكيد التطبيق)/) ||
         mail && host.querySelector('.legal-consent-control') && !host.querySelector(OTP))verified();
      return;
    }
    const sent=mail && host.querySelector(':scope > .onboarding-message.success[role="status"]');
    if(sent && sent!==lastSent && resend){
      cooldown=Date.now()+60000;
      tick();
    }
    lastSent=sent;
    const failure=mail?host.querySelector(':scope > [role="alert"]'):host.querySelector('[role="status"]');
    const alert=failure?.textContent.trim()?failure:null;
    if(alert && alert!==lastAlert && checking){
      checking=false;
      label.classList.add('cc-otp-invalid');
      if(form.contains(document.activeElement) || document.activeElement===document.body){
        input.focus({preventScroll:true});
        input.select();
      }
    }
    lastAlert=alert;
    paint();
  }
  on(input,'input',edited);
  on(input,'paste',paste);
  on(input,'focus',paint);
  on(input,'scroll',paint);
  on(input,'invalid',()=>label.classList.add('cc-otp-invalid'));
  on(document,'selectionchange',()=>{if(document.activeElement===input)paint()});
  on(form,'submit',()=>{checking=true;label.classList.remove('cc-otp-invalid')});
  on(window,'cc:otp-verified',verified);
  // AuthContinuation drops the OTP flag with replaceState immediately
  // after verifyOtp returns an authenticated user.
  if(mail && window.navigation)on(window.navigation,'currententrychange',event=>{
    if(!checking||event.navigationType!=='replace'||!event.from?.url)return;
    const from=new URL(event.from.url),to=new URL(location.href);
    const otpFlag=url=>url.searchParams.has('emailOtp')||url.searchParams.has('googleOtp');
    if(from.pathname===to.pathname && /\/auth\/continue\/?$/.test(to.pathname) &&
      otpFlag(from)&&!otpFlag(to))verified();
  });
  if(resend)on(resend,'click',event=>{
    if(Date.now()<cooldown){event.preventDefault();event.stopImmediatePropagation();return}
    checking=false;
    label.classList.remove('cc-otp-invalid');
  });
  const watch=new MutationObserver(observe);
  watch.observe(host,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['disabled','value','role']});
  observe();
  return ()=>{
    observe();
    clearTimeout(timer);ctl.abort();watch.disconnect();
    slots.remove();label.classList.remove('cc-otp-label','cc-otp-invalid','cc-otp-valid');
    input.classList.remove('cc-code-native');
    if(resend){delete resend.dataset.ccWait;resend.removeAttribute('aria-disabled')}
  };
}

let mounted=false;
export function initAuth(){
  if(mounted || !CSS.supports('width','1cqi'))return;
  mounted=true;
  let current,dispose;
  function find(){
    if(current?.isConnected)return;
    dispose?.();dispose=null;current=null;
    const input=document.querySelector(OTP);
    if(!input?.form||!input.closest('label'))return;
    const host=input.closest(portal+',section[aria-label]');
    if(!host)return;
    // On first render the email form can still be hydrating. Its actual
    // status is the signal to enhance. TOTP forms only mount on request.
    if(host.matches(portal)&&!host.querySelector(':scope > .onboarding-message')&&
       input.form.querySelector('button[type=submit]')?.disabled)return;
    current=input;dispose=connectCode(input,host);
  }
  const watcher=new MutationObserver(changes=>{
    if(current?.isConnected)return;
    if(current || changes.some(c=>[...c.addedNodes].some(n=>n.nodeType===1 &&
      (n.matches(OTP+',.onboarding-message') || n.querySelector(OTP)))))find();
  });
  watcher.observe(document.body,{childList:true,subtree:true});
  find();
}
