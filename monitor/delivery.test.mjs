import test from 'node:test';
import assert from 'node:assert/strict';
import {observerFixture} from './observer-fixture.mjs';
import {positions} from '../worker/positions.mjs';

const start=Date.parse('2027-01-01T20:00:00Z');
const origin='https://example.org';
async function viewer(t){
  const {db,env,storage,Observer}=await observerFixture(t);
  let now=start,calls=0,observer;
  const opts={};
  const restart=()=>{observer=new Observer({storage},env);};
  restart();
  env.FLYITALY_B64=btoa('fixture');
  t.mock.method(Date,'now',()=>now);
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.includes('flyitaly'))return Response.json({now,ac:[]});
    calls++;
    const arrival=url.endsWith('Arrivals');
    if(opts.fail===(arrival?'arrivals':'departures'))return new Response('',{status:503});
    const time=opts.past?'12:00':'15:00';
    return new Response(`<data><flight><flightNumber>${arrival?'AA123':'WN456'}</flightNumber>
      <REG>N000ZZ</REG><CTY>DEN</CTY><TYP>738</TYP><gate>12</gate>
      <stt>2027-01-01T${time}:00</stt></flight></data>`);
  });
  async function read(seconds){
    now=start+seconds*1000;
    const response=await positions(new Request(origin+'/api/positions',{method:'POST',
      headers:{Origin:origin,'X-AUS-Demand':'explore'}}),{OBSERVER:observer});
    assert.equal(response.status,200);
    const result=await response.json();
    assert.doesNotMatch(JSON.stringify(result),/N000ZZ|equipment|delivery|expected/);
    return result;
  }
  return {db,opts,restart,read,calls:()=>calls,status:()=>observer.status()};
}

test('a new observer serves the last public board without another airport request or synthetic movement',async t=>{
  const v=await viewer(t);
  const warm=await v.read(0);
  assert.equal(warm.board.arrivals[0].number,'AA123');
  assert.equal(warm.board.departures[0].number,'WN456');
  assert.doesNotMatch(JSON.stringify(v.db.get('display')),/N000ZZ|registration|trackId|turns|legs|event|equipment/);
  v.restart();
  const cold=await v.read(24);
  assert.deepEqual(cold.board,warm.board);
  assert.equal(cold.events.length,0);
  assert.equal(v.calls(),2);
  assert.equal((await v.status()).today.delivery,undefined);
});

test('a failed direction keeps its own timestamp and expires independently before recovering',async t=>{
  const v=await viewer(t);
  await v.read(0);
  v.opts.fail='arrivals';
  const mixed=await v.read(60);
  assert.deepEqual(mixed.board.updated,{arrivals:start,departures:start+60000});
  v.restart();
  assert.equal((await v.read(90)).board.arrivals.length,1);
  const expired=await v.read(91);
  assert.deepEqual(expired.board.updated,{arrivals:null,departures:start+60000});
  assert.equal(expired.board.arrivals.length,0);
  assert.equal(expired.board.departures.length,1);
  v.opts.fail=null;
  assert.equal((await v.read(120)).board.arrivals.length,1);
  assert.equal((await v.status()).today.delivery,undefined);
});

test('an unavailable feed is distinct from a successful schedule with no eligible flights',async t=>{
  const v=await viewer(t);
  v.opts.fail='departures';
  v.opts.past=true;
  await v.read(0);
  v.restart();
  const {board}=await v.read(20);
  assert.deepEqual(board.arrivals,[]);
  assert.deepEqual(board.departures,[]);
  assert.deepEqual(board.updated,{arrivals:start,departures:null});
  assert.equal((await v.status()).today.delivery,undefined);
});

test('a successful empty window replaces previously cached flights',async t=>{
  const v=await viewer(t);
  await v.read(0);
  v.opts.past=true;
  await v.read(60);
  v.restart();
  const {board}=await v.read(70);
  assert.deepEqual(board.updated,{arrivals:start+60000,departures:start+60000});
  assert.deepEqual([...board.arrivals,...board.departures],[]);
  assert.equal((await v.status()).today.delivery,undefined);
});

test('a lost display is flagged once per source revision and survives recovery in aggregate status',async t=>{
  const v=await viewer(t);
  await v.read(0);
  v.db.get('display').arrivals.rows=[];
  v.restart();
  assert.equal((await v.read(20)).board.updated.arrivals,null);
  assert.equal((await v.read(24)).board.departures.length,1);
  v.restart();
  assert.equal((await v.read(60)).board.arrivals.length,1);
  const status=await v.status();
  assert.deepEqual(status.today.delivery.arrivals,{at:start,expected:1,delivered:0,misses:1});
  assert.doesNotMatch(JSON.stringify(status),/AA123|WN456|N000ZZ|DEN/);
});
