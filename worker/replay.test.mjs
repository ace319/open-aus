import test from 'node:test';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
globalThis.window={AUS:{},location:{hostname:'localhost',search:'?flights=replay'}};
await import('../airport/replay.js');
const {open}=window.AUS.replay;
const data=JSON.parse(gunzipSync(readFileSync(new URL('../airport/aus-20261227.bin',import.meta.url))));
const fixture=JSON.parse(gunzipSync(readFileSync(new URL('../airport/board-20261227.bin',import.meta.url))));
test('departure queues and taxi-in use recorded events even without the simulated board',()=>{
  const archive=open(data,data.start);
  const q=archive.sample(Date.parse('2026-12-27T11:23:21Z')).report;
  for(const ident of ['SWA286','SWA205'])
    assert.ok(q.outbound.includes(q.aircraft.find(r=>r.ident===ident).trackId));
  const arrival=archive.sample(Date.parse('2026-12-27T15:47:30Z')).report;
  assert.ok(arrival.inbound.includes(arrival.aircraft.find(r=>r.ident==='AAL2604').trackId));
});
test('simulated gate stays never replace a recorded aircraft or double book a stand',()=>{
  const archive=open(data,data.start,fixture);
  let parked=0;
  for(let i=0;i<data.frames.length;i++){
    const now=data.start+i*data.step;
    const {report}=archive.sample(now);
    const {aircraft,stands}=report;
    // The recording as it was, apart from altitude: the next test covers that.
    assert.deepEqual(aircraft.map(({seaLevel,alt,...r})=>r),data.frames[i].map(({alt,...r})=>r));
    const all=[...aircraft,...stands];
    assert.equal(new Set(all.map(r=>r.trackId)).size,all.length);
    assert.equal(new Set(stands.map(r=>r.gate)).size,stands.length);
    for(const r of stands){
      assert.ok(r.simulatedBoard && r.first<=now && now<r.last);
      assert.notEqual(r.gate,'13');
      assert.ok(!aircraft.some(a=>a.ident===r.ident || a.ident===r.outbound));
    }
    parked+=stands.length;
  }
  assert.ok(parked>0);
  assert.throws(()=>open(data,data.start,{...fixture,start:0}));
  const board=archive.board(Date.parse('2026-12-27T15:46:07Z'));
  assert.ok(board.arrivals.find(r=>r.number==='AAL2604').gate);
  assert.ok(board.departures.find(r=>r.number==='SWA345').gate);
});
test('altitudes are corrected for the air pressure of the recorded day',()=>{
  const archive=open(data,data.start,fixture),off=new Map(),low=[];
  for(let i=0;i<data.frames.length;i++){
    const raw=data.frames[i],{aircraft}=archive.sample(data.start+i*data.step).report;
    aircraft.forEach((r,n)=>{
      const was=raw[n].alt,hour=Math.floor((r.at-data.start)/3600000);
      if(was==='ground' || was>18000) return assert.equal(r.alt,was);
      const by=r.alt-was;
      assert.ok(by>=300 && by<=500,hour+'h '+by);
      (off.get(hour)??off.set(hour,[]).get(hour)).push(by);
      if(r.knots>90 && r.climb<0 && was<100) low.push(r.alt);
    });
  }
  // 30.46 inches at 10 in the morning is 494 ft and 30.29 in the evening is 339 ft.
  assert.ok(off.get(10).every(v=>Math.abs(v-490)<=25) && off.get(18).every(v=>Math.abs(v-337)<=25));
  // Aircraft about to touch down once read below sea level. The runways are 470 to 542 ft above it.
  low.sort((a,b)=>a-b);
  assert.ok(low.length>50 && low[0]>=375);
  assert.ok(low[low.length>>1]>=450 && low[low.length>>1]<=525);
});
test('replay uses Austin wall time on both standard and daylight time',()=>{
  for(const iso of ['2026-12-29T15:46:07.123Z','2026-07-08T14:46:07.123Z']){
    const now=Date.parse(iso),archive=open(data,now);
    const {report,next,index,wait,time}=archive.sample(now);
    assert.equal(index,1406);
    assert.equal(time,Date.parse('2026-12-27T15:46:07.123Z'));
    assert.equal(wait,7877);
    assert.equal(next.fetched,report.fetched+25000);
    const board=archive.board(now);
    assert.ok(board.arrivals.some(r=>r.number==='AAL2604'));
    assert.ok(board.departures.some(r=>r.number==='SWA345'));
    report.aircraft[0].ident='changed';
    assert.notEqual(archive.sample(now).report.aircraft[0].ident,'changed');
  }
});
test('last frame has no continuation across midnight and day repeats exactly',()=>{
  const now=data.start, archive=open(data,now);
  assert.equal(data.events.length,533);
  assert.equal(data.frames.flat().length,23172);
  assert.equal(archive.sample(now+86399999).next,null);
  assert.deepEqual(archive.sample(now+86400000).report,archive.sample(now).report);
  assert.throws(()=>open({...data,frames:data.frames.slice(1)}));
});
test('the homepage lists only flights with an aircraft to open',()=>{
  const now=Date.parse('2026-12-27T15:46:07Z'),archive=open(data,now,fixture);
  const here=archive.present(now),{report}=archive.sample(now);
  assert.ok(here.has('AAL2604') && here.has('SWA345'));
  for(const r of report.aircraft) if(r.ident) assert.ok(here.has(r.ident));
  for(const r of report.stands) assert.ok(here.has(r.ident) && (!r.outbound || here.has(r.outbound)));
  assert.ok(archive.board(now).departures.some(r=>here.has(r.number)));
  assert.ok(!here.has(undefined) && !here.has('ZZZ1'));
});

test('terminal departures use the replay day and roll forward independently of the activity list',()=>{
  const wall=Date.parse('2026-12-29T15:46:07Z'), archive=open(data,wall,fixture);
  const describe=row=>({number:row.ident,type:row.type});
  const board=archive.terminalBoard(wall,describe);
  assert.equal(board.asOf,Date.parse('2026-12-27T15:46:07Z'));
  assert.ok(board.departures.length>11);
  const first=board.departures[0];
  assert.equal(first.at+1,board.nextChange);
  assert.equal(archive.terminalBoard(wall+first.at-board.asOf+1,describe).departures
    .some(r=>r.number===first.number && r.at===first.at),false);
  const activity=archive.board(wall);
  for(const r of activity.departures.filter(r=>r.at>=activity.asOf)){
    const match=board.departures.find(d=>d.number===r.number && d.at===r.at);
    assert.equal(match.gate,r.gate);
    assert.equal(match.trackId,r.trackId);
  }
  const seen=new Set();
  for(let i=0;i<96;i++){
    const {asOf,departures}=archive.terminalBoard(data.start+i*900000,describe);
    assert.ok(departures.length>=11);
    assert.equal(new Set(departures.map(d=>d.trackId+'/'+d.at)).size,departures.length);
    for(const d of departures){
      assert.ok(d.type && d.at>=asOf && d.at<asOf+86400000);
      seen.add(d.trackId+'/'+(d.at%86400000));
    }
  }
  assert.equal(seen.size,fixture.legs.filter(r=>!r.arrival).length);
  const midnight=data.start+86400000;
  const last=archive.terminalBoard(midnight-1,describe), next=archive.terminalBoard(midnight,describe);
  assert.equal(last.nextChange,midnight);
  assert.equal(last.departures[0].status,'Est. +1 day');
  assert.equal(next.departures[0].status,'Estimated');
  assert.equal(next.departures[0].number,last.departures[0].number);
  assert.equal(next.departures[0].at,last.departures[0].at-86400000);
});

async function loadViewer(t,wall){
  const {AUS}=window;
  for(const file of ['airport/data','airport/kit','plane/aircraft',
    ...['b737','a320','a220','e175','crj','b767','widebody','bizjet','c208','aus-airlines'].map(name=>'plane/types/'+name),
    'airport/commercial','airport/route-data','airport/inside/shops','airport/inside/model','airport/live'])
    await import('../'+file+'.js');
  t.mock.method(Date,'now',()=>wall);
  t.mock.method(AUS.replay,'load',async()=>open(data,wall,fixture));
  globalThis.document=new EventTarget();
  t.after(()=>{delete globalThis.document;});
  await AUS.live.firstReport();
  return AUS;
}

test('every recorded report, gate visit and onward departure has a named local route',async t=>{
  const {live,routeData}=await loadViewer(t,data.start);
  const archive=open(data,data.start,fixture);
  function check(row){
    const route=live.routeFor(row,{},live.model(row)?.partner);
    assert.ok(route && !route.uncertain && !route.overflight,row.ident);
    assert.ok(routeData.cities[route.from] && routeData.cities[route.to],row.ident);
    assert.notEqual(route.from==='AUS',route.to==='AUS',row.ident);
    return route;
  }
  let united=0;
  for(let i=0;i<data.frames.length;i++){
    const {aircraft,stands}=archive.sample(data.start+i*data.step).report;
    for(const row of aircraft){
      const route=check(row);
      if(row.ident==='UAL2196'){
        united++;
        assert.equal(route.cities,'Austin (AUS) → Houston (IAH)');
        // A temporary exit estimate cannot reverse the recorded departure.
        assert.equal(live.routeFor(row,{exit:true}).codes,'AUS → IAH');
      }
      if(row.ident==='SWA375') assert.equal(route.to,row.trackId==='hist304'?'PHX':'MCO');
    }
    for(const row of stands){
      const route=check(row);
      assert.equal(route.from==='AUS',!!row.departureOnly,row.ident);
      if(row.outbound){
        const next=check({...row,ident:row.outbound,at:row.outboundAt,departureOnly:true});
        assert.equal(next.from,'AUS',row.outbound);
        if(row.outbound==='UAL2196') assert.equal(next.to,'IAH');
      }
    }
  }
  assert.equal(united,46);
  const sample=data.frames.flat().find(r=>r.ident==='SWA345');
  assert.equal(check(sample).to,'IND');
  assert.equal(archive.leg({...sample,trackId:'another'}),undefined);
  assert.equal(archive.leg({...sample,at:sample.at+86400000}),undefined);
  assert.equal(live.routeFor({...sample,alt:'ground',boardLeg:'AUS-DEN'}).to,'DEN');
  const types=new Map(data.frames.flat().map(r=>[r.trackId+'/'+r.ident,r.type]));
  for(const e of data.events){
    const row={trackId:e.id,ident:e.ident,at:e.at,alt:'ground',
      type:types.get(e.id+'/'+e.ident)};
    assert.equal(check(row).to==='AUS',e.arrival,e.ident);
  }
});

test('flight search names the other airport for every recorded arrival and departure',async t=>{
  const wall=Date.parse('2026-12-29T15:46:07Z');
  const {live,routeData}=await loadViewer(t,wall);
  const archive=open(data,wall,fixture);
  // Supply the entire repeating day in one update, including rows shifted across midnight.
  const halfDay=12*3600000;
  t.mock.method(live,'watchBoard',send=>send(archive.board(wall,halfDay,halfDay)));
  let rows;
  live.watchFlights(({flights})=>{rows=flights;});
  assert.equal(rows.length,fixture.legs.length);
  for(const f of rows){
    assert.match(f.code,/^[A-Z]{3}$/,f.ident);
    assert.notEqual(f.code,'AUS',f.ident);
    assert.ok(f.city && f.city===routeData.cities[f.code],f.ident);
  }
  // WN440 uses the same number inbound from Denver and outbound to Tampa.
  for(const [ident,arrival,code] of [
    ['AAY1365',true,'SRQ'],['SWA440',true,'DEN'],['SWA440',false,'TPA'],['SWA934',false,'HRL']
  ])
    assert.ok(rows.some(f=>f.ident===ident && f.arrival===arrival && f.code===code),ident);
});

test('terminal subscription supplies a replay clock, outbound cities and gate-ready flight numbers',async t=>{
  const wall=Date.parse('2026-12-29T15:46:07Z');
  const AUS=await loadViewer(t,wall);
  const [report,shift]=await new Promise((resolve,reject)=>{
    const watch=AUS.live.watchTerminal((r,s)=>{watch.stop();resolve([r,s]);},reject);
  });
  assert.equal(wall+shift,Date.parse('2026-12-27T15:46:07Z'));
  const rows=AUS.inside.boardRows(report.departures,wall+shift);
  assert.ok(rows.length>11);
  assert.ok(report.departures.every(r=>r.code && AUS.routeData.cities[r.code]));
  assert.ok(report.arrivals.length && report.arrivals.every(r=>r.code && AUS.routeData.cities[r.code]));
  assert.ok(rows.some(r=>r.city==='Dallas-Fort Worth' && r.to==='DFW'));
  assert.ok(rows.every(r=>r.city && /^[A-Z0-9]{2}\d+[A-Z]?$/.test(r.number)));
  for(const [gate,flight] of AUS.inside.nextByGate(rows))
    assert.equal(flight.at,Math.min(...rows.filter(r=>r.gate===gate).map(r=>r.at)));
});
