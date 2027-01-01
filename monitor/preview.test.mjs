import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import preview,{valid} from '../preview/worker.mjs';
import {History} from './stream.mjs';

test('assets and service binding require an unexpired preview session',async()=>{
  const now=Date.now(),until=now+60000,key='test';
  const token=until+'.'+createHmac('sha256',key).update('grounds:'+until).digest('hex');
  assert.equal(await valid(key,token,now),true);
  assert.equal(await valid(key,token,until),false);
  assert.equal(await valid('other',token,now),false);
  const origin='https://test.invalid';
  for(const path of ['/airport/','/airport/live.js','/api/positions']){
    assert.equal((await preview.fetch(new Request(origin+path),{SIGN_KEY:key})).status,404);
  }
  const call=o=>preview.fetch(new Request(origin+'/api/positions',{method:'POST',
    headers:{origin:o,cookie:'__Host-grounds='+token,'X-AUS-Demand':'follow'}}),
    {SIGN_KEY:key,OBSERVER:{snapshot:mode=>({mode})}});
  assert.equal((await call('https://example.org')).status,404);
  const r=await call(origin);
  assert.equal((await r.json()).mode,'follow');
  assert.match(r.headers.get('cache-control'),/no-store/);
});
test('private snapshots join four sources and omit raw aircraft and FAA identifiers',()=>{
  const h=new History(),now=Date.now(),iso=new Date(now).toISOString();
  const f={flight:'SWA345',t:'B738',r:'N12345',hex:'abc123',lat:30.2,lon:-97.67,alt_baro:'ground',gs:10,track:175,seen_pos:1};
  h.positions([f],now,now);
  h.board([],true,now);
  const t={received:now,'flightPlan/acid':'SWA345','track/lat':30.2,'track/lon':-97.67,
    'track/reportedAltitude':900,'track/mrtTime':iso,'track/trackNum':'sensitive',
    'enhancedData/destinationAirport':'KAUS'};
  const d={received:now,'flightIdentification/aircraftIdentification':'SWA345',
    'flightIdentification/tfdmId':'sensitive','arrival/destinationPointText':'KAUS'};
  const input=[[t,{...t,'track/lat':35}],[d]];
  const snap=h.read(input,now);
  assert.deepEqual(snap.events.map(e=>e.source).sort(),['board','fia','tais','tfdm']);
  assert.doesNotMatch(JSON.stringify(snap),/N12345|abc123|sensitive/);
  assert.deepEqual(h.read(input,now+100).events,snap.events);
  assert.equal(h.read([[],[]],now+91000).events.length,0);
});
test('KLM at Gate 2 links to Amsterdam only when the outbound aircraft matches',()=>{
  const h=new History(),now=Date.now(),iso=minutes=>new Date(now+minutes*60000).toISOString();
  const plane={registration:'PHABC',operator:'KL',type:'B772'};
  h.board([{...plane,ident:'KL667',from:'AMS',to:'AUS',actualIn:iso(-75),gateIn:'2'}],true,now);
  const next={...plane,ident:'KL668',from:'AUS',to:'AMS',scheduledOut:iso(42),gateOut:'2'};
  const stand=()=>h.read([[],[]],now).board.stands[0];
  h.board([{...next,registration:'PHXYZ'}],false,now);
  assert.equal(stand().outbound,undefined);
  h.board([next],false,now);
  assert.equal(stand().ident,'KLM667');
  assert.equal(stand().outbound,'KLM668');
  assert.doesNotMatch(JSON.stringify(stand()),/PHABC/);
  h.board([{...next,actualOut:iso(-1)}],false,now);
  assert.equal(stand(),undefined);
});

test('observer links a regional operator to the same physical aircraft only while in view',()=>{
  const h=new History(),now=Date.now(),iso=minutes=>new Date(now+minutes*60000).toISOString();
  const plane={registration:'N123AB',operator:'UA',type:'E75L'};
  h.board([{...plane,ident:'UA4054',from:'IAD',to:'AUS',actualIn:iso(-45),gateIn:'31'}],true,now);
  h.board([{...plane,ident:'UA4034',from:'AUS',to:'IAD',scheduledOut:iso(-3),gateOut:'31'}],false,now);
  const fix={flight:'ASH4034',t:'E75L',hex:'abc123',lat:30.2,lon:-97.67,alt_baro:'ground',gs:10,track:175,seen_pos:1};
  h.positions([{...fix,r:'N123AB'}],now,now);
  const s=h.read([[],[]],now);
  const id=s.events.find(e=>e.source==='fia').id;
  assert.equal(s.board.stands[0].liveTrack,id);
  assert.equal(s.events.find(e=>e.dir==='D').legs[0].trackId,id);
  assert.doesNotMatch(JSON.stringify(s),/N123AB|abc123/);
  const later=h.read([[],[]],now+61000);
  assert.equal(later.board.stands[0].liveTrack,undefined);
  assert.equal(later.events.find(e=>e.dir==='D').legs[0].trackId,null);
});
