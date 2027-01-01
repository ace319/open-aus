// Derive a comparison file, never a substitute for an archived airport board.
export function gateHistory(points,events,start,end,gateOf){
  const current=new Map(),stops=[],lastAtGate=new Map(),minute=60000;
  for(const point of points){
    const {row:r,at}=point;
    if(at<start || at>=end) continue;
    const gate=r.alt==='ground' && r.knots<2.5 && gateOf(point);
    const id=r.trackId,prev=current.get(id);
    if(!gate){current.delete(id);continue;}
    // A single observation at another stand or from another airframe
    // breaks continuity. Only infer the intervening time between fixes.
    if(prev && prev===lastAtGate.get(gate) && prev.last<at &&
       at-prev.first<=120*minute && prev.type===r.type){
      prev.last=at;
      prev.lastCall=r.ident;
      prev.reports++;
    }else{
      if(prev?.last===at) continue;
      const stop={id,type:r.type,gate,first:at,last:at,firstCall:r.ident,lastCall:r.ident,reports:1};
      current.set(id,stop);
      lastAtGate.set(gate,stop);
      stops.push(stop);
    }
  }
  const evidence=stops.filter(s=>s.reports>=2 && s.last-s.first>=10000);
  const legs=events.filter(e=>e.at>=start && e.at<end).map(e=>({...e,estimatedGate:null}));
  const turns=[];
  for(const s of evidence){
    const nearby=legs.filter(e=>e.id===s.id && e.at>=s.first-45*minute && e.at<=s.last+45*minute);
    if(nearby.some(e=>e.at>=s.first && e.at<=s.last)) continue;
    const a=nearby.filter(e=>e.at<s.first).at(-1),d=nearby.find(e=>e.at>s.last);
    if(a?.arrival && a.ident===s.firstCall && a.estimatedGate===null){
      a.estimatedGate=s.gate; a.firstObservedAtStand=s.first;
    }
    if(d && !d.arrival && d.ident===s.lastCall){
      d.estimatedGate=s.gate; d.lastObservedAtStand=s.last;
    }
    if(a?.firstObservedAtStand===s.first && d?.lastObservedAtStand===s.last)
      turns.push({id:s.id,gate:s.gate,inbound:a.ident,outbound:d.ident,first:s.first,last:s.last});
  }
  const valid=turns.filter(t=>legs.some(e=>e.id===t.id && e.lastObservedAtStand===t.last && e.estimatedGate===t.gate));
  return {source:'ADSB.lol and Open AUS stand geometry',license:'ODbL-1.0',start,end,
    note:'Austin local day. UTC milliseconds. Stand matches are estimates. No XML, official assignments or actual block times. Unknown gates remain null.',
    summary:{events:legs.length,estimated:legs.filter(e=>e.estimatedGate).length,
      arrivals:legs.filter(e=>e.arrival&&e.estimatedGate).length,departures:legs.filter(e=>!e.arrival&&e.estimatedGate).length,
      stops:evidence.length,turns:valid.length},legs,stops:evidence,turns:valid};
}
