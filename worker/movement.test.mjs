import test from 'node:test';
import assert from 'node:assert/strict';
import {readFeed} from './feeds.mjs';
globalThis.window={AUS:{},Aircraft:{}};
for(const name of ['movement','live']) await import('../airport/'+name+'.js');
await import('../plane/reversers.js');
const {movement,live}=window.AUS;
const first=Date.parse('2026-12-27T06:00Z');
const data=t=>({fetched:t,nextRefresh:t+25000,aircraft:[]});
test('25 s shared cadence, no polling while idle, and daily reserve',async()=>{
  const kv=new Map();
  kv.put=kv.set;
  const env={TRAFFIC_DAILY_LIMIT:960,ADSB_LOL_API_KEY:'fixture'};
  const read=async t=>(await readFeed(kv,env,'traffic',t,async()=>Response.json({now:t,ac:[]}))).json();
  const a=await read(first);
  assert.equal(a.nextRefresh,first+25000);
  assert.deepEqual(await read(first+24999),a);
  const b=await read(first+3600000);
  assert.equal(b.nextRefresh,first+3625000);
  assert.equal(kv.get('budget').used,2);
  kv.get('budget').used=899;
  assert.equal((await read(first+7200000)).nextRefresh,first+7380000);
});
test('visitors start immediately from two shared reports without another upstream call',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:first+50000});
  const kv=new Map(),env={TRAFFIC_DAILY_LIMIT:960,ADSB_LOL_API_KEY:'fixture'};
  kv.put=kv.set;
  let calls=0;
  const read=async time=>(await readFeed(kv,env,'traffic',time,async()=>{
    calls++;
    return Response.json({now:time,ac:[]});
  })).json();
  for(const s of [0,25,50]) await read(first+s*1000);
  const snapshot=await read(first+50000);
  assert.equal(calls,3);
  assert.deepEqual(snapshot.history.map(r=>r.fetched),[first,first+25000]);
  const played=[];
  movement.queue((a,offset,b)=>played.push([a.fetched,Date.now()+offset,b.fetched]),()=>assert.fail('cold preview'))(snapshot);
  assert.deepEqual(played,[[first,first+20000,first+25000]]);
  t.mock.timers.tick(5000);
  assert.deepEqual(played[1],[first+25000,first+25000,first+50000]);
  assert.equal((await read(first+120000)).history,undefined);
});
test('a shared 30 s clock delays both aircraft and gate changes, resets on outage',t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:first});
  const played=[],preview=[];
  const feed=movement.queue((a,offset,b)=>played.push([a.fetched,Date.now()+offset,b?.fetched]),a=>preview.push(a.fetched));
  feed(data(first));
  t.mock.timers.tick(25000);
  feed(data(first+25000));
  t.mock.timers.tick(4999);
  assert.deepEqual(preview,[first]);
  assert.deepEqual(played,[]);
  t.mock.timers.tick(1);
  assert.deepEqual(played,[[first,first,first+25000]]);
  feed({aircraft:[]});
  t.mock.timers.tick(60000);
  assert.equal(played.length,2);
});
const row={ident:'SWA1',trackId:'one',type:'B738',at:first,alt:'ground',heading:90,knots:16};
const plan={row,base:{x:0,z:0,height:0,yaw:0},sample:()=>null};
const next={...row,at:first+25000,heading:180};
const kit={fromLatLon:()=>[120,120]};
const connect=(a,b)=>movement.connect(a,b,first,first+25000,kit);
test('a duplicate slow report cannot restart an expired taxi forecast',()=>{
  const stale={...row,at:first-25000};
  const old={x:55,z:7,yaw:.5,t:stale.at,reportedGround:true,height:0,speed:6};
  const p=movement.connect({...plan,row:stale,ground:true,duration:45},stale,
    first,first+25000,kit,null,old);
  assert.equal(p.duration,0);
  assert.equal(p.sample(0).x,55);
  assert.equal(p.sample(0).speed,0);
});
test('missing airborne fix follows the fallback curve and preserves pitch at the boundary',()=>{
  const airborne={...plan,row:{...row,alt:1300},base:{...plan.base,height:230},
    duration:30,sample:t=>({x:0,z:-80*t,yaw:0,height:230+8*t,speed:80,phase:'Climbing'})};
  const p=movement.connect(airborne,null,first,first+25000,kit,null,{height:230,pitch:.1});
  assert.equal(p.sample(0).pitch,.1);
  assert.equal(p.sample(5).yaw,Math.PI/2);
  assert.ok(p.sample(5).pitch>.1);
});
test('an aligned late correction reaches the fresh taxi fix without a jump',()=>{
  const stale={...row,at:first-12000};
  const old={x:22,z:0,yaw:0,speed:7,height:0,reportedGround:true,t:first-36000};
  const p=movement.connect({...plan,row:stale,ground:true},{...next,heading:90},
    first,first+25000,{fromLatLon:()=>[300,0]},null,old);
  assert.equal(p.sample(12).x,22);
  assert.equal(p.sample(37).x,300);
});
test('initial climb keeps a positive pitch through the next poll and aligns with fast travel',()=>{
  const climb=movement.connect({...plan,base:{...plan.base,height:60},row:{...row,alt:740,knots:140,track:90,heading:125}},
    {...next,alt:1400,knots:170,track:90,heading:125},first,first+25000,
    {fromLatLon:()=>[2000,0]},null,{height:60,pitch:.12,buffered:true,x:0,z:0});
  assert.equal(climb.sample(0).pitch,.12);
  for(const t of [1,5,15,25]){
    assert.ok(climb.sample(t).pitch>.08);
    assert.ok(Math.abs(climb.sample(t).yaw)<.01);
  }
});
test('taxi arc honors both endpoints and does not join an identity change or stale report',()=>{
  const p=connect(plan,next);
  assert.equal(p.sample(0).x,0);
  assert.equal(p.sample(25).z,120);
  const mid=p.sample(12.5);
  assert.ok(mid.x>60 && mid.z<60);
  assert.equal(connect(plan,{...next,ident:'DAL1'}),plan);
  assert.equal(connect(plan,{...next,at:first+1000}),plan);
  assert.equal(connect(plan,{...next,inferredGate:true}),plan);
});
test('same physical aircraft can change callsign while taxiing without changing flight metadata early',()=>{
  const other={...next,ident:'SWA2'};
  const linked=connect(plan,other);
  assert.equal(linked.buffered,true);
  assert.equal(linked.row.ident,'SWA1');
  assert.equal(connect(plan,{...other,trackId:'second'}),plan);
  assert.equal(connect(plan,{...other,alt:800}),plan);
  assert.equal(connect(plan,{...other,knots:0}),plan);
  assert.equal(connect(plan,{...other,type:'A320'}),plan);
});
test('a repeated ground report needs fresh corroboration after a missed poll',()=>{
  const stale={...plan,row:{...row,at:first-29000}};
  assert.equal(connect(stale,next).buffered,true);
  assert.equal(connect(stale,{...next,at:first+18000}),stale);
  assert.equal(connect({...plan,row:{...row,at:first-31000}},next).buffered,undefined);
});
test('a late turning taxi fix coasts for at most five seconds before holding',()=>{
  const p=connect(plan,{...next,at:first+15000});
  assert.equal(p.buffered,true);
  assert.equal(p.sample(20).x,p.sample(25).x);
  assert.equal(p.sample(25).speed,0);
});
test('steady late taxi motion continues only on mapped pavement and stops within 15 seconds',()=>{
  const straight={...next,at:first+10000,heading:90};
  const project=paved=>movement.connect(plan,straight,first,first+25000,
    {fromLatLon:()=>[82,0]},{paved,landingHeight:()=>undefined});
  const clear=project(()=>true),edge=project(x=>x<150);
  assert.ok(clear.sample(20).x>edge.sample(20).x);
  assert.ok(edge.sample(25).x<150);
  assert.equal(edge.sample(25).speed,0);
  assert.equal(clear.sample(25).speed,0);
});
test('contact precedes reverse, one continuous deployment across refresh, gear down at touchdown',()=>{
  const p=connect({...plan,base:{...plan.base,height:25},row:{...row,alt:625,knots:120},touchdown:9},{...next,knots:80});
  const plane={};
  const amount=t=>live.reverseAmount(plane,p.sample(t),first+t*1000,t,p.touchdown);
  assert.equal(amount(8),0);
  assert.equal(live.gearTarget(p.sample(9)),1);
  assert.equal(amount(9),0);
  assert.equal(amount(14),1);
  assert.equal(live.reverseAmount(plane,p.sample(25),first+25000,0,0),1);
  assert.equal(live.reverseAmount(plane,{phase:'Taxiing',height:0,speed:9},first+26000,1),0);
  assert.equal(live.reverseAmount(plane,p.sample(25),first+27000,5,0),0);
});
