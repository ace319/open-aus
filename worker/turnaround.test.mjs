import test from 'node:test';
import assert from 'node:assert/strict';
import {gateEvents,reconcileGates,attachGates} from './gates.mjs';
import {parseBoard,session} from '../tools/gate-data.mjs';

const now=Date.parse('2026-12-27T21:00:00Z');
const stamp=seconds=>new Date(now+seconds*1000).toISOString();
const arrival={ident:'WN0123',operator:'WN',type:'B738',registration:'N123AB',
  gateIn:'022',from:'DEN',to:'AUS',actualIn:stamp(-120)};
const outbound={ident:'WN777',operator:'WN',type:'B738',registration:'N123AB',
  gateOut:'22',from:'AUS',to:'LAX',scheduledOut:stamp(900)};
const board={airport:'AUS',fetched:stamp(0),arrivals:[arrival],scheduledDepartures:[outbound]};
const events=overrides=>gateEvents({status:200,data:{...board,...overrides}},now);
const raw=(changes={},at=now)=>({now:at,ac:[{r:'N123AB',hex:'ab0102',flight:'SWA123',t:'B738',seen_pos:0,
  lat:30.202,lon:-97.66,alt_baro:'ground',gs:0,...changes}]});

test('only a completed commercial arrival can infer a stand and a single linked next flight',()=>{
  const [e]=events();
  assert.deepEqual(e,{gate:'22',ident:'SWA123',type:'B738',from:'DEN',at:now-120000,outbound:'SWA777',outboundTo:'LAX'});
  assert.equal(events({scheduledDepartures:[outbound,{...outbound,ident:'WN888'}]})[0].outbound,undefined);
  assert.equal(events({arrivals:[]}).length,0);
  for(const change of [{cancelled:true},{diverted:true},{actualIn:stamp(1)},{actualIn:stamp(-2800)},
    {operator:'UA'},{operation:'General Aviation'},{type:'C172'}])
    assert.deepEqual(events({arrivals:[{...arrival,...change}]}),[]);
  for(const change of [{registration:''},{from:null},{gateIn:'13'}])
    assert.deepEqual(attachGates({aircraft:[]},events({arrivals:[{...arrival,...change}]})).stands,[]);
});
test('departures, replacement arrivals and conflicting assignments clear stale occupancy',()=>{
  const moved={...arrival,gateIn:'11'}, other={...arrival,registration:'N999XX',ident:'WN992'};
  assert.deepEqual(events({departures:[{...outbound,actualOut:stamp(-30)}]}),[]);
  assert.deepEqual(events({arrivals:[arrival,other]}),[]);
  assert.deepEqual(events({arrivals:[arrival,moved]}),[]);
  assert.equal(events({arrivals:[arrival,{...other,actualIn:stamp(-60)}]})[0].ident,'SWA992');
  assert.equal(events({arrivals:[arrival,{...moved,actualIn:stamp(-60)}]})[0].gate,'11');
});
test('movement two minutes after arrival clears a stand even through signal loss and callsign changes',()=>{
  for(const change of [{gs:8},{alt_baro:600},{flight:'SWA999',gs:4},{flight:'',gs:7}]){
    const join=session();
    const parked=join(board,null,now);
    assert.equal(parked.stands.length,1);
    assert.equal(join(board,raw(change),now).stands.length,0);
    assert.equal(join(board,null,now+30000).stands.length,0);
    const next={...board,fetched:stamp(60),arrivals:[{...arrival,actualIn:stamp(50)}]};
    assert.equal(join(next,null,now+60000).stands.length,1);
  }
});
test('one anonymous identity through a turnaround, no duplicate if a tail is missing',()=>{
  const join=session();
  const inbound=join(board,raw(),now);
  assert.equal(inbound.aircraft[0].boardGate,'22');
  assert.equal(inbound.aircraft[0].from,'DEN');
  const changed=join(board,raw({flight:'SWA777'}),now);
  assert.equal(changed.aircraft[0].from,undefined);
  assert.equal(inbound.stands.length,0);
  const parked=join(board,null,now+30000);
  const missing=join(board,raw({r:undefined},now+60000),now+60000);
  assert.equal(missing.stands.length,0);
  assert.equal(missing.aircraft.length,1);
  const moving=join(board,raw({flight:'SWA777',gs:10},now+90000),now+90000);
  assert.equal(inbound.aircraft[0].trackId,parked.stands[0].trackId);
  assert.equal(inbound.aircraft[0].trackId,moving.aircraft[0].trackId);
  assert.doesNotMatch(JSON.stringify([inbound,parked,missing,moving]),/N123AB|ab0102/);
});
test('a departure veto is shared across requests and expires with the cached board',()=>{
  const kv=new Map(), writes=[];
  const storage={get:k=>kv.get(k),put:(k,v)=>{kv.set(k,v);writes.push(k)}};
  const taxi=[{ident:'SWA777',type:'B738',alt:'ground',knots:6,at:now}];
  assert.deepEqual(reconcileGates(events(),taxi,storage),[]);
  assert.deepEqual(reconcileGates(events(),[],storage),[]);
  assert.deepEqual(writes,['turns']);
  assert.doesNotMatch(JSON.stringify(kv.get('turns')),/N123AB/);
  reconcileGates([],[],storage);
  assert.deepEqual(kv.get('turns'),{});
});
test('WebFIDS uses Austin local dates across midnight and rejects ambiguous or incomplete data',()=>{
  const xml=(stt,status)=>'<data><flight><stt>'+stt+'</stt><flightNumber>WN 123</flightNumber><gate>22</gate>'+
    '<status>'+status+'</status><REG>N123AB</REG><CTY>DEN</CTY><TYP>738</TYP></flight></data>';
  assert.throws(()=>parseBoard('<data>',true));
  const [f]=parseBoard(xml('2026-07-02T00:03:00','Arrived 11:53P'),true);
  assert.equal(f.actualIn,'2026-07-02T04:53:00.000Z');
  assert.equal(f.type,'B738');
  assert.equal(parseBoard(xml('2026-11-01T01:30:00','Arrived 1:30A'),true)[0].actualIn,null);
  assert.equal(parseBoard(xml('2026-07-01T14:55:00','On Time'),true)[0].actualIn,null);
});

test('a moving regional flight needs one timely, matching aircraft and leg for a partner ticket',async()=>{
  const {boardLegs,attachLegs}=await import('./webfids.mjs');
  const flight={...outbound,ident:'DL7123',operator:'DL',type:'E75L',to:'MSP'};
  const row={trackId:'anon',ident:'SKW7123',type:'E75S',alt:'ground',at:now,knots:15};
  function match(departures,change={}){
    const legs=boardLegs({departures},now,t=>t==='N123AB'?'anon':'other');
    const copy={...row,...change};
    attachLegs([copy],legs);
    return copy;
  }
  assert.equal(match([flight]).partnerNumber,'DL7123');
  assert.equal(match([flight]).boardLeg,'AUS-MSP');
  for(const changes of [{trackId:'other'},{type:'CRJ7'},{alt:30000},{alt:4000,climb:-900},
    {at:now+6000000},{ident:'SKW7123A'},{boardGate:'1'}]){
    assert.equal(match([flight],changes).boardLeg,undefined);
  }
  for(const changes of [{registration:''},{cancelled:true},{diverted:true},{to:'AUS'}])
    assert.equal(match([{...flight,...changes}]).partnerNumber,undefined);
  assert.equal(match([flight,{...flight,to:'LAX'}]).boardLeg,undefined);
});

test('SKW107K matches only the outbound DL3772 aircraft on the Jacksonville board',async()=>{
  const {attachLegs}=await import('./webfids.mjs');
  const at=Date.parse('2026-12-29T16:00:00Z');
  const read=change=>{
    const row={ident:'SKW107K',type:'E75L',trackId:'same',alt:'ground',at};
    attachLegs([row],[{trackId:'same',ident:'DAL3772',type:'E75L',city:'JAX',arrival:false,at,...change}]);
    return row;
  };
  assert.equal(read({}).partnerNumber,'DL3772');
  assert.equal(read({}).boardLeg,'AUS-JAX');
  for(const change of [{trackId:'other'},{city:'BNA'},{arrival:true},{ident:'DAL107'},{ident:'UAL3772'}]){
    assert.equal(read(change).partnerNumber,undefined);
    assert.equal(read(change).boardLeg,undefined);
  }
});

test('SKW6189 keeps its partner as the DFW arrival and return overlap on the ground',async()=>{
  const {attachLegs}=await import('./webfids.mjs');
  const at=1798559371078;
  const inbound={trackId:'same',ident:'AAL6189',type:'CRJ7',city:'DFW',arrival:true,at:1798559640000};
  const outbound={...inbound,arrival:false,at:1798560960000};
  const read=(change={},legs=[inbound,outbound])=>{
    const row={ident:'SKW6189',type:'CRJ7',trackId:'same',alt:'ground',at,...change};
    attachLegs([row],legs);
    return row;
  };
  for(const [change,leg] of [[{alt:1400,climb:-600},'DFW-AUS'],[{},undefined],
      [{alt:1800,climb:950},'AUS-DFW']]){
    const row=read(change);
    assert.equal(row.partnerNumber,'AA6189');
    assert.equal(row.boardLeg,leg);
  }
  const gate=read({boardGate:'28',gateSource:'AUS WebFIDS',from:'DFW'},[outbound]);
  assert.equal(gate.partnerNumber,'AA6189');
  assert.equal(gate.boardLeg,undefined);
  assert.equal(read({},[outbound,inbound]).partnerNumber,'AA6189');
  assert.equal(read({},[inbound,{...outbound,ident:'UAL6189'}]).partnerNumber,undefined);
  for(const change of [{trackId:'other'},{type:'E75L'},{ident:'SKW6188'},{at:at+86400000}])
    assert.equal(read(change).partnerNumber,undefined);
});

test('a Southwest 738/MAX 8 mismatch needs the same aircraft and service to confirm a route',()=>{
  const flight={...arrival,ident:'WN8824',from:'BDL',actualIn:stamp(300)};
  function match(change={},aircraft={}){
    const result=session()({...board,arrivals:[{...flight,...change}]},
      raw({flight:'SWA8824',t:'B38M',gs:13.8,...aircraft}),now);
    return result.aircraft[0];
  }
  const jet=match();
  assert.equal(jet.boardLeg,'BDL-AUS');
  assert.equal(jet.type,'B38M');
  assert.equal(jet.boardGate,undefined);
  assert.equal(match({type:'B38M'},{t:'B738'}).boardLeg,'BDL-AUS');
  for(const change of [{registration:''},{registration:'N999AB'},{ident:'WN8824A'},
    {type:'B737'},{actualIn:stamp(-3900)},{cancelled:true}]){
    const missed=match(change);
    assert.equal(missed.boardLeg,undefined);
    assert.equal(missed.scheduleLeg,undefined);
  }
});

test('multi-city departures keep the service and possible stops without inventing the first stop',()=>{
  const next=[outbound,{...outbound,to:'DEN'}];
  for(const scheduledDepartures of [next,[...next].reverse()]){
    const [e]=events({scheduledDepartures});
    assert.equal(e.outbound,'SWA777');
    assert.equal(e.outboundTo,undefined);
    assert.equal(e.outboundAt,Date.parse(outbound.scheduledOut));
    const row=ident=>({ident,type:'B738',alt:'ground',knots:0,at:now});
    const arrived=row('SWA123'),leaving=row('SWA777');
    attachGates({aircraft:[arrived,leaving]},[e]);
    assert.deepEqual(arrived.outboundCities.sort(),['DEN','LAX']);
    assert.deepEqual(leaving.boardOptions.sort(),['AUS-DEN','AUS-LAX']);
    assert.equal(leaving.from,undefined);
  }
  assert.equal(events({scheduledDepartures:[outbound,{...outbound,scheduledOut:stamp(1800)}]})[0].outbound,undefined);
});

test('no-tail board estimates are distinct from verified matches and never grant partner status',async()=>{
  const {boardLegs,attachLegs}=await import('./webfids.mjs');
  const flight={...outbound,registration:''};
  function read(departures,change={}){
    const legs=boardLegs({departures},now,reg=>reg);
    const row={ident:'SWA777',type:'B738',at:now,alt:'ground',trackId:'different',...change};
    attachLegs([row],legs);
    return row;
  }
  const estimate=read([flight]);
  assert.equal(estimate.scheduleLeg,'AUS-LAX');
  assert.equal(estimate.boardLeg,undefined);
  assert.equal(estimate.partnerNumber,undefined);
  assert.equal(read([flight,{...flight,to:'DAL'}]).scheduleLeg,undefined);
  assert.equal(read([outbound]).scheduleLeg,undefined);
  assert.equal(read([flight],{at:now-31*60000}).scheduleLeg,undefined);
  assert.equal(read([flight],{type:'B737'}).scheduleLeg,undefined);
  const regional={...outbound,ident:'AA3742',operator:'AA',type:'E75L'};
  const envoy={ident:'ENY3742',type:'E75S',trackId:outbound.registration};
  assert.equal(read([regional],envoy).boardLeg,'AUS-LAX');
  assert.equal(read([regional],{...envoy,ident:'EDV3742'}).boardLeg,undefined);
  assert.equal(read([regional],{...envoy,trackId:'other'}).boardLeg,undefined);
});

test('through arrivals preserve the stand and next flight without using feed order as the origin',()=>{
  const stops=[arrival,{...arrival,from:'SEA'}];
  for(const arrivals of [stops,[...stops].reverse()]){
    const active=events({arrivals});
    const [e]=attachGates({aircraft:[]},active).stands;
    assert.equal(e.from,undefined);
    assert.deepEqual(e.boardOptions.sort(),['DEN-AUS','SEA-AUS']);
    assert.equal(e.outboundTo,'LAX');
    const row={ident:'SWA123',type:'B738',alt:'ground',knots:0,at:now};
    attachGates({aircraft:[row]},active);
    assert.deepEqual(row.boardOptions,e.boardOptions);
    assert.equal(row.from,undefined);
  }
});
