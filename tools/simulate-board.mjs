// Offline review fixture. Never send simulated rows to the live Worker.
export function simulateBoard(history,frames,step){
  const {start,end,stops}=history,minute=60000;
  const types=new Map(),preferences=new Map(),visits=[],used=new Set();
  for(const frame of frames) for(const r of frame) types.set(r.trackId,r.type);
  for(const stop of stops){
    const carrier=stop.firstCall.slice(0,3);
    if(!preferences.has(carrier)) preferences.set(carrier,new Map());
    const counts=preferences.get(carrier);
    counts.set(stop.gate,1+(counts.get(stop.gate)||0));
  }
  const legs=history.legs.map(e=>({...e,gate:e.estimatedGate,block:e.arrival?
    e.firstObservedAtStand??e.at+8*minute:e.lastObservedAtStand??e.at-15*minute}));
  const windows=[];
  for(const e of legs){
    if(used.has(e)) continue;
    const next=e.arrival && legs.find(x=>x.id===e.id && x.at>e.at);
    const pair=next && !next.arrival && next.block>e.block && next.block-e.block<=180*minute &&
      (!e.gate || !next.gate || e.gate===next.gate);
    if(pair) used.add(next);
    const a=e.arrival?e:null,d=pair?next:!a?e:null;
    const first=Math.max(start,a?.block??d.block-40*minute);
    const last=Math.min(end,d?.block??a.block+40*minute);
    if(last>first) windows.push({a,d,e,first,last,known:a?.gate||d?.gate});
  }
  // Reserve grounded observations before any simulated assignments.
  const gates=[...new Set(stops.map(s=>s.gate))].filter(g=>g!=='13');
  windows.sort((a,b)=>Number(!!b.known)-Number(!!a.known));
  for(const {a,d,e,first,last,known} of windows){
    const overlaps=s=>s.first<last && first<s.last;
    const counts=preferences.get(e.ident.slice(0,3));
    const options=known?[known]:[...gates].sort((x,y)=>(counts?.get(y)||0)-(counts?.get(x)||0));
    const gate=options.find(g=>g!=='13' &&
      !stops.some(s=>overlaps(s) && (s.id===e.id?s.gate!==g:s.gate===g)) &&
      !visits.some(v=>overlaps(v) && (v.gate===g || v.trackId===e.id)));
    if(!gate || !types.has(e.id)) continue;
    if(a) a.gate=gate;
    if(d) d.gate=gate;
    visits.push({trackId:e.id,ident:e.ident,type:types.get(e.id),gate,first,last,
      outbound:a&&d?d.ident:undefined,outboundAt:d?.block,departureOnly:!a,simulatedBoard:true});
  }
  return {start,end,step,legs,visits:visits.sort((a,b)=>a.first-b.first)};
}
