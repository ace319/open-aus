import test from 'node:test';
import assert from 'node:assert/strict';
import {readFeed,feeds} from './feeds.mjs';

const now=Date.parse('2026-12-28T01:35:00Z');
const store=()=>{const m=new Map();return {get:k=>m.get(k),put:(k,v)=>m.set(k,v)}};
const settings={TRAFFIC_DAILY_LIMIT:480,ADSB_LOL_API_KEY:'fixture-only',
  WEBFIDS_ENABLED:'true',WEBFIDS_ARRIVALS_URL:'https://example.org/arrivals',
  WEBFIDS_DEPARTURES_URL:'https://example.org/departures'};
const receiver={AUS_RECEIVER_ENABLED:'true',AUS_RECEIVER_URL:'https://example.org/receiver'};
const plane={flight:'SWA2054',hex:'ab5678',r:'N8655D',t:'B738',gs:0,alt_baro:'ground',
  lat:30.202,lon:-97.67,true_heading:0,seen_pos:0};
const xml=(arr,gate='20')=>'<data><flight><flightNumber>WN '+(arr?'2054':'443')+'</flightNumber><REG>N8655D</REG>'+
  '<stt>2026-12-27T'+(arr?'19:30':'20:20')+':00</stt><status>'+(arr?'Arrived 7:30P':'On Time')+'</status>'+
  '<gate>'+gate+'</gate><CTY>'+(arr?'DEN':'TUL')+'</CTY><TYP>738</TYP></flight></data>';

test('terminal departures share the traffic cache without requiring a stand or exposing aircraft IDs',async()=>{
  const kv=store(), env={...settings,WEBFIDS_ENABLED:'aus-turns'};
  let requests=0;
  const load=async url=>{
    requests++;
    if(url.endsWith('Arrivals')) return new Response(xml(true));
    assert.ok(url.endsWith('Departures'));
    const flight=(id,time,status,gate='')=>xml(false,gate).slice(6,-7)
      .replace('WN 443',id).replace('20:20',time).replace('On Time',status).replace('<TYP>738</TYP>','');
    return new Response('<data>'+flight('DL 22','20:10','On Time','13')+
      flight('WN 33','19:10','Now 7:40P','20')+flight('AA 44','19:34','On Time')+
      flight('WN 55','19:35','On Time')+flight('AA 66','19:39','Departed 7:33P')+'</data>');
  };
  const first=await (await readFeed(kv,env,'fids',now+59000,load)).json();
  assert.deepEqual(first.departures.map(r=>[r.number,r.gate,r.status]),[
    ['WN55','','On Time'],['WN33','20','Estimated'],['DL22','13','On Time']]);
  assert.equal(first.departures[1].at,now+300000);
  assert.deepEqual(first.arrivals.map(r=>[r.number,r.code,r.gate,r.status]),[['WN2054','DEN','20','Arrived']]);
  assert.doesNotMatch(JSON.stringify(first),/N8655D|registration|trackId|<flight>/);
  const second=await (await readFeed(kv,env,'fids',now+60000,load)).json();
  assert.deepEqual(second.departures.map(r=>r.number),['WN33','DL22']);
  assert.equal(requests,2);
  assert.equal((await readFeed(kv,{...env,WEBFIDS_ENABLED:''},'fids',now,load)).status,503);
});

test('custom boards require HTTPS to infer stands and failures leave ADS-B available',async()=>{
  for(const config of [{WEBFIDS_ENABLED:''},{WEBFIDS_ARRIVALS_URL:'http://example.org/'},{WEBFIDS_DEPARTURES_URL:''}]){
    let calls=0;
    const r=await readFeed(store(),{...settings,...config},'traffic',now,async url=>{
      calls++;assert.equal(url,feeds.traffic.url);return Response.json({now,ac:[]});
    });
    assert.equal(calls,1);
    assert.equal((await r.json()).stands,undefined);
  }
  const kv=store();
  let calls=0;
  async function read(dt,config=settings){
    return (await readFeed(kv,config,'traffic',now+dt,async(url,options)=>{
      if(url===feeds.traffic.url) return Response.json({now:now+dt,ac:[]});
      calls++;
      assert.equal(options.headers,undefined);
      assert.equal(options.redirect,'manual');
      return dt<60000?new Response(xml(url.endsWith('arrivals'))):new Response('',{status:503});
    })).json();
  }
  const report=await read(0);
  assert.equal(report.stands[0].outbound,'SWA443');
  assert.equal(report.stands[0].outboundTo,'TUL');
  assert.equal(report.stands[0].special,'new-mexico');
  assert.equal(report.stands[0].gate,'20');
  assert.equal((await read(1000)).stands.length,1);
  assert.equal(calls,2);
  assert.equal((await read(2000,{...settings,WEBFIDS_ENABLED:''})).stands,undefined);
  assert.equal((await read(60000)).stands.length,1);
  assert.equal((await read(120000)).stands,undefined);
  assert.doesNotMatch(JSON.stringify([report,kv.get('publicGateEvents'),kv.get('lastReport')]),/N8655D|<flight>|fixture-only/);
});

test('receiver shares a 15-second report, changes callsigns and gates, then clears an observed departure',async()=>{
  const kv=store(), config={...settings,...receiver};
  let calls=0;
  async function read(dt,rows){
    const res=await readFeed(kv,config,'traffic',now+dt,async (url,options)=>{
      assert.equal(options.headers,undefined);
      if(url===receiver.AUS_RECEIVER_URL){
        calls++;return Response.json({now:(now+dt)/1000,aircraft:rows});
      }
      return new Response(xml(url.endsWith('arrivals'),dt>=60000?'18':'20'));
    });
    return res.json();
  }
  const a=await read(0,[plane]);
  assert.equal(a.nextRefresh,now+15000);
  assert.equal(a.aircraft[0].boardGate,'20');
  assert.equal(a.aircraft[0].from,'DEN');
  await read(8000,[]);
  assert.equal(calls,1);
  const parked=await read(15000,[]);
  assert.equal(parked.stands[0].trackId,a.aircraft[0].trackId);
  const out=await read(30000,[{...plane,flight:'SWA443'}]);
  assert.equal(out.aircraft[0].to,'TUL');
  assert.equal(out.aircraft[0].trackId,a.aircraft[0].trackId);
  assert.equal(out.aircraft[0].special,'new-mexico');
  assert.deepEqual(out.stands,[]);
  const moved=await read(60000,[]);
  assert.equal(moved.stands[0].gate,'18');
  const taxi=await read(75000,[{...plane,flight:'SWA999',gs:8}]);
  assert.equal(taxi.aircraft[0].boardGate,undefined);
  assert.deepEqual((await read(90000,[])).stands,[]);
  assert.equal(kv.get('budget'),undefined);
  assert.doesNotMatch(JSON.stringify([a,parked,out,taxi,kv.get('receiverReport')]),/N8655D|ab5678|fixture-only/);
});

test('receiver failures back off and use the existing shared provider budget',async()=>{
  const kv=store(),calls=[];
  const read=dt=>readFeed(kv,{TRAFFIC_DAILY_LIMIT:480,...receiver},'traffic',now+dt,async url=>{
    calls.push(url);
    if(url===receiver.AUS_RECEIVER_URL) return new Response(null,{status:429,headers:{'Retry-After':'600'}});
    return Response.json({now:now+dt,ac:[]});
  });
  assert.equal((await (await read(0)).json()).source,'adsb.lol');
  await read(180000);
  assert.deepEqual(calls,[receiver.AUS_RECEIVER_URL,feeds.traffic.url,feeds.traffic.url]);
  assert.equal(kv.get('budget').used,2);
});

test('moving flights can retain a board route without a gate or a raw tail in the cache',async()=>{
  const kv=store();
  const when=now+3600000;
  const shifted=xml(false).replace('20:20','17:20').replace('On Time','Now 8:35P');
  async function check(departure,changes={},config=settings){
    const point={...plane,flight:'SWA443',gs:17,...changes};
    return (await (await readFeed(kv,config,'traffic',when,async url=>{
      if(url===feeds.traffic.url) return Response.json({now:when,ac:[point]});
      return new Response(url.endsWith('arrivals')?xml(true):departure);
    })).json()).aircraft[0];
  }
  const moving=await check(shifted);
  assert.equal(moving.boardLeg,'AUS-TUL');
  assert.equal(moving.boardGate,undefined);
  assert.doesNotMatch(JSON.stringify(kv.get('publicGateEvents')),/N8655D|<flight>|ab5678/);
  assert.equal((await check(shifted,{},{...settings,WEBFIDS_ENABLED:''})).boardLeg,undefined);
});

test('AUS HTTP advisory uses fixed URLs, stays separate from tracking and expires on board failure',async()=>{
  const kv=store(), urls=[];
  const env={...settings,WEBFIDS_ENABLED:'aus-advisory',WEBFIDS_ARRIVALS_URL:'http://ignore.test/'};
  const fetchAt=async (dt,config=env)=>(await readFeed(kv,config,'traffic',now+dt,async(url,options)=>{
    if(url===feeds.traffic.url) return Response.json({now:now+dt,ac:[plane]});
    urls.push(url);
    assert.equal(options.redirect,'manual');
    assert.equal(options.headers,undefined);
    if(dt>=60000) return new Response('bad XML');
    return new Response(xml(url.endsWith('Arrivals')));
  })).json();
  const report=await fetchAt(0);
  assert.deepEqual(urls, ['Arrivals','Departures'].map(name=>'http://content.abia.org:8080/webfids/webfids?action=update'+name));
  const {boardAdvisory,...position}=report.aircraft[0];
  assert.deepEqual(boardAdvisory,{gate:'20',from:'DEN',to:'AUS'});
  assert.equal(report.stands,undefined);
  assert.equal(position.boardGate,undefined);
  assert.equal(position.boardLeg,undefined);
  assert.deepEqual((await fetchAt(500,{...env,WEBFIDS_ENABLED:'false'})).aircraft[0],position);
  assert.deepEqual((await fetchAt(1000)).aircraft[0].boardAdvisory,boardAdvisory);
  assert.equal(urls.length,2);
  await fetchAt(60000);
  assert.deepEqual((await fetchAt(120000)).aircraft[0],position);
  assert.doesNotMatch(JSON.stringify([report,kv.get('ausAdvisoryLegs')]),/N8655D|<flight>|fixture-only/);
});

test('AUS advisory requires matching registration and rejects invalid gates or ambiguous routes',async()=>{
  for(const change of ['wrong tail','invalid gate','conflicting city','no positions']){
    const result=await readFeed(store(),{...settings,WEBFIDS_ENABLED:'aus-advisory'},'traffic',now,async url=>{
      if(url===feeds.traffic.url) return Response.json({now,ac:change==='no positions'?[]:[plane]});
      let text=xml(url.endsWith('Arrivals'),change==='invalid gate'?'38':'20');
      if(change==='wrong tail') text=text.replace('N8655D','N00000');
      if(change==='conflicting city') text=text.replace('</data>',text.slice(6).replace('DEN','PHX'));
      return new Response(text);
    });
    const data=await result.json();
    assert.equal(data.stands,undefined);
    if(change==='no positions') assert.deepEqual(data.aircraft,[]);
    else if(change==='invalid gate') assert.deepEqual(data.aircraft[0].boardAdvisory,{from:'DEN',to:'AUS'});
    else assert.equal(data.aircraft[0].boardAdvisory,undefined);
  }
});

test('advisory XML preserves quiet ADS-B parking only while existing reports stay current',async()=>{
  const kv=store(),env={...settings,WEBFIDS_ENABLED:'aus-advisory'};
  const read=async(minutes,ac)=>{
    const at=now+minutes*60000;
    return (await readFeed(kv,env,'traffic',at,async url=>url===feeds.traffic.url
      ? Response.json({now:at,ac})
      : new Response(xml(url.endsWith('Arrivals'))))).json();
  };
  const first=await read(0,[plane]);
  const quiet=await read(4,[]);
  assert.equal(quiet.recentParked[0].trackId,first.aircraft[0].trackId);
  assert.equal(quiet.recentParked[0].boardAdvisory,undefined);
  assert.equal(quiet.stands,undefined);
  const gap=await read(17,[]);
  assert.equal(gap.recentParked,undefined);
  assert.equal(gap.stands,undefined);
});

function turnReader(){
  const kv=store(),calls=[];
  const read=async(minutes,ac=[],arrival=xml(true),departure=xml(false))=>{
    const at=now+minutes*60000;
    const r=await readFeed(kv,{...settings,WEBFIDS_ENABLED:'aus-turns'},'traffic',at,async(url,init)=>{
      calls.push(url);
      if(url===feeds.traffic.url) return Response.json({now:at,ac});
      assert.equal(init.redirect,'manual');
      assert.equal(init.headers,undefined);
      return new Response(url.endsWith('Arrivals')?arrival:departure);
    });
    return r.json();
  };
  return {kv,calls,read};
}

test('AUS turns rebuild a quiet gate after a long gap without background ADS-B or raw registration storage',async()=>{
  const {read,kv,calls}=turnReader();
  const first=await read(0,[plane]);
  assert.equal(first.aircraft[0].outbound,'SWA443');
  assert.equal(first.aircraft[0].boardGate,undefined);
  assert.deepEqual(first.stands,[]);
  assert.deepEqual(calls.filter(url=>url!==feeds.traffic.url),['Arrivals','Departures'].map(n=>'http://content.abia.org:8080/webfids/webfids?action=update'+n));
  const gap=await read(13);
  assert.equal(gap.recentParked,undefined);
  assert.equal(gap.stands.length,1);
  const [s]=gap.stands;
  assert.equal(s.trackId,first.aircraft[0].trackId);
  assert.deepEqual([s.gate,s.from,s.outbound,s.outboundTo],['20','DEN','SWA443','TUL']);
  assert.doesNotMatch(JSON.stringify([gap,kv.get('ausTurns'),kv.get('ausTurnHistory')]),/N8655D|<flight>|fixture-only/);
  await read(13.01);
  assert.equal(calls.length,6);
  assert.equal(calls.filter(url=>url===feeds.traffic.url).length,2);
});

test('AUS turns suppress a moving outbound even after it goes quiet and respect identity conflicts',async()=>{
  const {read}=turnReader();
  assert.equal((await read(0)).stands.length,1);
  const moving=await read(4,[{...plane,flight:'SWA443',gs:10}]);
  assert.deepEqual(moving.stands,[]);
  assert.equal(moving.aircraft[0].knots,10);
  assert.deepEqual((await read(8)).stands,[]);
  const mismatch=await turnReader().read(0,[{...plane,r:'N11111'}]);
  assert.deepEqual(mismatch.stands,[]);
  assert.equal(mismatch.aircraft[0].outbound,undefined);
});

test('AUS turns require actual recent arrivals at modeled gates and a unique matching departure',async()=>{
  for(const arrival of [xml(true,'13'),xml(true,'38'),xml(true).replace('Arrived','Now'),
    xml(true).replace('N8655D',''),xml(true).replace('19:30','16:30').replace('7:30P','4:30P')]){
    assert.deepEqual((await turnReader().read(0,[],arrival)).stands,[]);
  }
  const multiple=xml(false).replace('</data>',xml(false).replace('<data>','').replace('443','444'));
  assert.equal((await turnReader().read(0,[],xml(true),multiple)).stands[0].outbound,undefined);
});

test('AUS departures clear quiet parking and stale boards expire independently of ADS-B',async()=>{
  const {read}=turnReader();
  await read(0,[plane]);
  const left=await read(4,[],xml(true),xml(false).replace('On Time','Departed 7:38P'));
  assert.deepEqual(left.stands,[]);
  assert.deepEqual(left.recentParked,[]);
  const other=turnReader();
  await other.read(0,[plane]);
  assert.equal((await other.read(1,[],'bad')).boardSource,'AUS WebFIDS');
  const expired=await other.read(2,[],'bad');
  assert.equal(expired.stands,undefined);
  assert.equal(expired.aircraft[0].ident,'SWA2054');
  assert.equal(expired.aircraft[0].outbound,undefined);
});

test('an ADS-B outage leaves fresh gates and departures available during provider cooldowns',async()=>{
  const kv=store(),env={TRAFFIC_DAILY_LIMIT:480,WEBFIDS_ENABLED:'aus-turns'};
  let positions=0,boards=0;
  const read=async(minutes,valid=true)=>{
    const at=now+minutes*60000;
    const r=await readFeed(kv,env,'traffic',at,async url=>{
      if(url===feeds.traffic.url){
        positions++;
        if(minutes<60) return new Response('',{status:429,headers:{'Retry-After':'3600'}});
        return Response.json({now:at,ac:[plane]});
      }
      boards++;
      return new Response(valid?xml(url.endsWith('Arrivals')):'unavailable');
    });
    return {status:r.status,data:await r.json()};
  };
  const {data,status}=await read(0);
  assert.equal(status,200);
  assert.equal(data.gatesOnly,true);
  assert.equal(data.source,'Board');
  assert.equal(data.asOf,now);
  assert.deepEqual(data.aircraft,[]);
  assert.equal(data.stands.length,1);
  assert.equal(data.stands[0].outbound,'SWA443');
  assert.equal(data.stands[0].gate,'20');
  assert.equal(data.nextRefresh,now+60000);
  assert.equal(data.positionRetry,now+3600000);
  assert.equal(data.reason,'rate-limited');
  assert.doesNotMatch(JSON.stringify(data),/N8655D|<flight>|"lat"|"lon"/);
  assert.deepEqual((await read(0.5)).data.stands,data.stands);
  assert.equal(boards,2);
  assert.equal((await read(1,false)).data.asOf,now);
  const lost=await read(2,false);
  assert.equal(lost.status,429);
  assert.equal(lost.data.stands,undefined);
  assert.equal(lost.data.nextRefresh,now+180000);
  assert.equal((await read(3)).data.gatesOnly,true);
  assert.equal(positions,1);
  const recovered=await read(60);
  assert.equal(recovered.data.gatesOnly,undefined);
  assert.equal(recovered.data.aircraft[0].ident,plane.flight);
  assert.deepEqual(recovered.data.stands,[]);
  assert.equal(positions,2);
});

test('Workers reject redirects from the board and receiver without following them or accepting their bodies',async()=>{
  const config={...settings,...receiver,WEBFIDS_ENABLED:'aus-turns'};
  const seen=[];
  const r=await readFeed(store(),config,'traffic',now,async(url,init)=>{
    if(url===feeds.traffic.url) return new Response('',{status:429});
    seen.push([url,init.redirect,init.headers]);
    const body=url===receiver.AUS_RECEIVER_URL?JSON.stringify({now,aircraft:[plane]}):xml(url.endsWith('Arrivals'));
    return new Response(body,{status:302,headers:{Location:'https://example.org/unexpected'}});
  });
  assert.equal(r.status,429);
  assert.deepEqual(seen,[receiver.AUS_RECEIVER_URL,
    'http://content.abia.org:8080/webfids/webfids?action=updateArrivals',
    'http://content.abia.org:8080/webfids/webfids?action=updateDepartures'
  ].map(url=>[url,'manual',undefined]));
});

test('rejected key and rate-limited backup still allow the board without fabricating positions',async()=>{
  const config={...settings,WEBFIDS_ENABLED:'aus-turns',AVIOADSB_DAILY_LIMIT:96};
  const r=await readFeed(store(),config,'traffic',now,async(url,init)=>{
    if(url===feeds.traffic.url) return new Response('',{status:init.headers['x-api-key']?401:429});
    if(url.includes('avioadsb.org')) return new Response('',{status:429});
    return new Response(xml(url.endsWith('Arrivals')));
  });
  assert.equal(r.status,200);
  const data=await r.json();
  assert.equal(data.keyRefused,true);
  assert.equal(data.gatesOnly,true);
  assert.equal(data.reason,'credential-rejected');
  assert.equal(data.fallbackReason,'rate-limited');
  assert.equal(data.aircraft.length,0);
  assert.equal(data.stands.length,1);
});

test('a working board keeps hosting and quota limits distinct without leaking provider messages',async()=>{
  const env={...settings,WEBFIDS_ENABLED:'aus-turns',AVIOADSB_DAILY_LIMIT:96};
  const r=await readFeed(store(),env,'traffic',now,async url=>{
    if(url===feeds.traffic.url) return new Response('Hosting blocked: private details',{status:403});
    if(url.includes('avioadsb.org')) return new Response('private details',{status:429});
    return new Response(xml(url.endsWith('Arrivals')));
  });
  const data=await r.json();
  assert.equal(data.gatesOnly,true);
  assert.equal(data.reason,'hosting-restricted');
  assert.equal(data.fallbackReason,'rate-limited');
  assert.equal(data.keyRefused,undefined);
  assert.doesNotMatch(JSON.stringify(data),/private details|fixture-only/);
});

test('a position outage shares anonymous board motion cues and drops them as soon as ADS-B returns',async()=>{
  const kv=store(),env={TRAFFIC_DAILY_LIMIT:480,WEBFIDS_ENABLED:'aus-turns'};
  const departure=xml(false).replace('On Time','Departed 7:34P');
  const arrival=xml(true,'3').replace('Arrived 7:30P','Now 7:39P').replace('N8655D','N12345');
  const read=async(time,down)=>readFeed(kv,env,'traffic',time,async url=>{
    if(url===feeds.traffic.url) return down?new Response('',{status:429,headers:{'Retry-After':'180'}}):
      Response.json({now:time,ac:[{...plane,flight:'SWA443',gs:15}]});
    return new Response(url.endsWith('Arrivals')?arrival:departure);
  });
  const board=await (await read(now,true)).json();
  assert.ok(board.gatesOnly);
  assert.deepEqual(board.aircraft,[]);
  assert.deepEqual(board.movements.map(m=>[m.ident,m.gate,m.city,m.arrival,m.at]),[
    ['SWA443','20','TUL',false,now-60000],['SWA2054','3','DEN',true,now+240000]
  ]);
  assert.ok(board.movements.every(m=>typeof m.trackId==='string' && m.trackId.length));
  assert.doesNotMatch(JSON.stringify([board,kv.get('ausTurns')]),/N8655D|N12345|<flight>|"lat"|"lon"/);
  const live=await (await read(now+301000,false)).json();
  assert.equal(live.aircraft[0].ident,'SWA443');
  assert.equal(live.movements,undefined);
});

test('no motion from unconfirmed, canceled, stale or conflicting board entries',async()=>{
  const {boardMovements,parseBoard}=await import('./webfids.mjs');
  const [d]=parseBoard(xml(false).replace('On Time','Departed 7:34P'),false);
  const moves=departures=>boardMovements({departures,arrivals:[]},now,()=>1);
  assert.equal(moves([d,d]).length,1);
  for(const changes of [{actualOut:null},{cancelled:true},{diverted:true},{registration:''},
     {actualOut:new Date(now-1000000).toISOString()},{gateOut:'13'},{gateOut:'99'},{type:undefined}]){
    assert.deepEqual(moves([{...d,...changes}]),[]);
  }
  for(const changes of [{gateOut:'21'},{to:'OAK'},{registration:'N66666'},{ident:'WN333'}])
    assert.deepEqual(moves([d,{...d,...changes}]),[]);
});
