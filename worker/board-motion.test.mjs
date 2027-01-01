import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window={};
for(const file of ['airport/data','airport/field','airport/kit','airport/traffic','airport/departures','airport/operations','plane/aircraft',...['b737','a320','a220','e175','crj','b767','widebody','bizjet','c208','aus-airlines'].map(t=>'plane/types/'+t),'airport/commercial','airport/route-data','airport/live']) await import('../'+file+'.js');
const {AUS}=window;
const now=Date.parse('2026-12-30T16:45:00Z');
const out={ident:'UAL779',gate:'33',type:'B738',city:'DEN',trackId:'one',at:now-120000,arrival:false};
const incoming={ident:'UAL1823',gate:'31',type:'A320',city:'IAH',trackId:'two',at:now+90000,arrival:true};
const report=(...movements)=>({aircraft:[],gatesOnly:true,movements});
test('board motion follows the gate path and keeps its clock across refreshes',()=>{
  for(const north of [false,true]){
    for(const event of [out,incoming]){
      const project=AUS.live.boardPaths();
      const atis={departures:[north?'36R':'18L']};
      const [row]=project(report(event),now,atis);
      const [next]=project(report(event),now+30000,atis);
      assert.ok(row && next);
      assert.equal(row.boardPath,next.boardPath);
      assert.equal(row.start,next.start);
      const path=row.boardPath;
      assert.equal(AUS.live.routeFor(row).codes,event.arrival?'IAH → AUS':'AUS → DEN');
      if(event.arrival){
        assert.equal(row.start+path.events.dock*1000,event.at);
        assert.ok(path.sample(0).height>0);
        assert.equal(path.sample(path.events.dock).height,0);
      }else{
        assert.equal(row.start,event.at);
        assert.equal(path.sample(0).height,0);
        assert.ok(path.sample(path.duration-1).height>0);
      }
      assert.deepEqual(project(report(event),now+1200000,atis),[]);
    }
  }
});
test('estimates yield to the position feed, occupied stands and competing paths',()=>{
  const project=AUS.live.boardPaths();
  const occupied={...report(out),stands:[{gate:out.gate}]};
  assert.deepEqual(project(occupied,now),[]);
  assert.deepEqual(project({...report(out),gatesOnly:false},now),[]);
  assert.deepEqual(project({...report(out),aircraft:[out]},now),[]);
  assert.equal(project(report(out,{...out,ident:'UAL812',trackId:'three',gate:'34'}),now).length,1);
});
