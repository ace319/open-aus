import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {feeds} from './feeds.mjs';
import {gateEvents} from './gates.mjs';
import {parseBoard} from './webfids.mjs';
globalThis.window={};
for(const name of ['data','field','kit','tracking','live']) await import('../airport/'+name+'.js');
await import('../plane/aircraft.js');
for(const type of ['b737','a320','a220','e175','crj','b767','widebody','bizjet','c208','aus-airlines','specials'])
  await import('../plane/types/'+type+'.js');
const {AUS,FLEET}=window;
const now=Date.parse('2026-12-28T01:00:00Z');
const row={flight:'SWA443',r:'N8655D',t:'B738',seen_pos:1,gs:0,lat:30.2,lon:-97.67,alt_baro:'ground'};
function read(changes){
  return feeds.traffic.parse(JSON.stringify({now,ac:[{...row,...changes}]}),now).aircraft[0];
}
test('each documented airframe matches a unique design and retains the airline and cabin',async()=>{
  const sources=await readFile(new URL('../docs/SOURCES.md',import.meta.url),'utf8');
  const entries=sources.split('## Special aircraft paint')[1].matchAll(/\| (\w+) \| (N\w+) \| \[(.*?)\]/g);
  const seen=new Set();
  for(const [,airline,r,label] of entries){
    const flight=window.AUS_PASSENGER_AIRLINES[airline.toLowerCase()].icao+'123';
    const hits=['B737','B738','B739','B38M','B39M','A320','A321','A20N','A21N'].map(t=>read({r,t,flight})).filter(x=>x.special);
    assert.equal(hits.length,1,r);
    const model=AUS.live.model(hits[0]);
    assert.equal(model.livery,airline.toLowerCase());
    assert.equal(model.special,hits[0].special);
    const paint=FLEET[model.type].liveries[model.special];
    assert.equal(paint.label,label.replace(' (2025)',''));
    assert.ok(paint.fin && paint.body);
    if(airline==='Southwest'){
      // A callsign change must never change the name or tail number on the paint.
      const markings=[],spec=FLEET[model.type];
      paint.titles({
        spec:{...spec,doors:[]},L:spec.length,onSide(){},
        text(side,x,y,value){markings.push([side,value]);}
      });
      for(const value of [r,r==='N872CB'?'Colleen Barrett':label]){
        assert.deepEqual(markings.filter(([,text])=>text===value),[[-1,value],[1,value]]);
      }
    }
    assert.ok(!JSON.stringify(hits).includes(r));
    seen.add(model.special);
  }
  assert.equal(seen.size,34);
});
test('WebFIDS preserves the carousel while identifying the Kraken MAX 9',()=>{
  const xml='<data><flight><flightNumber>AS374</flightNumber><TYP>739</TYP><REG>N933AK</REG>'+
    '<stt>2026-12-27T18:55:00</stt><status>Arrived 6:55P</status><gate>32</gate>'+
    '<CTY>SEA</CTY><bags>4</bags></flight></data>';
  const arrivals=parseBoard(xml,true);
  assert.equal(arrivals[0].carousel,4);
  assert.equal(arrivals[0].type,'B39M');
  const [event]=gateEvents({status:200,data:{airport:'AUS',fetched:new Date(now).toISOString(),arrivals}},now);
  assert.equal(event.special,'kraken');
});
test('generic board equipment resolves only for the known operator and registration',()=>{
  function arrival(operator,type,registration){
    const gate={ident:operator+'374',operator,type,registration,from:'SEA',to:'AUS',
      gateIn:'32',actualIn:new Date(now-100000).toISOString()};
    return gateEvents({status:200,data:{airport:'AUS',fetched:new Date(now).toISOString(),arrivals:[gate]}},now)[0];
  }
  for(const [operator,generic,tail,exact,key] of [
    ['AS','B739','N933AK','B39M','kraken'],['F9','A320','N330FR','A20N','junior'],
    ['F9','A321','N680FR','A21N','spirit'],['WN','B738','N872CB','B38M','canyon-blue']
  ]){
    const event=arrival(operator,generic,tail);
    assert.equal(event.type,exact);
    assert.equal(AUS.live.model(event).special,key);
    assert.ok(!JSON.stringify(event).includes(tail));
    for(const other of [arrival('UA',generic,tail),arrival(operator,generic,'N123XX')]){
      assert.equal(other.type,generic);
      assert.equal(other.special,undefined);
    }
  }
});
test('Blue Finest follows N531JL across JetBlue flights and gate reports',()=>{
  const jet={flight:'JBU2372',r:'N531JL',t:'A320'};
  for(const flight of ['JBU2372','JBU123']){
    const report=read({...jet,flight});
    assert.equal(AUS.live.model(report).special,'blue-finest');
    assert.doesNotMatch(JSON.stringify(report),/N531JL/);
  }
  assert.equal(read({...jet,r:'N746JB'}).special,'jets');
  for(const change of [{r:''},{r:'N123JB'},{t:'A321'},{flight:'UAL2372'}])
    assert.equal(read({...jet,...change}).special,undefined);
  const gate={ident:'B62371',operator:'B6',type:'A320',registration:jet.r,
    from:'FLL',to:'AUS',gateIn:'7',actualIn:new Date(now-100000).toISOString()};
  const [arrival]=gateEvents({status:200,data:{airport:'AUS',fetched:new Date(now).toISOString(),arrivals:[gate]}},now);
  assert.equal(AUS.live.model(arrival).special,'blue-finest');
  assert.doesNotMatch(JSON.stringify(arrival),/N531JL/);
});
test('special paint follows the aircraft through gate and callsign changes only',()=>{
  for(const flight of ['SWA443','SWA2054']){
    assert.equal(read({flight}).special,'new-mexico');
    assert.equal(read({flight,r:'N9019R',t:'B38M'}).special,'florida');
  }
  for(const change of [{r:''},{r:'N12345'},{flight:'AAL443'},{t:'B737'}])
    assert.equal(read(change).special,undefined);
  assert.equal(AUS.live.model({...read(),special:'twa'}).special,undefined);
  const gate={ident:'WN2054',operator:'WN',registration:row.r,type:row.t,from:'DEN',to:'AUS',
    gateIn:'20',actualIn:new Date(now-100000).toISOString()};
  const [event]=gateEvents({status:200,data:{fetched:new Date(now).toISOString(),airport:'AUS',arrivals:[gate]}},now);
  assert.equal(event.special,'new-mexico');
  assert.equal(AUS.live.model(event).special,'new-mexico');
  assert.doesNotMatch(JSON.stringify(event),/N8655D/);
});

test('the special livery simulation gives each paint a compatible aircraft, gate and round trip',async()=>{
  for(const name of ['traffic','departures','operations']) await import('../airport/'+name+'.js');
  const rows=AUS.specialFlights(FLEET);
  const {park}=AUS.computePark(FLEET,window.Aircraft,rows);
  const runway=AUS.trafficRoute(AUS.field), ops=AUS.operations(runway);
  const paints=Object.values(FLEET).flatMap(spec=>Object.keys(spec.liveries).filter(key=>spec.liveries[key].carrier));
  assert.deepEqual(park.map(p=>p.special).sort(),paints.sort());
  assert.equal(new Set(park.map(p=>p.gate)).size,paints.length);
  for(const p of park){
    assert.equal(p.spec.liveries[p.special].carrier,p.livery);
    assert.ok(ops.flight(p).to && ops.flight(p,true).from,p.special);
    assert.ok(AUS.departures.route(p,runway) && ops.arrival(p),p.special);
  }
  assert.ok(AUS.plan.every(p=>!p.special));
});
