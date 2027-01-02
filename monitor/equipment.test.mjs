import test from 'node:test';
import assert from 'node:assert/strict';
import {sample,record} from './audit.mjs';
import {observation,retain} from './equipment.mjs';
import {History} from './stream.mjs';

const now=Date.parse('2027-01-01T20:00:00Z');
const xml=(flight,type)=>`<flight><flightNumber>${flight}</flightNumber><REG>N000ZZ</REG>
  <CTY>GNV</CTY><stt>2027-01-01T15:00:00</stt><TYP>${type}</TYP>
  <city>Untrusted free text</city><status>On Time</status></flight>`;

test('unknown charter rows are private, including when filtered from passenger service',async t=>{
  const history=new History(),batch=[];
  t.mock.method(globalThis,'fetch',async url=>new Response('<data>'+xml('AA123','738')+
    (url.endsWith('Arrivals')?xml('BBQ 9876','733'):xml('B6 456','32M'))+'</data>'));
  const latest=await sample({},null,true,history,(code,f)=>batch.push(observation(code,f)));
  const day={samples:0,feeds:{}};
  record(day,latest);
  assert.equal(batch.length,2);
  assert.deepEqual(batch.find(r=>r.code==='733'),{flight:'BBQ9876',carrier:'BBQ',registration:'N000ZZ',
    from:'GNV',to:'AUS',code:'733',scheduled:'2027-01-01T21:00:00.000Z',cancelled:false,diverted:false});
  assert.equal(batch.find(r=>r.code==='32M').from,'AUS');
  assert.equal(latest.arrivals.unknown['733'],1);
  assert.doesNotMatch(JSON.stringify({latest,day}),/BBQ9876|N000ZZ|GNV|B6456/);
  assert.doesNotMatch(JSON.stringify(history.read([[],[]])),/N000ZZ|firstSeen|lastSeen/);
  assert.doesNotMatch(JSON.stringify(batch),/Untrusted/);
});

test('same scheduled service counts once per sample and expires after seven days',()=>{
  const row={code:'32M',flight:'B6123',scheduled:'2027-01-01T21:00:00.000Z',from:'AUS',to:'BOS'};
  const a=retain([], [row,row],now);
  const b=retain(a,[{...row,registration:'N000ZZ'}],now+60000);
  assert.equal(b.length,1);
  assert.equal(b[0].samples,2);
  assert.equal(b[0].firstSeen,new Date(now).toISOString());
  assert.equal(b[0].registration,'N000ZZ');
  assert.equal(retain(b,[{...row,scheduled:'2027-01-02T21:00:00.000Z'}],now+120000).length,2);
  assert.deepEqual(retain(b,[],now+60000+7*86400000),[]);
  assert.equal(retain([],Array.from({length:250},(_,i)=>({...row,flight:'AA'+i})),now).length,192);
  assert.equal(observation('32M',{...row,ident:'foreign text'}),undefined);
});
