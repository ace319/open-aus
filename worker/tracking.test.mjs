import test from 'node:test';
import assert from 'node:assert/strict';
import {readFeed,feeds} from './feeds.mjs';
import {gateEvents,attachGates} from './gates.mjs';

globalThis.window={};
for(const name of ['data','field','kit','tracking','live']) await import('../airport/'+name+'.js');
await import('../plane/aircraft.js');
for(const type of ['b737','a320','a220','e175','crj','b767','widebody','bizjet','c208','aus-airlines'])
  await import('../plane/types/'+type+'.js');
const {AUS}=window;
const now=Date.parse('2026-12-26T21:07:10Z');
const day=86400000;
const base={flight:'SWA607',t:'B738',hex:'af1234',r:'N12345',lat:30.201,lon:-97.67,alt_baro:'ground',
  seen_pos:0,gs:6,track:89,true_heading:269};
function store(){
  const map=new Map();
  return {get:k=>map.get(k),put:(k,v)=>map.set(k,v)};
}
const env={TRAFFIC_DAILY_LIMIT:480,ADSB_LOL_API_KEY:'fixture',AVIOADSB_DAILY_LIMIT:96};
async function read(kv,time,ac=[base],settings=env,backup=false){
  return (await readFeed(kv,settings,'traffic',time,async url=>{
    if(backup && url===feeds.traffic.url) return new Response('',{status:403});
    if(url.endsWith('/me')) return Response.json({limits:{remaining:50}});
    return Response.json({now:time,ac});
  })).json();
}
test('pseudonyms span providers and callsign changes but rotate at UTC rollover',async()=>{
  const kv=store();
  const [a]=(await read(kv,now)).aircraft;
  const [b]=(await read(kv,now+30000,[{...base,flight:'SWA608'}],env,true)).aircraft;
  assert.equal(a.trackId,b.trackId);
  assert.match(a.trackId,/^[a-f0-9]{24}$/);
  assert.equal(a.track,89);
  assert.equal(a.heading,269);
  assert.doesNotMatch(JSON.stringify(kv.get('avioReport')),/af1234|N12345|trackKey|fixture/);
  const [c]=(await read(kv,now+day)).aircraft;
  assert.notEqual(c.trackId,a.trackId);
  const [d]=(await read(kv,now+day+30000,[{...base,hex:'ab3210'}])).aircraft;
  assert.notEqual(c.trackId,d.trackId);
  assert.deepEqual((await read(store(),now,[base,{...base,flight:'UAL601'}])).aircraft,[]);
});
test('active runways take priority over taxis, parked aircraft and high overflights',async()=>{
  const interval=async(ac,settings=env)=>{
    const r=await read(store(),now,ac,settings);
    return (r.nextRefresh-now)/1000;
  };
  const pos=(x,z,changes)=>({...base,lat:30.202-z/110860,lon:-97.6625+x/96210,...changes});
  const runway=pos(505,2502,{flight:'CMP716',hex:'abc456',gs:5.8,track:22.5});
  const arrival=pos(-1515,7442,{gs:140,track:359,alt_baro:1800,baro_rate:-700});
  const outbound=pos(400,-2200,{gs:182,track:359,alt_baro:1600,baro_rate:1200});
  const parked={...base,gs:0};
  const overflight={...arrival,alt_baro:32000,gs:400};
  for(const config of [env,{TRAFFIC_DAILY_LIMIT:480}]){
    assert.equal(await interval([],config),180);
    assert.equal(await interval([parked],config),180);
    assert.equal(await interval([overflight],config),180);
    assert.equal(await interval([base],config),30);
    assert.equal(await interval([pos(282,1020,{gs:14,track:180})],config),30);
    assert.equal(await interval([base,runway],config),15);
    assert.equal(await interval([arrival],config),15);
    assert.equal(await interval([outbound],config),15);
    assert.equal(await interval([{...arrival,track:90}],config),180);
    assert.equal(await interval([{...arrival,baro_rate:800}],config),180);
    assert.equal(await interval([{...arrival,flight:'N12345'}],config),180);
  }
  // Use the actual field model to check both ends of each runway.
  for(const strip of AUS.field.runways) for(const [x,z] of [strip.p[0],strip.p.at(-1)]){
    assert.equal(await interval([pos(x,z,{gs:4})]),15);
  }
});

test('multiple viewers share the same report as traffic moves through the three intervals',async()=>{
  const kv=store();
  const roll={...base,gs:70};
  const first=await read(kv,now,[roll]);
  assert.equal(first.nextRefresh,now+15000);
  for(let i=1;i<15;i++) assert.deepEqual(await read(kv,now+i*1000,[]),first);
  const next=await read(kv,first.nextRefresh,[base]);
  assert.equal(next.nextRefresh,now+45000);
  assert.equal((await read(kv,next.nextRefresh,[])).nextRefresh,now+225000);
  assert.equal(kv.get('budget').used,3);
});

test('a busy day conserves the daily budget and restores fast checks after idle time',async()=>{
  const kv=store(),start=Math.floor(now/day)*day;
  let t=start+2*3600000,fast=0,normal=0,brisk=0;
  while(t<start+day){
    const r=await read(kv,t,[{...base,gs:60,hex:null}]);
    assert.ok(r.aircraft);
    if(r.nextRefresh-t===15000) fast++;
    else if(r.nextRefresh-t===180000) normal++;
    else {assert.equal(r.nextRefresh-t,60000);brisk++;}
    t=r.nextRefresh;
  }
  assert.ok(fast>0 && brisk>0 && normal>400 && fast+normal+brisk<=480);
  assert.equal(kv.get('budget').used,fast+normal+brisk);
  const afterBreak=start+day+4*3600000;
  assert.equal((await read(kv,afterBreak,[base])).nextRefresh,afterBreak+30000);
  assert.equal(kv.get('budget').used,1);
});
test('only an explicitly increased keyed budget can go above 480 and anonymous fallback stays capped',async()=>{
  const attempt=async(used,config,refused=false)=>{
    const kv=store();
    kv.put('budget',{day:Math.floor(now/day),used});
    const result=refused
      ? await (await readFeed(kv,config,'traffic',now,async()=>new Response('invalid api key',{status:401}))).json()
      : await read(kv,now,[base],config);
    return {result,used:kv.get('budget').used};
  };
  const project={TRAFFIC_DAILY_LIMIT:960,ADSB_LOL_API_KEY:'fixture'};
  assert.equal((await attempt(480,{...env,AVIOADSB_DAILY_LIMIT:0})).used,480);
  assert.equal((await attempt(480,{TRAFFIC_DAILY_LIMIT:960})).used,480);
  assert.equal((await attempt(480,project)).used,481);
  assert.equal((await attempt(960,{...project,TRAFFIC_DAILY_LIMIT:10000})).used,960);
  const denied=await attempt(479,project,true);
  assert.equal(denied.used,480);
  assert.equal(denied.result.keyRefused,true);
});

test('D-ATIS separates active runways, closures, navaid notices and yesterday near midnight',()=>{
  const parse=(datis,updatedAt=now)=>feeds.atis.parse(JSON.stringify([{airport:'KAUS',datis,updatedAt:new Date(updatedAt).toISOString()}]),updatedAt);
  const r=parse('AUS ATIS INFO F 2053Z. ARRIVALS EXPECT VISUAL APCH RWY 18L. DEPARTING 18R. NOTICE TO AIRMEN. RWY 36L DME OTS.');
  assert.deepEqual(r.arrivals,['18L']);
  assert.deepEqual(r.departures,['18R']);
  assert.deepEqual(parse('2053Z. LDG 36L AND 36R. RWY 18R/36L CLSD.').arrivals,['36R']);
  const changed=parse('2053Z. 22008KT RMK AO2 SLP192. ARRIVALS EXPECT VISUAL APCH RWY 36L. DEPARTING 36R. NOTICE TO AIRMEN. RWY 18R ILS OTS.');
  assert.deepEqual(changed.arrivals,['36L']);
  assert.deepEqual(changed.departures,['36R']);
  const midnight=Date.parse('2026-12-27T00:03Z');
  assert.equal(parse('2353Z. LANDING 36R.',midnight).asOf,midnight-600000);
  assert.throws(()=>parse('1700Z. LDG 36R.'));
});
test('only a fresh actual arrival with matching carrier, type and callsign can corroborate a gate',async()=>{
  const arrival={ident:'WN607',operator:'WN',type:'B738',actualIn:new Date(now-60000).toISOString(),gateIn:'019',to:'AUS'};
  const events=(overrides={})=>gateEvents({status:200,data:{fetched:new Date(now).toISOString(),airport:'AUS',arrivals:[{...arrival,...overrides}]}},now);
  for(const change of [{operator:'AA'},{cancelled:true},{diverted:true},{actualIn:null},{actualIn:new Date(now-3600000).toISOString()}])
    assert.deepEqual(events(change),[]);
  const row={ident:'SWA607',type:'B738',alt:'ground',knots:0,at:now};
  const r=attachGates({aircraft:[row,{...row,type:'A320'},{...row,knots:12},{...row,ident:'AAL607'}]},events());
  assert.deepEqual(r.aircraft.map(r=>r.boardGate),['19',undefined,undefined,undefined]);
  assert.equal(r.aircraft[0].gateSource,'AUS WebFIDS');
});
function aircraft(x,z,overrides={}){
  const row={at:now,ident:'SWA607',type:'B738',alt:'ground',knots:16,track:89,heading:89,...overrides};
  const plane={...AUS.live.model(row),group:{position:{set(){}},rotation:{}},setGear(){}};
  AUS.live.position(plane,row,{fromLatLon:()=>[x,z]});
  return plane;
}
const prepare=(...planes)=>AUS.tracking.prepare(planes,now);
test('UAL2196 sits on the 18R holding area without a position correction',async()=>{
  for(const name of ['pieces/roads','pieces/context','pieces/ground','glide','movement'])
    await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  const row={ident:'UAL2196',type:'B737',lat:30.214113,lon:-97.676601,knots:0,heading:216.56,track:null};
  const fix=AUS.util.fromLatLon(row.lat,row.lon);
  assert.ok(glide.paved(...fix));
  const plane=aircraft(...fix,row);
  const [plan]=AUS.tracking.prepare([plane],now,false,glide,null,null,now+30000);
  assert.ok(!plan.correctedStop);
  const q=plan.sample(0);
  assert.deepEqual([q.x,q.z],fix);
});
test('a stopped off-pavement report uses a nearby clear taxiway only as a display estimate',async()=>{
  for(const name of ['pieces/roads','pieces/context','pieces/ground','glide','movement'])
    await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  // Synthetic stop in the grass island just west of W.
  const row={ident:'UAL1',type:'B737',lat:30.214899,lon:-97.675212,knots:0,heading:204,track:null};
  const fix=AUS.util.fromLatLon(row.lat,row.lon);
  assert.ok(!glide.paved(...fix));
  const plane=aircraft(...fix,row);
  const plan=(planes,reduced=false)=>AUS.tracking.prepare(planes,now,reduced,glide,null,null,now+30000)[0];
  const stop=plan([plane]), q=stop.sample(0);
  assert.equal(stop.correctedStop,true);
  assert.equal(stop.duration,0);
  assert.match(stop.label,/estimated/);
  assert.deepEqual([plane.pose.x,plane.pose.z],fix);
  assert.deepEqual([stop.row.lat,stop.row.lon],[row.lat,row.lon]);
  assert.ok(AUS.util.dist(fix,[q.x,q.z])<40);
  assert.deepEqual(plan([plane],true).sample(0),q);
  for(const gear of plane.spec.gear) for(const side of [-1,1]){
    const arm=plane.spec.origin-gear.s, offset=side*gear.z;
    assert.ok(glide.paved(q.x+arm*Math.cos(q.yaw)+offset*Math.sin(q.yaw),
      q.z-arm*Math.sin(q.yaw)+offset*Math.cos(q.yaw)));
  }
  const occupied=aircraft(q.x,q.z,{knots:0,ident:'UAL2200'});
  assert.ok(!plan([plane,occupied]).correctedStop);
  assert.ok(!plan([occupied]).correctedStop);
  assert.ok(!plan([aircraft(...fix,{...row,knots:12})]).correctedStop);
  assert.ok(!plan([aircraft(...fix,{...row,alt:1200})]).correctedStop);
  assert.ok(!plan([aircraft(-1290,-1430,row)]).correctedStop);
  const moving=plan([aircraft(q.x,q.z,{...row,knots:6})]);
  const next={...stop.row,at:now+25000};
  assert.equal(AUS.movement.connect(moving,next,now,now+25000,AUS.util,glide),moving);
});
test('stand estimates require a unique stationary aircraft and agreement with any claimed confirmation',()=>{
  const gate=overrides=>aircraft(-412,76,{knots:0,heading:359,...overrides});
  assert.equal(prepare(gate())[0].label,'Gate 19 · estimated');
  assert.equal(prepare(gate({boardGate:'19'}))[0].label,'Gate 19 · AUS WebFIDS arrival');
  assert.equal(prepare(gate())[0].gate,'19');
  const [conflict]=prepare(gate({boardGate:'18'}));
  assert.match(conflict.label,/Gate unconfirmed/);
  assert.equal(conflict.gate,undefined);
  for(const p of prepare(gate(),gate())) assert.equal(p.gate,undefined);
  assert.equal(prepare(gate({knots:5}))[0].gate,undefined);
  assert.equal(prepare(gate({heading:170}))[0].label,undefined);
  assert.equal(prepare(gate({knots:5}))[0].label,undefined);
  for(const p of prepare(gate(),gate())) assert.equal(p.label,undefined);
});
test('taxi motion follows G, respects reverse nose orientation and stops before nearby aircraft',()=>{
  const reverse=aircraft(-610,330,{heading:269});
  const [p]=prepare(reverse);
  assert.equal(p.duration,8);
  assert.equal(p.label,'Taxiway G · estimated');
  assert.equal(prepare(aircraft(-610,330,{track:null}))[0].duration,4);
  assert.equal(prepare(aircraft(-610,330,{track:null,knots:5}))[0].duration,0);
  const end=p.sample(8);
  assert.ok(end.x>-565 && Math.cos(end.yaw)<-0.99);
  assert.equal(prepare(aircraft(-610,330,{track:0}))[0].duration,0);
  const [blocked]=prepare(reverse,aircraft(-537,328,{knots:0}));
  assert.ok(blocked.duration<8 && blocked.sample(blocked.duration).x<-578);
  assert.equal(prepare(aircraft(-610,330,{at:now-9000}))[0].duration,0);
});
test('runway guidance requires a fresh broadcast and correct travel direction',()=>{
  const [roll]=prepare(aircraft(-1596,-94.8,{track:179,heading:179,knots:110}));
  assert.equal(roll.duration,14);
  const atis={asOf:now,arrivals:['18L'],departures:['18R']};
  const [approach]=prepare(aircraft(420,-1200,{track:179,heading:179,alt:900,climb:-600,knots:135}));
  const hint=AUS.tracking.runwayHint;
  assert.equal(hint(roll,atis,now),'Runway 18R');
  assert.equal(hint(approach,atis,now),'Approach 18L');
  assert.equal(hint(approach,atis,now+5400001),'');
  assert.equal(hint(approach,{...atis,arrivals:['36R']},now),'');
});
test('the fallback without runway geometry cannot land, replay movement or override reduced motion',()=>{
  const row={knots:190,alt:1800,climb:-900};
  const plane=aircraft(0,0,row);
  assert.equal(prepare(plane)[0].duration,30);
  const [low]=prepare(aircraft(0,0,{...row,alt:610}));
  assert.ok(low.duration<6 && low.sample(low.duration).height>=0.99);
  assert.equal(AUS.tracking.prepare([plane],now,true)[0].duration,0);
  for(const change of [{track:null},{example:true},{at:now-31000}])
    assert.equal(prepare(aircraft(0,0,{...row,...change}))[0].duration,0);
});

test('a fresh aligned glide can land, but a reported aircraft on its rollout takes precedence',async()=>{
  await import('../airport/glide.js');
  const glide=AUS.glide(AUS.field);
  const line=AUS.field.runways[0].p, [x,z]=line[0], [ex,ez]=line.at(-1);
  const angle=Math.atan2(ez-z,ex-x), track=(90+angle*180/Math.PI+360)%360;
  const along=(m,row)=>aircraft(x+m*Math.cos(angle),z+m*Math.sin(angle),{heading:track,track,...row});
  const arrival=along(-3000,{alt:1080,climb:-700,knots:139});
  const [flight]=AUS.tracking.prepare([arrival],now,false,glide);
  assert.equal(flight.sample(5).phase,'Final approach');
  assert.equal(flight.sample(flight.duration).phase,'Landing roll');
  assert.equal(flight.sample(flight.duration).height,0);
  const occupied=along(710,{knots:0,ident:'AAL101'});
  const [paused]=AUS.tracking.prepare([arrival,occupied],now,false,glide);
  assert.equal(paused.duration,0);
  assert.equal(paused.sample(0).height,arrival.pose.height);
  assert.equal(AUS.tracking.prepare([arrival],now,true,glide)[0].duration,0);
  assert.equal(AUS.tracking.prepare([arrival],now+31000,false,glide)[0].duration,0);
});

test('a new taxi report eases in from the old position without crossing a stationary aircraft',async()=>{
  for(const name of ['pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field), plane=aircraft(-506,330);
  const old=aircraft(-610,330,{at:now-15000});
  const prior=new Map([[plane.flight.ident,old.pose]]);
  const [taxi]=AUS.tracking.prepare([plane],now,false,glide,prior);
  assert.equal(taxi.sample(0).x,old.pose.x);
  assert.ok(taxi.sample(taxi.duration).x>plane.pose.x);
  const [held]=AUS.tracking.prepare([plane,aircraft(-557,329,{knots:0,ident:'AAL101'})],now,false,glide,prior);
  assert.equal(held.duration,0);
  assert.equal(held.sample(0).x,plane.pose.x);
});

test('a low first airborne report after a runway hold rotates, climbs and then holds the estimate',async()=>{
  await import('../airport/glide.js');
  const glide=AUS.glide(AUS.field);
  const before=aircraft(395,2529,{at:now-180000,knots:0,track:null,heading:87.19});
  const prior=new Map([['SWA607',before.pose]]);
  const row={alt:125,track:358.69,heading:0,knots:131,climb:64};
  const after=aircraft(469,828,row);
  // Short gaps use the new fix directly. A full three-minute gap gets
  // a replay from the last hold, tested separately below.
  before.pose.t=now-30000;
  const [plan]=AUS.tracking.prepare([after],now,false,glide,prior);
  assert.equal(plan.duration,60);
  assert.equal(plan.sample(0).height,1);
  assert.equal(plan.sample(4).phase,'Climbing');
  assert.ok(plan.sample(4).pitch>plan.sample(0).pitch);
  assert.ok(plan.sample(10).height>60);
  assert.equal(plan.sample(60).height,plan.sample(95).height);
  assert.equal(AUS.tracking.prepare([after],now,true,glide,prior)[0].duration,0);
  for(const f of [aircraft(469,828,{...row,alt:'ground'}),aircraft(469,828,{...row,climb:-800}),
      aircraft(469,828,{...row,track:90}),aircraft(469,828,{...row,example:true}),aircraft(20,828,row)]){
    assert.ok(!AUS.tracking.prepare([f],now,false,glide,prior)[0].sample(5).estimatedClimb);
  }
  assert.ok(!AUS.tracking.prepare([after],now,false,glide)[0].sample(5).estimatedClimb);
  const strong=aircraft(469,828,{...row,climb:1800});
  const pose=AUS.tracking.prepare([strong],now,false,glide,prior)[0].sample(10);
  assert.ok(Math.abs(pose.height-(1+1800*0.00508*10))<0.001);
  assert.ok(pose.pitch>0 && !pose.estimatedClimb,JSON.stringify(pose));
});

test('a sparse departure replays the turn onto 36R, rotation and climb without cutting across grass',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  const start=aircraft(395,2529,{knots:0,heading:87.19,track:null,at:now-180000});
  assert.equal(AUS.tracking.prepare([start],now)[0].label,'Near runway 36R · awaiting next report');
  const prior=new Map([['SWA607',start.pose]]);
  const next=aircraft(469,828,{alt:125,heading:0,track:358.69,knots:131,climb:64});
  const prepare=(...planes)=>AUS.tracking.prepare(planes,now,false,glide,prior);
  const [run]=prepare(next);
  assert.ok(run.takeoff?.replay);
  assert.equal(run.takeoff.ref,'36R');
  let last=run.sample(0);
  assert.deepEqual([last.x,last.z],[395,2529]);
  const seen=new Set();
  for(let i=1;i<=1000;i++){
    const q=run.sample(i/10);
    seen.add(q.phase);
    assert.ok(Math.hypot(q.x-last.x,q.z-last.z)<8);
    assert.ok(q.height>=last.height && q.pitch>=0 && q.pitch<0.23);
    if(!q.height) assert.ok(glide.paved(q.x,q.z));
    last=q;
  }
  assert.deepEqual([...seen],['Taxiing','Lining up','Takeoff roll','Rotating','Climbing']);
  assert.ok(last.height>180);
  const obstacle=aircraft(489,1880,{ident:'UAL123',knots:0});
  assert.equal(prepare(next,obstacle)[0].takeoff,undefined);
  const opposite=aircraft(420,-1200,{ident:'DAL777',alt:900,heading:179,track:179,knots:135,climb:-600});
  const [leaving,landing]=prepare(next,opposite);
  assert.equal(landing.sample(landing.duration).phase,'Landing roll');
  assert.equal(leaving.takeoff,undefined);
  assert.ok(leaving.sample(10).height>50);
  assert.equal(AUS.tracking.prepare([next],now,true,glide,prior)[0].duration,0);
});
test('UAL334 replays a 36R takeoff when the next report is already climbing east',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  const atis={asOf:now-3081000,departures:['36R'],arrivals:['36L']};
  const old=aircraft(395,2529,{at:now-180000,knots:0,track:null,heading:87.19}).pose;
  const prior=new Map([['UAL334',old]]);
  const report={ident:'UAL334',type:'B739',alt:3650,heading:76.73,track:76.73,knots:252.7,climb:960};
  const jet=aircraft(11484,-6710,report);
  const queue=[aircraft(389,2530,{ident:'SWA4889',track:null,heading:87.19,knots:2.8}),
    aircraft(505,2502,{ident:'CMP716',track:null,heading:22.5,knots:5.8})];
  const plan=({plane=jet,traffic=[],previous=prior,bulletin=atis,reduced=false}={})=>
    AUS.tracking.prepare([plane,...traffic],now,reduced,glide,previous,bulletin,now+180000)[0];
  assert.equal(plan().sample(0).phase,'Taxiing');
  const [p,...waiting]=AUS.tracking.prepare([jet,...queue],now,false,glide,prior,atis,now+180000);
  for(const q of waiting){
    assert.ok(q.appearAt>now && q.appearAt<now+40000);
    for(let t=(q.appearAt-now)/1000;t<60;t+=0.2){
      const a=p.sample(t), b=q.sample(Math.min(q.duration,t));
      assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>p.radius+q.radius);
    }
  }
  assert.ok(p.takeoff?.replay);
  assert.equal(p.takeoff.ref,'36R');
  const {fix,liftoff}=p.takeoff;
  assert.ok(fix>liftoff && fix-liftoff<145 && fix<210);
  let last=p.sample(0);
  assert.equal(last.phase,'Taxiing');
  assert.deepEqual([last.x,last.z],[old.x,old.z]);
  assert.equal(p.sample(25).phase,'Lining up');
  assert.equal(p.sample(40).phase,'Takeoff roll');
  assert.equal(p.sample(liftoff-1).phase,'Rotating');
  assert.equal(p.sample(liftoff+1).phase,'Climbing');
  assert.ok(p.sample(liftoff+10).height>55);
  assert.ok(p.sample(liftoff+50).bank>0.1);
  for(let i=1;i<=Math.ceil(fix*10);i++){
    const q=p.sample(i/10);
    assert.ok(Math.hypot(q.x-last.x,q.z-last.z,q.height-last.height)<14);
    assert.ok(q.height>=last.height && q.pitch>=0 && q.pitch<0.23);
    assert.ok(Math.abs(q.yaw-last.yaw)<(q.height?0.01:0.03));
    if(!q.height) assert.ok(glide.paved(q.x,q.z));
    last=q;
  }
  const end=p.sample(fix);
  for(const k of ['x','z','height','speed','yaw']) assert.ok(Math.abs(end[k]-jet.pose[k])<0.001,k);
  assert.ok(Math.abs(end.bank)<0.001);
  for(const options of [{previous:null},{bulletin:null},{bulletin:{...atis,departures:['36L']}},
      {bulletin:{...atis,asOf:now-5500000}},{reduced:true},
      {previous:new Map([['UAL334',{...old,x:-412,z:76}]])},
      {traffic:[...queue,aircraft(489,1880,{ident:'UAL123',knots:0})]},
      {plane:aircraft(11484,-6710,{...report,climb:-500})},
      {plane:aircraft(11484,-6710,{...report,example:true})}]){
    assert.equal(plan(options).takeoff,undefined);
  }
});

test('only clear active departure strips allow an estimated ground roll',async()=>{
  await import('../airport/glide.js');
  const glide=AUS.glide(AUS.field);
  const atis={departures:['36R'],arrivals:['36L'],asOf:now};
  const prior=new Map([['SWA607',aircraft(311,2514,{knots:1.9,at:now-180000}).pose]]);
  const aligned={track:null,heading:357.19,knots:2.2};
  const plan=(changes={},report=atis,previous=prior)=>AUS.tracking.prepare(
    [aircraft(504,2501,{...aligned,...changes})],now,false,glide,previous,report)[0];
  const departure=plan();
  assert.equal(departure.takeoff?.ref,'36R');
  assert.equal(departure.sample(40).phase,'Climbing');
  assert.equal(plan({knots:0}).takeoff,undefined);
  assert.equal(plan({heading:90}).takeoff,undefined);
  assert.equal(plan({example:true}).takeoff,undefined);
  const first=plan({},atis,new Map());
  assert.equal(first.takeoff.ref,'36R');
  assert.equal(first.takeoff.replay,false);
  assert.equal(first.sample(0).phase,'Takeoff roll');
  assert.equal(plan({}, {...atis,arrivals:['36R']},new Map()).takeoff,undefined);
  assert.equal(plan({}, {...atis,asOf:now-5400001}).takeoff,undefined);
  assert.equal(plan({}, {...atis,departures:['18L']}).takeoff,undefined);
});

test('a clear lineup can start from rest and keeps climbing through a three-minute refresh',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  for(const strip of AUS.field.runways){
    const ends=[strip.p[0],strip.p.at(-1)].sort((a,b)=>a[1]-b[1]);
    for(const [i,ref] of strip.ref.split('/').entries()){
      const [x,z]=ends[i],dx=ends[1-i][0]-x,dz=ends[1-i][1]-z;
      const length=Math.hypot(dx,dz),heading=(Math.atan2(dx,-dz)*180/Math.PI+360)%360;
      const lined=(s,extra={})=>aircraft(x+s*dx/length,z+s*dz/length,{heading,track:null,knots:0,...extra});
      const atis={departures:[ref],arrivals:[],asOf:now};
      const plan=({plane=lined(45),others=[],age=0,interval=180,report=atis,prior,reduced=false}={})=>
        AUS.tracking.prepare([plane,...others],now+age*1000,reduced,glide,prior,report,now+interval*1000)[0];
      const p=plan();
      assert.equal(p.takeoff?.ref,ref);
      assert.equal(p.sample(0).phase,'Lining up');
      assert.equal(p.sample(8).phase,'Takeoff roll');
      assert.ok(p.sample(8).speed>5 && p.sample(8).height===0);
      assert.ok(p.takeoff.liftoff>30 && p.takeoff.liftoff<45);
      assert.equal(p.sample(p.takeoff.liftoff-1).phase,'Rotating');
      for(const knots of [0,0.9,5,55]){
        const run=plan({plane:lined(45,{knots})});
        assert.ok(run.duration>=180);
        assert.ok(run.sample(179).height>run.sample(150).height);
        const late=plan({plane:lined(45,{knots}),age:150});
        assert.equal(late.sample(150).height,run.sample(150).height);
      }
      // A 25-second-old position on a new report must still cover the
      // whole upcoming 180-second poll, even on a late page load.
      const delayed=plan({plane:lined(45,{at:now-25000}),age:170});
      assert.ok(delayed.duration>=205 && delayed.sample(204).height>delayed.sample(195).height);
      for(const options of [{interval:15},{age:241,interval:900},{reduced:true},{report:null},
        {report:{...atis,arrivals:[ref]}},{report:{...atis,asOf:now-5400001}},
        {plane:lined(450)},{plane:lined(45,{heading:null})},{plane:lined(45,{boardGate:'3'})},
        {plane:lined(45,{heading:90})},{plane:lined(45,{example:true})},
        {others:[lined(760,{ident:'SWA999'})]},
        {prior:new Map([['SWA607',lined(15,{at:now-15000,knots:48}).pose]])}]){
        assert.equal(plan(options).takeoff,undefined,ref);
      }
    }
  }
});

test('36R starts a departure on runway entry and respects the queue and crossing traffic',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  const atis={asOf:now,departures:['36R'],arrivals:['36L']};
  const prepare=(planes,bulletin=atis,prior=null,reduced=false)=>
    AUS.tracking.prepare(planes,now,reduced,glide,prior,bulletin,now+180000);
  const taxi=aircraft(389,2530,{ident:'SWA4889',heading:87.19,track:null,knots:2.8});
  const entry=aircraft(505,2502,{ident:'CMP716',heading:22.5,track:null,knots:5.8});
  const [waiting,lead]=prepare([taxi,entry]);
  assert.equal(waiting.takeoff,undefined);
  assert.ok(waiting.sample(waiting.duration).x<450);
  assert.equal(lead.takeoff.ref,'36R');
  assert.equal(lead.sample(0).phase,'Lining up');
  assert.equal(lead.sample(15).phase,'Takeoff roll');
  assert.equal(lead.sample(45).phase,'Climbing');
  const [clear]=prepare([taxi]);
  assert.equal(clear.takeoff.replay,false);
  const seen=new Set();
  let previous=clear.sample(0);
  for(let i=0;i<=800;i++){
    const q=clear.sample(i/10);
    seen.add(q.phase);
    assert.ok(Math.hypot(q.x-previous.x,q.z-previous.z)<8);
    assert.ok(Math.abs(AUS.steer.wrap(q.yaw-previous.yaw))<0.03);
    if(q.phase==='Taxiing') assert.equal(q.taxiway,'B');
    if(q.phase==='Takeoff roll') assert.ok(q.z<2481 && Math.abs(q.yaw-Math.PI/2)<0.04);
    if(!q.height) assert.ok(glide.paved(q.x,q.z));
    previous=q;
  }
  assert.deepEqual([...seen],['Taxiing','Lining up','Takeoff roll','Rotating','Climbing']);
  assert.equal(prepare([taxi],null)[0].takeoff,undefined);
  assert.equal(prepare([taxi],atis,null,true)[0].takeoff,undefined);
  assert.equal(prepare([taxi],{...atis,arrivals:['36R']})[0].takeoff,undefined);
  assert.equal(prepare([entry,aircraft(489,1880,{knots:0})])[0].takeoff,undefined);
  for(const plane of [
    aircraft(395,2529,{knots:0}),
    aircraft(505,2502,{knots:8,heading:90,track:90}),aircraft(505,2502,{knots:8,heading:180,track:180})
  ]) assert.equal(prepare([plane])[0].takeoff,undefined);
  const arrival=new Map([['CMP716',{...entry.pose,reportedGround:false,t:now-180000,height:180}]]);
  assert.equal(prepare([entry],atis,arrival)[0].takeoff,undefined);
  const up=aircraft(11484,-6710,{ident:'SWA4889',at:now,alt:3650,knots:253,track:77,heading:77,climb:960});
  const prior=new Map([['SWA4889',{...previous,t:now-180000}]]);
  assert.equal(prepare([up],atis,prior)[0].takeoff,undefined);
});

test('a three-minute taxi follows the last bend to 36R without stopping or skipping the entry',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  const atis={asOf:now,departures:['36R'],arrivals:['36L']};
  const taxi=aircraft(295,2312,{heading:180,track:null,knots:12.8});
  const plan=(traffic=[],report=atis,seconds=180)=>AUS.tracking.prepare(
    [taxi,...traffic],now,false,glide,null,report,now+seconds*1000)[0];
  const p=plan();
  assert.equal(p.takeoff?.ref,'36R');
  assert.ok(p.takeoff.liftoff<150);
  let last=p.sample(0);
  const phases=new Set();
  for(let i=1;i<=1300;i++){
    const q=p.sample(i/10);
    phases.add(q.phase);
    assert.ok(Math.hypot(q.x-last.x,q.z-last.z)<8);
    assert.ok(Math.abs(AUS.steer.wrap(q.yaw-last.yaw))<0.03);
    assert.ok(q.speed>1);
    if(!q.height) assert.ok(glide.paved(q.x,q.z));
    last=q;
  }
  assert.deepEqual([...phases],['Taxiing','Lining up','Takeoff roll','Rotating','Climbing']);
  assert.equal(plan([],atis,30).takeoff,undefined);
  assert.equal(plan([],{...atis,arrivals:['36R']}).takeoff,undefined);
  assert.equal(plan([aircraft(495,2140,{ident:'DAL777',knots:0})]).takeoff,undefined);
  // The next fix may already show a roll while the displayed plane is
  // stopped at the hold line. Respect both the old position and packet age.
  const held=plan([],null);
  const old={...held.sample(held.duration),renderedAt:now+185000};
  const roll=aircraft(504,2501,{heading:359,track:359,knots:56,at:now+180000});
  const [next]=AUS.tracking.prepare([roll],old.renderedAt,false,glide,
    new Map([['SWA607',old]]),atis,now+360000);
  assert.equal(next.sample(5).phase,'Taxiing');
  assert.ok(Math.hypot(next.sample(5).x-old.x,next.sample(5).z-old.z)<0.01);
  assert.equal(next.sample(45).phase,'Takeoff roll');
});

test('a fresh 36R report rolls through the remaining taxiway bends instead of skipping to lineup',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  const atis={asOf:now,departures:['36R'],arrivals:['36L']};
  const taxi=aircraft(295,2312,{heading:180,track:null,knots:12.8});
  const prepare=(jet,old,age=0)=>AUS.tracking.prepare([jet],jet.pose.t+age*1000,false,glide,
    new Map([['SWA607',old]]),atis,jet.pose.t+30000)[0];
  const turn=prepare(taxi).sample(30);
  assert.ok(turn.x<310 && turn.z>2470);
  const stopped=aircraft(395,2529,{heading:87,knots:0,track:null}).pose;
  const partial=aircraft(497,2518,{heading:46,knots:6,track:null}).pose;
  const lined=aircraft(503,2500,{heading:359,knots:0,track:null}).pose;
  const report=(old,knots,age=3)=>{
    const fix=aircraft(502,2450,{heading:359,track:knots?359:null,knots,at:now+27000});
    return prepare(fix,{...old,renderedAt:now+30000},age);
  };
  for(const old of [turn,stopped,partial,lined]) for(const knots of [0,7,34]){
    const p=report(old,knots);
    const tag=old.x+' at '+knots+' kt';
    assert.equal(p.takeoff?.ref,knots?'36R':undefined,tag);
    let last=p.sample(3);
    assert.ok(Math.hypot(last.x-old.x,last.z-old.z)<0.01,tag);
    assert.ok(Math.abs(AUS.steer.wrap(last.yaw-old.yaw))<0.001,tag);
    const replay=report(old,knots,6).sample(6), q=p.sample(6);
    assert.ok(Math.hypot(replay.x-q.x,replay.z-q.z)<0.01,tag);
    const end=knots?p.takeoff.liftoff:p.duration;
    for(let t=3.1;t<end;t+=0.1){
      const next=p.sample(t);
      assert.ok(glide.paved(next.x,next.z),tag);
      assert.ok(Math.abs(AUS.steer.wrap(next.yaw-last.yaw))<0.04,tag);
      assert.ok(Math.hypot(next.x-last.x,next.z-last.z)<(next.phase==='Takeoff roll' || next.phase==='Rotating'?8:1.4),tag);
      last=next;
    }
    if(knots) assert.ok(p.sample(end+8).height>35,tag);
    else assert.ok(Math.hypot(last.x-502,last.z-2450)<1,tag);
  }
});

test('a fresh runway fix during lineup completes the existing turn without resetting its clock',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  const atis={asOf:now,departures:['36R'],arrivals:['36L']};
  const taxi=aircraft(389,2530,{heading:87,track:null,knots:2.8});
  const [first]=AUS.tracking.prepare([taxi],now,false,glide,null,atis,now+180000);
  let p=first, last=0;
  for(const seconds of [10,21,25,32,35]){
    const at=now+seconds*1000, old=p.sample(seconds-last);
    assert.equal(old.phase,seconds===10?'Taxiing':'Lining up');
    const roll=aircraft(502,2450,{heading:359,track:359,knots:32,at});
    [p]=AUS.tracking.prepare([roll],at,false,glide,new Map([['SWA607',old]]),atis,at+180000);
    const q=p.sample(0);
    assert.ok(Math.hypot(q.x-old.x,q.z-old.z)<0.01);
    assert.ok(Math.abs(q.yaw-old.yaw)<0.001);
    assert.equal(p.takeoff.liftAt,first.takeoff.liftAt);
    last=seconds;
  }
  assert.equal(p.sample(2).phase,'Takeoff roll');
});

test('the final taxiway turn follows the active direction at every runway end',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  for(const [ref,x,z,heading] of [['36R',389,2530,87],['18L',356,-190,89],
      ['18R',-1547,-1271,270],['36L',-1452,2424,269]]){
    const jet=aircraft(x,z,{heading,track:null,knots:7});
    const atis={asOf:now,departures:[ref],arrivals:[]};
    const [p]=AUS.tracking.prepare([jet],now,false,glide,null,atis,now+180000);
    assert.equal(p.takeoff?.ref,ref);
    assert.equal(p.sample(0).phase,'Taxiing');
    const roll=p.sample(p.takeoff.liftoff-5);
    assert.equal(roll.phase,'Takeoff roll');
    assert.ok(Math.sin(roll.yaw)*(ref.startsWith('36')?1:-1)>0.99);
    assert.ok(p.sample(p.takeoff.liftoff+10).height>60);
    // A stop with no ground track still needs the turn from the hold line.
    const old={...jet.pose,speed:0,renderedAt:now+30000};
    const axis=p.sample(p.takeoff.turn.duration);
    const fix=aircraft(axis.x+2,axis.z,{heading:ref.startsWith('36')?359:179,
      track:null,knots:0,at:now+27000});
    for(const interval of [30,180]){
      const [next]=AUS.tracking.prepare([fix],old.renderedAt,false,glide,
        new Map([['SWA607',old]]),atis,fix.pose.t+interval*1000);
      assert.equal(next.takeoff?.ref,interval===180?ref:undefined);
      let last=old;
      for(let t=3;t<next.duration;t+=0.1){
        const q=next.sample(t);
        assert.ok(Math.hypot(q.x-last.x,q.z-last.z)<1.3,ref);
        assert.ok(Math.abs(AUS.steer.wrap(q.yaw-last.yaw))<0.04,ref);
        assert.ok(glide.paved(q.x,q.z),ref);
        last=q;
        if(q.phase==='Takeoff roll') break;
      }
      assert.ok(Math.hypot(last.x-fix.pose.x,last.z-fix.pose.z)<0.2,ref);
    }
  }
});

test('a three-minute feed stays in motion on a mid-cycle visit, with bounded times and no gate drift',async()=>{
  await import('../airport/traffic.js');
  for(const name of ['pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  const taxi=aircraft(-1043,265,{track:null,heading:0,knots:10.2});
  const gate=aircraft(-412,76,{ident:'UAL123',track:null,heading:359,knots:0});
  const approach=aircraft(665,9788,{ident:'DLH468',knots:153,track:359.63,heading:359.63,alt:1475,climb:-604});
  const plans=(delay,refresh=180,reduced=false)=>AUS.tracking.prepare([taxi,gate,approach],now+delay*1000,reduced,glide,null,null,now+refresh*1000);
  const [moving,parked,arrival]=plans(90);
  assert.ok(moving.simulated && moving.duration>=180);
  assert.ok(moving.sample(170).z<moving.sample(90).z-280);
  assert.deepEqual(moving.sample(90),plans(0)[0].sample(90));
  assert.equal(parked.duration,0);
  assert.equal(parked.label,'Gate 19 · estimated');
  assert.ok(arrival.touchdown>90 && arrival.touchdown<100);
  assert.equal(arrival.sample(90).phase,'Final approach');
  assert.equal(arrival.sample(110).phase,'Landing roll');
  assert.ok(plans(90,900).every(p=>p.duration<=240));
  assert.ok(plans(300,900).every(p=>!p.duration));
  assert.ok(plans(90,180,true).every(p=>!p.duration));
  taxi.flight.row.example=true;
  assert.equal(plans(0)[0].duration,0);
});

test('taxi estimates turn across connected pavement, yield and finish a runway exit before touchdown',async()=>{
  await import('../airport/traffic.js');
  for(const name of ['pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  const plan=(...planes)=>AUS.tracking.prepare(planes,now,false,glide,null,null,now+180000);
  const taxi=aircraft(-1564,490,{track:0.64,heading:11.25,knots:27.5});
  const [path]=plan(taxi);
  assert.ok(path.exit && path.duration>150);
  let last=path.sample(0);
  for(let t=0.5;t<path.duration;t+=0.5){
    const q=path.sample(t);
    assert.ok(glide.paved(q.x,q.z));
    assert.ok(Math.hypot(q.x-last.x,q.z-last.z)<7);
    assert.ok(Math.abs(AUS.steer.wrap(q.yaw-last.yaw))<0.18);
    last=q;
  }
  assert.ok(last.x>-400 && last.z<350);
  const [lead,stopped]=plan(taxi,aircraft(-1000,338,{ident:'UAL100',knots:0}));
  assert.ok(lead.stop && lead.duration<120);
  const end=lead.sample(lead.duration);
  assert.ok(end.x<-1040 && end.speed<0.1);
  assert.equal(stopped.duration,0);
  const [exiting,inbound]=plan(aircraft(468,934,{track:357.19,heading:357.19,knots:35.5}),
    aircraft(665,9788,{ident:'DLH468',knots:153,track:359.63,heading:359.63,alt:1475,climb:-604}));
  assert.ok(exiting.exit && inbound.duration>100);
  for(let t=0;t<inbound.duration;t++){
    const q=inbound.sample(t),r=exiting.sample(Math.min(t,exiting.duration));
    if(q.height<35) assert.ok(Math.hypot(q.x-r.x,q.z-r.z)>exiting.radius+inbound.radius);
  }
});

test('live surface motion handles a conflicting north track and slow taxi while respecting gates',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  const plan=(p)=>AUS.tracking.prepare([p],now+65000,false,glide,null,null,now+180000)[0];
  const east=plan(aircraft(-1402.16,347.66,{heading:90,track:0,knots:18.5}));
  assert.ok(east.simulated);
  assert.equal(east.label,'Taxiway G · estimated');
  assert.ok(east.sample(71).x-east.sample(65).x>40);
  const slow=plan(aircraft(104.29,-114.19,{heading:185.62,track:null,knots:1.9}));
  assert.equal(slow.label,'Taxiway R3 · estimated');
  assert.ok(slow.sample(71).z-slow.sample(65).z>5);
  assert.equal(plan(aircraft(-412,76,{knots:1.9,heading:359,track:null})).duration,0);
  assert.equal(plan(aircraft(-1402,348,{heading:90,track:270,knots:18.5})).duration,0);
  const north=plan(aircraft(-1043,265,{track:0,heading:0,knots:10.2}));
  assert.ok(north.sample(71).z<north.sample(65).z);
});

test('a moving taxi update on G neither rolls backwards nor brakes to zero at the splice',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  const old=aircraft(-610,330,{at:now-15000}).pose;
  const previous=new Map([['SWA607',{...old,renderedAt:now}]]);
  for(const dx of [-24,-6,8,24,104]){
    const jet=aircraft(old.x+dx,329);
    const prepareAt=ms=>AUS.tracking.prepare([jet],now+ms,false,glide,previous,null,now+180000)[0];
    const p=prepareAt(0);
    assert.ok(p.joinEnd>0);
    let last=p.sample(0);
    assert.equal(last.x,old.x);
    for(let i=1;i<=Math.ceil((p.joinEnd+1)*20);i++){
      const q=p.sample(i/20);
      assert.ok(q.x>last.x && q.speed>6 && q.speed<9);
      assert.ok(Math.abs(q.speed-last.speed)<0.055);
      assert.ok(Math.abs(AUS.steer.wrap(q.yaw-last.yaw))<0.008);
      assert.ok(Math.abs(Math.hypot(q.x-last.x,q.z-last.z)*20-q.speed)<0.05);
      assert.ok(glide.paved(q.x,q.z));
      last=q;
    }
    // Re-reading the same report during the handoff must not rewind the jet.
    assert.deepEqual(prepareAt(1500).sample(1.5),p.sample(1.5));
    assert.ok(p.stop);
    assert.ok(p.sample(p.duration-1).speed>0.5);
    assert.ok(p.sample(p.duration).speed<0.001);
  }
});

test('frequent G reports converge on a moving fix without banking a delay at each update',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  const speed=16*0.514444;
  let old=aircraft(-790,332,{at:now-15000}).pose;
  for(let i=0;i<4;i++){
    const at=now+i*15000;
    const jet=aircraft(-762+i*15*speed,332-i*2,{at});
    const prior=new Map([['SWA607',{...old,renderedAt:at}]]);
    const plan=ms=>AUS.tracking.prepare([jet],at+ms,false,glide,prior,null,at+15000)[0];
    const p=plan(0);
    let last=p.sample(0);
    assert.ok(Math.hypot(last.x-old.x,last.z-old.z)<0.01);
    for(let j=1;j<=300;j++){
      const q=p.sample(j/20);
      const d=Math.hypot(q.x-last.x,q.z-last.z);
      assert.ok(d>0.2 && d<0.76);
      assert.ok(Math.abs(AUS.steer.wrap(q.yaw-last.yaw))<0.01);
      assert.ok(Math.abs(q.speed-last.speed)<0.08);
      last=q;
    }
    assert.deepEqual(plan(1500).sample(1.5),p.sample(1.5));
    assert.ok(Math.abs(last.x-jet.pose.x-15*speed)<6);
    old={...last,t:at};
  }
});

test('a short ground correction with no heading stops at the reported fix',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  const jet=aircraft(-600,330,{track:null,heading:null,knots:5});
  const old=aircraft(-624,330,{at:now-15000,knots:5}).pose;
  const prior=new Map([['SWA607',{...old,renderedAt:now}]]);
  const [p]=AUS.tracking.prepare([jet],now,false,glide,prior,null,now+15000);
  assert.ok(p.duration>0);
  assert.equal(p.sample(0).x,old.x);
  assert.equal(p.sample(p.duration).x,jet.pose.x);
  assert.equal(p.sample(p.duration).z,jet.pose.z);
  assert.equal(AUS.tracking.prepare([jet],now,false,glide,null,null,now+15000)[0].duration,0);
});

test('eastbound H waits for runway evidence and follows the painted turn to B for 36R',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  const way=aircraft(150,394,{track:null,heading:89,knots:15});
  const plan=atis=>AUS.tracking.prepare([way],now,false,glide,null,atis,now+15000)[0];
  const hold=plan(null), stop=hold.sample(hold.duration);
  assert.ok(stop.x<220 && stop.speed<0.1);
  const runway={departures:['36R'],arrivals:['36L'],asOf:now};
  const turn=plan(runway);
  assert.equal(turn.sample(30).taxiway,'B');
  assert.ok(turn.sample(30).z>450);
  assert.equal(turn.takeoff,undefined);
  for(let t=0;t<=turn.duration;t+=0.2){
    const q=turn.sample(t);
    assert.ok(glide.paved(q.x,q.z));
  }
  assert.ok(plan({...runway,departures:['18L']}).sample(25).z<410);
  assert.ok(plan({...runway,asOf:now-6000000}).sample(25).z<410);
});

test('a heading-only runway fix can coast without inventing a takeoff',async()=>{
  for(const name of ['traffic','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  const plan=(changes={},reduced=false)=>AUS.tracking.prepare([
    aircraft(480,1456,{track:null,heading:359,knots:110,...changes})
  ],now,reduced,glide,null,null,now+15000)[0];
  const p=plan();
  assert.equal(p.takeoff,undefined);
  assert.ok(p.sample(10).z<950 && p.sample(10).height===0);
  assert.ok(p.sample(p.duration).speed<0.01 && p.sample(p.duration).z>0);
  const fix={track:null,heading:359,knots:110};
  const old=aircraft(481,1500,{...fix,at:now-15000}).pose;
  const [next]=AUS.tracking.prepare([aircraft(480,1456,fix)],now,false,glide,
    new Map([['SWA607',{...old,renderedAt:now}]]),null,now+15000);
  assert.equal(next.sample(0).z,old.z);
  for(let i=1;i<=100;i++){
    const advance=next.sample((i-1)/10).z-next.sample(i/10).z;
    assert.ok(advance>0 && advance<8);
  }
  assert.equal(next.sample(10).z,p.sample(10).z);
  for(const change of [{heading:80},{heading:null},{example:true},{at:now-6000}])
    assert.equal(plan(change).duration,0);
  assert.equal(plan({},true).duration,0);
});

test('a fast fix on the 36L exit follows the connector clear of the runway',async()=>{
  for(const name of ['traffic','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  const jet=aircraft(-1565.5,507.3,{track:null,heading:8.4,knots:37.5});
  const [p]=AUS.tracking.prepare([jet],now,false,glide,null,null,now+15000);
  assert.ok(p.exit && p.simulated && !p.takeoff);
  assert.ok(p.sample(15).x>-1520);
  for(let t=0;t<=p.duration;t+=0.25){
    const q=p.sample(t);
    assert.ok(q.height===0 && glide.paved(q.x,q.z));
  }
});

test('SWA2727 follows the painted G connector, G2 and C1 with its nose wheel across updates',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  // Reproduce the yellow strokes in pieces/markings.js, including the
  // unnamed connector. Measure only these lines, not nearby crossings.
  const lines=[0,36,8,5].map(i=>{
    const pts=AUS.util.fillet(AUS.field.taxiways[i].p,8,1.5);
    return AUS.util.resample(pts.filter((q,j)=>!j || AUS.util.dist(q,pts[j-1])>0.05),3.5);
  });
  const fixes=[
    // x, z, heading, knots, report age, previously displayed x, z, yaw, speed
    [-718.21,331.14,87.19,23.5,0.256,-1261.19,333.08,-0.06041,11.67],
    [-442.28,314.62,61.88,13.8,3.141,-959.06,338.53,0.01543,11.60],
    [-372.33,149.77,78.75,13.2,5.239,-634.87,330.36,0.02427,5.28]
  ];
  for(const [x,z,heading,knots,age,ox,oz,yaw,speed] of fixes){
    const jet=aircraft(x,z,{ident:'SWA2727',type:'B38M',track:null,heading,knots});
    const old={...jet.pose,x:ox,z:oz,yaw,speed,t:now-30000,renderedAt:now+age*1000,
      phase:'Taxiing',reportedGround:true,taxiway:ox<-700?'G':''};
    const [p]=AUS.tracking.prepare([jet],old.renderedAt,false,glide,
      new Map([['SWA2727',old]]),null,now+30000);
    const arm=jet.spec.origin-jet.spec.gear[0].s;
    assert.ok(p.joinEnd>age);
    let last=p.sample(age);
    assert.deepEqual([last.x,last.z,last.yaw],[ox,oz,yaw]);
    for(let t=age+0.1;t<p.joinEnd+35;t+=0.1){
      const q=p.sample(t), dx=q.x-last.x, dz=q.z-last.z;
      assert.ok(dx*Math.cos(last.yaw)-dz*Math.sin(last.yaw)>0);
      assert.ok(Math.hypot(dx,dz)<1.3 && Math.abs(AUS.steer.wrap(q.yaw-last.yaw))<0.02);
      const nose=[q.x+arm*Math.cos(q.yaw),q.z-arm*Math.sin(q.yaw)];
      // Allow a brief merge from the old off-line estimate, without a jump.
      if(t>age+6) assert.ok(lines.some(line=>line.some((b,i)=>
        i && AUS.util.segDist(nose,line[i-1],b)<0.25)),`nose off paint at ${nose}`);
      last=q;
    }
    if(x>-450) assert.ok(last.z<160 && last.x>-400);
  }
});

test('a taxi queue follows a slower leader on G in either report order and yields to a stop',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  for(const knots of [0,9,16]) for(const reverse of [false,true]){
    const jets=[aircraft(-750,332,{ident:'UAL100',knots}),aircraft(-880,335),aircraft(-1010,338,{ident:'AAL200'})];
    const plans=AUS.tracking.prepare(reverse?jets.reverse():jets,now,false,glide,null,null,now+180000);
    assert.deepEqual(plans.map(p=>p.row.ident),jets.map(p=>p.flight.ident));
    const queue=reverse?plans.reverse():plans;
    const sample=t=>queue.map(p=>p.sample(Math.min(t,p.duration)));
    for(let t=0;t<=195;t+=0.25){
      const poses=sample(t);
      for(const [i,j] of [[0,1],[1,2]]){
        const a=poses[i],b=poses[j];
        assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>queue[i].radius+queue[j].radius);
      }
    }
    const [lead,middle,rear]=sample(45);
    if(knots){
      assert.ok(middle.x>-750 && rear.x>-880);
      assert.equal(middle.speed,lead.speed);
      assert.equal(rear.speed,lead.speed);
    }else{
      assert.ok(middle.x<-795 && rear.x<middle.x);
      assert.equal(middle.speed,0);
      assert.equal(rear.speed,0);
    }
  }
});

test('a first live fix just above the runway with positive climb can rise without a previous roll',async()=>{
  await import('../airport/glide.js');
  const glide=AUS.glide(AUS.field);
  const pose=(changes={},x=479)=>AUS.tracking.prepare([aircraft(x,1313,{
    alt:150,knots:135,heading:357.19,track:358.73,climb:64,...changes
  })],now+65000,false,glide,null,null,now+180000)[0].sample(65);
  assert.equal(pose().phase,'Climbing');
  assert.ok(pose().height>450 && pose().pitch>0.1);
  assert.ok(!pose({climb:-64}).estimatedClimb);
  assert.ok(!pose({climb:0}).estimatedClimb);
  assert.ok(!pose({},350).estimatedClimb);
});

test('an off-axis descent levels off with gear up, while a low final starts with gear down',async()=>{
  await import('../airport/glide.js');
  const glide=AUS.glide(AUS.field);
  const row={ident:'DAL2671',type:'A320',alt:2700,track:179.5,heading:179.5,climb:-512,knots:227,at:now};
  const initial=(data,x,z)=>{
    const plane={...AUS.live.model(data),group:{position:{set(){}},rotation:{}},setGear(down){this.down=down}};
    AUS.live.position(plane,data,{fromLatLon:()=>[x,z]},'adsb.lol',glide);
    return plane;
  };
  const pass=initial(row,-10267,4414);
  const [movement]=AUS.tracking.prepare([pass],now,false,glide,null,null,now+180000);
  assert.equal(pass.down,false);
  assert.ok(movement.sample(30).height<pass.pose.height);
  assert.equal(movement.sample(60).height,movement.sample(180).height);
  assert.equal(Math.round(movement.sample(180).height/0.3048),1902);
  const low={...row,alt:900,heading:359,track:359,knots:135,climb:-600};
  const crossing=initial(low,-10267,4414);
  const [heldHeight]=AUS.tracking.prepare([crossing],now,false,glide);
  assert.equal(crossing.down,false);
  assert.equal(heldHeight.sample(90).height,crossing.pose.height);
  assert.equal(initial(low,-1515,3442).down,true);
  assert.equal(initial({...low,knots:227},-1515,3442).down,false);
  assert.equal(initial({...low,alt:'ground',knots:0},0,0).down,true);
});

test('a fast fix near the threshold still rolls, rotates and climbs in that order',async()=>{
  await import('../airport/glide.js');
  const glide=AUS.glide(AUS.field);
  const atis={asOf:now,arrivals:['36L'],departures:['36R']};
  const prepare=(changes,report=atis)=>AUS.tracking.prepare(
    [aircraft(498,2250,{heading:359,track:359,knots:148,...changes})],
    now,false,glide,null,report,now+15000)[0];
  for(const changes of [{},{alt:550,climb:64}]){
    const p=prepare(changes);
    assert.ok(p.takeoff?.liftoff>11);
    const t=p.takeoff.liftoff;
    assert.equal(p.sample(0).pitch,0);
    assert.equal(p.sample(t-1).phase,'Rotating');
    assert.equal(p.sample(t).height,0);
    assert.ok(p.sample(t).z<1340);
    assert.ok(p.sample(t+1).height>0);
    assert.equal(p.row.alt,changes.alt??'ground');
  }
  for(const changes of [{climb:-600},{climb:1200},{track:90},{example:true}]){
    assert.equal(prepare({alt:550,...changes}).ground,false);
  }
  assert.equal(prepare({alt:550},{...atis,arrivals:['36R']}).ground,false);
});

test('15-second departure reports bridge one noisy fix without restarting the roll',async()=>{
  await import('../airport/glide.js');
  const glide=AUS.glide(AUS.field);
  const atis={asOf:now,arrivals:['36L'],departures:['36R']};
  function report(seconds,s,knots,old,changes={}){
    const at=now+seconds*1000;
    const jet=aircraft(504.3-0.02277*s,2535.2-0.99974*s,{at,heading:359,track:359,knots,...changes});
    return AUS.tracking.prepare([jet],at,false,glide,new Map([['SWA607',old]]),atis,at+15000)[0];
  }
  const a=report(0,34,4);
  const b=report(15,305,55,a.sample(15),{alt:550,climb:64});
  const c=report(30,1005,116,b.sample(15));
  for(const p of [a,b,c]){
    assert.equal(p.sample(0).height,0);
    assert.equal(p.sample(0).phase,'Takeoff roll');
  }
  for(const [prev,next] of [[a,b],[b,c]]){
    const start=next.sample(0);
    assert.ok(Math.abs(start.z-prev.sample(15).z)<0.1);
    for(let t=0.1;t<=12;t+=0.1) assert.ok(next.sample(t).z<next.sample(t-0.1).z);
  }
  const high=c.sample(15);
  assert.ok(high.height>55);
  for(const changes of [{},{alt:560,climb:64}]){
    const d=report(45,2010,148,high,changes);
    assert.ok(d.takeoff?.continued);
    assert.equal(d.sample(0).height,high.height);
    assert.equal(d.sample(0).z,high.z);
    assert.ok(d.sample(5).height>high.height);
    assert.equal(report(60,2520,148,d.sample(15)).sample(0).height,0);
  }
  assert.equal(report(45,2010,85,high).sample(0).height,0);
  assert.equal(report(45,2010,145,high,{track:90,heading:90}).sample(0).height,0);
});

test('SWA421 keeps its nose up through a late low-rate report just after rotation',async()=>{
  await import('../airport/glide.js');
  const glide=AUS.glide(AUS.field);
  const atis={asOf:now,arrivals:['36L'],departures:['36R']};
  function report(seconds,s,knots,old,changes={},age=0){
    const at=now+seconds*1000;
    const jet=aircraft(504.3-0.02277*s,2535.2-0.99974*s,
      {ident:'SWA421',type:'B38M',at,heading:359,track:359,knots,...changes});
    return AUS.tracking.prepare([jet],at+age*1000,false,glide,
      new Map([['SWA421',old]]),atis,at+30000)[0];
  }
  const roll=report(0,100,30);
  // The first pressure reading can arrive while the nose is already up
  // and the main gear is just about to leave the runway.
  const rotating=roll.sample(26);
  assert.equal(rotating.phase,'Rotating');
  const early=report(26,1240,143,rotating,{alt:550,climb:64});
  assert.equal(early.sample(0).pitch,rotating.pitch);
  assert.equal(early.sample(0).height,0);
  assert.ok(early.sample(5).height>20 && early.sample(5).pitch>0.15);
  const old={...roll.sample(32),renderedAt:now+32000};
  assert.ok(old.height>0 && old.height<55 && old.pitch>0.15);
  for(const climb of [0,64,undefined]){
    const fix={alt:600,climb};
    const next=report(31,1470,148,old,fix,1);
    let last=next.sample(1);
    assert.ok(Math.abs(last.height-old.height)<0.01 && Math.abs(last.pitch-old.pitch)<0.001);
    for(let i=1;i<=200;i++){
      const q=next.sample(1+i/10);
      assert.ok(q.height>last.height && q.pitch>0.12 && q.z<last.z,
        'Climb interrupted at '+i/10+'s, height '+q.height+', pitch '+q.pitch);
      last=q;
    }
    assert.ok(last.height>old.height+100);
    assert.equal(last.phase,'Climbing');
    assert.deepEqual(report(31,1470,148,old,fix,4).sample(4),next.sample(4));
  }
  for(const change of [{climb:-512},{track:90},{knots:90},{example:true}]){
    const p=report(31,1470,148,old,{alt:600,climb:0,...change},1);
    assert.ok(!p.sample(10).estimatedClimb);
  }
});

test('a lower altitude report during takeoff eases into the climb without dipping',async()=>{
  await import('../airport/glide.js');
  const glide=AUS.glide(AUS.field);
  for(const strip of AUS.field.runways){
    const ends=[strip.p[0],strip.p.at(-1)].sort((a,b)=>a[1]-b[1]);
    for(const [i,ref] of strip.ref.split('/').entries()){
      const [x,z]=ends[i],dx=ends[1-i][0]-x,dz=ends[1-i][1]-z,L=Math.hypot(dx,dz);
      const heading=(Math.atan2(dx,-dz)*180/Math.PI+360)%360;
      const atis={asOf:now,arrivals:[],departures:[ref]};
      function report(seconds,s,knots,old,changes={},age=0){
        const at=now+seconds*1000;
        const jet=aircraft(x+s*dx/L,z+s*dz/L,{at,heading,track:heading,knots,...changes});
        return AUS.tracking.prepare([jet],at+age*1000,false,glide,
          new Map([['SWA607',old]]),atis,at+30000)[0];
      }
      const initial=report(0,1050,129);
      for(const [seconds,s,alt,climb,age] of [[15,2200,750,1024,0],[30,3400,1000,1152,2]]){
        const old={...initial.sample(seconds+age),renderedAt:now+(seconds+age)*1000};
        const next=report(seconds,s,165,old,{alt,climb},age);
        assert.ok(next.base.height<old.height && old.height>55,ref);
        assert.ok(Math.abs(next.sample(age).height-old.height)<1e-6,ref);
        let last=old;
        for(let j=1;j<=600;j++){
          const q=next.sample(age+j/10);
          assert.ok(q.height>last.height && q.height-last.height<1,ref);
          last=q;
        }
        const uncorrected=report(seconds,s,165,null,{alt,climb},age);
        assert.equal(last.height,uncorrected.sample(age+60).height,ref);
        const repeated=report(seconds,s,165,old,{alt,climb},age+2);
        assert.deepEqual(repeated.sample(age+2),next.sample(age+2),ref);
      }
      const old=initial.sample(15);
      const level=report(15,2200,165,old,{alt:750,climb:0});
      assert.equal(level.sample(6).height,old.height,ref);
      const descending=report(15,2200,165,old,{alt:750,climb:-512});
      assert.ok(descending.sample(6).height<old.height,ref);
    }
  }
});

test('inferred stands align with the jet bridge and give way to an unidentified nearby fix',()=>{
  const e={gate:'19',ident:'UAL100',type:'B738',from:'IAH',gateSource:'WebFIDS',at:now-60000};
  const kit={fromLatLon:()=>[-412,76]};
  const [row]=AUS.live.gateRows({aircraft:[],stands:[e]},kit);
  const plane=aircraft(0,0);
  AUS.live.position(plane,row,kit);
  const [p]=prepare(plane);
  assert.equal(p.gate,'19');
  assert.match(p.label,/inferred from WebFIDS/);
  assert.equal(plane.pose.x,row.stand.pos[0]);
  assert.equal(plane.pose.yaw,row.stand.rotY);
  assert.equal(p.duration,0);
  const other={ident:'UAL999',type:'B738',alt:'ground',knots:0};
  assert.deepEqual(AUS.live.gateRows({aircraft:[other],stands:[e]},kit),[]);
  assert.deepEqual(AUS.live.gateRows({aircraft:[],stands:[{...e,gate:'13'}]},kit),[]);
});

test('FFT1859 keeps rolling from a fast 36R fix and joins the next climb without a cut',async()=>{
  await import('../airport/glide.js');
  const glide=AUS.glide(AUS.field);
  const atis={asOf:now,arrivals:['36L'],departures:['36R']};
  const id={ident:'FFT1859',type:'A21N'};
  const jet=changes=>aircraft(478.64475,1485.63486,{...id,alt:550,climb:64,heading:0,track:358.69,knots:129,...changes});
  const prior=pose=>new Map([[id.ident,pose]]);
  const run=({age=0,changes,old,report=atis,others=[]}={})=>AUS.tracking.prepare(
    [jet(changes),...others],now+age*1000,false,glide,old && prior(old),report,now+180000)[0];
  const p=run();
  for(const plan of [p,run({changes:{alt:'ground'}}),run({changes:{track:null}}),run({age:150})]){
    assert.equal(plan.takeoff?.ref,'36R');
    assert.equal(plan.sample(0).phase,'Takeoff roll');
    assert.equal(plan.sample(2).phase,'Rotating');
    assert.equal(plan.sample(2).height,0);
    assert.ok(plan.sample(5).height>0 && plan.duration>=180);
    let last=plan.sample(0);
    for(let t=1;t<=180;t++){
      const q=plan.sample(t);
      assert.ok(q.z<last.z-60 && q.height>=last.height);
      last=q;
    }
  }
  const lined=aircraft(504,2501,{...id,at:now-180000,heading:359,track:null,knots:0});
  const resumed=run({age:5,old:{...lined.pose,renderedAt:now+5000}});
  assert.ok(Math.abs(resumed.sample(5).z-lined.pose.z)<0.01);
  assert.ok(resumed.sample(10).z<lined.pose.z && resumed.sample(10).height===0);
  assert.ok(resumed.sample(50).height>0);

  const at=now+179000, old={...p.sample(179),renderedAt:at};
  const next=aircraft(-3977,-18168,{...id,at,alt:6175,knots:279.9,heading:340.59,track:340.59,climb:1600});
  const follow=prev=>AUS.tracking.prepare([next],at,false,glide,prev,atis,at+180000)[0];
  const q=follow(prior(old));
  assert.ok(q.joinEnd>0 && q.joinEnd<180);
  assert.ok(Math.hypot(q.sample(0).x-old.x,q.sample(0).z-old.z,q.sample(0).height-old.height)<0.01);
  for(let t=1;t<=180;t++){
    const a=q.sample(t-1),b=q.sample(t);
    assert.ok(b.z<a.z && b.height>a.height && Math.hypot(b.x-a.x,b.z-a.z)<250);
  }
  assert.deepEqual(q.sample(180),follow(null).sample(180));
  assert.equal(follow(prior({...old,departure:null})).joinEnd,undefined);
  assert.equal(follow(prior({...old,yaw:old.yaw+Math.PI})).joinEnd,undefined);
  for(const options of [{changes:{knots:0}},{changes:{knots:65}},{changes:{climb:-200}},
    {report:{...atis,arrivals:['36R']}},{report:{...atis,asOf:now-5400001}},
    {others:[aircraft(473,1150,{knots:0})]},
    {old:{...jet({alt:'ground',knots:145}).pose,t:now-15000}}]){
    assert.equal(run(options).takeoff,undefined);
  }
});

test('SKW3678 stays on 36L when the pressure reading ticks up during braking',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  const fix={at:1798427377653,ident:'SKW3678',type:'E75L',lat:30.195876,lon:-97.678894,
    alt:175,knots:55,heading:0,track:0,climb:64};
  const jet=aircraft(0,0,fix);
  AUS.live.position(jet,fix,AUS.util,'adsb.lol',glide);
  assert.equal(jet.livery,'delta');
  assert.equal(jet.pose.phase,'Landing roll');
  const [plan]=AUS.tracking.prepare([jet],fix.at,false,glide,null,null,fix.at+180000);
  assert.equal(plan.touchdown,0);
  assert.ok(!plan.takeoff && plan.duration>0);
  const end=plan.sample(plan.duration);
  assert.equal(end.speed,0);
  assert.equal(end.height,0);
  assert.ok(end.z<jet.pose.z && glide.paved(end.x,end.z));
  for(const change of [{knots:130},{climb:320},{alt:850},{lon:-97.68},{lat:30.183838,lon:-97.678582}]){
    AUS.live.position(jet,{...fix,...change},AUS.util,'adsb.lol',glide);
    assert.ok(jet.pose.height>0);
  }
});

test('AAL1939 rolls out on 36L instead of coasting past the far end at one metre',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  const fix={at:now,ident:'AAL1939',type:'B738',lat:30.190384,lon:-97.678743,
    alt:100,knots:108.1,heading:357.88,track:357.88,climb:-128};
  const jet=aircraft(0,0,fix);
  AUS.live.position(jet,fix,AUS.util,'adsb.lol',glide);
  assert.equal(jet.pose.phase,'Landing roll');
  assert.equal(jet.pose.height,0);
  assert.equal(jet.flight.row.alt,100);
  for(const interval of [15,180]){
    const [plan]=AUS.tracking.prepare([jet],now,false,glide,null,null,now+interval*1000);
    assert.equal(plan.touchdown,0);
    assert.ok(plan.duration>0 && !plan.takeoff);
    for(let t=0;t<=plan.duration;t+=0.25){
      const q=plan.sample(t);
      assert.equal(q.height,0);
      assert.ok(glide.paved(q.x,q.z));
    }
    assert.equal(plan.sample(plan.duration).speed,0);
  }
  for(const change of [{climb:128},{track:90},{alt:950},{lon:-97.68}]){
    AUS.live.position(jet,{...fix,...change},AUS.util,'adsb.lol',glide);
    assert.ok(jet.pose.height>0);
  }
});

test('a fresh final fix absorbs a lead without reversing or changing flare speed',async()=>{
  for(const name of ['traffic','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  const {p}=AUS.field.runways[0], a=p.at(-1), b=p[0];
  const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz),ux=dx/length,uz=dz/length;
  const heading=(Math.atan2(dx,-dz)*180/Math.PI+360)%360;
  const jet=aircraft(a[0]-1800*ux,a[1]-1800*uz,{heading,track:heading,knots:135,alt:900,climb:-700});
  const old={...jet.pose,x:jet.pose.x+120*ux,z:jet.pose.z+120*uz,t:now-15000,
    renderedAt:now,phase:'Final approach'};
  const [plan]=AUS.tracking.prepare([jet],now,false,glide,new Map([['SWA607',old]]),null,now+15000);
  const station=q=>(q.x-a[0])*ux+(q.z-a[1])*uz;
  assert.ok(Math.abs(station(plan.sample(0))-station(old))<0.01);
  assert.ok(plan.touchdown>2030/old.speed);
  for(let t=0.1;t<plan.touchdown;t+=0.1){
    const speed=10*(station(plan.sample(t))-station(plan.sample(t-0.1)));
    assert.ok(speed>0.8*old.speed && speed<1.01*old.speed);
    if(t>plan.touchdown-4) assert.ok(Math.abs(speed-old.speed)<0.01);
  }
  assert.ok(Math.abs(station(plan.sample(plan.touchdown))-350)<0.01);
});

test('delayed reports never rewind final approach or a landing roll on either strip',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  for(const {p} of AUS.field.runways) for(const [a,b] of [[p[0],p.at(-1)],[p.at(-1),p[0]]]){
    const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz),ux=dx/length,uz=dz/length;
    const heading=(Math.atan2(dx,-dz)*180/Math.PI+360)%360;
    const along=q=>(q.x-a[0])*ux+(q.z-a[1])*uz;
    const plan=(distance,at,prior,changes={},delay=0)=>{
      const jet=aircraft(a[0]+distance*ux,a[1]+distance*uz,{heading,track:heading,at,
        alt:700,climb:-600,knots:135,...changes});
      const previous=prior && new Map([['SWA607',prior]]);
      return AUS.tracking.prepare([jet],at+delay,false,glide,previous,null,at+180000)[0];
    };
    const first=plan(-1000,now);
    const old={...first.sample(15),renderedAt:now+15000};
    assert.equal(old.phase,'Final approach');
    const updated=plan(-1000,now+14000,old,{},1000);
    assert.ok(updated.touchdown>4 && updated.touchdown<6);
    assert.equal(updated.sample(updated.touchdown).height,0);
    assert.ok(Math.abs(along(updated.sample(updated.touchdown))-350)<0.01);
    let last=old;
    for(let t=1;t<=12;t+=0.05){
      const q=updated.sample(t);
      const advance=along(q)-along(last);
      assert.ok(advance>=-1e-6 && advance<3.6,advance);
      assert.ok(q.height<=last.height+1e-6);
      last=q;
    }
    const rolled=updated.sample(12);
    assert.equal(rolled.phase,'Landing roll');
    for(const changes of [{alt:'ground',knots:90,climb:0},{alt:'ground',knots:90,climb:0,track:null},
      {alt:100,knots:116,climb:-128}]){
      const next=plan(along(rolled)-190,now+26000,rolled,changes);
      assert.equal(next.touchdown,0);
      assert.ok(!next.takeoff);
      assert.ok(Math.abs(along(next.sample(0))-along(rolled))<0.01);
      for(let t=0.1;t<=6;t+=0.1){
        const q=next.sample(t);
        assert.equal(q.height,0);
        assert.ok(along(q)>along(next.sample(t-0.1)));
        assert.ok(q.speed<=rolled.speed+1e-6);
      }
    }
    // A 3-minute update can arrive just before the predicted flare.
    const sparse=plan(-12500,now,undefined,{alt:2700});
    const final=sparse.sample(180);
    assert.equal(final.phase,'Final approach');
    const delayed=plan(-700,now+180000,final);
    assert.ok(Math.abs(along(delayed.sample(0))-along(final))<0.01);
    assert.ok(along(delayed.sample(3))>along(final)+180);
    assert.ok(delayed.touchdown>0 && delayed.touchdown<6);
    const climb=plan(-1000,now+15000,old,{alt:900,climb:1400,knots:160});
    assert.equal(climb.touchdown,undefined);
    assert.equal(climb.sample(10).phase,'Climbing');
  }
});

test('predicted landings slow and leave all four runway directions on clear pavement',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  for(const strip of AUS.field.runways){
    const ends=[strip.p[0],strip.p.at(-1)].sort((a,b)=>a[1]-b[1]);
    for(const [i,ref] of strip.ref.split('/').entries()){
      const [x,z]=ends[i],dx=ends[1-i][0]-x,dz=ends[1-i][1]-z;
      const length=Math.hypot(dx,dz),heading=(Math.atan2(dx,-dz)*180/Math.PI+360)%360;
      const jet=aircraft(x-1000*dx/length,z-1000*dz/length,{heading,track:heading,alt:900,climb:-600,knots:158});
      const plan=(...others)=>AUS.tracking.prepare([jet,...others],now,false,glide,null,null,now+180000)[0];
      const p=plan(),last=p.sample(p.duration);
      assert.equal(last.phase,'Taxiing',ref);
      assert.ok(last.taxiway && last.speed===0 && p.stop);
      assert.ok(Math.abs((last.x-x)*dz-(last.z-z)*dx)/length>strip.width/2+55);
      let prior=p.sample(p.touchdown);
      assert.equal(prior.phase,'Landing roll');
      for(let t=p.touchdown+0.1;t<p.duration;t+=0.1){
        const q=p.sample(t);
        assert.ok(glide.paved(q.x,q.z) && q.height===0);
        assert.ok(Math.hypot(q.x-prior.x,q.z-prior.z)<8.2);
        assert.ok(Math.abs(AUS.steer.wrap(q.yaw-prior.yaw))<0.025);
        prior=q;
      }
      const blocked=plan(aircraft(last.x,last.z,{ident:'DAL777',knots:0,track:null}));
      assert.ok(blocked.duration>0);
      const end=blocked.sample(blocked.duration);
      assert.ok(Math.hypot(end.x-last.x,end.z-last.z)>50);
    }
  }
});

test('landing exits follow connected centre lines through the next junction, including late ground fixes',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  // Each column is an independent arrival. The last has passed the midfield exits.
  const routes={
    '18R':['GC','TC','TC','TC','C'],
    '36L':['TC','GC','GC','GC','C'],
    '18L':['KB','LB','LB','LB','MB'],
    '36R':['JB','G','G','G','FB']
  };
  const fixes=[[-1000,120],[-1000,135],[1760,55],[1850,35],[2030,34]];
  const prepare=(plane,prior)=>AUS.tracking.prepare([plane],now,false,glide,
    prior && new Map([['SWA607',prior]]),null,now+180000)[0];
  for(const strip of AUS.field.runways){
    const ends=[strip.p[0],strip.p.at(-1)].sort((a,b)=>a[1]-b[1]);
    for(const [i,ref] of strip.ref.split('/').entries()){
      const [x,z]=ends[i],dx=ends[1-i][0]-x,dz=ends[1-i][1]-z,L=Math.hypot(dx,dz);
      const heading=(Math.atan2(dx,-dz)*180/Math.PI+360)%360;
      for(const [j,[station,knots]] of fixes.entries()){
        const tag=ref+' at '+station+' m, '+knots+' kt';
        const ground=knots<40;
        const plane=aircraft(x+station*dx/L,z+station*dz/L,{heading,knots,track:ground?null:heading,
          alt:ground?'ground':station<0?900:125,climb:ground?0:-600});
        const p=prepare(plane),labels=new Set();
        let mid,prev=p.sample(p.touchdown);
        assert.equal(prev.phase,'Landing roll',tag);
        for(let t=p.touchdown+0.2;t<=p.duration;t+=0.2){
          const q=p.sample(t),pos=[q.x,q.z],off=AUS.util.segDist(pos,...ends);
          assert.ok(q.height===0 && glide.paved(...pos),tag);
          assert.ok(Math.abs(AUS.steer.wrap(q.yaw-prev.yaw))<0.05,tag);
          assert.ok(Math.hypot(q.x-prev.x,q.z-prev.z)<13.95,tag);
          if(q.taxiway) labels.add(q.taxiway);
          if(off>strip.width/2){
            // Shoulders count as paved. Check the actual mapped yellow line too.
            assert.ok(q.speed<12 && AUS.field.taxiways.some(({p})=>
              p.some((b,k)=>k && AUS.util.segDist(pos,p[k-1],b)<5)),tag);
          }
          if(off>42 && !mid) mid=q;
          prev=q;
        }
        assert.equal([...labels].join(''),routes[ref][j],tag);
        assert.ok(mid && !p.takeoff && p.stop,tag);
        const end=p.sample(p.duration);
        assert.ok(AUS.util.segDist([end.x,end.z],...ends)>180 && end.speed===0,tag);
        if(station<0){
          const angle=(90-mid.yaw*180/Math.PI+360)%360;
          const next=prepare(aircraft(mid.x,mid.z,{heading:angle,track:angle,knots:mid.speed/0.514444}),
            {...mid,t:now-15000,renderedAt:now});
          const last=next.sample(next.duration);
          assert.equal(last.taxiway,end.taxiway,tag);
          assert.ok(Math.hypot(last.x-end.x,last.z-end.z)<2,tag);
        }
      }
    }
  }
});

test('a long final and a centreline refresh just before the bend keep the same runway exit',async()=>{
  for(const name of ['traffic','pieces/roads','pieces/context','pieces/ground','glide']) await import('../airport/'+name+'.js');
  const glide=AUS.glide(AUS.field);
  for(const strip of AUS.field.runways){
    const ends=[strip.p[0],strip.p.at(-1)].sort((a,b)=>a[1]-b[1]);
    for(const [i,ref] of strip.ref.split('/').entries()){
      const [x,z]=ends[i],dx=ends[1-i][0]-x,dz=ends[1-i][1]-z,L=Math.hypot(dx,dz);
      const heading=(Math.atan2(dx,-dz)*180/Math.PI+360)%360;
      const onStrip=(s,options)=>aircraft(x+s*dx/L,z+s*dz/L,{heading,track:heading,...options});
      const arrival=s=>AUS.tracking.prepare([onStrip(s,{knots:135,alt:s<-1000?2300:900,climb:-600})],
        now,false,glide,null,null,now+180000)[0];
      const firstTurn=p=>{
        for(let t=p.touchdown;t<=p.duration;t+=0.1) if(p.sample(t).taxiway) return t;
        assert.fail(ref+' never turned off');
      };
      const near=arrival(-1000),turn=firstTurn(near),exit=near.sample(turn).taxiway;
      const far=arrival(-10000),end=far.sample(far.duration);
      assert.equal(far.sample(firstTurn(far)).taxiway,exit,ref);
      assert.ok(far.duration<=240 && end.speed===0 && AUS.util.segDist([end.x,end.z],...ends)>strip.width/2+55,ref);

      // The reported location is on the strip while the model is already
      // following the shallow curve which leads into the same turn.
      const at=now+1000*(turn-1.5),old={...near.sample(turn-1.5),renderedAt:at};
      const station=((old.x-x)*dx+(old.z-z)*dz)/L;
      const fix=onStrip(station,{at,knots:old.speed/0.514444});
      const refresh=(...others)=>AUS.tracking.prepare([fix,...others],at,false,glide,
        new Map([['SWA607',old]]),null,at+30000)[0];
      const next=refresh(),start=next.sample(0);
      assert.ok(Math.hypot(start.x-old.x,start.z-old.z)<0.01,ref);
      assert.equal(next.sample(3).taxiway,exit,ref);
      assert.ok(AUS.util.segDist([next.sample(30).x,next.sample(30).z],...ends)>strip.width/2+55,ref);
      const obstacle=next.sample(24);
      const alternate=refresh(aircraft(obstacle.x,obstacle.z,{ident:'DAL777',at,knots:0,track:null}));
      assert.notEqual(alternate.sample(3).taxiway,exit,ref);
      for(let t=0;t<=alternate.duration;t+=0.25){
        const q=alternate.sample(t);
        assert.ok(Math.hypot(q.x-obstacle.x,q.z-obstacle.z)>50 && glide.paved(q.x,q.z),ref);
      }
    }
  }
});

test('a parked aircraft that goes quiet stays only at a unique stand, then yields to new traffic',async()=>{
  const [park]=AUS.computePark(window.FLEET,window.Aircraft,[{gate:'19',type:'b738',livery:'southwest'}]).park;
  const kit={fromLatLon:(lat,lon)=>[(lon+97.6625)*96210,(30.202-lat)*110860]};
  const jet={...base,lat:30.202-park.pos[2]/110860,lon:-97.6625+park.pos[0]/96210,
    true_heading:(450-park.rotY*180/Math.PI)%360,gs:0};
  const kv=store();
  await read(kv,now,[jet]);
  await read(kv,now+180000,[jet]);
  const gap=await read(kv,now+360000,[]);
  const [row]=AUS.live.gateRows(gap,kit);
  assert.ok(row.lastSeen && row.inferredGate);
  assert.equal(row.boardGate,'19');
  assert.equal(row.gateSource,'recent ADS-B');
  const turn={trackId:row.trackId,ident:row.ident,type:row.type,from:'DEN',gate:'19',outbound:'SWA443'};
  const matched=AUS.live.gateRows({...gap,stands:[turn]},kit);
  assert.equal(matched.length,1);
  assert.equal(matched[0].outbound,'SWA443');
  const conflict=AUS.live.gateRows({...gap,stands:[{...turn,gate:'20'}]},kit);
  assert.equal(conflict.length,1);
  assert.equal(conflict[0].boardGate,'19');
  assert.equal(conflict[0].outbound,undefined);
  assert.doesNotMatch(JSON.stringify(gap),/N12345|af1234/);
  assert.equal(AUS.live.gateRows({...gap,asOf:now+180000+gap.parkedHold},kit).length,0);
  assert.equal(AUS.live.gateRows({...gap,aircraft:[{...row,ident:'UAL312'}]},kit).length,0);
  assert.equal(AUS.live.gateRows(gap,{fromLatLon:()=>[500,2111]}).length,0);
  const next=await read(kv,now+540000,[{...jet,flight:'SWA111',gs:10}]);
  assert.equal(row.trackId,next.aircraft[0].trackId);
  assert.equal(next.recentParked,undefined);
  assert.equal((await read(kv,now+720000,[])).recentParked,undefined);
  // Some aircraft send no heading. They need a closer match, and one that faces the wrong way never counts.
  const shown=async(patch,north=0)=>{
    const kv=store();
    await read(kv,now,[{...jet,lat:jet.lat+north/110860,...patch}]);
    return AUS.live.gateRows(await read(kv,now+180000,[]),kit).length;
  };
  const silent={true_heading:undefined,track:undefined};
  assert.deepEqual([await shown({},18),await shown({},27),await shown(silent,10),await shown(silent,18)],[1,0,1,0]);
  assert.equal(await shown({true_heading:(jet.true_heading+90)%360}),0);
  // One sighting is enough: the viewer still needs the exact stop position.
  const single=store();
  await read(single,now,[jet]);
  assert.equal(AUS.live.gateRows(await read(single,now+180000,[]),kit).length,1);
});

test('a quiet aircraft is held for hours while watched and dropped after a gap',async()=>{
  const jet={...base,gs:0}, held=async(t,ac=[])=>(await read(kv,now+t*60000,ac)).recentParked?.length||0;
  let kv=store();
  await held(0,[jet]);
  for(let t=4;t<=180;t+=4) assert.equal(await held(t),1,'minute '+t);
  // Thirteen minutes without a report is long enough to push back and leave.
  assert.equal(await held(193),0);
  assert.equal(await held(197),0);
  kv=store();
  await held(0,[jet]);
  let t=0;
  while(t<13*60) assert.equal(await held(t+=10),1);
  while(t<14*60) await held(t+=10);
  assert.equal(await held(t+10),0);
});

test('neighbors and passing traffic do not clear a quiet aircraft, one on its spot does',async()=>{
  const kv=store(), jet={...base,gs:0}, north=m=>base.lat+m/110860;
  const other={...base,flight:'UAL312',r:'N99999',hex:'bb1234'};
  const held=async(t,ac)=>(await read(kv,now+t*60000,ac)).recentParked?.length||0;
  await held(0,[jet]);
  assert.equal(await held(3,[{...other,lat:north(38),gs:0}]),1);
  assert.equal(await held(6,[{...other,lat:north(45),gs:12}]),1);
  assert.equal(await held(9,[{...other,lat:north(6),gs:0}]),0);
});

test('an aircraft parked before the daily key change is recognized when it leaves',async()=>{
  const day=86400000, eve=(Math.floor(now/day)+1)*day-4*60000, kv=store(), jet={...base,gs:0};
  const first=(await read(kv,eve,[jet])).aircraft[0].trackId;
  const quiet=await read(kv,eve+6*60000,[]);
  assert.equal(quiet.recentParked[0].trackId,first);
  // It leaves under another flight number, first seen well away from the stand.
  const moved=await read(kv,eve+12*60000,[{...jet,flight:'SWA999',lat:jet.lat+0.004,gs:14}]);
  assert.notEqual(moved.aircraft[0].trackId,first);
  assert.equal(moved.recentParked,undefined);
  assert.doesNotMatch(JSON.stringify(moved),new RegExp(first));
});

test('flight display matches the direction on both runways and ignores off-pavement reports', () => {
  for (const line of AUS.field.runways) {
    const [a,b] = [line.p[0], line.p.at(-1)];
    const x=(a[0]+b[0])/2, z=(a[1]+b[1])/2;
    const [south,north]=line.ref.split('/');
    assert.equal(AUS.tracking.pavement({x,z,yaw:-Math.PI/2}).runway,south);
    assert.equal(AUS.tracking.pavement({x,z,yaw:Math.PI/2}).runway,north);
  }
  assert.equal(AUS.tracking.pavement({x:10000,z:10000,yaw:0}),undefined);
});
