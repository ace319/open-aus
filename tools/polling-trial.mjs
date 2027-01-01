// Keep the dense recording as the reference. Only thin the engine input.
// Approximate polling slots with the closest captured response in a +/-1.15s
// window, preserving its true receipt time. Empty slots produce no response.
export function trial({input,start,end,events,run,ticks,movers,unknown,compare}){
  const full=events.slice(),times=[...new Set(input.filter(r=>r[0]==='fia').map(r=>r[1]))].sort((a,b)=>a-b);
  const rows=[];
  for(const [period,delay] of [[0,6],[4,6],[8,6],[8,10],[10,12]]){
    const samples=[];
    for(let phase=0;phase<(period?4:1);phase++){
      const keep=new Set();
      if(period)for(let t=start+period*phase/4;t<end;t+=period){
        const nearest=times.filter(x=>Math.abs(x-t)<=1.15).sort((a,b)=>Math.abs(a-t)-Math.abs(b-t))[0];
        if(nearest!=null)keep.add(nearest);
      }
      events.length=0;
      for(const e of full)if(!period||e.source!=='fia'||keep.has(e.received))events.push(e);
      const r=run(delay),c=r.counts;
      samples.push({snapshots:period?keep.size:times.length,ground:c.ground.coverage,runway:c.runway.coverage,
        taxi:c.taxi.coverage,apron:c.apron.coverage,gate:c.gateArea.coverage,pairedGate:c.gateArea.buffered,
        heldGate:c.gateArea.parked,returns:r.returns,jumps:r.jumps,within10:r.within10});
      if(!period)rows.push({gate:c.gateArea,apron:c.apron,ground:c.ground});
    }
    rows.push({period,delay,...Object.fromEntries(Object.keys(samples[0]).map(k=>[k,+(samples.reduce((s,x)=>s+x[k],0)/samples.length).toFixed(2)]))});
  }
  events.length=0;
  for(const e of full)events.push(e);
  return {movers:movers.size,unknown,near:new Set([...ticks.values()].flat().filter(r=>r.nearGate).map(r=>r.id)).size,rows,holdout:compare()};
}
