import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// Exercise the actual Worker entrypoint with synthetic bindings and no live feeds.
test('a report persists evidence separately and only authenticated GET can retrieve it',async t=>{
  const hooks=registerHooks({
    resolve(id,ctx,next){
      if(id==='cloudflare:workers')return {url:id,shortCircuit:true};
      return next(id,ctx);
    },
    load(url,ctx,next){
      const module=source=>({format:'module',source,shortCircuit:true});
      if(url==='cloudflare:workers')return module('export class DurableObject { constructor(ctx,env){this.ctx=ctx;this.env=env} } export class WorkerEntrypoint {}');
      if(url.endsWith('.java'))return module('export default ""');
      if(url.endsWith('/fleet.json'))return module('export default {}');
      return next(url,ctx);
    }
  });
  t.after(()=>hooks.deregister());
  const {Observer,default:worker}=await import('./index.mjs');
  const db=new Map();
  const storage={
    transaction:fn=>fn(storage),setAlarm:async()=>{},
    get:async k=>Array.isArray(k)?new Map(k.map(i=>[i,db.get(i)])):db.get(k),
    put:async (k,v)=>{for(const [key,value] of Object.entries(typeof k==='object'?k:{[k]:v}))db.set(key,structuredClone(value))}
  };
  const env={READ_KEY:'fixture',FAA:{getByName:()=>({health:async()=>({}),stream:async()=>[[],[]]})}};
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
