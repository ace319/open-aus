// Run with node tools/visit-runways.mjs. Only the packaged observations are needed.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
globalThis.window={AUS:{}};
for(const f of ['data','kit','field','commercial','route-data','replay','live','traffic','glide','tracking','movement','pieces/ground'])
  await import('../airport/'+f+'.js');
for(const f of ['aircraft','exhaust','reversers',...['b737','a320','a220','e175','crj','b767','widebody','bizjet','c208','aus-airlines'].map(t=>'types/'+t)])
  await import('../plane/'+f+'.js');
const {AUS:A}=window,glide=A.glide(A.field);
const read=name=>JSON.parse(gunzipSync(readFileSync('airport/'+name+'-20261227.bin')));
const data=read('aus'),{start,step,events}=data;
const day=A.replay.open(data,start,read('board'));
// The same parked model at the same gate has identical geometry for the full day.
const park=A.computePark,cache=new Map();
A.computePark=(fleet,models,rows)=>{
  const key=JSON.stringify(rows);
  if(!cache.has(key))cache.set(key,park(fleet,models,rows));
  return cache.get(key);
};
const strips=A.field.runways.map(({p,width})=>{
  const [x,z]=p[0],dx=p.at(-1)[0]-x,dz=p.at(-1)[1]-z,L=Math.hypot(dx,dz);
  return q=>{
    const along=((q.x-x)*dx+(q.z-z)*dz)/L;
    return along>=0 && along<=L && Math.abs((q.x-x)*dz-(q.z-z)*dx)/L<=(width||46)/2;
  };
});
function build(row){
  const plane={...A.live.model(row),group:{position:{set(){}},rotation:{}},setGear(){}};
  A.live.position(plane,row,A.util,'adsb.lol',glide);
  return plane;
}
const rows=events.map(e=>({...e,samples:0,exact:0,shelf:0,opposite:0,run:0,longest:0}));
let previous=new Map();
const slow=new Set(),inbound=new Set(),atGate=new Set();
let queues=0;
for(let now=start;now<start+86400000;now+=step){
  const {report,next}=day.sample(now),prior=previous;
  const planes=[...report.aircraft,...A.live.gateRows(report,A.util)].map(build);
  const ends=A.field.runways.flatMap(r=>[r.p[0],r.p.at(-1)]);
  const groups=ends.map(()=>[]);
  for(const plane of planes){
    const r=plane.flight.row;
    if(r.inferredGate || r.alt!=='ground')continue;
    const event=events.find(e=>e.id===r.trackId && e.ident===r.ident &&
      (e.arrival?now>=e.at && now-e.at<=900000:e.at>now && e.at-now<=900000));
    if(!event)continue;
    const p=plane.pose;
    if(event.arrival){
      if(!strips.some(on=>on(p)) && r.knots>2.5 && r.knots<40)inbound.add(event);
      if(A.tracking.gateMatch(plane))atGate.add(event);
    }else if(r.knots<=40){
      const index=ends.findIndex(([x,z])=>Math.hypot(x-p.x,z-p.z)<=300);
      if(index===-1)continue;
      groups[index].push(r.knots);
      if(r.knots<2.5)slow.add(event);
    }
  }
  if(groups.some(g=>g.length>=2 && g.some(v=>v<2.5)))queues++;
  const plans=A.tracking.prepare(planes,now,false,glide,prior,null,now+step);
  previous=new Map();
  for(const plan of plans){
    const r=plan.row,id=r.trackId,b=next?.aircraft.find(q=>q.trackId===id);
    const p=next?A.movement.connect(plan,b,now,next.fetched,A.util,glide,prior.get(id)):plan;
    const at=ms=>p.sample(Math.min(p.duration,(ms-r.at)/1000));
    previous.set(id,{...at(now+step),t:r.at,renderedAt:now+step});
    if(r.inferredGate)continue;
    for(const e of rows){
      if(e.id!==id || e.ident!==r.ident || e.at<now-45000 || e.at>=now+step+45000) continue;
      for(let ms=now;ms<now+step;ms+=250){
        if(Math.abs(ms-e.at)>45000)continue;
        const q=at(ms);
        if(!strips.some(on=>on(q)))continue;
        e.samples++;
        const air=['Airborne','Climbing','Final approach'].includes(q.phase);
        if(air!==(q.height>0))e.exact++;
        if(e.arrival?q.phase==='Takeoff roll'||q.phase==='Rotating':q.phase==='Landing roll'){
          if(!e.opposite && process.env.TRACE)console.log('opposite',e.ident,ms-e.at,q.phase,r.alt,r.knots,r.climb,b?.alt,b?.knots,b?.climb);
          e.opposite++;
        }
        // The old pressure-altitude floor can create sustained apparent flight at exactly 1 m.
        if(air && q.height===1){
          e.run=e.last===ms-250?e.run+1:1;
          e.last=ms;
          e.longest=Math.max(e.longest,e.run);
          e.shelf++;
          if(process.env.TRACE && e.run===4) console.log('flat',e.ident,e.arrival,ms-e.at,q.phase,r.alt,r.knots,r.climb,b?.alt,b?.knots,b?.climb,p.buffered);
        }
        if(process.env.TRACE && e.ident==='SWA345' && ms%2000===0)console.log('SWA345',new Date(ms).toISOString(),q.phase,q.height,q.speed);
      }
    }
  }
}
console.log({slowDepartures:slow.size,possibleQueueSnapshots:queues,arrivalTaxi:inbound.size,standMatches:atGate.size});
for(const arrival of [false,true]){
  const group=rows.filter(e=>e.arrival===arrival);
  const count=fn=>group.filter(fn).length;
  console.log({arrival,events:group.length,covered:count(e=>e.samples),exact:count(e=>e.exact),
    opposite:count(e=>e.opposite),sustained:count(e=>e.longest>=4),
    combined:count(e=>e.longest>=4||e.exact||e.opposite),samples:group.reduce((n,e)=>n+e.samples,0)});
  assert.ok(group.every(e=>e.samples));
  assert.ok(group.every(e=>!e.exact && !e.opposite && e.longest<4));
}
