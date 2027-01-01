import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBoard,displayArrivals} from './webfids.mjs';
globalThis.window={AUS:{inside:{}}};
await import('../airport/inside/claim.js');
const {claimRows}=window.AUS.inside;
const now=Date.parse('2026-12-27T17:00:00Z');
const xml=bags=>'<data><flight><flightNumber>WN 492</flightNumber><stt>2026-12-27T11:00:00</stt><status>Arrived 11:00A</status><gate>19</gate><CTY>DAL</CTY><REG>PRIVATE</REG><bags>'+bags+'</bags></flight></data>';
test('a published belt overrides assumptions and changes on the next board refresh',()=>{
  for(const value of ['5','4','8','6','7','&#160;','0','9','03','1/2','<b>4</b>']){
    const arrivals=displayArrivals(parseBoard(xml(value),true),now);
    assert.equal(arrivals.length,1);
    assert.ok(!JSON.stringify(arrivals).includes('PRIVATE'));
    const [row]=claimRows({arrivals,asOf:now},now);
    assert.equal(row.carousel,/^[1-8]$/.test(value)?Number(value):null);
    assert.equal(row.estimated,false);
    assert.equal(row.number,'WN492');
  }
});
test('only replay gets estimated belts, and expired, canceled or diverted arrivals disappear',()=>{
  const sample={at:now,number:'AA421',city:'Dallas',code:'DFW',status:'Arrived'};
  const arrivals=[sample,{...sample,number:'BA191',code:'LHR'},...['Canceled','Diverted'].map(status=>({...sample,status})),
    {...sample,at:now-1800001},{...sample,at:now+3600001}];
  const board={arrivals,asOf:now};
  assert.deepEqual(claimRows(board,now).map(r=>r.carousel),[null,null]);
  const replay=claimRows({...board,replay:true},now);
  assert.deepEqual(replay.map(r=>r.carousel),[3,8]);
  assert.ok(replay.every(r=>r.estimated));
  assert.deepEqual(claimRows(board,now+120000),[]);
});
