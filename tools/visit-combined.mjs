// Offline pose visitor. Never export the input stream or identifiers.
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {CombinedMovement,DisplayMovement,callsign,regionalMatch} from '../airport/combined-movement.mjs';
import {parseBoard,boardLegs} from '../worker/webfids.mjs';
import commercial from '../airport/commercial.js';
import assert from 'node:assert/strict';
globalThis.window={AUS:{}};
for(const f of ['data','kit','field','commercial','route-data','live','traffic','glide','tracking','movement','pieces/ground'])await import('../airport/'+f+'.js');
for(const f of ['aircraft','exhaust','reversers',...['b737','a320','a220','e175','crj','b767','widebody','bizjet','c208','aus-airlines'].map(t=>'types/'+t)])
  await import('../plane/'+f+'.js');
const {Aircraft}=window;
const A=window.AUS,glide=A.glide(A.field),{gates,runways,aprons,aerodrome}=A.field;
const input=execFileSync('python',[fileURLToPath(new URL('read-four-feeds.py',import.meta.url)),process.argv[2]],
  {encoding:'utf8',maxBuffer:96*1024*1024}).trim().split('\n').map(s=>JSON.parse(s));
const [,start,end]=input.shift(),events=[],tracks=new Map(),radar=new Map();
function inside(x,z,poly){
  let yes=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const [a,b]=poly[i],[c,d]=poly[j];
    if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)yes=!yes;
  }
  return yes;
}
function onRunway({x,z}){
  return runways.some(({p})=>{
    const [a,b]=p[0],[u,v]=p.at(-1),dx=u-a,dz=v-b;
    const f=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
    return Math.hypot(x-a-f*dx,z-b-f*dz)<=35;
  });
}
const zone=q=>onRunway(q)?'runway':gates.some(({p})=>Math.hypot(q.x-p[0],q.z-p[1])<=80)
  ||aprons.some(({p})=>inside(q.x,q.z,p))?'apron':'taxi';
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
for(const row of input){
  const [source,received,id,name,t,lat,lon,alt,knots,track,heading,climb,dir,type]=row;
  const ident=callsign(name);
  if(source==='board'){
    const data=parseBoard(name,id),legs=boardLegs({arrivals:id?data:[],departures:id?[]:data},received*1000,()=>null);
    events.push({source,received,legs,dir:id?'A':'D'});continue;
  }
  if(source==='tfdm'){
    events.push({source,received,id,ident,dir:t,times:lat,runway:lon,state:alt,hasRunway:knots,city:track==="MPTO"?"PTY":track?.replace(/^K(?=[A-Z]{3}$)/,"")});continue;
  }
  const [x,z]=A.util.fromLatLon(lat,lon),ground=alt==='ground';
  const km=Math.hypot((lat-30.1945)*60,(lon+97.6699)*51.86)*1.852;
  if(ground&&!aerodrome.some(poly=>inside(x,z,poly))||km>12.1)continue;
  const p={source,received,id:source+id,trackId:source+id,type:type||"unknown",ident,t,at:1000*t,lat,lon,alt,knots:knots??0,track,heading,climb,
    dir,x,z,km,ground,height:ground?0:Math.max(1,(alt-542)*.3048)};
  events.push(p);
  // The scorer may carry the complete radar identity history. The engine
  // must only see identity updates that survive each simulated outage.
  if(source==='tais'){
    const prev=radar.get(p.id)?.at(-1);
    if(prev&&p.t-prev.t<=60&&(!p.ident||p.ident===prev.ident)){
      p.ident ||= prev.ident;
      p.dir ||= prev.dir;
    }
    events[events.length-1]={...p,ident,dir};
  }
  const map=source==='fia'?tracks:radar;
  const list=map.get(p.id)||[],last=list.at(-1);
  if(last&&(t-last.t<.45||!distance(p,last)&&p.knots>=2&&last.knots>=2))continue;
  list.push(p);map.set(p.id,list);
}
events.sort((a,b)=>a.received-b.received);
const scheduled=process.argv.includes('--scheduled');
const original=process.argv.includes('--original');
const selected=new Set();
let excludedAirline=0;
// Construct scoring windows once. Only the scorer sees the uninterrupted stream.
const ticks=new Map(),crossings=[],movers=new Set();
function mark(a,b,kind){
  for(let s=Math.ceil(a.t);s<b.t;s++){
    const rows=ticks.get(s)||[];
    rows.push({id:a.id,ident:a.ident,kind,nearGate:kind==='apron'&&gates.some(({p})=>Math.hypot(b.x-p[0],b.z-p[1])<=80)});ticks.set(s,rows);
  }
}
const pairs=l=>l.slice(1).map((b,i)=>[l[i],b]);
const moving=([a,b])=>a.ground&&b.ground&&Math.max(a.knots,b.knots)>=2&&distance(a,b)>0&&distance(a,b)<=110*(b.t-a.t);
let unknown=0;
for(const [id,l] of tracks){
  const all=pairs(l),good=all.filter(pair=>moving(pair)&&pair[1].t-pair[0].t<=15);
  if(good.length<4||good.reduce((n,[a,b])=>n+distance(a,b),0)<80)continue;
  if(scheduled){
    const names=new Set(l.filter(p=>commercial.passenger(p)).map(p=>p.ident));
    const flights=events.filter(e=>e.source==='tfdm'&&names.has(e.ident));
    const matched=flights.some(f=>events.some(e=>e.source==='board'&&e.dir===f.dir&&e.legs.some(b=>
      b.city===f.city && (b.ident===f.ident||regionalMatch(f.ident,b.ident)))));
    if(!matched){if(names.size)excludedAirline++;continue}
    for(const name of names)selected.add(name);
  }
  movers.add(id);
  for(const [a,b] of all){
    if(a.t<start||b.t>end)continue;
    if(moving([a,b])){
      if(b.t-a.t<=60)mark(a,b,zone(b));else unknown+=Math.ceil(b.t)-Math.ceil(a.t);
    }
    if(a.ground!==b.ground&&b.t-a.t<=15&&onRunway(a.ground?a:b)&&Math.max(a.knots,b.knots)>=45)
      crossings.push({id,t:(a.t+b.t)/2,arrival:b.ground});
  }
}
// Select the offline cohort once for both passes. The live resolver only
// sees messages as they arrive, including competing board entries.
if(scheduled){
  const radarIds=new Set([...radar].filter(([,l])=>l.some(p=>selected.has(p.ident))).map(([id])=>id));
  const keep=events.filter(e=>e.source==='fia'?movers.has(e.id):
    e.source==='tais'?radarIds.has(e.id):true);
  events.length=0;
  for(const e of keep)events.push(e);
}
for(const l of radar.values())for(const [a,b] of pairs(l)){
  if((!scheduled||selected.has(a.ident))&&a.ident&&a.ident===b.ident&&a.dir&&a.km<11&&b.km<11&&a.t>=start+30&&b.t<=end-12&&b.t-a.t<=12)mark(a,b,'air');
}
function tally(){return {total:0,pair:0,project:0,parked:0,tais:0,gate:0,runway:0}}
const percent=(x,y)=>y?Math.round(1000*x/y)/10:null;
function run(delay,fail='none',from=600,to=900,changes=[],scorer){
  const gradual=delay==='gradual';
  const display=delay==='display';
  const engine=display?new DisplayMovement({A,glide}):new CombinedMovement({delay:gradual?10:delay,A,glide,reconcile:!original});
  const switchStats={nearReturns:0,nearJumps:0,nearFreezes:0,nearSpeedSteps:0,nearSteps:0,farSpeedSteps:0,farSteps:0};
  let idx=0;
  const speeds=new Map();
  const counts={},prior=new Map(),transitions=new Set();
  const marketIds=new Set(),correctedIds=new Set(),gateIds=new Set();
  let index=0,jumps=0,vertical=0,disappear=0,swaps=0,returns=0,flip=0;
  const step=5, flips=[],rigs=new Map(),reverse=new Set(),climbing=new Set();
  let badGear=0,wrongReverse=0,slip=0,reverseAir=0,attitudeCuts=0;


  for(let j=display?-step:0;j<=(Math.floor(end)-Math.ceil(start))*step;j++){
    const t=Math.ceil(start)+j/step;
    while(changes[idx+1]?.at<=t+engine.delay)idx++;
    if(gradual){
      const target=changes[idx].interval===4?6:10;
      engine.delay+=Math.max(-.02/step,Math.min(.02/step,target-engine.delay));
    }
    const now=t+engine.delay;
    const near=idx>0 && now-changes[idx].at<8;
    while(index<events.length&&events[index].received<=now){
      const e=events[index++];
      if(e.source===fail&&e.received>=start+from&&e.received<start+to)continue;
      engine.ingest(e);
    }
    const frame=engine.frame(now);
    if(j<0)continue;
    scorer?.frame(t,frame);
    for(const [id,p] of frame){
      assert(Number.isFinite(p.x+p.z+p.yaw+p.height+p.speed+p.pitch+p.bank)&&p.height>=0);
      if(p.market)marketIds.add(id);
      if(p.corrected)correctedIds.add(id);
      if(p.gate)gateIds.add(id);
      const rig=rigs.get(id)||{};
      rigs.set(id,rig);
      const amount=A.live.reverseAmount(rig,p,t*1000,0);
      rig.gear=A.live.gearTarget(p,rig.gear);
      if(!p.height&&rig.gear!==1)badGear++;
      const thrust=Aircraft.exhaust.thrust({pose:p,reverse:amount});
      assert(Number.isFinite(thrust)&&thrust>=0&&thrust<=1);
      if(amount>0){
        if(p.height)reverseAir++;
        const landing=crossings.find(e=>e.id===id&&e.arrival&&Math.abs(t-e.t)<45);
        if(landing)reverse.add(landing);
        if(crossings.some(e=>e.id===id&&!e.arrival&&Math.abs(t-e.t)<45))wrongReverse++;
      }
      if(p.phase==='Climbing'&&p.height>0)
        for(const e of crossings)if(e.id===id&&!e.arrival&&Math.abs(t-e.t)<45)climbing.add(e);
      const prev=prior.get(id);
      if(changes.length&&movers.has(id)&&prev){
        if(t-prev.t<.21){
          const d=distance(prev,p),v=d*step,last=speeds.get(id);
          if(near){
            switchStats.nearSteps++;
            if(d>Math.max(prev.speed,p.speed)*.30+1)switchStats.nearJumps++;
            if(d<.01&&Math.min(prev.speed,p.speed)>2)switchStats.nearFreezes++;
            if(last!=null&&Math.abs(v-last)>Math.max(3,.35*last))switchStats.nearSpeedSteps++;
          }else{
            switchStats.farSteps++;
            if(last!=null&&Math.abs(v-last)>Math.max(3,.35*last))switchStats.farSpeedSteps++;
          }
          speeds.set(id,v);
        }else{
          speeds.delete(id);
          if(near)switchStats.nearReturns++;
        }
      }
      if(prev&&t-prev.t<.21){
        if(distance(prev,p)>8 && Math.cos(p.yaw-Math.atan2(prev.z-p.z,p.x-prev.x))<.94){
          slip++;
        }
        if(Math.abs(prev.pitch-p.pitch)>.08)attitudeCuts++;
        if(distance(prev,p)>Math.max(prev.speed,p.speed)*.30+1)jumps++;
        if(Math.abs(p.height-prev.height)>10)vertical++;
        if(prev.source!==p.source)swaps++;
        if(movers.has(id)&&!!p.height!==!!prev.height){
          flip++;flips.push({id,t,arrival:!p.height});

          const k=crossings.findIndex(e=>e.id===id&&e.arrival===!p.height&&Math.abs(e.t-t)<=30);
          if(k>=0)transitions.add(k);
        }
      }else if(prev&&movers.has(id))returns++;
      prior.set(id,p);
    }
    if(j%step)continue;
    const rows=ticks.get(t)||[];
    for(const r of rows){
      const air=r.kind==='air';
      const matches=air?[...frame.values()].filter(p=>p.ident===r.ident&&p.height>0):[];
      const p=air?(matches.length===1?matches[0]:null):frame.get(r.id);
      const group=air?'air':'ground';
      const tags=air?['air']:['ground',r.kind];
      if(r.nearGate)tags.push('gateArea');
      if(t>=start+600&&t<start+900)tags.push('outage-'+group);
      if(t>=start+900&&t<start+960)tags.push('restart-'+group);
      if(t>=start+960&&t<start+1200)tags.push('recovered-'+group);
      for(const tag of tags){
        const c=counts[tag]??=tally();c.total++;
        if(!p||(!air&&p.height>0))continue;
        c[p.mode]++;c.tais+=p.source==='tais';c.gate+=!!p.gate;c.runway+=!!p.runway;
      }
      if(!air&&!p)disappear++;
    }
  }
  for(const c of Object.values(counts)){
    c.buffered=percent(c.pair,c.total);
    c.coverage=percent(c.pair+c.project,c.total);
  }
  const timing=crossings.map(e=>flips.filter(f=>f.id===e.id&&f.arrival===e.arrival)
    .map(f=>+(f.t-e.t).toFixed(1)).filter(x=>Math.abs(x)<=45));
  const timingStats={};
  for(const arrival of [true,false]){
    const errors=[],flag=[],gaps=[];
    for(const [j,e] of crossings.entries()){
      if(e.arrival!==arrival)continue;
      const l=tracks.get(e.id).filter(p=>Math.abs(p.t-e.t)<40);
      // Offline movement cues only. Use both a continuing speed drop
      // and runway alignment, or two successive reports of positive climb.
      const cue=l.find((p,i)=>{
        const a=l[i-1],b=l[i+1];
        if(!a||!b||b.t-a.t>11||!onRunway(p))return false;
        if(arrival)return p.t<=e.t+5 && a.knots-p.knots>=2 && p.knots-b.knots>=2 && a.knots>85;
        return p.t>=e.t-2 && p.climb>=320 && b.climb>=320 && !p.ground && b.alt>=p.alt;
      });
      if(!cue)continue;

      flag.push(Math.abs(cue.t-e.t));
      if(timing[j].length)errors.push(Math.min(...timing[j].map(n=>Math.abs(e.t+n-cue.t))));
      else gaps.push(1);
    }
    const stats=a=>({n:a.length,within5:a.filter(x=>x<=5).length,mean:a.length?+(a.reduce((s,x)=>s+x,0)/a.length).toFixed(2):null});
    timingStats[arrival?'arrival':'departure']={flag:stats(flag),visual:stats(errors),missing:gaps.length};
  }
  return {...(changes.length?{switchStats}:{}),marketed:marketIds.size,corrected:correctedIds.size,gated:gateIds.size,timingStats,badGear,wrongReverse,reverseAir,slip,attitudeCuts,reverse:reverse.size,climbing:climbing.size,within10:timing.filter(l=>l.some(n=>Math.abs(n)<=10)).length,delay,fail,from,to,counts,jumps,vertical,disappear,swaps,returns,flip,transitions:transitions.size,offset:engine.shift};
}
if(scheduled && process.argv.includes('--switches')){
  const {schedule,compareSwitches,readiness}=await import('./switch-trial.mjs');
  const context={input,start,end,events,tracks,movers};
  if(process.argv.includes('--browser')){
    const {visit}=await import('./combined-browser.mjs');
    const {events:stream,changes}=schedule(context);
    console.log(JSON.stringify(await visit({events:stream,start,end,crossings,ids:[...movers],original,ticks:[...ticks],changes,control:process.argv.includes('--control')})));
  }else console.log(JSON.stringify({readiness:readiness(context),runs:compareSwitches(context,run)}));
  process.exit();
}
if(scheduled && process.argv.includes('--polling')){
  const {trial}=await import('./polling-trial.mjs');
  const {compare}=await import('./combined-baseline.mjs');
  console.log(JSON.stringify(trial({input,start,end,events,run,ticks,movers,unknown,
    compare:()=>compare({A,glide,tracks,events,movers,start,end})})));
  process.exit();
}
if(process.argv.includes('--browser')){
  const {visit}=await import('./combined-browser.mjs');
  console.log(JSON.stringify(await visit({events,start,end,crossings,ids:[...movers],original,ticks:[...ticks]})));
  process.exit();
}
if(scheduled){
  console.log(JSON.stringify({movers:movers.size,excludedAirline,unknown,arrivals:crossings.filter(c=>c.arrival).length,
    departures:crossings.filter(c=>!c.arrival).length,control:run(6)}));
  process.exit();
}
const {compare}=await import('./combined-baseline.mjs');
const holdout=compare({A,glide,tracks,events,movers,start,end});
const results=[];
for(const delay of [5,6,8]){
  results.push(run(delay));
  for(const feed of ['fia','tais','tfdm','board']){
    results.push(run(delay,feed));
    if(process.argv.includes('--full'))results.push(run(delay,feed,0,1800));
  }
}
console.log(JSON.stringify({holdout,movers:movers.size,arrivals:crossings.filter(x=>x.arrival).length,
  departures:crossings.filter(x=>!x.arrival).length,unknown,results},null,2));
