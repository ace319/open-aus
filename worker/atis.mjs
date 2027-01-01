// Keep operational runway clauses separate from closures, equipment notices
// and other incidental mentions of the same runway in the broadcast.
export function atis(body,now){
  const arrivals=new Set(), departures=new Set(), closed=new Set();
  let asOf=0;
  for(const r of JSON.parse(body)){
    if(r?.airport!=='KAUS' || typeof r.datis!=='string') continue;
    const message=r.datis.toUpperCase().replace(/\s+/g,' ');
    const time=message.match(/\b([01]\d|2[0-3])([0-5]\d)Z\b/);
    const updated=Date.parse(r.updatedAt);
    if(!time || !Number.isFinite(updated) || updated>now+120000 || updated<now-5400000) continue;
    let observed=Math.floor(updated/86400000)*86400000+(+time[1]*60 + +time[2])*60000;
    if(observed>updated+120000) observed-=86400000;
    if(observed<now-5400000) continue;
    asOf=asOf?Math.min(asOf,observed):observed;
    for(const m of message.matchAll(/\b(?:RWY|RUNWAY)S? ((?:18|36)[LR])(?:\/(?:18|36)[LR])? (?:CLSD|CLOSED)\b/g)){
      closed.add(m[1]);
      closed.add((m[1].startsWith('18')?'36':'18')+(m[1][2]==='L'?'R':'L'));
    }
    const ops=message.split(/NOTICE TO AIRMEN|NOTAMS?/)[0];
    for(const part of ops.split(/[.;]|(?=\b(?:DEP(?:ARTING|ARTURES?|G|S)?|TKOF|ARR(?:IVALS?|IVING|S)?|LDG|LANDING)\b)/)){
      if(/\b(?:CLSD|CLOSED|NOT AUTH|OTS|NA|INOP|EXCEPT)\b/.test(part)) continue;
      const target=/^(?:DEP|TKOF)/.test(part)?departures:/^(?:ARR|LDG|LANDING)/.test(part)?arrivals:null;
      if(target) for(const m of part.matchAll(/\b(?:18|36)[LR]\b/g)) target.add(m[0]);
    }
  }
  if(!asOf) throw Error('No current KAUS ATIS');
  const open=set=>[...set].filter(r=>!closed.has(r));
  return {source:'D-ATIS via atis.info',asOf,arrivals:open(arrivals),departures:open(departures)};
}
