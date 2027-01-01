import test from 'node:test';
import assert from 'node:assert/strict';
import {positions} from './positions.mjs';
test('public grounds expose only board and FlyItaly snapshots',async()=>{
  const origin='https://openausairport.com';
  const req=(from=origin)=>new Request(origin+'/api/positions',{method:'POST',headers:{Origin:from,'X-AUS-Demand':'explore'}});
  const env={OBSERVER:{snapshot:async mode=>{
    assert.equal(mode,'explore');
    return {events:['tais','fia','board','tfdm','unknown'].map(source=>({source})),
      schedule:{interval:8,used:200},board:{stands:[]},secret:true};
  }}};
  assert.equal((await positions(req('https://example.com'),env)).status,404);
  assert.equal((await positions(req(),{})).status,503);
  const r=await positions(req(),env);
  assert.match(r.headers.get('cache-control'),/no-store/);
  assert.deepEqual(await r.json(),{events:[{source:'fia'},{source:'board'}],schedule:{interval:8},board:{stands:[]}});
});
