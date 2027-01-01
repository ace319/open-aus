// Optional owner-operated ADS-B receiver. Use an HTTPS endpoint that serves
// readsb aircraft.json. Never inherit credentials or cadence from the public
// feeds. Only an explicitly enabled receiver may use this 15 s interval.
export async function receiver(kv,env,now,load,parse){
  if(env.AUS_RECEIVER_ENABLED!=='true') return;
  let url;
  try { url=new URL(env.AUS_RECEIVER_URL); } catch { return; }
  if(url.protocol!=='https:' || url.username || url.password) return;
  const cached=kv.get('receiverReport');
  if(cached && now<cached.until) return cached.data?cached:undefined;
  let until=now+180000;
  try{
    const r=await load(url.href,{redirect:'manual',signal:AbortSignal.timeout(1700)});
    if(!r.ok){
      const retry=r.headers.get('Retry-After');
      const after=/^\d+$/.test(retry)?now+Number(retry)*1000:Date.parse(retry);
      if(Number.isFinite(after)) until=Math.max(until,after);
      if([401,403].includes(r.status)) until=Math.max(until,now+86400000);
      throw Error('Receiver unavailable');
    }
    const raw=await r.json();
    const time=raw.now<1e11?Math.round(raw.now*1000):raw.now;
    const data=await parse({now:time,ac:raw.aircraft});
    const result={status:200,until:now+15000,data:{...data,source:'Local ADS-B',fetched:now}};
    kv.put('receiverReport',result);
    return result;
  } catch {
    kv.put('receiverReport',{until});
  }
}
