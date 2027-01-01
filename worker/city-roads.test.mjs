import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window={};
for (const file of ['data','field','kit','traffic','pieces/roads','pieces/context','pieces/ground','pieces/landside',
  'pieces/campus','pieces/downtown','pieces/city-routes','pieces/city-roads']) await import('../airport/'+file+'.js');

const {field,util,cityRoads,roads,downtown,pieces}=window.AUS;
const plan=cityRoads.plan(util,field.roads), {runs,traffic}=plan;
const airport=roads.highway(field.roads);

test('both edges of SH 71 meet the existing airport deck at the same height',()=>{
  for(const [index,key] of ['west','east'].entries()){
    const near=airport.runs[index], i=index ? 0 : near.pts.length-1;
    const p=runs[key].nodes.at(index ? -1 : 0);
    assert.equal(p.y,near.tops[i]);
    for (const sign of [-1,1]){
      const w=sign===1 ? p.left : -p.right;
      assert.ok(util.dist([p.x+w*p.nx,p.z+w*p.nz],near.xy(i,near.edge(i,sign)))<.001);
    }
  }
});

test('all eight flyovers meet their approaches and clear crossing decks',()=>{
  for(const name of ['SE','SW','NW','NE','EN','ES','WN','WS']){
    const route=runs[name].nodes;
    for(const [p,q] of [[route[0],runs['exit'+name[0]].nodes.at(-1)],[route.at(-1),runs['join'+name[1]].nodes[0]]]){
      assert.deepEqual([p.x,p.y,p.z],[q.x,q.y,q.z]);
    }
  }
  for(const [one,two] of [['south','east'],['north','west'],['south','riverEast'],['north','riverWest'],
    ['SE','south'],['NW','north'],['EN','NW'],['EN','SE'],['WS','NW'],['WS','SE']]){
    let found=false;
    for(const a of runs[one].nodes) for(const b of runs[two].nodes){
      if(Math.abs(a.x-b.x)>9 || Math.abs(a.z-b.z)>9) continue;
      assert.ok(Math.abs(a.y-b.y)>6,one+' crossing '+two);
      found=true;
    }
    assert.ok(found,one+' over '+two);
  }
});

test('six airport traffic lanes continue west with no duplicate local streams',()=>{
  for(const points of airport.traffic){
    const [x,z,h]=points[Math.floor(points.length/2)];
    assert.equal(traffic.filter(l=>l.pts.some((p,i)=>util.dist(p,[x,z])<.01 && Math.abs(l.hv[i]-h)<.01)).length,1);
  }
  const count=city=>pieces.context.publicTraffic(util,field.roads,city).filter(r=>r.highway).length;
  assert.equal(count(false)-count(true),6);
  for(const l of traffic) {
    for(let i=1;i<l.pts.length;i++){
      const ds=l.cum[i]-l.cum[i-1];
      assert.ok(ds>.04 && ds<20);
      assert.ok(Math.abs(l.hv[i]-l.hv[i-1])<.11*ds);
    }
  }
  const long=traffic.filter(l=>l.L>18000);
  assert.equal(long.length,2);
  assert.ok(long.every(l=>Math.max(...l.hv)>23 && l.pts.some(([x,z])=>x>800 && z<0)));
});

test('generated downtown buildings clear I-35 and Riverside',()=>{
  const city=downtown.plan(util,plan);
  for(const [x,z,w,d] of city.blocks) assert.ok(plan.clear(...city.world(x,z),Math.hypot(w,d)/2));
});

test('street traffic keeps its lane and speed across short links and respects bridge levels',()=>{
  const lane=(a,b,rev=false,h=0,cnt=1)=>({
    pts:[[a,0],[b,0]],hv:[h,h],base:'primary',off:1.8,v:14,rev,cnt
  });
  const joined=cityRoads.streetTraffic(util,[
    lane(102,203),lane(102,100,true,0,0),lane(0,100),lane(100,180,false,6),lane(100,0)
  ]);
  const through=joined.find(l=>l.cnt===2);
  assert.equal(joined.length,3);
  assert.equal(through.L,203);
  assert.deepEqual(through.cum,[0,100,102,203]);
  assert.ok(through.pts.every(p=>p[1]===1.8));
  assert.ok(joined.some(l=>l.hv[0]===6 && l.L===80));
  assert.ok(joined.some(l=>l.pts[0][0]===100 && l.pts[0][1]===-1.8));
});

test('traffic on a closed street stays visible around the seam',()=>{
  const points=Array.from({length:16},(_,i)=>[50*Math.cos(i*Math.PI/8),50*Math.sin(i*Math.PI/8)]);
  points.push(points[0]);
  const [loop]=cityRoads.streetTraffic(util,[{pts:points,off:2,base:'secondary',v:10,cnt:3}]);
  assert.ok(loop.loop);
  assert.deepEqual(loop.pts[0],loop.pts.at(-1));
  assert.equal(loop.hv.length,loop.pts.length);
});
