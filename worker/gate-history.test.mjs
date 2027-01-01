import test from 'node:test';
import assert from 'node:assert/strict';
import {gateHistory} from '../tools/gate-history.mjs';
const events=[{at:1000,id:'A',ident:'IN',arrival:true},{at:300000,id:'A',ident:'OUT',arrival:false}];
const fix=(at,ident,trackId='A',gate='25')=>({at,gate,row:{trackId,ident,alt:'ground',knots:0,type:'B738'}});
const run=points=>gateHistory(points,events,0,86400000,p=>p.gate);
test('the same track and stand can support a turn across a callsign change',()=>{
  const h=run([fix(30000,'IN'),fix(240000,'OUT')]);
  assert.equal(h.turns.length,1);
  assert.deepEqual(h.legs.map(e=>e.estimatedGate),['25','25']);
  assert.equal(h.legs[0].firstObservedAtStand,30000);
  assert.equal(events[0].estimatedGate,undefined);
});
test('contradictory, isolated and short fixes leave gates unknown',()=>{
  for(const points of [[fix(30000,'IN')],[fix(30000,'IN'),fix(31000,'OUT')],
    [fix(30000,'IN'),fix(50000,'OTHER','B'),fix(240000,'OUT')],
    [fix(30000,'IN'),fix(50000,'IN','A','26'),fix(240000,'OUT')]]){
    assert.equal(run(points).summary.estimated,0);
  }
});
