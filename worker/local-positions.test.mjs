import test from 'node:test';
import assert from 'node:assert/strict';
import {localPositions} from '../tools/local-positions.mjs';
import {session} from '../tools/gate-data.mjs';

test('local live view respects Retry-After, credits the backup and returns to the primary',async()=>{
  let now=1784000000000;
  const calls=[];
  const read=localPositions(async (url,options)=>{
    const host=new URL(url).hostname;
    calls.push(host);
    assert.equal(options.headers,undefined);
    assert.equal(options.redirect,'error');
    if(calls.length===1) return new Response('',{status:429,headers:{'Retry-After':'600'}});
    return Response.json({now,ac:[]});
  });
  assert.equal((await read(now)).source,'adsb.fi');
  assert.equal(await read(now),undefined);
  now+=300000;
  assert.equal((await read(now)).source,'adsb.fi');
  now+=300000;
  assert.equal((await read(now)).source,'adsb.lol');
  assert.deepEqual(calls,['api.adsb.lol','opendata.adsb.fi','opendata.adsb.fi','api.adsb.lol']);
});

test('local gate view can lose either live feed without substituting sample aircraft',async()=>{
  const now=1784000000000;
  const read=localPositions(async()=>Response.json({now:now-31000,ac:[]}));
  assert.equal(await read(now),undefined);
  const combine=session();
  const board={airport:'AUS',fetched:new Date(now).toISOString(),arrivals:[
    {operator:'WN',ident:'WN123',from:'DAL',to:'AUS',registration:'N123AB',type:'B738',
      gateIn:'22',actualIn:new Date(now-10000).toISOString()}]};
  const gates=combine(board,null,now);
  assert.equal(gates.source,'Board');
  assert.equal(gates.stands.length,1);
  const adsb=combine(null,{now,ac:[{flight:'SWA123',t:'B738',r:'N123AB',lat:30.2,lon:-97.67,
    seen_pos:0,gs:0,alt_baro:'ground'}]},now);
  assert.equal(adsb.aircraft.length,1);
  assert.equal(adsb.stands.length,0);
  assert.doesNotMatch(JSON.stringify([adsb,gates]),/N123AB/);
});

test('pinned flight keeps both directions, follows a gate change, and never leaks board identities',async()=>{
  const {pinnedSchedule}=await import('../tools/gate-data.mjs');
  const now=Date.parse('2026-12-28T22:04Z');
  const flight={operator:'AA',ident:'AA0596',registration:'PRIVATE',type:'A319'};
  const board={fetched:new Date(now).toISOString(),arrivals:[
    {...flight,from:'DFW',gateIn:'28',scheduledIn:'2026-12-28T22:57Z',status:'On Time'},
    {...flight,ident:'AA5961',from:'ORD',gateIn:'12',scheduledIn:'2026-12-28T22:45Z'}],
    departures:[{...flight,to:'DFW',gateOut:'28',scheduledOut:'2026-12-28T23:44Z',estimatedOut:'2026-12-28T23:45Z'}]};
  const match=pinnedSchedule(board,'AA596',now);
  assert.deepEqual(match,{ident:'AAL596',legs:[
    {arrival:true,city:'DFW',gate:'28',at:Date.parse('2026-12-28T22:57Z'),status:'On time'},
    {arrival:false,city:'DFW',gate:'28',at:Date.parse('2026-12-28T23:45Z'),status:'Est.'}]});
  assert.deepEqual(pinnedSchedule(board,'AAL0596',now),match);
  board.departures[0].gateOut='25';
  assert.equal(pinnedSchedule(board,'AA596',now).legs[1].gate,'25');
  assert.equal(pinnedSchedule(board,'AA596',now+120000),undefined);
  assert.equal(pinnedSchedule(board,'AA596A',now).legs.length,0);
  assert.equal(pinnedSchedule(board,'<script>',now),undefined);
});
