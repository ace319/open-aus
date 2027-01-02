import test from 'node:test';
import assert from 'node:assert/strict';
import {feeds,readFeed} from './feeds.mjs';
import {route} from './board.mjs';
import commercial from '../airport/commercial.js';

const now=Date.parse('2026-12-24T18:15:11Z');
const xml=body=>'<AIRPORT_STATUS_INFORMATION><Update_Time>Thu Dec 24 18:15:02 2026 GMT</Update_Time>'+body+'</AIRPORT_STATUS_INFORMATION>';
const weather=r=>JSON.stringify([{icaoId:'KAUS',obsTime:now/1000,...r}]);
const fixtures={atis:JSON.stringify([{airport:'KAUS',datis:'AUS ATIS INFO J 1753Z. ARRIVALS RWY 18L. DEPARTING 18R.',updatedAt:new Date(now).toISOString()}]),weather:weather({temp:7.8}),status:xml(''),traffic:JSON.stringify({now,ac:[]})};
function store(){
  const map=new Map();
  return {get:k=>map.get(k),put:(k,v)=>map.set(k,v)};
}
for(const [name,spec] of Object.entries(feeds)){
  const key=name.toUpperCase()+'_DAILY_LIMIT';
  const env={[key]:'1'};
  const req=method=>new Request('https://example.org/api/aus-'+name+'?refresh=1',{method});
  test(name+' routes default off and use a single isolated cache',()=>{
    assert.equal(route(req('HEAD'),{}).headers.get('X-AUS-'+name),'paused');
    assert.equal(route(req('HEAD'),env).headers.get('X-AUS-'+name),'enabled');
    assert.equal(route(req('POST'),env).status,405);
    assert.equal(route(req('GET'),{}).status,503);
    const BOARD={getByName(id){assert.equal(id,name); return {fetch:url=>url}}};
    assert.equal(route(req('GET'),{...env,BOARD}),'https://board.internal/'+name);
  });
  test(name+' shares results until expiry, then enforces its daily cap',async()=>{
    const kv=store();
    let calls=0;
    const load=async (url,init)=>{
      assert.equal(url,spec.url);
      assert.equal(init.redirect,'manual');
      assert.deepEqual(Object.keys(init.headers),['User-Agent']);
      calls++;
      return new Response(fixtures[name]);
    };
    const read=t=>readFeed(kv,env,name,now+t,load);
    assert.equal((await read(0)).status,200);
    assert.equal((await read(spec.ttl*1000-1)).status,200);
    assert.equal((await read(spec.ttl*1000)).status,429);
    assert.equal(calls,1);
    assert.equal((await readFeed(kv,{},name,now+10,load)).status,503);
  });
  test(name+' caches outages and respects Retry-After',async()=>{
    const kv=store();
    let calls=0;
    const read=t=>readFeed(kv,{[key]:'8'},name,now+t*1000,async()=>{
      calls++;
      return new Response('private error details',{status:calls===1?429:500,headers:{'Retry-After':calls===1?'900':'0'}});
    });
    const r=await read(0);
    assert.equal(r.status,429);
    assert.equal(r.headers.get('Retry-After'),'900');
    assert.doesNotMatch(await r.text(),/private/);
    assert.equal((await read(899)).status,429);
    assert.equal((await read(900)).status,502);
    assert.equal((await read(900+spec.failure-1)).status,502);
    assert.equal(calls,name==='weather'?3:2);
  });
}
test('only unambiguous airline positions are returned, with no stable aircraft identifiers',()=>{
  const base={flight:' SWA100 ',hex:'ab1234',r:'N12345',t:'B738',seen_pos:2,gs:1,track:181,alt_baro:'ground',lat:30.2,lon:-97.67};
  const ac=[{}, {flight:'N12345'}, {flight:'AAL202',r:'AAL-202'}, {flight:'DAL123',dbFlags:8},
    {flight:'UAL123',lat:30.27},{flight:'SWA101',t:'GLF5'}, {flight:'SWA102',seen_pos:31},
    {flight:''},{flight:'NOT123'}, {flight:'AAL12'}, {flight:'AAL12'}, {flight:'DAL42',gs:null}].map(row=>({...base,...row}));
  const data=feeds.traffic.parse(JSON.stringify({ac,now}),now);
  assert.deepEqual(data.aircraft,[{ident:'SWA100',type:'B738',lat:30.2,lon:-97.67,alt:'ground',at:now-2000,knots:1,heading:181,track:181}]);
  assert.doesNotMatch(JSON.stringify(data),/N12345|ab1234|hex|registration/);
  assert.throws(()=>feeds.traffic.parse(JSON.stringify({ac,now}),now+31000));
});
test('FAA distinguishes AUS arrival, departure, closure and ground restrictions from other airports',()=>{
  const jfk='<Ground_Delay><ARPT>JFK</ARPT><Avg>1 hour</Avg></Ground_Delay>';
  assert.deepEqual(feeds.status.parse(xml(jfk),now).austin,[]);
  const both='<Delay><ARPT>AUS</ARPT><Reason>Wind &amp; rain</Reason><Arrival_Departure Type="Departure"><Min>16 minutes</Min><Max>30 minutes</Max></Arrival_Departure><Arrival_Departure Type="Arrival"><Trend>Increasing</Trend></Arrival_Departure></Delay>';
  const d=feeds.status.parse(xml(jfk+both+'<Airport><ARPT>KAUS</ARPT><Reopen>16:00</Reopen></Airport><Ground_Stop><ARPT>AUS</ARPT></Ground_Stop>'),now);
  assert.equal(d.entries.length,5);
  assert.deepEqual(d.austin.map(e=>e.kind),['Departure delays','Arrival delays','Closure advisory','Ground stop']);
  assert.equal(d.austin[0].reason,'Wind & rain');
  assert.equal(d.austin[0].max,'30 minutes');
  assert.equal(d.austin[2].reopen,'16:00');
  assert.throws(()=>feeds.status.parse('<html>error</html>',now));
  assert.throws(()=>feeds.status.parse(xml(''),now+1800000));
});
test('KAUS extracts clear sky, variable wind, overcast and fog without forwarding station metadata',()=>{
  const parse=r=>feeds.weather.parse(weather(r),now);
  const clear=parse({visib:'10+',wdir:'VRB',wspd:3,lat:30.183});
  assert.equal(clear.wdir,'VRB');
  assert.equal(clear.lat,undefined);
  assert.deepEqual(clear.clouds,[]);
  const fog=parse({visib:'0.25',clouds:[{cover:'OVC',base:300,other:'ignore'}],wxString:'FG'});
  assert.deepEqual(fog.clouds,[{cover:'OVC',base:300}]);
  assert.equal(fog.visib,'0.25');
  assert.throws(()=>parse({icaoId:'KJFK'}));
  assert.throws(()=>parse({obsTime:now/1000-7300}));
});
globalThis.window={AUS:{commercial}};
await import('../plane/aircraft.js');
for(const type of ['b737','a320','a220','e175','crj','b767','widebody','bizjet','c208','aus-airlines']) await import('../plane/types/'+type+'.js');
await import('../airport/glide.js');
await import('../airport/live.js');
test('airline, projection and altitude match the given report with no assumed gate',()=>{
  const live=window.AUS.live;
  const row={ident:'SWA100',type:'B738',alt:1542,heading:90,knots:180,at:now,lat:30.2,lon:-97.66};
  const model=live.model(row);
  assert.equal(model.livery,'southwest');
  assert.equal(live.model({...row,ident:'AAL100'}).livery,'american');
  assert.equal(live.model({...row,ident:'UAL100'}).livery,'united');
  assert.equal(live.model({...row,ident:'SKW100',type:'E75L'}).livery,'skywest');
  for(const [ident,expected,number] of [['SKW5803','united','UA5803'],['SKW3831','delta','DL3831'],['SKW3960','delta','DL3960']]){
    const model=live.model({...row,ident,type:'E75L'});
    assert.equal(model.livery,expected);
    assert.equal(model.partner.number,number);
    assert.equal(model.operator,'SkyWest');
    assert.equal(live.model({...row,ident,type:'CRJ7'}).livery,'skywest');
    assert.equal(live.model({...row,ident,type:'E75L',at:Date.UTC(2027,4,1)}).livery,'skywest');
  }
  const plane={...model,group:{position:{set(){}},rotation:{}},setGear(down){this.gear=down}};
  const kit={fromLatLon:()=>[42,55]};
  live.position(plane,row,kit);
  assert.equal(plane.pose.height,304.8);
  assert.equal(plane.pose.yaw,0);
  assert.equal(plane.gear,false);
  live.position(plane,{...row,alt:'ground',knots:0},kit);
  assert.equal(plane.pose.x,42);
  assert.equal(plane.pose.z,55);
  assert.equal(plane.flight.gate,undefined);
  assert.equal(plane.gear,true);
});
test('SkyWest 3301 shows Alaska on the dated Austin to San Diego E175 service without a board match',()=>{
  const {live}=window.AUS;
  const flight={ident:'SKW3301',type:'E75L',alt:'ground',at:Date.parse('2027-01-01T20:17:00-06:00')};
  for(const extra of [{},{type:'E75S',alt:4300},{type:'E175',at:Date.parse('2027-02-09T20:30:00-06:00')}]){
    const plane=live.model({...flight,...extra});
    assert.equal(plane.livery,'alaska');
    assert.equal(plane.partner.number,'AS3301');
    assert.equal(live.flightName(plane.partner.number).name,'Alaska 3301');
    assert.equal(plane.partner.callsign,'SKW3301');
    assert.equal(plane.partner.airport,'SAN');
    assert.equal(plane.operator,'SkyWest');
  }
  for(const extra of [{type:'CRJ7'},{boardLeg:'AUS-DEN'},{scheduleLeg:'SAN-AUS'},
    {from:'SEA',to:'AUS'},{alt:31000},{paintHint:'delta'},{at:Date.parse('2027-02-11T13:00Z')}]){
    assert.equal(live.model({...flight,...extra}).livery,'skywest');
  }
});
test('weather falls back to NWS, converts units and counts both attempts',async()=>{
  const kv=store();
  const report={station:'https://api.weather.gov/stations/KAUS',timestamp:new Date(now).toISOString(),
    temperature:{value:12},windSpeed:{unitCode:'wmoUnit:km_h-1',value:18.52},visibility:{unitCode:'wmoUnit:m',value:1609.344},
    cloudLayers:[{amount:'BKN',base:{unitCode:'wmoUnit:m',value:304.8}}]};
  const result=await readFeed(kv,{WEATHER_DAILY_LIMIT:4,ADSB_LOL_API_KEY:'mock'},'weather',now,async(url,opts)=>{
    assert.equal(opts.headers['x-api-key'],undefined);
    return url===feeds.weather.url?new Response(null,{status:503}):Response.json({properties:report});
  });
  const data=await result.json();
  assert.equal(data.source,'National Weather Service');
  assert.equal(data.wspd,10);
  assert.equal(data.visib,'1');
  assert.equal(data.clouds[0].base,1000);
  assert.equal(kv.get('budget').used,2);
});
test('optional aircraft key goes only to adsb.lol and never enters the response',async()=>{
  const r=await readFeed(store(),{TRAFFIC_DAILY_LIMIT:'1',ADSB_LOL_API_KEY:'test-only'},'traffic',now,async(url,opts)=>{
    assert.equal(new URL(url).host,'api.adsb.lol');
    assert.equal(opts.headers['x-api-key'],'test-only');
    return new Response(fixtures.traffic);
  });
  assert.equal(r.status,200);
  assert.doesNotMatch(await r.text(),/test-only/);
});
test('hidden tabs stop polling, live reports update the selected flight and an outage keeps the last ones for half an hour',async t=>{
  const {AUS}=window;
  const view=Object.create(null);
  let visibility;
  const calls=[],positions=new Map(),removed=[],notices=[];
  let broken=false,row={ident:'SWA108',type:'B738',alt:'ground',heading:90,knots:0,at:now,lat:30.2,lon:-97.66};
  t.mock.timers.enable({apis:['Date','setTimeout'],now});
  const oldFetch=globalThis.fetch;
  globalThis.document={
    hidden:true,
    querySelector(s){return view[s]??={};},
    addEventListener(name,fn){
      assert.equal(name,'visibilitychange');
      const prev=visibility;
      visibility=()=>{prev?.();fn()};
    }
  };
  t.after(()=>{globalThis.fetch=oldFetch;delete globalThis.document});
  globalThis.fetch=async url=>{
    const name=url.split('aus-').at(-1);
    calls.push(name);
    if (name==='traffic' && broken) return new Response(null,{status:429,headers:{'Retry-After':'700'}});
    const data={
      traffic:{asOf:Date.now(),aircraft:[row]},
      weather:{obsTime:Date.now()/1000,clouds:[],source:'Aviation Weather Center'},
      status:{asOf:Date.now(),austin:[]}
    }[name];
    const seconds=name==='traffic' ? (row.knots>0?30:15) : feeds[name].ttl;
    return Response.json({...data,fetched:Date.now(),nextRefresh:Date.now()+seconds*1000});
  };
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  AUS.live.start({
    live:true,weather(){},draw(){},release(){},
    kit:{fromLatLon:(lat,lon)=>[lat,lon]},fleet:{add(){}},
    build:()=>({group:{position:{set(){}},rotation:{}},setGear(){}}),
    ui:{arrive(p){positions.set(p.flight.ident,p)},retire(p){removed.push(p);positions.delete(p.flight.ident)},updateReports(){},notice(text){if(text||notices.length)notices.push(text)}}
  });
  assert.deepEqual(calls,[]);
  document.hidden=false;
  visibility();
  await flush();
  assert.deepEqual(calls,['weather','status','traffic']);
  const original=positions.get(row.ident);
  assert.ok(original);
  assert.match(view['#ui [data-reported]'].textContent,/Next check .*15 s/);
  row={...row,lat:30.204,knots:10};
  t.mock.timers.tick(14900);
  await flush();
  assert.equal(calls.length,3);
  t.mock.timers.tick(300);
  await flush();
  assert.match(view['#ui [data-reported]'].textContent,/Next check .*30 s/);
  assert.equal(positions.get(row.ident),original);
  assert.equal(original.pose.x,30.204);
  assert.equal(original.pose.phase,'Taxiing');
  document.hidden=true;
  visibility();
  t.mock.timers.tick(610000);
  await flush();
  assert.equal(calls.length,4);
  broken=true;
  document.hidden=false;
  visibility();
  await flush();
  assert.equal(positions.get(row.ident),original,'one failed check keeps the aircraft');
  assert.match(view['#ui [data-reported]'].textContent,/^1 aircraft · Last report /);
  assert.deepEqual(notices,[]);
  t.mock.timers.tick(181000);
  await flush();
  assert.match(notices.at(-1),/^Live updates have stopped\. .* last reported at /);
  t.mock.timers.tick(1620000);
  await flush();
  assert.equal(positions.size,0);
  assert.equal(removed[0],original);
  broken=false;
  t.mock.timers.tick(700200);
  await flush();
  assert.equal(positions.size,1);
  assert.equal(notices.at(-1),null,'a new report takes the notice away');
});
test('credential errors are reduced to a fixed category without passing through details',async()=>{
  const r=await readFeed(store(),{TRAFFIC_DAILY_LIMIT:1},'traffic',now,async()=>new Response('invalid api key private-value',{status:403}));
  const data=await r.json();
  assert.equal(data.reason,'credential-rejected');
  assert.doesNotMatch(JSON.stringify(data),/private-value/);
});
test('a traffic access refusal suspends requests across tabs for a full day',async()=>{
  let calls=0;
  const kv=store();
  const read=ms=>readFeed(kv,{TRAFFIC_DAILY_LIMIT:480},'traffic',now+ms,async()=>{calls++;return new Response('Access Denied',{status:403})});
  assert.equal((await read(0)).headers.get('Retry-After'),'86400');
  assert.equal((await read(86399000)).headers.get('Retry-After'),'1');
  assert.equal(calls,1);
});

// adsb.lol as it behaved on December 27, 2026: 401 for an unknown key, an answer without one.
function lol(good,keyless){
  const sent=[], kv=store();
  let at=now;
  const report=()=>Response.json({now:at,ac:[{flight:'UAL334',t:'B739',lat:30.19,lon:-97.6575,
    alt_baro:'ground',seen_pos:0,gs:54,track:359}]});
  const load=async(url,{headers})=>{
    if(url!==feeds.traffic.url) throw Error('unexpected '+url);
    const key=headers['x-api-key'];
    sent.push(key||'none');
    return !key?(keyless||report)():key===good?report():new Response('invalid api key',{status:401});
  };
  const read=(key,minute=0,limit=480)=>{
    at=now+minute*60000;
    return readFeed(kv,{TRAFFIC_DAILY_LIMIT:limit,...(key?{ADSB_LOL_API_KEY:key}:{})},'traffic',at,load);
  };
  return {sent,kv,read};
}
test('a refused key is left out for a day while positions carry on without it',async t=>{
  const logged=t.mock.method(console,'error',()=>{});
  const {sent,kv,read}=lol('good');
  const r=await read('stale-key');
  assert.equal(r.status,200);
  assert.equal(r.headers.get('X-AUS-Key'),'refused');
  const text=await r.text();
  assert.equal(JSON.parse(text).keyRefused,true);
  assert.deepEqual(sent,['stale-key','none']);
  assert.equal(kv.get('budget').used,2);
  assert.equal((await read('stale-key',3)).status,200);
  assert.deepEqual(sent.slice(2),['none']);
  assert.equal((await read('stale-key',1440)).status,200);
  assert.deepEqual(sent.slice(3),['stale-key','none']);
  const told=logged.mock.calls.map(c=>c.arguments.join(' ')).join();
  assert.match(told,/ADSB_LOL_API_KEY/);
  const stored=JSON.stringify(['lastReport','anonymousReport','budget'].map(k=>kv.get(k)));
  assert.doesNotMatch(text+told+stored,/stale-key/);
});
test('anonymous success cannot hide a replacement key or enable accelerated polling',async t=>{
  t.mock.method(console,'error',()=>{});
  const {sent,read,kv}=lol('good');
  const anon=await (await read('stale-key')).json();
  assert.equal(anon.keyRefused,true);
  assert.equal(anon.nextRefresh,now+180000);
  assert.equal((await read('stale-key',1)).headers.get('X-AUS-Key'),'refused');
  assert.deepEqual(sent,['stale-key','none']);
  const accepted=await read('good',1);
  assert.equal(accepted.status,200);
  assert.equal(accepted.headers.get('X-AUS-Key'),null);
  const report=await accepted.json();
  assert.equal(report.keyRefused,undefined);
  assert.equal(report.nextRefresh,now+60000+15000);
  assert.deepEqual(sent,['stale-key','none','good']);
  assert.equal(kv.get('budget').used,3);
});
test('replacement keys get a fresh attempt while removing a key preserves anonymous Retry-After',async t=>{
  t.mock.method(console,'error',()=>{});
  const down=()=>new Response(null,{status:429,headers:{'Retry-After':'30000'}});
  for(const next of ['good','']){
    const {sent,read}=lol('good',down);
    const first=await read('stale-key');
    assert.equal(first.status,429);
    assert.equal((await first.json()).reason,'credential-rejected');
    await read('stale-key',10);
    assert.deepEqual(sent,['stale-key','none']);
    const r=await read(next,11);
    assert.deepEqual(sent.slice(2),next?[next]:[]);
    if(!next) assert.equal(r.headers.get('Retry-After'),String(30000-11*60));
    assert.equal(r.status,next?200:429);
    assert.equal(r.headers.get('X-AUS-Key'),null);
    assert.equal((await r.json()).keyRefused,undefined);
  }
});
test('a second invalid key cannot reset an anonymous rate limit',async t=>{
  t.mock.method(console,'error',()=>{});
  const {sent,read}=lol('good',()=>new Response(null,{status:429,headers:{'Retry-After':'600'}}));
  await read('bad');
  const r=await read('also-bad',1);
  assert.equal(r.headers.get('Retry-After'),'540');
  assert.equal(r.headers.get('X-AUS-Key'),'refused');
  assert.deepEqual(sent,['bad','none','also-bad']);
  await read('also-bad',10);
  assert.deepEqual(sent,['bad','none','also-bad','none']);
});
test('a refusal saved by the release before this one does not hold a key back',async()=>{
  const {sent,kv,read}=lol('good');
  kv.put('lastReport',{status:502,data:{error:'Feed unavailable',reason:'credential-rejected'},until:now+86400000,denied:true});
  assert.equal((await read('good')).status,200);
  assert.deepEqual(sent,['good']);
});
test('other refusals are not retried without the key, and the last request of the day is not exceeded',async t=>{
  t.mock.method(console,'error',()=>{});
  let calls=0;
  const r=await readFeed(store(),{TRAFFIC_DAILY_LIMIT:480,ADSB_LOL_API_KEY:'any'},'traffic',now,async()=>{calls++;return new Response('Access Denied',{status:403})});
  assert.equal(r.headers.get('X-AUS-Key'),null);
  assert.equal(calls,1);
  const {sent,read}=lol('good');
  await read('stale-key',0,1);
  assert.deepEqual(sent,['stale-key']);
});
test('the backup carries on for a refused key and still says so',async t=>{
  t.mock.method(console,'error',()=>{});
  const calls=[];
  const load=async(url,{headers})=>{
    calls.push([url,headers['x-api-key']]);
    if(url.endsWith('/v1/me')) return Response.json({limits:{remaining:80}});
    return url===avioURL?new Response(fixtures.traffic):new Response('invalid api key',{status:headers['x-api-key']?401:429});
  };
  const r=await readFeed(store(),withAvio,'traffic',now,load);
  const d=await r.json();
  assert.deepEqual(calls,[[feeds.traffic.url,'test-key'],[feeds.traffic.url,undefined],
    ['https://avioadsb.org/v1/me',undefined],[avioURL,undefined]]);
  assert.equal(d.source,'AvioADSB');
  assert.equal(d.keyRefused,true);
  assert.equal(d.nextRefresh,now+900000);
  assert.equal(r.headers.get('X-AUS-Key'),'refused');
});
test('Activity says when the access key is the problem',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now});
  const originalFetch=globalThis.fetch, label={};
  let refused=true;
  globalThis.document={hidden:false,querySelector:s=>s==='#ui [data-next-live]'?label:{},addEventListener(){}};
  globalThis.fetch=async url=>new Response(null,{status:429,headers:{'Retry-After':'600',
    ...(refused && url.endsWith('aus-traffic')?{'X-AUS-Key':'refused'}:{})}});
  t.after(()=>{globalThis.fetch=originalFetch;delete globalThis.document;});
  window.AUS.live.start({live:false,initial:await window.AUS.live.firstReport(),weather(){}});
  assert.match(label.textContent,/^Live positions unavailable · Access key refused · Retry \d/);
  refused=false;
  window.AUS.live.start({live:false,initial:await window.AUS.live.firstReport(),weather(){}});
  assert.match(label.textContent,/^Live positions unavailable · Retry \d/);
});

const withAvio={TRAFFIC_DAILY_LIMIT:480,AVIOADSB_DAILY_LIMIT:96,ADSB_LOL_API_KEY:'test-key'};
const avioURL='https://avioadsb.org/v1/point/30.1945/-97.6699/15';
test('AvioADSB uses its own cache without sharing the primary credential or private data',async()=>{
  const kv=store(),calls=[];
  kv.put('lastReport',{status:502,data:{reason:'access-denied'},until:now+86400000,denied:true});
  const read=t=>readFeed(kv,withAvio,'traffic',now+t,async(url,{headers})=>{
    assert.equal(headers['x-api-key'],undefined);
    if(url.endsWith('/v1/me')) return Response.json({limits:{remaining:90}});
    calls.push(url);
    const base={hex:'abc123',r:'N1555',lat:30.2,lon:-97.67,gs:15,t:'B738',alt_baro:'ground',seen_pos:1};
    return Response.json({now:now+t,ac:[{...base,flight:'AAL195'},{...base,flight:'N1555'}]});
  });
  const d=await (await read(0)).json();
  assert.equal(d.source,'AvioADSB');
  assert.equal(d.license,'CC-BY-NC-4.0');
  assert.equal(d.nextRefresh,now+900000);
  assert.deepEqual(d.aircraft.map(a=>a.ident),['AAL195']);
  assert.doesNotMatch(JSON.stringify(d),/abc123|N1555|test-key/);
  assert.equal((await read(899999)).status,200);
  assert.deepEqual(calls,[avioURL]);
  assert.equal((await read(900000)).status,200);
  assert.deepEqual(calls,[avioURL,avioURL]);
  assert.equal(kv.get('avioBudget').used,2);
  assert.equal(kv.get('lastReport').until,now+86400000);
});
test('a valid empty primary report needs no fallback',async()=>{
  let calls=0;
  const r=await readFeed(store(),withAvio,'traffic',now,async(url,{headers})=>{
    calls++;
    assert.equal(headers['x-api-key'],'test-key');
    return new Response(fixtures.traffic);
  });
  assert.equal((await r.json()).source,'adsb.lol');
  assert.equal(calls,1);
});
test('AvioADSB respects its daily budget and the traffic switch',async()=>{
  const kv=store(),env={...withAvio,AVIOADSB_DAILY_LIMIT:1};
  const load=async url=>url.endsWith('/v1/me')?Response.json({limits:{remaining:80}}):url===avioURL?new Response(fixtures.traffic):new Response(null,{status:403});
  assert.equal((await readFeed(kv,env,'traffic',now,load)).status,200);
  assert.equal((await readFeed(kv,{...env,TRAFFIC_DAILY_LIMIT:0},'traffic',now+1,load)).status,503);
  assert.equal((await readFeed(kv,{...env,AVIOADSB_DAILY_LIMIT:0},'traffic',now+1,load)).status,502);
  assert.equal((await readFeed(kv,env,'traffic',now+900000,load)).status,429);
  assert.equal(kv.get('avioBudget').used,1);
});
test('fallback rate limits preserve both providers’ retry times',async()=>{
  const kv=store();
  const load=async url=>url.endsWith('/v1/me')?Response.json({limits:{remaining:80}}):url===avioURL?new Response(null,{status:429,headers:{'Retry-After':'1800'}}):new Response(null,{status:403});
  const r=await readFeed(kv,withAvio,'traffic',now,load);
  assert.equal(r.status,429);
  assert.equal(r.headers.get('Retry-After'),'1800');
  assert.equal((await r.json()).fallbackReason,'rate-limited');
  assert.equal(kv.get('lastReport').until,now+86400000);
});

test('when the network quota is empty no aircraft query is sent before reset',async()=>{
  const kv=store(),calls=[];
  kv.put('lastReport',{denied:true,status:502,until:now+86400000,data:{reason:'access-denied'}});
  const load=async (url,init)=>{
    calls.push(url);
    assert.equal(init.headers['x-api-key'],undefined);
    return Response.json({limits:{remaining:0,resets_in_s:20400}});
  };
  const response=await readFeed(kv,withAvio,'traffic',now,load);
  assert.equal(response.status,429);
  assert.equal(response.headers.get('Retry-After'),'20401');
  assert.equal((await response.json()).fallbackReason,'rate-limited');
  await readFeed(kv,withAvio,'traffic',now+900000,load);
  assert.deepEqual(calls,['https://avioadsb.org/v1/me']);
  assert.equal(kv.get('avioBudget'),undefined);
});

test('the page never reloads by itself, and a change of source is offered instead',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now});
  const originalFetch=globalThis.fetch;
  let reloads=0, online=true, offer=null, calls=0;
  globalThis.document={hidden:false,querySelector:()=>({}),addEventListener(){}};
  globalThis.location={reload(){reloads++;}};
  globalThis.fetch=async url=>{
    if(!url.endsWith('aus-traffic')) return new Response(null,{status:503});
    calls++;
    if(!online) throw new TypeError('Failed to fetch');
    return Response.json({aircraft:[],asOf:Date.now(),nextRefresh:Date.now()+180000});
  };
  t.after(()=>{globalThis.fetch=originalFetch;delete globalThis.location;delete globalThis.document;});
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  const ui={arrive(){},retire(){},updateReports(){},notice(...args){offer=args;}};
  // Simulated, and the feed comes back: one offer, and no more requests.
  window.AUS.live.start({live:false,initial:{due:0},weather(){},ui});
  await flush();
  assert.equal(offer[0],'Live flights are available again.');
  t.mock.timers.tick(3600000);
  await flush();
  assert.equal(calls,1);
  assert.equal(reloads,0);
  offer[2]();
  assert.equal(reloads,1,'only the visitor starts the change');
  // Live, and the connection drops: it looks again in seconds, and stays put.
  window.AUS.live.start({live:true,initial:{due:0},weather(){},draw(){},release(){},kit:{},fleet:{add(){}},ui});
  await flush();
  assert.match(offer[0],/^No airline flights are being reported/);
  online=false; calls=0;
  t.mock.timers.tick(180200);
  await flush();
  assert.equal(calls,1);
  t.mock.timers.tick(30200);
  await flush();
  assert.equal(calls,2);
  assert.equal(reloads,1);
});

test('FAA ground stops are read from a real report, with their end time',()=>{
  // The lists as the FAA published them on August 1st, 2024, with one stop moved to Austin.
  const list='<Delay_type><Name>Ground Stop Programs</Name><Ground_Stop_List><Program><ARPT>MCO</ARPT><Reason>thunderstorms</Reason><End_Time>6:00 pm EDT</End_Time></Program><Program><ARPT>AUS</ARPT><Reason>thunderstorms</Reason><End_Time>5:45 pm EDT</End_Time></Program></Ground_Stop_List></Delay_type>';
  const d=feeds.status.parse(xml(list),now);
  assert.equal(d.entries.length,2);
  assert.deepEqual(d.austin,[{airport:'AUS',reason:'thunderstorms',kind:'Ground stop',avg:'',reopen:'',end:'5:45 pm EDT'}]);
  assert.equal(window.AUS.live.advisory(d.austin[0]),'Ground stop · thunderstorms · Until 5:45 pm EDT');
});

test('runway checks slow to one minute and then three as the budget falls, with or without a key',async()=>{
  const ac=[{flight:'UAL334',t:'B739',lat:30.19,lon:-97.6575,alt_baro:'ground',seen_pos:0,gs:54,track:359}];
  const at=async(hour,used,key="fixture")=>{
    const kv=store(), t=Math.floor(now/86400000)*86400000+hour*3600000;
    kv.put('budget',{day:Math.floor(t/86400000),used});
    const r=await readFeed(kv,{TRAFFIC_DAILY_LIMIT:480,ADSB_LOL_API_KEY:key},'traffic',t,async()=>new Response(JSON.stringify({now:t,ac})));
    return ((await r.json()).nextRefresh-t)/1000;
  };
  assert.equal(await at(0,0),180);
  assert.equal(await at(12,100,''),15);
  assert.equal(await at(12,100),15);
  assert.equal(await at(12,210),15);
  assert.equal(await at(12,235),60);
  assert.equal(await at(12,240),180);
  // Watched without a break all day, it still never runs out.
  const kv=store(), key='fixture', start=(Math.floor(now/86400000)+1)*86400000;
  for(let t=start;t<start+86400000;){
    const r=await readFeed(kv,{TRAFFIC_DAILY_LIMIT:480,ADSB_LOL_API_KEY:key},'traffic',t,async()=>new Response(JSON.stringify({now:t,ac})));
    assert.equal(r.status,200);
    t=(await r.json()).nextRefresh;
  }
});

test('SkyWest registration hints reach live paint without revealing identifiers or inventing a ticket number',()=>{
  const base={flight:'SKW1234',r:'N514SY',t:'E75L',hex:'fedabc',lat:30.2,lon:-97.67,alt_baro:'ground',gs:0,seen_pos:0};
  const read=extra=>feeds.traffic.parse(JSON.stringify({now,ac:[{...base,...extra}]}),now).aircraft[0];
  const row=read({});
  assert.equal(row.paintHint,'american');
  assert.doesNotMatch(JSON.stringify(row),/N514SY|fedabc/);
  const model=window.AUS.live.model(row);
  assert.equal(model.partner.number,undefined);
  assert.equal(model.livery,'american');
  assert.equal(read({flight:'SWA123'}).paintHint,undefined);
  assert.equal(read({t:'CRJ7'}).paintHint,undefined);
  assert.equal(read({r:'N999SY'}).paintHint,undefined);
  const delta=read({r:'N322SY'});
  assert.equal(delta.paintHint,'delta');
  assert.doesNotMatch(JSON.stringify(delta),/N322SY/);
  assert.equal(window.AUS.live.model(delta).partner.number,undefined);
  assert.equal(read({t:'CRJ7',r:'N770SK'}).paintHint,'american');
  assert.equal(read({t:'CRJ9',r:'N834SK'}).paintHint,'delta');
  assert.equal(window.AUS.live.model(read({t:'CRJ9',r:'N834SK'})).partner.name,'Delta Connection');
  assert.equal(window.AUS.live.model({...row,ident:'SKW3876',paintHint:undefined,type:'E90'}).partner,undefined);
  assert.equal(window.AUS.live.model(read({flight:'SKW3876'})).livery,'skywest');
  assert.equal(window.AUS.live.model(read({flight:'SKW6186'})).partner.number,'AA6186');
});

test('SKW107K maps to DL3772 without stripping the suffix or guessing from the digits',()=>{
  const at=Date.parse('2026-12-29T16:00:00Z');
  const fix={flight:'SKW107K ',t:'E75L',lat:30.20,lon:-97.67,alt_baro:'ground',gs:0,seen_pos:0};
  const read=changes=>feeds.traffic.parse(JSON.stringify({now:at,ac:[{...fix,...changes}]}),at).aircraft[0];
  const model=window.AUS.live.model;
  const row=read({});
  for(const change of [{},{type:'E75S',boardLeg:'AUS-JAX',partnerNumber:'DL3772'},{paintHint:'delta'}]){
    const jet=model({...row,...change});
    assert.equal(jet.livery,'delta');
    assert.equal(jet.partner.name,'Delta Connection');
    assert.equal(jet.partner.callsign,'SKW107K');
    assert.equal(jet.partner.number,'DL3772');
    assert.equal(jet.partner.airport,'JAX');
  }
  for(const change of [{ident:'SKW107'},{ident:'SKW107A'},{type:'CRJ7'},{boardLeg:'JAX-AUS'},
    {scheduleLeg:'AUS-SFO'},{paintHint:'united'},{partnerNumber:'AA3772'},{alt:31000},{at:Date.UTC(2027,4,1)}])
    assert.equal(model({...row,...change}).livery,'skywest');
  assert.equal(model({...row,ident:'SKW3772',boardLeg:'JAX-AUS'}).partner.number,'DL3772');
  for(const [r,brand] of [['N243SY','delta'],['N514SY','american'],['N139SY','united'],['N185SY','alaska']]){
    const other=read({flight:'SKW123X',r});
    assert.equal(model(other).livery,brand);
    assert.equal(model(other).partner.callsign,'SKW123X');
    assert.equal(model(other).partner.number,undefined);
    assert.ok(!JSON.stringify(other).includes(r));
  }
});

test('SKW9915 uses the American Eagle paint on N708SK without guessing a ticket number',()=>{
  const now=Date.parse('2026-12-28T02:29:56.350Z');
  const fix={flight:'SKW9915 ',r:'N708SK',t:'CRJ7',lat:30.196632,lon:-97.6715,
    alt_baro:'ground',true_heading:0,gs:11.2,seen_pos:0};
  const read=changes=>feeds.traffic.parse(JSON.stringify({now,ac:[{...fix,...changes}]}),now).aircraft[0];
  const row=read({});
  assert.equal(row.paintHint,'american');
  assert.doesNotMatch(JSON.stringify(row),/N708SK/);
  const model=window.AUS.live.model(row);
  assert.equal(model.livery,'american');
  assert.equal(model.partner.name,'American Eagle');
  assert.equal(model.partner.callsign,'SKW9915');
  assert.equal(model.partner.number,undefined);
  assert.equal(read({flight:'SKW9998'}).paintHint,'american');
  assert.equal(read({t:'CRJ9'}).paintHint,undefined);
  assert.equal(read({r:'N999SK'}).paintHint,undefined);
});

test('SKW6189 keeps American Eagle on the verified CRJ7 turn when a refresh omits the ticket',()=>{
  const row={ident:'SKW6189',type:'CRJ7',at:1798559371078,alt:'ground'};
  const model=window.AUS.live.model;
  for(const step of [{partnerNumber:'AA6189',boardLeg:'DFW-AUS'},{},{boardLeg:'AUS-DFW'}]){
    const jet=model({...row,...step});
    assert.equal(jet.livery,'american');
    assert.equal(jet.partner.number,'AA6189');
    assert.equal(jet.partner.name,'American Eagle');
  }
  for(const change of [{type:'E75L'},{at:row.at+4*3600000},{at:row.at+3*86400000},
      {boardLeg:'LAX-AUS'},{paintHint:'united'},{alt:30000}]){
    assert.equal(model({...row,...change}).livery,'skywest');
  }
});

test('SkyWest AUS E175s wear the matching partner colors and retain the operator callsign',()=>{
  const at=Date.parse('2026-12-27T21:12:00Z');
  const model=window.AUS.live.model;
  for(const [ident,livery,number,airport] of [
    ['SKW6506','american','AA6506','LAX'],['SKW3464','alaska','AS3464','SAN'],
    ['SKW3678','delta','DL3678','PSP'],['SKW3731','delta','DL3731','IND'],['SKW3770','delta','DL3770','CMH'],['SKW3814','delta','DL3814','PSP']
  ]){
    const row={ident,type:'E75L',at};
    const a=model(row);
    assert.equal(a.livery,livery);
    assert.equal(a.partner.number,number);
    assert.equal(a.partner.airport,airport);
    assert.equal(a.partner.callsign,ident);
    assert.equal(a.spec.liveries[a.livery].label,a.partner.name);
    assert.equal(model({...row,type:'E75S'}).livery,livery);
    for(const change of [{alt:34000},{type:'CRJ9'},{at:Date.UTC(2027,4,1)},
        {paintHint:'united'},{from:'BOS',to:'AUS'}]){
      const uncertain=model({...row,...change});
      assert.equal(uncertain.livery,'skywest');
      assert.equal(uncertain.partner,undefined);
    }
  }
  for(const type of ['E70','E75L','E75S','E90','E95','E295','CRJ7','CRJ9']){
    const a=model({ident:'SKW9999',type,at});
    assert.equal(a.livery,'skywest');
    const paint=a.spec.liveries[a.livery];
    assert.ok(paint.body && paint.fin && paint.winglet && paint.cowl);
    assert.equal(a.partner,undefined);
  }
});

test('regional and mainline liveries follow the equipment and service dates',()=>{
  const at=Date.parse('2026-12-28T03:30:00Z');
  const model=window.AUS.live.model;
  for(const [ident,type,paint] of [['UAL1179','B737','united'],['QXE101','E75L','alaska'],['ASH4001','E75L','united']])
    assert.equal(model({ident,type,at}).livery,paint);
  for(const [digits,paint] of [['3292','alaska'],['3669','delta'],['3714','delta'],['4632','united'],
    ['5652','united'],['6201','american'],['6243','american'],['6482','american']]){
    const type=['6243','6482'].includes(digits)?'CRJ7':'E75L';
    const flight={ident:'SKW'+digits,type,at};
    assert.equal(model(flight).livery,paint);
    assert.equal(model({...flight,at:at+2*86400000}).livery,'skywest');
    assert.equal(model({...flight,from:'LHR',to:'AUS'}).livery,'skywest');
  }
});
