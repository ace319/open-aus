import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window={AUS:{}};
await import('../airport/route-data.js');
await import('../airport/live.js');
const {routeData,live:{routeFor}}=window.AUS;
const at=Date.parse('2026-12-27T20:44:21Z');
const row={ident:'UAL334',type:'B739',alt:3650,climb:960,knots:253,track:77,at};

test('the offline route extract contains adjacent Austin legs and separate crossings',()=>{
  assert.match(routeData.date,/^\d{4}-\d{2}-\d{2}$/);
  for(const [id,legs] of Object.entries(routeData.legs)){
    assert.match(id,/^[A-Z]{3}\d{1,4}[A-Z]?$/);
    for(const leg of legs){
      const [a,b]=leg.split('-');
      assert.ok((a==='AUS')!==(b==='AUS'));
      assert.ok(routeData.cities[a] && routeData.cities[b]);
    }
  }
  for(const legs of Object.values(routeData.crossings)){
    for(const [leg,heading] of legs){
      const [a,b]=leg.split('-');
      assert.ok(a!=='AUS' && b!=='AUS' && routeData.cities[a] && routeData.cities[b]);
      assert.ok(heading>=0 && heading<360);
    }
  }
});

test('matches the exact operating flight and only the adjacent leg of a through service',()=>{
  assert.equal(routeFor(row).cities,'Austin (AUS) → Houston (IAH)');
  assert.equal(routeFor({...row,ident:'DAL2671',climb:-512}).codes,'SLC → AUS');
  assert.equal(routeFor({...row,ident:'ZZZ334'}),undefined);
  assert.equal(routeFor({...row,ident:'UAL334A'}),undefined);
  assert.equal(routeFor({...row,climb:-900}),undefined);
  assert.equal(routeFor({...row,alt:32000}),undefined);
  assert.equal(routeFor({...row,ident:'SKW5803',climb:-600},{},{airport:'LAX'}),undefined);
});

test('round trips keep both cities without guessing a direction at the gate',()=>{
  const ground={ident:'ENY3742',type:'E75L',alt:'ground',at};
  assert.equal(routeFor(ground).uncertain,true);
  assert.match(routeFor(ground).codes,/↔/);
  assert.equal(routeFor(ground,{takeoff:{}}).codes,'AUS → DFW');
  assert.equal(routeFor({...ground,boardGate:'24'}).codes,'DFW → AUS');
  assert.equal(routeFor({...ground,alt:1800,climb:-500}).codes,'DFW → AUS');
  assert.equal(routeFor({...ground,alt:1800,climb:500}).codes,'AUS → DFW');
});

test('a dated schedule is limited to its service window and aircraft type',()=>{
  const flight={ident:'SWA878',type:'B737',alt:'ground',at};
  assert.equal(routeFor(flight).codes,'AUS → CVG');
  assert.equal(routeFor({...flight,at:at+86400000}).codes,'AUS → CVG');
  assert.equal(routeFor({...flight,at:at+2*86400000}),undefined);
  assert.equal(routeFor({...flight,type:'B38M'}),undefined);
  assert.equal(routeFor({...flight,boardGate:'1'}),undefined);
});

test('a previous gate event does not turn a new callsign into an arrival',()=>{
  const ground={alt:'ground',at:at+86400000,boardGate:'33',gateSource:'WebFIDS'};
  const aa={...ground,ident:'AAL2428',type:'A321'};
  assert.equal(routeFor(aa).codes,'AUS → PHX');
  assert.equal(routeFor({...aa,scheduleLeg:'AUS-PHX'}).board,false);
  assert.equal(routeFor({...aa,scheduleLeg:'AUS-PHX'}).scheduled,true);
  assert.equal(routeFor({...aa,scheduleLeg:'AUS-PHX'},{exit:true}),undefined);
  const wn={...ground,ident:'SWA878',type:'B737',boardGate:'18',boardOptions:['AUS-MCO','AUS-BNA','AUS-CVG']};
  assert.equal(routeFor(wn).to,'CVG');
  assert.equal(routeFor({...wn,boardOptions:['AUS-MCO','AUS-BNA']}),undefined);
  const flying={ident:'SWA2285',alt:5325,climb:4160,type:'B38M',at:ground.at,boardOptions:['AUS-MDW','AUS-MEM']};
  assert.equal(routeFor(flying).codes,'AUS → MEM');
  assert.equal(routeFor({...flying,type:'B738'}).codes,'AUS → MEM');
  assert.equal(routeFor({...flying,climb:-900}),undefined);
  assert.equal(routeFor({...flying,at:ground.at+86400000}),undefined);
});

test('descending crossings below 18000 feet require a known nonlocal service and measured track',()=>{
  const crossing={ident:'AAL1961',alt:16250,climb:-1856,knots:330,track:219,at};
  assert.equal(routeFor(crossing).codes,'DFW → SAT');
  for(const change of [{alt:9000},{track:180},{track:null,heading:227},{knots:230}])
    assert.equal(routeFor({...crossing,...change}),undefined);
});

test('overflights require a plausible crossing course, altitude and speed',()=>{
  const flight={ident:'FFT4131',alt:32000,track:279.64,knots:370,at};
  assert.equal(routeFor(flight).codes,'IAH → LAS');
  assert.ok(routeFor(flight).overflight);
  for(const change of [{track:99},{alt:'ground'},{track:undefined},{knots:100}])
    assert.equal(routeFor({...flight,...change}),undefined);
});

test('padded numbers preserve carriers and suffixes and never match a partial number',()=>{
  assert.equal(routeFor({...row,ident:'UAL0334'}).codes,'AUS → IAH');
  assert.equal(routeFor({...row,ident:'UAL0334A'}),undefined);
  assert.equal(window.AUS.live.flightKey('wn 0087a'),'WN87A');
  assert.equal(window.AUS.live.flightKey('F90123'),'F9123');
  assert.equal(window.AUS.live.flightKey('9E0042'),'9E42');
});

test('a through flight shows possible local legs until direction is supported',()=>{
  const flight={ident:'AAL427',type:'B738',alt:'ground',at};
  const options=routeFor(flight);
  assert.ok(options.uncertain && options.alternatives);
  assert.equal(options.codes,'DFW → AUS or AUS → LAX');
  assert.equal(routeFor(flight,{exit:true}).codes,'DFW → AUS');
  assert.equal(routeFor(flight,{takeoff:{}}).codes,'AUS → LAX');
  assert.equal(routeFor(flight,{takeoff:{},exit:true}),undefined);
  const plane={prior:{reportedGround:true,t:at-15000},landedAt:at-120000};
  assert.equal(routeFor(flight,{plane}).codes,'DFW → AUS');
  assert.equal(routeFor(flight,{plane,takeoff:{}}).codes,'AUS → LAX');
  assert.ok(routeFor(flight,{plane:{...plane,landedAt:at-16*60000}}).uncertain);
  assert.ok(routeFor(flight,{plane:{...plane,prior:{reportedGround:true,t:at-360000}}}).uncertain);
});

const evening=Date.parse('2026-12-27T19:36:00-06:00');
test('SWA285 has its Burbank leg on the correct Austin service dates only',()=>{
  const flight={ident:'SWA0285',type:'B738',alt:'ground',at:evening};
  assert.equal(routeFor(flight).cities,'Austin (AUS) → Burbank (BUR)');
  assert.equal(routeFor(flight,{takeoff:{}}).codes,'AUS → BUR');
  assert.equal(routeFor(flight,{exit:true}),undefined);
  assert.equal(routeFor({...flight,at:evening+86400000}).codes,'AUS → BUR');
  for(const change of [{ident:'SWA285A'},{type:'B737'},{at:evening-86400000},
    {at:evening+4*86400000},{at:evening+3600000},{alt:35000,track:270,knots:400}]){
    assert.equal(routeFor({...flight,...change}),undefined);
  }
});

test('SWA8824 shows Bradley to Austin only for the December 28 arrival',()=>{
  const arrival={ident:'SWA8824',type:'B38M',at:1798498291909,alt:'ground',knots:13.8};
  const match=routeFor(arrival,{},undefined,'arrival');
  assert.equal(match.cities,'Hartford / Bradley (BDL) → Austin (AUS)');
  assert.equal(match.scheduled,true);
  assert.equal(routeFor({...arrival,type:'B738'}).codes,'BDL → AUS');
  assert.equal(routeFor({...arrival,at:arrival.at+86400000}),undefined);
  assert.equal(routeFor({...arrival,alt:2400,climb:850}),undefined);
  assert.equal(routeFor({...arrival,boardLeg:'DAL-AUS'}).from,'DAL');
});

test('SWA381 keeps Midway during the delayed Austin departure without following the onward leg',()=>{
  const at=Date.parse('2026-12-27T20:34:12.942-06:00');
  const flight={ident:'SWA381',type:'B738',alt:'ground',at};
  const route=routeFor(flight,{takeoff:{}});
  assert.equal(route.cities,'Austin (AUS) → Chicago Midway (MDW)');
  assert.equal(route.scheduled,true);
  assert.equal(routeFor({...flight,ident:'SWA0381',at:evening-11*60000}).codes,'AUS → MDW');
  assert.equal(routeFor({...flight,alt:2400,climb:1300,at:at+180000}).to,'MDW');
  assert.equal(routeFor({...flight,type:'B737',at:evening+86400000}).to,'MDW');
  assert.equal(routeFor({...flight,type:'B38M',at:evening+3*86400000}).to,'MDW');
  assert.equal(routeFor(flight,{exit:true}),undefined);
  for(const change of [{at:at+86400000},{at:at+2*3600000},{type:'B38M'},
    {ident:'SWA381A'},{alt:35000,track:30,knots:400},{alt:2400,climb:-900}]){
    assert.equal(routeFor({...flight,...change}),undefined);
  }
});

test('AAL596 shows Dallas-Fort Worth while taxiing for the delayed Dec 27 departure',()=>{
  const at=Date.parse('2026-12-27T20:55:34.803-06:00');
  const flight={ident:'AAL596',type:'A319',alt:'ground',knots:25.5,heading:180,at};
  const route=routeFor(flight);
  assert.equal(route.cities,'Austin (AUS) → Dallas-Fort Worth (DFW)');
  assert.equal(route.scheduled,true);
  assert.equal(routeFor({...flight,ident:'AAL0596'},{takeoff:{}}).codes,'AUS → DFW');
  assert.equal(routeFor({...flight,at:at+180000,alt:2500,climb:1300}).to,'DFW');
  assert.equal(routeFor(flight,{exit:true}),undefined);
  for(const change of [{at:at+86400000},{at:at-4*3600000},{type:'A321'},{ident:'AAL596A'},
    {alt:30000,knots:400,track:10},{alt:1800,climb:-600}]){
    assert.equal(routeFor({...flight,...change}),undefined);
  }
});

test('the 36R queue shows Provo and San Diego without relabeling the earlier Washington leg',()=>{
  const allegiant={ident:'AAY3215',type:'A320',at:1798427377600,alt:'ground',knots:21.5};
  const southwest={ident:'SWA2756',type:'B38M',at:1798427376030,alt:'ground',knots:0};
  for(const [flight,city] of [[allegiant,'Provo (PVU)'],[southwest,'San Diego (SAN)']]){
    const route=routeFor(flight);
    assert.equal(route.cities,'Austin (AUS) → '+city);
    assert.ok(route.scheduled && !route.uncertain);
    assert.equal(routeFor({...flight,alt:2500,climb:1250,at:flight.at+180000}).to,route.to);
    assert.ok(!routeFor({...flight,at:flight.at+86400000})?.scheduled);
  }
  assert.equal(routeFor({...southwest,at:evening,alt:1600,climb:-700}).codes,'DCA → AUS');
  assert.ok(routeFor({...southwest,at:evening}).uncertain);
  assert.equal(routeFor({...allegiant,type:'A319'}),undefined);
});

test('evening reports resolve the adjacent leg, including a return missing from standing data',()=>{
  const ground={alt:'ground',at:evening};
  const through={...ground,ident:'SWA1314',type:'B737'};
  assert.equal(routeFor(through).codes,'JAX → AUS or AUS → LAS');
  assert.equal(routeFor({...through,alt:1025,climb:-704}).codes,'JAX → AUS');
  assert.equal(routeFor(through,{takeoff:{}}).codes,'AUS → LAS');
  assert.equal(routeFor({...ground,ident:'SWA459',type:'B738'}).codes,'BNA → AUS');
  assert.equal(routeFor({...ground,ident:'SKW9915',type:'CRJ7'}).codes,'AUS → ORD');
  const delta={...ground,ident:'DAL1491',type:'A321',alt:3200,climb:1088};
  assert.equal(routeFor(delta).codes,'AUS → ATL');
  assert.equal(routeFor({...delta,climb:-1088,at:evening-80*60000}).codes,'ATL → AUS');
});

test('dated crossings require the right heading and never create a local ground flight',()=>{
  for(const [ident,type,track,leg] of [['UAL2406','B39M',279.6,'IAH → LAS'],['SWA4274','B38M',279.44,'TPA → PHX']]){
    const flight={ident,type,track,knots:445,alt:32000,at:evening};
    assert.equal(routeFor(flight).codes,leg);
    assert.equal(routeFor({...flight,track:99}),undefined);
    assert.equal(routeFor({...flight,alt:'ground'}),undefined);
    assert.equal(routeFor({...flight,at:evening+86400000}),undefined);
  }
});

test('use an arrival board origin or supported partner airport when a standing route is missing',()=>{
  const flight={ident:'SKW9998',type:'E75L',alt:'ground',at:evening};
  assert.equal(routeFor(flight,{}, {brand:'united'}),undefined);
  const partner={brand:'united',airport:'SFO'};
  assert.equal(routeFor(flight,{},partner).uncertain,true);
  assert.equal(routeFor(flight,{exit:true},partner).codes,'SFO → AUS');
  const arrival={...flight,boardGate:'22',from:'DEN',gateSource:'WebFIDS'};
  assert.equal(routeFor(arrival).codes,'DEN → AUS');
  assert.equal(routeFor(arrival).board,true);
});

test('delayed departures, adjacent stops, midnight and the right day override stale standing data',()=>{
  for(const [ident,type,clock,expected] of [
    ['SWA1314','B737','27T21:16','AUS → LAS'],['SWA418','B738','27T21:15','AUS → RDU'],
    ['AAL1747','A319','27T21:15','AUS → MIA'],['SWA4741','B38M','27T21:15','LAX → AUS'],
    ['SWA385','B737','27T23:03','AUS → HRL'],['SWA431','B38M','28T02:08','LAS → AUS'],
    ['SWA484','B38M','28T07:50','BNA → AUS'],['SKW3669','E75S','27T22:16','DEN → AUS']
  ]){
    const flight={ident,type,at:Date.parse('2026-12-'+clock+':00-06:00'),alt:'ground'};
    assert.equal(routeFor(flight).codes,expected);
    assert.ok(!routeFor({...flight,at:flight.at+86400000})?.scheduled);
  }
  const turnaround={ident:'AAL1747',type:'A319',alt:'ground',at:Date.parse('2026-12-27T20:20:00-06:00')};
  assert.equal(routeFor(turnaround,{exit:true}).codes,'MIA → AUS');
  assert.ok(routeFor(turnaround).uncertain);
  assert.equal(routeFor({...turnaround,at:turnaround.at+47*60000}).codes,'AUS → MIA');
  const flight={ident:'SWA447',type:'B737',alt:'ground',at:Date.parse('2026-12-27T21:50:00-06:00')};
  assert.equal(routeFor(flight,{exit:true}).codes,'SLC → AUS');
  assert.equal(routeFor(flight,{takeoff:{}}).codes,'AUS → MCI');
  assert.ok(routeFor(flight).uncertain);
  assert.equal(routeFor({...flight,boardLeg:'AUS-LAX'}).codes,'AUS → LAX');
  assert.equal(routeFor({...flight,boardLeg:'AUS-LAX'},{exit:true}),undefined);
});

test('heading alone requires a narrow match to one crossing at cruise speed',()=>{
  const flight={ident:'ASH4001',type:'E75L',alt:34000,heading:279,knots:336,at};
  assert.equal(routeFor(flight).codes,'IAH → MAF');
  for(const changes of [{knots:250},{heading:265},{heading:null},{track:70}])
    assert.equal(routeFor({...flight,...changes}),undefined);
});

test('through arrivals and departures show the stop next to Austin on December 28',()=>{
  for(const [ident,type,time,options,expected] of [
    ['SWA3572','B737','14:21',['SMF-AUS','PSP-AUS'],'PSP → AUS'],
    ['SWA3530','B738','14:32',['TUL-AUS','PHX-AUS'],'TUL → AUS'],
    ['SWA429','B737','14:36',['AUS-SAN','AUS-SJC'],'AUS → SJC'],
    ['SWA399','B38M','15:05',['AUS-STL','AUS-OMA'],'AUS → OMA'],
    ['SWA2360','B737','14:35',['AUS-LBB','AUS-DAL'],'AUS → DAL']
  ]){
    const flight={ident,type,alt:'ground',at:Date.parse('2026-12-28T'+time+':00-06:00')};
    for(const boardOptions of [options,[...options].reverse()]){
      const route=routeFor({...flight,boardOptions});
      assert.equal(route.codes,expected);
      assert.equal(route.board,false);
    }
  }
  const envoy={ident:'ENY4162',type:'E75L',alt:30000,at:Date.parse('2026-12-28T14:34:00-06:00'),knots:478,track:174};
  assert.equal(routeFor(envoy).codes,'DFW → MFE');
  assert.equal(routeFor({...envoy,track:354}),undefined);
  const west={...envoy,ident:'SWA873',type:'B737',track:283};
  assert.equal(routeFor(west).codes,'HOU → ELP');
  assert.equal(routeFor({...west,alt:'ground'}),undefined);
});

test('AS1400 shows the scheduled destination without inventing an Austin leg',()=>{
  const row={ident:'ASA1400',type:'B39M',alt:'ground',at:Date.parse('2026-12-28T14:42:00-06:00')};
  const route=routeFor(row);
  assert.equal(route.cities,'Seattle (SEA) → Cancún (CUN)');
  assert.ok(route.itinerary && route.scheduled && !route.board);
  assert.equal(routeFor({...row,alt:1230,climb:1300},{takeoff:{}}).to,'CUN');
  assert.equal(routeFor({...row,boardLeg:'AUS-SEA'}).codes,'AUS → SEA');
  for(const change of [{at:row.at+86400000},{alt:35000},{type:'B738'},{ident:'ASA1400A'}])
    assert.equal(routeFor({...row,...change})?.itinerary,undefined);
});
