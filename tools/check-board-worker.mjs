// Run the real Worker and Durable Object against a loopback AeroAPI fixture.
// No credentials, production state, or upstream flight calls are needed.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir, mkdtemp, readFile, writeFile, copyFile, rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {setTimeout as sleep} from 'node:timers/promises';

await mkdir('.wrangler',{recursive:true});
const root=await mkdtemp('.wrangler/board-test-');
let calls=0,reportCalls=0,worker;
const api=createServer((req,res)=>{
  if(req.url.startsWith('/v2/point/')){
    reportCalls++;
    if(req.headers['x-api-key']){
      res.writeHead(401);
      res.end('invalid api key');
      return;
    }
    const now=Date.now();
    res.end(JSON.stringify({now,ac:[{flight:'SWA101',t:'B738',hex:'abc123',lat:30.201,lon:-97.667,gs:0,alt_baro:'ground',seen_pos:0},
      {flight:'SKW6186',t:'E75L',r:'N514SY',hex:'fd2345',lat:30.201,lon:-97.667,gs:0,alt_baro:'ground',seen_pos:0}]}));
    return;
  }
  calls++;
  assert.equal(req.url,'/aeroapi/airports/KAUS/flights?type=Airline&max_pages=1');
  assert.equal(req.headers['x-apikey'],'fixture');
  res.setHeader('Content-Type','application/json');
  const arrival={ident_iata:'WN101',gate_destination:'6',destination:{code_iata:'AUS'},operator_iata:'WN',
    aircraft_type:'B738',actual_in:new Date(Date.now()-120000).toISOString()};
  res.end(JSON.stringify({arrivals:[arrival,{...arrival,ident_iata:'WN202',gate_destination:'22',
    origin:{code_iata:'DAL'},registration:'N222TEST'}]}));
});
api.listen(0,'127.0.0.1');
await once(api,'listening');
try {
  await mkdir(root+'/api');
  await mkdir(root+'/airport');
  await copyFile('airport/commercial.js',root+'/airport/commercial.js');
  await mkdir(root+'/worker');
  for(const file of ['index.mjs','board.mjs','feeds.mjs','atis.mjs','gates.mjs','receiver.mjs','parked.mjs','webfids.mjs']) await copyFile('worker/'+file,root+'/worker/'+file);
  const feeds=await readFile('worker/feeds.mjs','utf8');
  await writeFile(root+'/worker/feeds.mjs',feeds.replace('https://api.adsb.lol','http://127.0.0.1:'+api.address().port));
  const source=await readFile('api/aus-flights.js','utf8');
  const local=source.replace('https://aeroapi.flightaware.com','http://127.0.0.1:'+api.address().port);
  assert.notEqual(local,source);
  assert(!local.includes('flightaware.com/aeroapi'));
  await writeFile(root+'/api/aus-flights.js',local);
  const {main,compatibility_date,durable_objects,migrations}=JSON.parse(await readFile('wrangler.jsonc','utf8'));
  const token='fixture-only-'.repeat(3);
  await writeFile(root+'/wrangler.jsonc',JSON.stringify({
    name:'aus-board-test',main,compatibility_date,durable_objects,migrations,
    vars:{TRAFFIC_DAILY_LIMIT:'480',ADSB_LOL_API_KEY:'rejected-fixture',FLIGHTAWARE_API_KEY:'fixture',FLIGHTAWARE_DAILY_LIMIT:'1',AUS_BOARD_ACCESS:token}
  }));
  const port=8873;
  const url='http://127.0.0.1:'+port+'/api/aus-flights';
  const headers={Authorization:'Bearer '+token};
  worker=spawn(process.execPath,['node_modules/wrangler/bin/wrangler.js','dev','--local','--ip','127.0.0.1','--port',String(port),
    '--config',root+'/wrangler.jsonc','--persist-to',root+'/state','--show-interactive-dev-session=false'],
    {stdio:['ignore','ignore','inherit'],env:{...process.env,WRANGLER_SEND_METRICS:'false'}});
  for(let i=0;i<80;i++){
    if(worker.exitCode!==null) throw Error('Worker failed to start');
    if(await fetch(url,{method:'HEAD'}).catch(()=>null)) break;
    await sleep(200);
  }
  assert.equal((await fetch(url)).status,403);
  const traffic=url.replace('flights','traffic');
  const positions=async opts=>{
    const response=await fetch(traffic,opts);
    assert.equal(response.status,200);
    assert.equal(response.headers.get('X-AUS-Key'),'refused');
    const data=await response.json();
    assert.equal(data.keyRefused,true);
    assert.equal(data.nextRefresh-data.fetched,180000);
    assert.doesNotMatch(JSON.stringify(data),/N514SY|fd2345/);
    assert.equal(data.stands,undefined);
    assert.doesNotMatch(JSON.stringify(data),/N222TEST/);
    const jet=data.aircraft.find(row=>row.ident==='SKW6186');
    assert.ok(jet);
    if(jet.at>=Date.UTC(2026,11,1) && jet.at<Date.UTC(2027,3,1)) assert.equal(jet.paintHint,'american');
    return data.aircraft[0];
  };
  const first=await positions({headers});
  assert.match(first.trackId,/^[a-f0-9]{24}$/);
  assert.equal(first.boardGate,undefined);
  assert.equal(calls,0);
  const responses=await Promise.all(Array.from({length:8},(_,i)=>fetch(url+'?test='+i,{headers})));
  console.log('Worker responses',responses.map(r=>r.status),'upstream attempts',calls);
  assert.equal(calls,1);
  const boards=await Promise.all(responses.map(r=>r.json()));
  assert.equal(boards[0].arrivals[0].ident,'WN101');
  for(const b of boards)assert.deepEqual(b,boards[0]);
  assert.deepEqual(await positions({headers}),first);
  assert.deepEqual(await positions(),first);
  assert.equal(calls,1);
  assert.equal(reportCalls,2);
  assert.equal((await fetch(url)).status,403);
}finally{
  if(worker && worker.exitCode===null){const done=once(worker,'exit');worker.kill();await done;}
  api.close();
  await rm(root,{recursive:true,force:true});
}
