import test from 'node:test';
import assert from 'node:assert/strict';
import {CombinedMovement,DisplayMovement,callsign} from '../airport/combined-movement.mjs';

const fix=(t,extra={})=>({source:'fia',id:'f1',ident:'AAL1',dir:'D',received:t,t,
  ground:true,height:0,x:t*5,z:0,knots:10,...extra});
const board=(received,...gates)=>({source:'board',dir:'D',received,
  legs:gates.map(gate=>({gate,ident:'AAL001'}))});
const assignment={source:'tfdm',id:'dep',dir:'D',received:100,ident:'AAL1',
  times:[210],hasRunway:true,runway:'18R',state:'scheduled'};

test('two clocks, interpolate only after receipt and stop projecting stale movement',()=>{
  const e=new CombinedMovement({delay:5});
  e.ingest(fix(100));
  e.ingest(fix(104));
  assert.throws(()=>e.frame(103));
  assert.equal(e.frame(107).get('f1').x,510);
  assert.throws(()=>e.ingest(fix(106)));
  assert.equal(e.frame(111).get('f1').mode,'project');
  assert.equal(e.frame(113).size,0);
  assert.throws(()=>e.frame(110));
});

test('gate and runway expire independently and never create a position',()=>{
  const e=new CombinedMovement();
  e.ingest(board(100,'1'));
  e.ingest(assignment);
  assert.equal(e.frame(106).size,0);
  for(const [t,g,r] of [[110,'1','18R'],[200,null,'18R'],[405,null,null]]){
    e.ingest(fix(t,{knots:0,x:0}));
    const p=e.frame(t+6).get('f1');
    assert.deepEqual([p.gate,p.runway],[g,r]);
  }
});

test('metadata follows playback time and skips ambiguous matches',()=>{
  assert.equal(callsign(' aal001 '),'AAL1');
  const e=new CombinedMovement();
  e.ingest(fix(100,{knots:0}));
  e.ingest(board(101,'1'));
  e.ingest(board(104,'1','2'));
  assert.equal(e.frame(106).get('f1').gate,null);
  assert.equal(e.frame(108).get('f1').gate,'1');
  assert.equal(e.frame(110).get('f1').gate,null);
});

test('an overlapping radar track backs up an airplane under one identity',()=>{
  const e=new CombinedMovement();
  const air=(t,radar=false)=>fix(t,{ground:false,height:120,knots:100,x:t*50,
    ...(radar?{source:'tais',id:'r1'}:{})});
  for(const p of [air(100),air(101,true),air(102),air(105,true)])e.ingest(p);
  assert.equal(e.frame(107).get('f1').source,'fia');
  const backup=e.frame(109);
  assert.equal(backup.size,1);
  assert.equal(backup.get('f1').source,'tais');
  assert.equal(e.frame(120).size,0);
});

test('a stopped aircraft stays on the ground then expires',()=>{
  const e=new CombinedMovement();
  e.ingest(fix(100,{knots:0}));
  assert.equal(e.frame(136).get('f1').height,0);
  assert.equal(e.frame(137).size,0);
});

test('observed stop near a mapped gate survives a brief silence without moving to the gate',()=>{
  const e=new CombinedMovement({A:{field:{gates:[{p:[510,0]}]}}});
  e.ingest(fix(100,{knots:0}));
  const p=e.frame(163).get('f1');
  assert.equal(p.mode,'parked');
  assert.equal(p.x,500);
  assert.equal(e.frame(167).size,0);
});

test('a bad ground fix holds the last paved position, then recovers or expires',()=>{
  const glide={paved:x=>x<15,landingHeight:()=>0,runwayHeight:()=>0};
  for(const recover of [true,false]){
    const e=new CombinedMovement({glide,delay:12});
    e.ingest(fix(100,{x:3,knots:1}));
    e.ingest(fix(104,{x:5,knots:1}));
    e.ingest(fix(108,{x:30,knots:1}));
    assert.equal(e.frame(115).get('f1').x,4.5);
    const held=e.frame(116).get('f1');
    assert.deepEqual([held.x,held.speed,held.phase],[5,0,'Position held']);
    assert.equal(e.frame(121).get('f1').x,5);
    if(recover){
      e.ingest(fix(116,{x:6,knots:1,received:122}));
      e.ingest(fix(120,{x:8,knots:1,received:122}));
      const p=e.frame(130).get('f1');
      assert.deepEqual([p.x,p.phase],[7,'Taxiing']);
    }else{
      e.ingest(fix(120,{x:29,knots:0,received:122}));
      assert.equal(e.frame(130).size,0);
    }
  }
});
test('short taxi intervals cannot cross grass even with two paved endpoints',()=>{
  const glide={paved:x=>x<4||x>6,landingHeight:()=>0,runwayHeight:()=>0};
  const e=new CombinedMovement({glide});
  e.ingest(fix(100,{x:0}));
  e.ingest(fix(104,{x:10}));
  const p=e.frame(108).get('f1');
  assert.deepEqual([p.x,p.speed],[0,0]);
});

test('stationary jitter stays anchored and an actual taxi resumes',()=>{
  const e=new CombinedMovement({delay:12});
  for(const [t,x,knots] of [[100,0,0],[104,3,0],[108,1,0],[112,6,4]])e.ingest(fix(t,{x,knots}));
  for(const t of [100,103,104,107]){
    const p=e.frame(t+12).get('f1');
    assert.deepEqual([p.x,p.speed],[0,0]);
  }
  assert.equal(e.frame(122).get('f1').phase,'Taxiing');
});

test('the final ground check holds an unsafe curve but permits flight above grass',()=>{
  const glide={paved:(x,z)=>z<1,landingHeight:()=>null,runwayHeight:(r,x,z,h)=>h};
  const A={movement:{connect:()=>({buffered:true,sample:t=>({
    x:t,z:t,height:0,speed:1,yaw:0,pitch:0,bank:0,phase:'Taxiing'
  })})}};
  const e=new CombinedMovement({A,glide});
  e.ingest(fix(100,{x:0}));
  e.ingest(fix(104,{x:4}));
  assert.equal(e.frame(106).get('f1').phase,'Taxiing');
  const held=e.frame(108).get('f1');
  assert.deepEqual([held.x,held.z,held.phase],[0,0,'Position held']);
  const air=new CombinedMovement({glide});
  for(const t of [100,104])air.ingest(fix(t,{z:10,ground:false,height:80}));
  assert.equal(air.frame(108).get('f1').phase,'Airborne');
});

test('slow coasts brake, require continuous pavement and expire',()=>{
  for(const blocked of [true,false]){
    const glide={paved:x=>!blocked||x!==6,landingHeight:()=>0,runwayHeight:()=>0};
    const e=new CombinedMovement({glide});
    e.ingest(fix(100,{x:0,knots:4}));
    e.ingest(fix(102,{x:4,knots:4}));
    const p=e.frame(116).get('f1');
    if(blocked)assert.equal(p,undefined);
    else{
      assert.ok(p.x>10&&p.x<20);
      assert.ok(p.speed<2);
    }
    assert.equal(e.frame(119).size,0);
  }
});

test('pushback only starts after a nearby fix arrives with time to bridge the gap',()=>{
  for(const d of [10,40]){
    const A={field:{gates:[{p:[0,0]}]}};
    const glide={paved:()=>true,landingHeight:()=>0,runwayHeight:()=>0};
    const e=new CombinedMovement({A,glide});
    e.ingest(fix(100,{knots:0,x:0}));
    assert.equal(e.frame(149).get('f1').x,0);
    e.ingest(fix(150,{knots:4,x:d}));
    const p=e.frame(153).get('f1');
    if(d===10)assert.ok(p.x>0&&p.x<10);
    else assert.equal(p.mode,'parked');
  }
});

test('fast approach flares briefly, braking ends the flare',()=>{
  const glide={landingHeight:r=>r.t===100?6:0,runwayHeight:(r,x,z,h)=>h};
  const e=new CombinedMovement({glide});
  for(const [t,knots] of [[100,130],[102,129],[104,122],[106,115]])
    e.ingest(fix(t,{x:(t-100)*65,ground:false,height:1,knots,climb:-200}));
  assert.equal(e.frame(108).get('f1').height,1.5);
  assert.equal(e.frame(110).get('f1').height,0);
});

test('a confirmed climb rotates near the end of a long roll interval',async()=>{
  // Use the real connector so pitch and height are driven by the same clock.
  const A={util:{fromLatLon:()=>[420,0]}};
  globalThis.window={AUS:A};
  await import('../airport/movement.js');
  const e=new CombinedMovement({A});
  e.ingest(fix(100,{at:100000,x:0,alt:'ground',knots:130}));
  e.ingest(fix(106,{at:106000,x:420,knots:150,ground:false,alt:542+15/.3048,height:15,climb:1000}));
  const rotation=e.frame(108).get('f1');
  assert.equal(rotation.phase,'Rotating');
  assert.ok(rotation.pitch>0 && rotation.height===0);
  assert.equal(e.frame(111).get('f1').phase,'Climbing');
});

function regionalFixture({ident='SKW123',type='E195',city='LAX',dir='A',legs=[{}],faa=true}={}){
  const engine=new CombinedMovement();
  if(faa)engine.ingest({...assignment,ident,city,dir});
  engine.ingest({source:'board',received:100,dir:'A',legs:legs.map(row=>({
    ident:'AAL123',type:'E75L',city:'LAX',gate:'33',at:100000,...row
  }))});
  const point=t=>fix(t,{ident,type,dir:'A',knots:0,x:0});
  engine.ingest(point(100));
  return {engine,point,p:engine.frame(106).get('f1')};
}

test('route-backed regional match preserves operating callsign and uses marketed model and ticket',()=>{
  for(const ident of ['SKW123','ENY123']){
    const {p}=regionalFixture({ident});
    assert.deepEqual([p.ident,p.market,p.partnerNumber,p.type,p.gate,p.corrected],
      [ident,'AAL123','AA123','E75L','33',true]);
  }
  const {p}=regionalFixture({type:'E75L',legs:[{ident:'ASA123'}]});
  assert.equal(p.partnerNumber,'AS123');
  assert.equal(p.corrected,false);
});

test('no substitution on number alone, wrong direction, route, equipment, stale or conflicting evidence',()=>{
  for(const options of [{faa:false},{city:'DFW'},{dir:'D'},{type:'A321'},{ident:'EDV123'},
    {legs:[{ident:'AAL124'}]},{legs:[{at:4000000}]},{legs:[{},{ident:'DAL123'}]}]){
    const {p}=regionalFixture(options);
    assert.equal(p.market,undefined);
    assert.equal(p.gate,null);
  }
  const {p}=regionalFixture({legs:[{},{gate:'32'}]});
  assert.equal(p.market,'AAL123');
  assert.equal(p.gate,null);
});

test('a regional paint match survives a board lapse without retaining the gate or transferring to a new callsign',()=>{
  const {engine,point}=regionalFixture();
  engine.ingest(point(195));
  const p=engine.frame(201).get('f1');
  assert.equal(p.type,'E75L');
  assert.equal(p.gate,null);
  engine.ingest({...point(210),ident:'SKW222'});
  assert.equal(engine.frame(216).get('f1').market,undefined);
});

test('short pushback with a blank callsign needs corroborating type, heading, pavement and track',()=>{
  const A={field:{gates:[{p:[0,0]}]}};
  for(const [extra,accept] of [[{},true],[{ident:'DAL22'},false],[{heading:75},false],
    [{type:'B738'},false],[{id:'other'},false],[{blocked:true},false]]){
    const glide={paved:x=>!extra.blocked||x<5,landingHeight:()=>0,runwayHeight:()=>0};
    const e=new CombinedMovement({A,glide});
    e.ingest(fix(100,{x:0,knots:0,type:'A320',heading:270}));
    assert.equal(e.frame(153).get('f1').mode,'parked');
    e.ingest(fix(154,{ident:'',x:14,knots:3,type:'A320',heading:270,...extra}));
    const p=e.frame(157).get('f1');
    assert.equal(p.mode,accept?'pair':'parked');
    if(accept)assert.ok(p.x>0&&p.x<14);
  }
});

test('sparse apron coast expires and rejects turns and off-pavement motion',()=>{
  for(const [heading,blocked,accept] of [[90,false,true],[40,false,false],[90,true,false]]){
    const glide={paved:x=>!blocked||x<103,landingHeight:()=>0,runwayHeight:()=>0};
    const e=new CombinedMovement({glide});
    e.ingest(fix(100,{x:0,heading:90}));
    e.ingest(fix(120,{x:100,heading}));
    const p=e.frame(128).get('f1');
    assert.equal(!!p,accept);
    if(p)assert.ok(p.mode==='project'&&p.x>100&&p.x<111);
    assert.equal(e.frame(133).size,0);
  }
});

test('long taxi pairs require motion evidence and a paved chord',()=>{
  for(const [heading,blocked,accept] of [[90,false,true],[45,false,false],[90,true,false]]){
    const glide={paved:x=>!blocked||Math.abs(x-50)>1,landingHeight:()=>0,runwayHeight:()=>0};
    const e=new CombinedMovement({glide});
    e.ingest(fix(100,{x:0,heading:90}));
    e.ingest(fix(120,{x:100,heading}));
    const p=e.frame(121).get('f1');
    assert.equal(!!p,accept);
    if(p)assert.equal(p.x,75);
  }
});
test('SWA2610 retains its outbound route during taxi even without an upcoming departure',()=>{
  const e=new CombinedMovement();
  const leg={ident:'SWA2610',city:'FLL',gate:'21',arrival:false};
  const report=(received,legs,dir='D')=>e.ingest({source:'board',dir,received,legs});
  const taxi=(t,ident='SWA2610')=>{
    e.ingest(fix(t,{ident,dir:undefined}));
    e.ingest(fix(t+4,{ident,dir:undefined}));
    return e.frame(t+6).get('f1');
  };
  report(100,[leg]);
  const p=taxi(100);
  assert.equal(p.dir,'D');
  assert.deepEqual(p.boardAdvisory,{from:'AUS',to:'FLL',gate:'21',received:100});
  report(120,[]);
  assert.deepEqual(taxi(120).boardAdvisory,p.boardAdvisory);
  assert.equal(taxi(140,'SWA999').boardAdvisory,undefined);
  report(160,[leg]);
  report(160,[{...leg,arrival:true,city:'DAL'}],'A');
  assert.equal(taxi(160).boardAdvisory,undefined);
  report(180,[]);
  assert.equal(taxi(180).boardAdvisory.from,'DAL');
});

test('public regional matches require a confirmed airframe, operator, equipment and flight number',()=>{
  for(const [ident,market,type,city,number] of [
    ['ASH4034','UAL4034','E75L','IAD','UA4034'],
    ['EDV4967','DAL4967','CRJ9','RDU','DL4967']
  ]){
    const leg={ident:market,type,gate:'31',city,at:100000,trackId:'f1'};
    function match(extra={}){
      const e=new CombinedMovement();
      e.ingest({source:'board',dir:'D',received:100,legs:[{...leg,...extra}]});
      e.ingest(fix(100,{ident,type,dir:undefined,knots:0,x:0}));
      return e.frame(106).get('f1');
    }
    const p=match();
    assert.deepEqual([p.ident,p.market,p.partnerNumber,p.boardAdvisory.to,p.dir],[ident,market,number,city,'D']);
    for(const bad of [{trackId:null},{trackId:'other'},{type:'A321'},{ident:'AAL'+ident.slice(3)},{ident:market+'1'}])
      assert.equal(match(bad).market,undefined);
  }
});

test('a repeated flight number needs confirmed gate-out on the same airplane',()=>{
  const roundtrip=extra=>{
    const e=new CombinedMovement();
    for(const dir of ['A','D']){
      const b={ident:'AAL596',type:'A319',gate:'24',city:'DFW',trackId:'f1',actual:true};
      e.ingest({source:'board',dir,received:3000,legs:[dir==='A'?{...b,at:1800000}:{...b,at:2700000,...extra}]});
    }
    e.ingest(fix(3000,{dir:undefined,ident:'AAL596',type:'A319',knots:0,x:0}));
    return e.frame(3006).get('f1').boardAdvisory;
  };
  assert.equal(roundtrip({}).to,'DFW');
  for(const bad of [{actual:false},{trackId:'other'},{at:3100000},{gate:'25'},{type:'B738'}])
    assert.equal(roundtrip(bad),undefined);
});

test('live ticket labels can precede motion metadata without assigning a route or gate',()=>{
  const d=new DisplayMovement();
  const leg={ident:'DAL5005',trackId:'f1',at:100000,type:'CRJ9',city:'CVG',gate:'3'};
  d.ingest(fix(100,{ident:'EDV5005',type:'CRJ9'}));
  d.ingest(fix(108,{ident:'EDV5005',type:'CRJ9'}));
  const board={source:'board',dir:'D',received:110,legs:[leg]};
  d.ingest(board);
  let pose;
  for(let i=1100;i<=1140;i++)pose=d.frame(i/10).get('f1');
  assert.equal(pose.displayTicket,'DL5005');
  assert.equal(pose.ident,'EDV5005');
  assert.ok(!pose.market && !pose.gate && !pose.boardAdvisory);
  for(const bad of [{trackId:null},{trackId:'other'},{ident:'DAL5555'},{ident:'UAL5005'},{type:'B738'}]){
    d.updateLabel({...board,legs:[{...leg,...bad}]});
    assert.equal(d.ticket(pose,114),undefined);
  }
  d.updateLabel(board);
  assert.equal(d.ticket(pose,114),'DL5005');
  assert.equal(d.ticket({...pose,dir:'A'},114),undefined);
  assert.equal(d.ticket(pose,201),undefined);
});
