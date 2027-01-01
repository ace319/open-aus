import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {privateJpeg} from './jpeg.mjs';
import {evidence} from './evidence.mjs';
import {captureDate} from '../evidence/date.js';
import {gates} from '../evidence/catalog.js';

test('evidence stays closed when storage or credentials are absent',async()=>{
  const ready={EVIDENCE_DB:{},EVIDENCE_PHOTOS:{},EVIDENCE_SITE_KEY:'public',
    EVIDENCE_REVIEW_KEY:'x'.repeat(32),EVIDENCE_TURNSTILE_SECRET:'private'};
  const api='https://example.org/api/evidence';
  for (const key of Object.keys(ready)) {
    const partial={...ready,[key]:undefined};
    const config=await evidence(new Request(api+'/config'),partial);
    assert.deepEqual(await config.json(),{siteKey:null});
    assert.equal((await evidence(new Request(api,{method:'POST'}),partial)).status,503);
  }
  assert.deepEqual(await (await evidence(new Request(api+'/config'),ready)).json(),{siteKey:'public'});
  const denied=await evidence(new Request(api+'/library'),ready);
  assert.equal(denied.status,401);
  assert.match(denied.headers.get('Cache-Control'),/no-store/);
});

test('gate picker stays consistent with the airport',()=>{
  const data=readFileSync(new URL('../airport/field.js',import.meta.url),'utf8');
  const field=JSON.parse(data.split('window.AUS.field = ')[1].trim().replace(/;$/,''));
  assert.deepEqual(new Set(field.gates.map(g=>'Gate '+g.ref)),new Set(gates));
});

test('JPEG storage removes EXIF, XMP and comments even from direct uploads',()=>{
  const original=readFileSync(new URL('../airport/film/hero.jpg',import.meta.url));
  const marker=id=>Buffer.from([255,id,0,6,65,66,67,68]);
  const tagged=Buffer.concat([original.subarray(0,2),marker(225),marker(254),marker(237),original.subarray(2)]);
  const clean=privateJpeg(tagged);
  assert.ok(clean?.length);
  assert.deepEqual(clean,privateJpeg(original));
  assert.deepEqual(privateJpeg(clean),clean);
  for (const invalid of [Buffer.from('abc'),tagged.subarray(0,-1),Buffer.concat([original,marker(225)]),
    Buffer.from([255,216,255,225,0,0,255,217])]) assert.equal(privateJpeg(invalid),null);
});

test('read only a valid original capture date, without filename or device data',()=>{
  const header=new Uint8Array(76);
  header.set([255,216,255,225,0,72,69,120,105,102,0,0]);
  header.set([73,73,42,0,8,0,0,0],12);
  header.set([1,0,0x69,0x87,4,0,1,0,0,0,26,0,0,0],20);
  header.set([1,0,3,0x90,2,0,20,0,0,0,44,0,0,0],38);
  header.set(new TextEncoder().encode('2024:02:29 12:00:00'),56);
  assert.equal(captureDate(header.buffer),'2024-02-29');
  header[59]=51;
  assert.equal(captureDate(header.buffer),'');
  assert.equal(captureDate(header.slice(0,36).buffer),'');
  assert.equal(captureDate(new ArrayBuffer(0)),'');
});
