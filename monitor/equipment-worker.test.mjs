import test from 'node:test';
import assert from 'node:assert/strict';
import {observerFixture} from './observer-fixture.mjs';

test('a report persists evidence separately and only authenticated GET can retrieve it',async t=>{
  const {env,storage,Observer,worker}=await observerFixture(t);
  let monitor=new Observer({storage},env);
  env.MONITOR={getByName:()=>monitor};
  t.mock.method(globalThis,'fetch',async()=>new Response('<data><flight><flightNumber>AA123</flightNumber><TYP>320</TYP><stt>2027-01-01T15:00:00</stt></flight><flight><flightNumber>BBQ9876</flightNumber><REG>N000ZZ</REG><TYP>733</TYP><CTY>GNV</CTY><stt>2027-01-01T15:15:00</stt></flight></data>'));
  await worker.scheduled({},env);
  const get=(path,auth='Bearer fixture',method='GET')=>worker.fetch(new Request('https://example.org/'+path,{method,headers:{Authorization:auth}}),env);
  assert.equal((await get('equipment','')).status,404);
  assert.equal((await get('equipment','Bearer wrong')).status,404);
  assert.equal((await get('equipment','Bearer fixture','POST')).status,404);
  assert.doesNotMatch(await (await get('status')).text(),/N000ZZ|BBQ9876|firstSeen/);
  assert.doesNotMatch(JSON.stringify(await monitor.snapshot('explore')),/N000ZZ|firstSeen/);
  monitor=new Observer({storage},env);
  const response=await get('equipment');
  assert.match(response.headers.get('cache-control'),/no-store/);
  const {records}=await response.json();
  assert.equal(records.length,2);
  assert.equal(records[0].registration,'N000ZZ');
  assert.equal(records[0].samples,1);
});
