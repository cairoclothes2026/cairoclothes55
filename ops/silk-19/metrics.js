export function record(env,kind,status,start,code=0,bytes=0){
  try{
    env.CC_PERF?.writeDataPoint({indexes:[kind],blobs:[kind,status],doubles:[Math.max(0,Date.now()-start),code,bytes]})
  }catch{}
}
export function validId(id){
  return typeof id==="string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)
}
