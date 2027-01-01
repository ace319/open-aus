import test from 'node:test';
import assert from 'node:assert/strict';
import {DisplayMovement,playoutDelay,centeredFrame} from '../airport/combined-movement.mjs';
import {schedule} from '../tools/switch-trial.mjs';
const base=Date.parse('2026-12-31T18:55:46Z')/1000;
function fix(t){
  return {id:'flight',source:'fia',ident:'AAL1',t,received:t+1,x:(t-base)*6,z:0,
    height:0,ground:true,knots:11.66,heading:90};
}

test('one clock at 60 Hz, through exploration, following and lease expiry',()=>{
  const engine=new DisplayMovement();
  const input=Array.from({length:210},(_,i)=>['fia',base+i]);
  const {changes,events}=schedule({input,start:base,end:base+209,events:input.map(r=>fix(r[1]-1))});
  assert.deepEqual(changes.map(r=>r.interval),[8,4,8,4]);
  let index=0;
  for(let j=0;j<190*60;j++){
    const now=base+j/60;
    while(index<events.length&&events[index].received<=now)engine.ingest(events[index++]);
    const pose=engine.frame(now).get('flight');
    if(j<15*60)continue;
    assert.equal(pose.t,now-playoutDelay);
    assert.ok(Math.abs(pose.x-(pose.t-base)*6)<.0001);
    assert.equal(pose.mode,'pair');
    assert.ok(engine.frames.length<=123);
  }
});
test('an interrupted rendering clock resets its window without inventing movement',()=>{
  const engine=new DisplayMovement();
  engine.ingest(fix(base));
  assert.equal(engine.frame(base+12).size,0);
  assert.equal(engine.frame(base+30).size,0);
  assert.throws(()=>engine.frame(base+20));
});
test('centered correction respects identity, missing frames, stationary holds and pavement',()=>{
  function series(){
    return Array.from({length:11},(_,i)=>({time:i/5,poses:new Map([['flight',
      {ident:'AAL1',mode:'pair',speed:6,x:i===5?6:i,z:0,height:0,t:i/5,gate:i>5?'2':'1'}]])}));
  }
  const get=(frames,glide)=>centeredFrame(frames,1,glide).get('flight');
  const frames=series(),mid=get(frames);
  assert.ok(mid.x<6&&mid.x>=5);
  assert.equal(mid.gate,'1');
  assert.equal(get(frames,{paved:x=>x===6}).x,6);
  assert.equal(get(frames,{paved:()=>false}),undefined);
  frames[5].poses.get('flight').mode='parked';
  assert.equal(get(frames).x,6);
  frames[5].poses.clear();
  assert.equal(get(frames),undefined);
  const changed=series();
  changed[6].poses.get('flight').ident='AAL2';
  assert.equal(get(changed).x,6);
  changed[6].poses.clear();
  assert.equal(get(changed).x,6);
});

test('live display rejects grass fixes and distinguishes stationary drift from a 1 mph taxi on G',async()=>{
  globalThis.window={};
  for(const name of ['data','field','kit','pieces/roads','pieces/context','pieces/ground','glide','movement'])
    await import('../airport/'+name+'.js');
  const A=window.AUS,glide=A.glide(A.field);
  // Two synthetic observations 3.58 m apart over eight seconds, then the
  // same motion 50 m east of the taxiway, as in the AA2247 reproduction.
  function sample(offset,knots){
    const engine=new DisplayMovement({A,glide});
    for(const dt of [0,8]){
      const lat=30.202-(127+dt*.44704)/110860,lon=-97.6625+(-1580.4+offset)/96210;
      const [x,z]=A.util.fromLatLon(lat,lon);
      assert.equal(glide.paved(x,z),offset===0);
      engine.ingest({...fix(base+dt),x,z,lat,lon,at:(base+dt)*1000,trackId:'flight',
        type:'A320',alt:'ground',heading:180,knots});
    }
    let frame;
    for(let i=0;i<=60;i++)frame=engine.frame(base+10+i/10);
    return frame.get('flight');
  }
  for(const knots of [0,.87]){
    assert.equal(sample(50,knots),undefined);
    const p=sample(0,knots);
    assert.equal(p.phase,knots?'Taxiing':'Stopped on ground');
    assert.equal(Math.round(p.speed*2.237),knots?1:0);
  }
});
