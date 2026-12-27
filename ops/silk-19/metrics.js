export function record(env,kind,status,start,code=0,bytes=0,bucket){
  try{
    env.CC_PERF?.writeDataPoint({indexes:[kind],blobs:bucket?[kind,status,bucket]:[kind,status],doubles:[Math.max(0,Date.now()-start),code,bytes]})
  }catch{}
}

// This measures deliveries we can observe, not unseen backlog at the provider.
export function recordDelivery(env,msg,start){
  const queued=msg.timestamp instanceof Date?msg.timestamp.getTime():msg.body?.at;
  if(!Number.isSafeInteger(queued)||queued<start-86400000||queued>start+60000)return;
  const work=msg.body?.kind==="store-application"?"notification":"photo";
  const attempts=Number.isSafeInteger(msg.attempts)&&msg.attempts>0?Math.min(100,msg.attempts):1;
  record(env,"queue-age",work,queued,attempts);
}
export function validId(id){
  return typeof id==="string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)
}

// Both the web Worker and the queue include this server-only module. Do not
// forward customer fields to the admin mailbox or include request data in logs.
const adminMailbox="cairoclothes2026@gmail.com";
const notices={
  pending:"تم إرسال طلب محلك للمراجعة. / Your store application is under review.",
  active:"تم قبول طلب محلك. / Your store application was approved.",
  rejected:"تم رفض طلب محلك. / Your store application was declined.",
  paused:"تم إيقاف محلك مؤقتًا. / Your store is paused.",
  photo:"تعذرت معالجة صورة. راجع تنبيهات الإدارة. / Photo processing failed. Check the admin dashboard.",
  cleanup:"تعذر إكمال تنظيف الصور. / Photo cleanup needs administrative review."
};

// 'test' mode only delivers to our own verified mailbox. Never redirect a
// merchant's mail to the test mailbox. A key alone does not turn on delivery.
export function mailEnabled(env){
  return ["enabled","test"].includes(env.CC_NOTIFICATIONS) &&
    typeof env.RESEND_API_KEY==="string" && !!env.RESEND_API_KEY.trim();
}

export async function sendNotice(env,kind,id,revision,verifiedOwner){
  if(!mailEnabled(env))return "disabled";
  const internal=kind==="photo"||kind==="cleanup";
  const to=internal?adminMailbox:verifiedOwner;
  if(!Object.hasOwn(notices,kind)||!validId(id)||!/^\d{1,20}$/.test(revision)||
      typeof to!=="string"||to.length>254||!/^[-a-z0-9._+]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(to)||
      (env.CC_NOTIFICATIONS==="test"&&to!==adminMailbox))return "skipped";
  const body=JSON.stringify({
    from:"Cairo Clothes <notifications@cairoclothes.com>",to:[to],
    subject:internal?"Cairo Clothes · تنبيه الصور":"Cairo Clothes · حالة طلب المحل",
    text:notices[kind]+"\nhttps://cairoclothes.com/"+(internal?"ar/admin":"ar/store-dashboard"),
  });
  for(let attempt=0;attempt<2;attempt++){
    try{
      const result=await fetch("https://api.resend.com/emails",{
        method:"POST",redirect:"error",signal:AbortSignal.timeout(3500),
        headers:{"Content-Type":"application/json",Authorization:"Bearer "+env.RESEND_API_KEY,
          "Idempotency-Key":"cc-"+kind+"-"+id+"-"+revision},
        body
      });
      await result.body?.cancel();
      if(result.ok)return "accepted";
      if(result.status===429)return "limited";
      if(result.status<500)return "rejected";
    }catch{ /* A timeout may follow acceptance. Reuse the same key. */ }
    if(!attempt)await new Promise(resolve=>setTimeout(resolve,350));
  }
  return "unavailable";
}

// Keep only the last failure per product per operation. No image URL, shop or account data.
export async function recordPhotoFailure(env,id,cleanup=false){
  if(!validId(id))return;
  const start=Date.now();
  try{
    await env.PHOTO_ALERTS?.put(cleanup?"cleanup:"+id:id,"1",{
      expirationTtl:604800,metadata:{failedAt:new Date(start).toISOString()}
    });
  }catch{
    // Diagnostics must never override a confirmed product save or queue retry.
    record(env,"photo-alerts","write_failed",start);
  }
  if(mailEnabled(env)){
    const status=await sendNotice(env,cleanup?"cleanup":"photo",id,String(Math.floor(start/86400000)));
    record(env,"photo-email",status,start);
  }
}
