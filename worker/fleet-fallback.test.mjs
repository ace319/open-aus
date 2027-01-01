import test from 'node:test';
import assert from 'node:assert/strict';
import commercial from '../airport/commercial.js';
import {feeds} from './feeds.mjs';
import {parseBoard} from './webfids.mjs';
globalThis.window={AUS:{commercial}};
for(const f of ['aircraft',...['b737','a320','a220','e175','crj','b767','widebody','bizjet','c208','aus-airlines'].map(t=>'types/'+t)])
  await import('../plane/'+f+'.js');
await import('../airport/live.js');
const {model}=window.AUS.live;

test('known passenger jet substitutes preserve the observed type and use an available livery',()=>{
  for(const [type,target] of Object.entries(commercial.substitute)){
    const row=Object.freeze({type,ident:'DAL123',at:100});
    const choice=model(row);
    assert.ok(choice,type);
    assert.equal(choice.type,window.FLEET[type.toLowerCase()]?type.toLowerCase():target);
    assert.ok(choice.spec.liveries[choice.livery]);
    assert.equal(row.type,type);
  }
  assert.equal(model({type:'BCS1',ident:'DAL123'}).livery,'delta');
  assert.equal(model({type:'E195',ident:'ENY123'}).livery,'american');
  assert.equal(model({type:'E170',ident:'ENY123'}).substitute,false);
  assert.equal(model({type:'E295',ident:'POE123'}).type,'e295');
});

test('unsupported propulsion, private flights and unknown equipment receive no jet substitution',()=>{
  for(const type of ['AT76','DH8D','ZZZZ','PC12'])assert.equal(model({type,ident:'UAL123'}),null);
  for(const ident of ['EJA123','N123AB'])assert.equal(model({ident,type:'E195'}),null);
  assert.equal(model({operation:'Cargo',ident:'DAL123',type:'A20N'}),null);
});

test('intake passes E170 and known regional jets without bypassing aircraft exclusions',()=>{
  const ac=['E170','E195','AT76','ZZZZ'].map((t,i)=>({t,flight:'ENY'+(123+i),lat:30.19,lon:-97.67,alt_baro:'ground',gs:5,seen_pos:0}));
  ac.push({...ac[1],flight:'ENY222',dbFlags:1});
  const rows=feeds.traffic.parse(JSON.stringify({now:100000,ac}),100000).aircraft;
  assert.deepEqual(rows.map(r=>r.type).sort(),['E170','E195']);
});

test('AUS board equipment resolves to existing exact models',()=>{
  for(const [code,type] of [['772','B772'],['295','E295']]){
    const [row]=parseBoard('<data><flight><stt>2026-12-31T12:00:00</stt><flightNumber>UA123</flightNumber><TYP>'+code+'</TYP></flight></data>',true);
    assert.equal(row.type,type);
  }
});

test('the grounds can load the aircraft catalog after live.js',async()=>{
  const {runInNewContext}=await import('node:vm');
  const {readFileSync}=await import('node:fs');
  const page={...window,AUS:{}};
  const sandbox={window:page};
  for(const script of ['live','commercial'])
    runInNewContext(readFileSync(new URL('../airport/'+script+'.js',import.meta.url),'utf8'),sandbox);
  assert.equal(page.AUS.live.model({ident:'DAL123',type:'BCS1'}).type,'a223');
  assert.equal(page.AUS.live.model({ident:'UAL123',type:'E70'}).livery,'united');
});
