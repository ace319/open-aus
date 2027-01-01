import {parseBoard} from '../worker/webfids.mjs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluate,actionable} from './findings.mjs';
import {boardAudit,sample,record} from './audit.mjs';

test('alerts require five checks, clear on three and resist source text',()=>{
 const s={latest:{arrivals:{error:'timeout'}}};
 for(let i=1;i<5;i++)evaluate(s,i*60000);
 assert.deepEqual(actionable(s),[]);
 evaluate(s,300000);
 assert.deepEqual(actionable(s),['arrivals unavailable']);
 s.latest.arrivals={total:3,unknown:{'unsafe mention':1}};
 evaluate(s,360000);evaluate(s,420000);
 assert.equal(actionable(s).length,1);
 evaluate(s,480000);assert.deepEqual(s.alerts,{});
});
test('FAA age and unknown equipment count, missing observations cannot clear a model alert',()=>{
 const s={latest:{tais:{age:181},departures:{unknown:{ZZ9:3}}}};
 for(let i=1;i<=5;i++)evaluate(s,i*60000);
 assert.deepEqual(actionable(s),['departures unmapped ZZ9','tais stale stream']);
 s.latest.departures={error:'timeout'};
 for(let i=6;i<10;i++)evaluate(s,i*60000);
 assert.ok(actionable(s).includes('departures unmapped ZZ9'));
});
test('aggregates discard flight identifiers, registrations and coordinates',async t=>{
 const board='<data><flight><stt>2026-12-31T12:00:00</stt><flightNumber>DL9999</flightNumber><TYP>221</TYP><REG>PRIVATE</REG></flight></data>';
 const catalog={'DAL-BCS1':'substitute'};
 assert.equal(boardAudit(board,true,catalog).total,1);
 t.mock.method(globalThis,'fetch',async url=>new Response(url.includes('flyitaly')?JSON.stringify({ac:[{flight:'DAL9999',lat:30.12345,lon:-97.6789,seen_pos:1,t:'BCS1',alt_baro:'ground',gs:8}]}):board));
 const latest=await sample(catalog,'test');
 const day={samples:0,feeds:{}};
 record(day,latest);
 assert.equal(latest.adsb.exactBoardMatches,1);
 assert.equal(latest.adsb.moving,1);
 assert.equal(day.feeds.arrivals.issues['substitute DAL-BCS1'].samples,1);
 assert.doesNotMatch(JSON.stringify({latest,day}),/9999|PRIVATE|30.12345|97.6789/);
});

test('a long interruption resets pending alerts and a quiet scene is not an outage',()=>{
  const s={latest:{adsb:{total:0,stale:0},tais:{age:180},tfdm:{age:1}}};
  for(let i=1;i<=5;i++)evaluate(s,i*60000);
  assert.deepEqual(s.alerts,{});
  s.latest.adsb={total:2,stale:3};
  for(const minute of [6,7,8,9,14,15,16,17])evaluate(s,minute*60000);
  assert.deepEqual(actionable(s),[]);
  evaluate(s,18*60000);
  assert.deepEqual(actionable(s),['adsb stale positions']);
});

test('repeated board rows are snapshot peaks, not unique daily flights',()=>{
  const day={samples:0,feeds:{}};
  for(const n of [5,4,5])record(day,{arrivals:{total:n,exceptions:{'substitute DAL-BCS1':n}}});
  record(day,{arrivals:{error:'timeout'}});
  const a=day.feeds.arrivals;
  assert.equal(a.checks,4);
  assert.equal(a.failures,1);
  assert.equal(a.peak,5);
  assert.deepEqual(a.issues['substitute DAL-BCS1'],{samples:3,peak:5});
});

test('observer sees unmapped board codes without changing the public parser result',()=>{
  const xml='<data><flight><stt>2026-12-31T12:00:00</stt><flightNumber>DL9999</flightNumber><TYP>ZZ9</TYP></flight></data>';
  const codes=[];
  assert.deepEqual(parseBoard(xml,true,(type,code)=>codes.push([type,code])),parseBoard(xml,true));
  assert.deepEqual(codes,[[undefined,'ZZ9']]);
});

test('the monitor catalog matches the current renderer',()=>{
  execFileSync(process.execPath,[fileURLToPath(new URL('./catalog.mjs',import.meta.url)),'--check']);
});
