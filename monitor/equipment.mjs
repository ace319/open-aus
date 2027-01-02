// Board evidence never enters the aggregate summary or the viewer's History.
const week=7*86400000;
const airport=s=>/^[A-Z]{3}$/.test(s||'')?s:null;
export function observation(code,f){
  const flight=f.ident?.toUpperCase();
  const match=/^([A-Z]{3}|[A-Z0-9]{2})[0-9]{1,4}[A-Z]?$/.exec(flight||'');
  const scheduled=f.scheduledIn||f.scheduledOut;
  if(!match||!scheduled||!/^[A-Z0-9]{2,4}$/.test(code||''))return;
  return {code,carrier:match[1],flight,scheduled,from:airport(f.from),to:airport(f.to),
    registration:/^[A-Z0-9]{3,10}$/.test(f.registration||'')?f.registration:null,
    cancelled:f.cancelled,diverted:f.diverted};
}

export function retain(previous=[],batch=[],now=Date.now()){
  const seen=new Date(now).toISOString();
  const key=r=>[r.code,r.flight,r.scheduled,r.from,r.to].join('/');
  const rows=new Map();
  for(const r of previous)if(Date.parse(r.lastSeen)>now-week)rows.set(key(r),r);
  for(const r of batch){
    const id=key(r),old=rows.get(id);
    rows.delete(id);
    rows.set(id,{...r,registration:r.registration||old?.registration||null,
      firstSeen:old?.firstSeen||seen,lastSeen:seen,
      samples:(old?.samples||0)+(old?.lastSeen===seen?0:1)});
  }
  // Bound the single Durable Object value even if a board format changes.
  return [...rows.values()].slice(-192);
}
