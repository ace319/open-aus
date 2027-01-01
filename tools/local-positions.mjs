// Personal, loopback-only viewer. Share requests across visible tabs in gates.mjs.
// These feeds use the same readsb records. Never send credentials to either.
import {feeds} from '../worker/feeds.mjs';
const day=86400000;
export function localPositions(load=fetch){
  const attempts=[];
  const providers=[
    {url:feeds.traffic.url,source:'adsb.lol',retry:0},
    {url:'https://opendata.adsb.fi/api/v3/lat/30.1945/lon/-97.6699/dist/15',source:'adsb.fi',retry:0}
  ];
  return async now=>{
    while(attempts[0]<=now-day) attempts.shift();
    for(const provider of providers){
      if(now<provider.retry) continue;
      if(provider===providers[0]){
        if(attempts.length>=450) continue;
        attempts.push(now);
      }
      provider.retry=now+30000;
      try{
        const r=await load(provider.url,{signal:AbortSignal.timeout(4000),redirect:'error'});
        if(!r.ok){
          const delay=r.headers.get('Retry-After');
          const retry=/^\d+$/.test(delay)?now+Number(delay)*1000:Date.parse(delay);
          const cooldown=[401,403].includes(r.status)?day:180000;
          provider.retry=Math.max(now+cooldown,Number.isFinite(retry)?retry:0);
          continue;
        }
        const raw=await r.json();
        if(!Array.isArray(raw.ac) || !Number.isFinite(raw.now) ||
           raw.now<now-30000 || raw.now>now+10000) continue;
        return {raw,source:provider.source};
      }catch{provider.retry=now+180000;}
    }
  };
}
