// Only enums and restricted equipment codes can enter an issue comment.
const feeds=['arrivals','departures','adsb','tais','tfdm'];
export function evaluate(s,now){
  s.alerts??={};
  const observed={};
  for(const feed of feeds){
    const data=s.latest[feed];
    if(!data)continue;
    observed[feed+' unavailable']=!!data.error;
    if(data.error)continue;
    for(const [k,n] of Object.entries(data.exceptions||{}))
      if(/^(missing|neutral|substitute) [A-Z]{3}-[A-Z0-9]{2,4}$/.test(k)&&n>0)
        observed[feed+' '+k]=true;
    for(const [k,n] of Object.entries(data.unknown||{}))
      if(/^(other|[A-Z0-9]{2,4})$/.test(k)&&n>0)observed[feed+' unmapped '+k]=true;
    if(feed==='adsb')observed['adsb stale positions']=data.stale>=3&&data.stale>data.total;
    if(feed==='tais'||feed==='tfdm')observed[feed+' stale stream']=data.age>180;
  }
  for(const key of new Set([...Object.keys(s.alerts),...Object.keys(observed)])){
    const feed=key.split(' ')[0],row=s.latest[feed];
    if(!row||row.error&&!key.endsWith(' unavailable'))continue;
    let a=s.alerts[key];
    if(!a){
      if(!observed[key]||Object.keys(s.alerts).length>=100)continue;
      a=s.alerts[key]={hits:0,clear:0};
    }
    if(observed[key]){
      if(!a.open&&now-a.last>120000)a.hits=0;
      a.hits++;a.clear=0;a.last=now;
      if(!a.open&&a.hits>=5)a.open=now;
    }else{
      a.clear++;
      if(!a.open||a.clear>=3)delete s.alerts[key];
    }
  }
}
export function actionable(s){
  return Object.entries(s.alerts||{}).filter(([key,a])=>a.open&&
    / unavailable$| stale | missing | unmapped /.test(key)).map(([key])=>key).sort();
}
