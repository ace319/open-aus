// Hold back every fifth distinct observation. The reference uses the existing
// prepare/connect pipeline at its regular 25 s cadence and 30 s delay.
import {CombinedMovement} from '../airport/combined-movement.mjs';
export function compare({A,glide,tracks,events,movers,start,end}){
  const omit=new Set(),checks=[];
  for(const [id,l] of tracks){
    if(!movers.has(id))continue;
    for(let j=2;j<l.length-1;j+=5){
      const p=l[j];
      if(!p.ground||p.knots<2||p.t<start+25||p.t>=end-30||!A.live.model(p))continue;
      checks.push(p);
      // Don't use later copies of the same sample.
      for(const e of events){
        if(e.source==='fia'&&e.id===id&&Math.abs(e.t-p.t)<.45)omit.add(e);
      }
    }
  }
  checks.sort((a,b)=>a.t-b.t);
  const train=events.filter(e=>!omit.has(e)),frames=[],base=new Map();
  let i=0,previous=new Map();
  const latest=new Map();
  for(let t=start;t<=end;t+=25){
    while(i<train.length&&train[i].received<=t){
      const r=train[i++];
      if(r.source==='fia'&&A.live.model(r))latest.set(r.id,{...r,heading:r.heading??r.track});
    }
    frames.push(new Map([...latest].filter(([,row])=>t-row.t<=30)));
  }
  const error=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  for(let j=0;j<frames.length-1;j++){
    const now=(start+j*25)*1000,planes=[];
    for(const row of frames[j].values()){
      const plane={...A.live.model(row),group:{position:{set(){}},rotation:{}},setGear(){}};
      A.live.position(plane,row,A.util,'FlyItalyADSB',glide);
      planes.push(plane);
    }
    const plans=A.tracking.prepare(planes,now,false,glide,previous,null,now+25000);
    const next=new Map();
    for(const plan of plans){
      const r=plan.row,p=A.movement.connect(plan,frames[j+1].get(r.id),now,now+25000,A.util,glide,previous.get(r.id));
      const at=ms=>p.sample(Math.min(p.duration,(ms-r.at)/1000));
      for(const q of checks)if(q.id===r.id&&q.at>=now&&q.at<now+25000)base.set(q,error(q,at(q.at)));
      next.set(r.id,{...at(now+25000),t:r.at,renderedAt:now+25000});
    }
    previous=next;
  }
  function stats(arr){
    arr.sort((a,b)=>a-b);
    return {n:arr.length,median:+arr[Math.floor(.5*arr.length)]?.toFixed(2),p90:+arr[Math.floor(.9*arr.length)]?.toFixed(2)};
  }
  const runs=[];
  for(const delay of [5,6,8]){
    const engine=new CombinedMovement({A,glide,delay}),current=new Map();
    let i=0,t=start;
    for(const q of checks){
      function sample(play){
        while(i<train.length&&train[i].received<=play+delay)engine.ingest(train[i++]);
        return engine.frame(play+delay);
      }
      while(t+.2<q.t)sample(t+=.2);
      const p=sample(t=q.t).get(q.id);
      if(p)current.set(q,error(q,p));
    }
    const common=checks.filter(q=>base.has(q)&&current.has(q));
    runs.push({delay,available:stats([...current.values()]),common:stats(common.map(q=>current.get(q))),
      legacyCommon:stats(common.map(q=>base.get(q)))});
  }
  return {checks:checks.length,legacy:stats([...base.values()]),runs};
}
