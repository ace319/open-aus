// Run from the repository root with the two extracted Austin-day NDJSON
// files. Each line is [aircraftId,type,[[ms,flight,lat,lon,alt,kt,heading,rate],...]].
import fs from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {feeds} from '../worker/feeds.mjs';
globalThis.window={AUS:{}};
for(const f of ['data','kit','field','commercial','route-data','live','traffic','glide','tracking','movement','pieces/ground','replay'])
  await import('../airport/'+f+'.js');
for(const f of ['aircraft','exhaust','reversers',...['b737','a320','a220','e175','crj','b767','widebody','bizjet','c208','aus-airlines'].map(t=>'types/'+t)])
  await import('../plane/'+f+'.js');
const {AUS:A,Aircraft}=window,glide=A.glide(A.field);
const start=Date.parse('2026-12-27T06:00Z'),end=start+86400000,step=25000;
const ids=new Map(),timeline=[],events=[],flips=[];
let raw=0;
for(const path of process.argv.slice(2).filter(p=>!['--export','--gate-history'].includes(p))){
  for(const line of fs.readFileSync(path,'utf8').trim().split('\n')){
    const [id,t,points]=JSON.parse(line);
    if(!ids.has(id)) ids.set(id,{key:'hist'+(ids.size+1)});
    const track=ids.get(id);
    for(const [at,flight,lat,lon,alt_baro,gs,h,rate] of points){
      raw++;
      const ac={flight,lat,lon,alt_baro,gs,t,seen_pos:0,baro_rate:rate,...(alt_baro==='ground'?{true_heading:h}:{track:h})};
      const row=feeds.traffic.parse(JSON.stringify({ac:[ac],now:at}),at).aircraft[0];
      if(!row) continue;
      row.trackId=track.key;
      const [x,z]=A.util.fromLatLon(lat,lon);
      const last=track.last;
      if(last && at-last.at<=30000 && last.ident===row.ident){
        const arrival=row.alt==='ground' && row.knots>45 && last.alt<1000;
        const departure=last.alt==='ground' && last.knots>45 && row.alt<1000;
        if(arrival||departure) flips.push({at,id:track.key,ident:row.ident,arrival});
      }
      track.last=row;
      timeline.push({at,row,x,z});
    }
  }
}
if(!timeline.length) throw Error('Pass the extracted December 27 and 28 files');
// A ground flag can flicker around contact. Count the net change in
// a five-second burst, leaving all actual fixes in the playback input.
for(let i=0;i<flips.length;){
  const first=flips[i++];
  let last=first;
  while(i<flips.length && flips[i].id===first.id && flips[i].ident===first.ident &&
        flips[i].at-first.at<=5000 && flips[i].arrival!==last.arrival) last=flips[i++];
  if(first.arrival===last.arrival) events.push(first);
}
console.log({rawTransitions:flips.length,distinctTransitions:events.length});
timeline.sort((a,b)=>a.at-b.at);
if(process.argv.includes('--gate-history')){
  const {gateHistory}=await import('./gate-history.mjs');
  const archive=JSON.parse(gunzipSync(fs.readFileSync('airport/aus-20261227.bin')));
  events.sort((a,b)=>a.at-b.at);
  if(JSON.stringify(archive.events)!==JSON.stringify(events)) throw Error('Runway events do not match replay');
  const history=gateHistory(timeline,events,start,end,({row,x,z})=>{
    const model=A.live.model(row);
    return model && A.tracking.gateMatch({...model,flight:{row},pose:{x,z,yaw:(90-(row.heading??0))*Math.PI/180}})?.gate;
  });
  fs.mkdirSync('airport/shots/history',{recursive:true});
  fs.writeFileSync('airport/shots/history/aus-20261227.json',JSON.stringify(history,null,2));
  console.log(history.summary);
  const {simulateBoard}=await import('./simulate-board.mjs');
  const board=simulateBoard(history,archive.frames,step);
  fs.writeFileSync('airport/board-20261227.bin',gzipSync(JSON.stringify(board),{level:9}));
  console.log('Simulated board',board.visits.length,'visits',board.legs.filter(e=>e.gate).length,'gates assigned');
  process.exit(0);
}
const frames=[],cur=new Map();
let i=0;
for(let now=start;now<=end;now+=step){
  const first=i;
  while(timeline[i]?.at<=now){
    const q=timeline[i++];
    cur.set(q.row.trackId,q.row);
  }
  const active=new Map(),seen=new Set();
  for(const [id,r] of cur){
    if(now-r.at>30000) cur.delete(id);
    else if(!seen.has(r.ident)){
      seen.add(r.ident);
      if(r.alt==='ground'||r.alt<4000) active.set(id,r);
    }
  }
  frames.push({now,active,checks:timeline.slice(first,i)});
}
if(process.argv.includes('--export')){
  const day={start,step,source:'adsb.lol',license:'ODbL-1.0',
    frames:frames.slice(0,-1).map(frame=>[...frame.active.values()]),
    events:events.sort((a,b)=>a.at-b.at)};
  fs.writeFileSync('airport/aus-20261227.bin',gzipSync(JSON.stringify(day),{level:9}));
  console.log('Exported',day.frames.length,'polls and',day.events.length,'runway events');
  process.exit(0);
}
function build(row){
  const plane={...A.live.model(row),group:{position:{set(){}},rotation:{}},setGear(){}};
  A.live.position(plane,row,A.util,'adsb.lol',glide);
  return plane;
}
const stats=a=>{
  a.sort((x,y)=>x-y);
  return {n:a.length,median:+a[Math.floor(a.length*.5)]?.toFixed(2),p90:+a[Math.floor(a.length*.9)]?.toFixed(2),over50:a.filter(d=>d>50).length};
};
console.log({raw,accepted:timeline.length,arrivals:events.filter(e=>e.arrival).length,departures:events.filter(e=>!e.arrival).length});
const replay=A.replay.open(JSON.parse(gunzipSync(fs.readFileSync('airport/aus-20261227.bin'))),start);
if(replay.sample(end).index!==0) throw Error('Midnight did not wrap');
for(const f of frames.slice(0,-1)){
  const {report}=replay.sample(f.now);
  if(JSON.stringify(report.aircraft)!==JSON.stringify([...f.active.values()]))
    throw Error('Unexpected archived positions at '+f.now);
  f.active=new Map(report.aircraft.map(r=>[r.trackId,r]));
}
frames.at(-1).active.clear();
console.log('Verified all 3456 packaged polls and midnight wrap');
for(const delayed of [false,true]){
  let climbing=0,flatClimb=0,attitudeCuts=0,fastSlip=0;
  let previous=new Map(),rigs=new Map(),invalid=0,connected=0,total=0,reverseAir=0,reverseFrames=0,wrong=0;
  const samples={taxi:[],fast:[],arrival:[],departure:[],join:[],highJoin:[],turnRate:[],allGroundJoins:[]};
  const deployments=new Map(),climbs=new Set(),landings=new Set();
  const gateCounts=[],gates=new Set(),pairs=new Set(),lateTaxi=[];
  for(let j=0;j<frames.length-1;j++){
    const {now,active}=frames[j],next=frames[j+1],prior=previous;
    const plans=A.tracking.prepare(Array.from(active.values(),build),now,false,glide,prior,null,now+step);
    const parked=plans.filter(p=>p.gate);
    gateCounts.push(parked.length);
    for(const {gate,row} of parked){
      gates.add(gate);
      pairs.add(gate+'/'+row.trackId);
    }
    previous=new Map();
    for(const plan of plans){
      const r=plan.row,id=r.trackId,b=next.active.get(id),old=prior.get(id);
      const p=delayed?A.movement.connect(plan,b,now,next.now,A.util,glide,old):plan;
      total++;
      if(p.buffered) connected++;
      const at=ms=>p.sample(Math.min(p.duration,(ms-r.at)/1000));
      const finish=at(next.now);
      previous.set(id,{...finish,t:r.at,renderedAt:next.now});
      const near=events.find(e=>e.id===id && e.ident===r.ident && Math.abs(now-e.at)<65000);
      if(delayed && process.env.MOTION_TRACE && p.buffered && near?.arrival &&
          p.touchdown>4 && p.touchdown<18 && !fs.existsSync('.wrangler/landing25.json')){
        fs.writeFileSync('.wrangler/landing25.json',JSON.stringify({id,down:p.touchdown,
          reports:frames.slice(j,j+3).map(f=>({source:'adsb.lol',asOf:f.now,fetched:f.now,
            nextRefresh:f.now+step,aircraft:[...f.active.values()]}))}));
      }
      for(const q of next.checks){
        if(q.row.trackId!==id || q.row.ident!==r.ident ||
           q.at===b?.at || q.at>=end) continue; // Never score a control point.
        const pose=at(q.at),d=Math.hypot(q.x-pose.x,q.z-pose.z);
        if(now-r.at>5000){
          if(q.row.alt==='ground' && r.alt==='ground' && q.row.knots<=40 && r.knots<=40) lateTaxi.push(d);
          continue;
        }
        if(near && Math.abs(q.at-near.at)<=30000) samples[near.arrival?'arrival':'departure'].push(d);
        if(q.row.alt==='ground' && q.row.knots>=2.5 && r.alt==='ground' && r.knots>=2.5)
          samples[q.row.knots>40||r.knots>40?'fast':'taxi'].push(d);
      }
      let pose=at(now),omega=0;
      if(old?.height>1 && pose.height>1 && Math.abs((pose.pitch||0)-(old.pitch||0))>.08) attitudeCuts++;
      const ground=r.alt==='ground' && now-r.at<=5000 && r.knots>=2.5;
      if(r.alt==='ground' && old?.reportedGround)
        samples.allGroundJoins.push(Math.hypot(pose.x-old.x,pose.z-old.z));
      if(process.env.MOTION_TRACE && delayed && ground && r.knots>40 && old?.reportedGround &&
         Math.hypot(pose.x-old.x,pose.z-old.z)>50)
        console.log('cut',r.ident,r.knots,old.buffered,p.buffered,old.phase,pose.phase,r.at-old.t);
      if(ground && old?.reportedGround && old.t<r.at)
        samples[r.knots>40?'highJoin':'join'].push(Math.hypot(pose.x-old.x,pose.z-old.z));
      const rig=old && rigs.get(id)||{};
      rigs.set(id,rig);
      for(let ms=now;ms<next.now;ms+=250){
        const last=pose;
        pose=at(ms);
        if(pose.phase==='Climbing' && pose.height-last.height>1){
          climbing++;
          if(!(pose.pitch>.01)) flatClimb++;
        }
        const dx=pose.x-last.x,dz=pose.z-last.z;
        if(Math.hypot(dx,dz)>10 && Math.cos(pose.yaw-Math.atan2(-dz,dx))<.94) fastSlip++;
        if(!Number.isFinite(pose.x+pose.z+pose.yaw+pose.height+pose.speed) || pose.height<0) invalid++;
        omega=Math.max(omega,Math.abs(Math.atan2(Math.sin(pose.yaw-last.yaw),Math.cos(pose.yaw-last.yaw)))*720/Math.PI);
        const t=Math.min(p.duration,(ms-r.at)/1000);
        let reverse;
        if(delayed) reverse=A.live.reverseAmount(rig,pose,ms,t,p.touchdown);
        else {
          if(pose.phase==='Landing roll' && pose.height===0) rig.down??=ms-1000*Math.max(0,t-(p.touchdown??t));
          else delete rig.down;
          reverse=Aircraft.reversers.deployment(pose,(ms-rig.down)/1000);
        }
        rig.gear=A.live.gearTarget(pose,rig.gear);
        if(pose.height===0 && rig.gear!==1) invalid++;
        const power=Aircraft.exhaust.thrust({pose,reverse});
        if(!Number.isFinite(power)||power<0||power>1) invalid++;
        if(reverse>0){
          reverseFrames++;
          if(pose.height) reverseAir++;
          if(!rig.on){
            if(near?.arrival){
              if(delayed && deployments.has(near) && process.env.MOTION_TRACE)
                console.log('repeat',r.ident,ms-near.at,old?.phase,r.alt,b?.alt,p.buffered);
              deployments.set(near,1+(deployments.get(near)||0));
            }
            else if(near) wrong++;
          }
        }
        rig.on=reverse>0;
        if(near?.arrival && pose.phase==='Landing roll') landings.add(near);
        if(near && !near.arrival && pose.phase==='Climbing') climbs.add(near);
      }
      if(ground && r.knots<=40) samples.turnRate.push(omega);
    }
  }
  console.log(JSON.stringify({delayed,total,connected,invalid,reverseFrames,reverseAir,wrong,
    climbing,flatClimb,attitudeCuts,fastSlip,
    lateTaxi:stats(lateTaxi),
    gateCoverage:{gates:gates.size,pairs:pairs.size,empty:gateCounts.filter(n=>!n).length,
      peak:Math.max(...gateCounts),median:gateCounts.sort((a,b)=>a-b)[Math.floor(gateCounts.length/2)]},
    deployments:deployments.size,repeats:[...deployments.values()].filter(n=>n>1).length,
    landingRolls:landings.size,climbs:climbs.size,
    ...Object.fromEntries(Object.entries(samples).map(([k,v])=>[k,stats(v)]))},null,2));
}
