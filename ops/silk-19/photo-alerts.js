import {record,validId} from './metrics.js';

export const alertPath='/api/admin/photo-alerts', alertSignal='x-cc-photo-alerts';
const rechecking=new Set();
const datePattern=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/;
const validCursor=value=>typeof value==='string'&&value.length>0&&value.length<=1024&&/^[A-Za-z0-9_+/=.:-]+$/.test(value);

export async function retryPhoto(response,env) {
  const headers=new Headers({'Cache-Control':'private, no-store'});
  for(const cookie of response.headers.getSetCookie?.()??[])headers.append('Set-Cookie',cookie);
  const result=(status,error)=>Response.json(error?{error}:{queued:true},{status,headers});
  const start=Date.now();
  let reservation;
  try {
    const {productId:id,failedAt}=await response.json();
    if(!validId(id)||typeof failedAt!=='string'||!datePattern.test(failedAt)||!Number.isFinite(Date.parse(failedAt)))
      return result(400,'invalid_request');
    if(rechecking.has(id))return result(429,'retry_later');
    rechecking.add(id);
    reservation=id;
    const failure=await env.PHOTO_ALERTS.getWithMetadata(id);
    if(failure?.metadata?.failedAt!==failedAt)return result(409,'alert_changed');
    const key='z:retry:'+id;
    if(await env.PHOTO_ALERTS.get(key))return result(429,'retry_later');
    // A failed send must not consume the five-minute cooldown. An in-flight
    // lock limits duplicate work in this isolate while KV remains eventual.
    await env.PHOTO_JOBS.send({id,gallery:true});
    try {await env.PHOTO_ALERTS.put(key,'1',{expirationTtl:300});}
    catch {record(env,'photo-alerts','cooldown_failed',start);}
    record(env,'photo-alerts','recheck_queued',start);
    return result(202);
  } catch {
    record(env,'photo-alerts','recheck_failed',start);
    return result(503,'service_unavailable');
  } finally {
    if(reservation)rechecking.delete(reservation);
  }
}

function applicationTime(key,now) {
  const at=key.metadata?.at;
  if(!Number.isSafeInteger(at)||at<=now-86400000||at>now+60000)return 0;
  // New keys sort newest first. Recognize the prior key for its remaining TTL.
  if(key.name==='z:latest:'+(9999999999999-at) ||
     (key.name.startsWith('z:application:') && validId(key.name.slice(14))))return at;
  return 0;
}

export async function photoAlerts(response,env,allowed,url) {
  const headers=new Headers(response.headers);
  headers.delete(alertSignal);
  headers.set('Cache-Control','private, no-store');
  if(!allowed)return new Response(response.body,{status:response.status,headers});
  response.body?.cancel().catch(()=>{});
  for(const field of ['Content-Length','Content-Encoding','ETag','Content-Range'])headers.delete(field);
  headers.set('Content-Type','application/json; charset=utf-8');
  const start=Date.now();
  const first=new URL(url).searchParams.get('cursor');
  if(first!==null&&!validCursor(first))return Response.json({error:'invalid_request'},{status:400,headers});
  try {
    const alerts=[];
    let cursor=first,lastApplication=0;
    for(let i=0;i<3;i++){
      const page=await env.PHOTO_ALERTS.list(cursor?{limit:100,cursor}:{limit:100});
      for(const key of page.keys.slice(0,100)){
        if(key.name.startsWith('z:')){
          lastApplication=Math.max(lastApplication,applicationTime(key,start));
          continue;
        }
        const failedAt=key.metadata?.failedAt;
        const cleanup=key.name.startsWith('cleanup:');
        const productId=cleanup?key.name.slice(8):key.name;
        if(!validId(productId)||typeof failedAt!=='string'||!datePattern.test(failedAt)||!Number.isFinite(Date.parse(failedAt)))continue;
        alerts.push({productId,failedAt,...(cleanup?{cleanup:true}:{})});
      }
      if(page.list_complete!==false){cursor=null;break;}
      if(!validCursor(page.cursor)||cursor===page.cursor)throw Error('invalid_cursor');
      cursor=page.cursor;
    }
    // On a short single-page namespace, all keys are already visible.
    if(cursor||first){
      const latest=await env.PHOTO_ALERTS.list({prefix:'z:latest:',limit:1});
      if(latest.keys[0])lastApplication=Math.max(lastApplication,applicationTime(latest.keys[0],start));
    }
    alerts.sort((a,b)=>Date.parse(b.failedAt)-Date.parse(a.failedAt));
    return Response.json({alerts,lastApplication:lastApplication||undefined,complete:!cursor,nextCursor:cursor||undefined},{headers});
  } catch {
    record(env,'photo-alerts','read_failed',start);
    return Response.json({error:'service_unavailable'},{status:503,headers});
  }
}
