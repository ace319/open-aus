import test from 'node:test';
import assert from 'node:assert/strict';
import {plan,reserve,paused,budget} from './polling.mjs';
import {sample} from './audit.mjs';
const noon=Date.parse('2027-01-01T18:00Z');
test('strongest active lease wins and expires without a disconnect',()=>{
  const first=plan(null,noon);
  assert.ok(first.poll&&first.report);
  const exploring=plan(first.state,noon+8000,'explore');
  assert.equal(exploring.summary.interval,8);
  assert.equal(exploring.report,false);
  const following=plan(exploring.state,noon+12000,'follow');
  const another=plan(following.state,noon+12000,'explore');
  assert.ok(following.poll&&!another.poll);
  assert.equal(another.summary.interval,4);
  const renewed=plan(another.state,noon+36000,'explore');
  assert.equal(plan(renewed.state,noon+42000).summary.interval,8);
  assert.equal(plan(renewed.state,noon+66000).summary.interval,60);
});
test('Central wall clock pause also covers the spring clock jump and both seasons',()=>{
  for(const [day,offset] of [['2027-01-02',6],['2027-07-02',5]]){
    const midnight=Date.parse(day+'T00:00Z')+offset*3600000;
    for(const [minute,quiet] of [[119,false],[120,true],[269,true],[270,false]]){
      const p=plan(null,midnight+minute*60000,'follow');
      assert.equal(p.poll,!quiet);
      assert.ok(p.report);
    }
  }
  assert.ok(paused(Date.parse('2027-03-14T08:00Z')));
  assert.ok(!paused(Date.parse('2027-11-07T07:30Z')));
});
test('last reservation is charged even if the provider fails, UTC month resets',()=>{
  const t=Date.parse('2027-01-31T23:58:00Z');
  const p=plan({month:'2027-01',used:budget-1},t,'follow');
  assert.equal(p.state.used,budget);
  assert.equal(plan(p.state,t+60000,'follow').summary.reason,'monthly budget');
  assert.equal(plan(p.state,t+120000,'follow').state.used,1);
  assert.equal(plan(null,noon,'follow',false).state.used,0);
});
test('concurrent alarms, manual checks and viewers share one reservation',async()=>{
  const store=new Map();
  let queue=Promise.resolve();
  const db={transaction(fn){return queue=queue.then(()=>fn({
    get:k=>store.get(k),put:(k,v)=>store.set(k,v),setAlarm:t=>store.set('alarm',t)
  }))}};
  const jobs=await Promise.all(Array.from({length:50},(_,i)=>reserve(db,i%2?'follow':undefined,true,()=>noon)));
  assert.equal(jobs.filter(x=>x.poll).length,1);
  assert.equal(jobs.filter(x=>x.report).length,1);
  assert.equal(store.get('alarm'),noon+4000);
});
test('fast samples never refetch the board or expose aircraft data',async t=>{
  let calls=0;
  t.mock.method(globalThis,'fetch',async url=>{
    calls++;
    assert.ok(url.startsWith('https://api.flyitalyadsb.com/'));
    return new Response(JSON.stringify({ac:[]}));
  });
  assert.equal((await sample({},'test',false)).adsb.total,0);
  assert.equal(calls,1);
});
test('a month of nonstop following stays within budget and still allows idle monitoring',()=>{
  let state,dayEnd=0;
  for(let t=Date.parse('2027-01-01T00:00Z');t<Date.parse('2027-02-01T00:00Z');){
    const p=plan(state,t,'follow');
    if(p.poll)assert.ok(!paused(t));
    assert.ok(p.next>t);
    if(new Date(t).getUTCDate()===31&&p.poll)dayEnd++;
    state=p.state;
    t=p.next;
  }
  assert.ok(state.used<=budget&&state.used>270000&&dayEnd>1000);
});
