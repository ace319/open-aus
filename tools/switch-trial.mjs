import {plan} from '../monitor/polling.mjs';

// Replay viewer heartbeats through the actual lease and budget logic.
// Align a requested slot with the nearest real response, keeping its receipt
// timestamp. The dense input remains the scoring reference.
export function schedule({input,start,end,events},phase=0,constant){
  const captures=[...new Set(input.filter(r=>r[0]==='fia').map(r=>r[1]))].sort((a,b)=>a-b);
  const keep=new Set(),changes=[];
  let state,last,slots=0;
  const epoch=Math.round(start*1000);
  for(let sec=0;sec<=end-start;sec++){
    const follow=constant?constant===4:Math.floor((sec+phase)/60)%2===1;
    const signal=sec%10===0?(follow?'follow':'explore'):null;
    const job=plan(state,epoch+sec*1000,signal,true);
    state=job.state;
    const interval=job.summary.interval;
    if(interval!==last)changes.push({at:start+sec,interval});
    last=interval;
    if(!job.poll)continue;
    slots++;
    const t=start+sec;
    const nearest=captures.filter(x=>Math.abs(x-t)<=1.15).sort((a,b)=>Math.abs(a-t)-Math.abs(b-t))[0];
    if(nearest!==undefined)keep.add(nearest);
  }
  return {changes,slots,snapshots:keep.size,events:events.filter(e=>e.source!=='fia'||keep.has(e.received))};
}

export function compareSwitches(context,run){
  const full=context.events.slice(),rows=[];
  for(const phase of [0,17,34,51]){
    const scheduleRun=schedule({...context,events:full},phase);
    const {changes,slots,snapshots}=scheduleRun;
    context.events.length=0;
    for(const e of scheduleRun.events)context.events.push(e);
    const refs=omittedFixes(context.tracks,context.events,context.movers,context.start,context.end);
    const before=scoreFixes(refs),after=scoreFixes(refs),unfiltered=scoreFixes(refs);
    for(const delay of [6,'gradual',11,12,'display']){
      const r=run(delay,'none',600,900,changes,delay===6?before:delay===11?unfiltered:delay==='display'?after:null),c=r.counts;
      rows.push({phase,delay,switches:changes.length-1,slots,snapshots,ground:c.ground.coverage,
        paired:c.ground.buffered,apron:c.apron.coverage,gate:c.gateArea.coverage,
        runway:c.runway.coverage,returns:r.returns,jumps:r.jumps,transitions:r.transitions,
        ...r.switchStats,...(delay==='display'?{errors:errorSummary(refs,before.errors,after.errors),filterOnly:errorSummary(refs,unfiltered.errors,after.errors)}:{})});
    }
  }
  context.events.length=0;
  for(const event of full)context.events.push(event);
  return rows;
}

// How late can we start playing each moving segment and already have
// its endpoint? Split by recording time, and keep sparse gaps separate.
export function readiness(context){
  const midpoint=(context.start+context.end)/2;
  const rows=[];
  for(const period of [4,8]){
    const bins=[[],[]],excluded=[0,0];
    for(let phase=0;phase<period;phase++){
      const previous=new Map();
      const {events}=schedule({...context,start:context.start+phase},0,period);
      for(const b of events){
        if(b.source!=='fia')continue;
        const a=previous.get(b.id);
        if(a&&(b.t-a.t<.45||a.x===b.x&&a.z===b.z&&b.knots>=2&&a.knots>=2))continue;
        previous.set(b.id,b);
        if(!a||Math.max(a.knots,b.knots)<2)continue;
        const half=+(b.received>=midpoint);
        if(b.t-a.t>12){excluded[half]++;continue}
        bins[half].push(b.received-a.t);
      }
    }
    for(const [i,bin] of bins.entries()){
      bin.sort((a,b)=>a-b);
      const q=p=>+bin[Math.ceil(bin.length*p)-1].toFixed(3);
      rows.push({period,half:i+1,n:bin.length,excluded:excluded[i],p95:q(.95),p99:q(.99)});
    }
  }
  return rows;
}

// Compare only observations omitted from the sampled stream. Interpolate
// rendered samples to the observation time, with no extrapolation over holes.
export function omittedFixes(tracks,stream,movers,start,end){
  const seen=new Map();
  for(const e of stream)if(e.source==='fia'){
    if(!seen.has(e.id))seen.set(e.id,[]);
    seen.get(e.id).push(e.t);
  }
  const refs=[];
  for(const id of movers)for(const q of tracks.get(id)){
    if(q.t<start+15||q.t>end-15||q.knots<2||seen.get(id)?.some(t=>Math.abs(q.t-t)<.45))continue;
    refs.push(q);
  }
  refs.sort((a,b)=>a.t-b.t);
  return refs;
}
export function scoreFixes(refs){
  let i=0,last;
  const errors=new Map();
  return {errors,frame(t,frame){
    while(i<refs.length&&refs[i].t<=t){
      const q=refs[i++],a=last?.get(q.id),b=frame.get(q.id);
      if(!a||!b||a.t>q.t||b.t<=a.t||b.t-a.t>.21)continue;
      const u=(q.t-a.t)/(b.t-a.t);
      errors.set(q,Math.hypot(q.x-a.x-u*(b.x-a.x),q.z-a.z-u*(b.z-a.z)));
    }
    last=frame;
  }};
}
export function errorSummary(refs,control,display){
  const result={};
  for(const fast of [false,true]){
    const points=refs.filter(q=>(q.knots>=50)===fast);
    const common=points.filter(q=>control.has(q)&&display.has(q));
    const stats=m=>{
      const a=common.map(q=>m.get(q)).sort((a,b)=>a-b);
      return {available:points.filter(q=>m.has(q)).length,median:+a[Math.floor(a.length*.5)]?.toFixed(2),p90:+a[Math.floor(a.length*.9)]?.toFixed(2)};
    };
    result[fast?'fast':'slow']={n:points.length,common:common.length,before:stats(control),after:stats(display)};
  }
  return result;
}
