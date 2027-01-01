import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window={};
for (const file of ['airport/data','airport/field','airport/kit','airport/traffic','airport/departures','airport/operations','plane/aircraft']) await import('../'+file+'.js');
for (const type of ['b737','a320','a220','e175','crj','b767','widebody','bizjet','c208','aus-airlines']) await import('../plane/types/'+type+'.js');
const { AUS, FLEET, Aircraft, AUS_PASSENGER_AIRLINES }=window;
const runway=AUS.trafficRoute(AUS.field), ops=AUS.operations(runway);
const options=AUS.computePark(FLEET,Aircraft,AUS.gateOptions).park;
await import('../plane/reversers.js');

test('modeled engines select the right reversers, including live type substitutions',()=>{
  const {mechanism}=Aircraft.reversers;
  for(const [type,spec] of Object.entries(FLEET)){
    const expected=type==='c208'?null:type==='bizjet'?'target':
      ['a319','a320','a321'].includes(type)?'pivot':'cascade';
    assert.equal(mechanism(spec),expected,type);
  }
  assert.equal(mechanism(FLEET.a320,'A20N'),'cascade');
  assert.equal(mechanism(FLEET.a321,'B752'),'cascade');
});

test('reverse deploys once after touchdown and stows before exit in both runway directions',()=>{
  const {deployment}=Aircraft.reversers;
  for(const north of [true,false]){
    const runway=AUS.trafficRoute(AUS.field,north);
    const path=AUS.operations(runway).arrival(options[0]);
    const down=path.events.touchdown;
    assert.equal(down,runway.events.touchdown);
    const at=t=>deployment(path.sample(down+t),t);
    assert.equal(at(-1),0);
    assert.equal(at(0.2),0);
    assert.ok(at(1)>0 && at(1)<1);
    assert.equal(at(3),1);
    let last=1;
    for(let t=3;t<runway.events.exit-down;t+=0.25){
      const value=at(t);
      assert.ok(value<=last);
      last=value;
    }
    assert.equal(last,0);
    assert.equal(at(path.events.taxi-down),0);
  }
  const roll={phase:'Landing roll',speed:60,height:0};
  assert.equal(deployment(roll,4),1);
  assert.equal(deployment({...roll,height:0.01},4),0);
  assert.equal(deployment({...roll,phase:'Takeoff roll'},4),0);
  assert.equal(deployment({...roll,phase:'Ground roll'},4),0);
});

test('each passenger option lands and reaches its own stand facing the terminal',()=>{
  for(const p of options) {
    const route=ops.arrival(p);
    const label=p.livery+' at '+p.gate;
    assert.ok(route,label);
    const end=route.sample(route.duration);
    assert.ok(Math.hypot(end.x-p.pos[0],end.z-p.pos[2])<0.01,label);
    assert.ok(Math.cos(end.yaw-p.rotY)>0.999,label);
    assert.equal(end.speed,0);
    assert.ok(route.sample(route.events.landing).height>0);
    let prev=route.sample(runway.events.exit-0.1);
    for(let t=runway.events.exit;t<route.duration;t+=0.1){
      const pose=route.sample(t);
      assert.ok(Math.hypot(pose.x-prev.x,pose.z-prev.z)<1.15,label+' at '+t);
      prev=pose;
    }
  }
});
test('inbound and outbound legs have unique IDs and the correct operating carrier and city',()=>{
  const ids=new Set();
  for(const p of options) for(const inbound of [false,true]) {
    const f=ops.flight(p,inbound);
    assert.ok(!ids.has(f.uid));
    ids.add(f.uid);
    assert.ok(f.ident.startsWith(AUS_PASSENGER_AIRLINES[p.livery].iata),p.livery);
    assert.ok(f.city && (inbound?f.from:f.to));
    assert.equal(f.gate,p.gate);
  }
});
test('the movement scheduler reserves runways and crossing paths, including between samples',()=>{
  const p=options.find(p=>p.gate==='14'), path=ops.arrival(p);
  assert.equal(ops.available(path,0,[{arrival:{path,t:90}}]),false);
  const crossing={events:{},duration:1,sample:t=>({x:150-300*t,z:0,height:0})};
  const other={...crossing,sample:t=>({x:0,z:300*t-150,height:0})};
  assert.equal(ops.available(crossing,0,[{departure:{path:other,t:0}}]),false);
  assert.equal(ops.available(crossing,0,[]),true);
});
