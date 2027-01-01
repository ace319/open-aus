// Opt-in, one anonymous ADS-B request and the two public board documents.
// --gates-only substitutes an outage for the position request.
// Keep raw responses in memory. Print only aggregates and modeled gates.
import assert from 'node:assert/strict';
import {readFeed,feeds} from '../worker/feeds.mjs';
import {ausBoard,parseBoard} from '../worker/webfids.mjs';
globalThis.window={};
for(const name of ['data','field','kit','tracking','live']) await import('../airport/'+name+'.js');
await import('../plane/aircraft.js');
for(const type of ['b737','a320','a220','e175','crj','b767','widebody','bizjet','c208','aus-airlines'])
  await import('../plane/types/'+type+'.js');
const {AUS}=window;
const config={TRAFFIC_DAILY_LIMIT:480,WEBFIDS_ENABLED:'aus-turns'};
const storage=new Map(),kv={get:k=>storage.get(k),put:(k,v)=>storage.set(k,v)};
const calls=[],counts={};
const gatesOnly=process.argv.includes('--gates-only');
const load=async(url,init)=>{
  assert.ok([feeds.traffic.url,...ausBoard].includes(url) && !calls.includes(url));
  calls.push(url);
  if(gatesOnly && url===feeds.traffic.url) return new Response('',{status:429});
  const response=await fetch(url,init);
  console.log(url===feeds.traffic.url?'ADS-B':url.split('update')[1],response.status);
  if(response.ok && ausBoard.includes(url)){
    const arrival=url===ausBoard[0];
    counts[arrival?'arrivals':'departures']=parseBoard(await response.clone().text(),arrival).length;
  }
  return response;
};
const now=Date.now();
const report=await (await readFeed(kv,config,'traffic',now,load)).json();
assert.ok(report.aircraft,report.reason||report.error);
assert.ok(report.stands,'No fresh board');
assert.equal(!!report.gatesOnly,gatesOnly);
const rows=AUS.live.gateRows(report,AUS.util);
const unique=(list,field)=>assert.equal(new Set(list.map(r=>r[field])).size,list.length,field);
unique(rows,'gate');
for(const field of ['trackId','ident']) unique([...report.aircraft,...rows].filter(r=>r[field]),field);
const again=await (await readFeed(kv,config,'traffic',now+1000,load)).json();
assert.deepEqual(again.stands,report.stands);
assert.equal(calls.length,3);
console.log({utc:new Date(now).toISOString(),...counts,reported:report.aircraft.length,
  candidates:kv.get('ausTurns').events.length,unmatchedStands:report.stands.length,
  modeled:rows.length,gates:rows.map(r=>Number(r.gate)).sort((a,b)=>a-b),
  modeledTurns:rows.filter(r=>r.outbound).length,reportedTurns:report.aircraft.filter(r=>r.outbound).length});
