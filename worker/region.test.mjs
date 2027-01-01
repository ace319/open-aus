import {test} from 'node:test';
import assert from 'node:assert/strict';

globalThis.window={};
for(const file of ['data','field','kit','pieces/roads','pieces/campus','pieces/downtown','pieces/city-routes','pieces/city-roads','pieces/region-data','pieces/region'])
  await import('../airport/'+file+'.js');
const {field,util:u,region,cityRoads}=window.AUS;
const drive=cityRoads.plan(u,field.roads);
const hash=(x,z)=>Math.abs((x*311+z*13)%997)/997;
const plan=region.plan(u,drive,()=>0,hash);
const {segments,streets}=plan.network;

test('regional ground follows the diagonal and corners of the far mesh',()=>{
  const ground=region.terrain((x,z)=>x*z/62500);
  assert.equal(ground(50,75),0);
  assert.ok(Math.abs(ground(200,150)-.4)<1e-9);
  assert.equal(ground(-250,250),-1);
});

test('bridges share endpoints and do not have sudden elevation steps',()=>{
  const joins=new Map();
  for(const {pts,hv} of segments){
    for(const i of [0,pts.length-1]){
      const key=pts[i].join();
      if(joins.has(key))assert.ok(Math.abs(joins.get(key)-hv[i])<.001,key);
      joins.set(key,hv[i]);
    }
    for(let i=1;i<pts.length;i++)
      assert.ok(Math.abs(hv[i]-hv[i-1])<.09*u.dist(pts[i-1],pts[i]));
  }
});

test('highway decks on different levels clear traffic at crossings',()=>{
  const cross=(a,b)=>a[0]*b[1]-b[0]*a[1],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
  const y=(r,i,t)=>r.hv[i-1]*(1-t)+r.hv[i]*t;
  let crossings=0;
  for(const [i,r] of segments.entries())for(const q of segments.slice(i+1)){
    if(r.layer===q.layer || [q.a,q.b].some(p=>p===r.a||p===r.b))continue;
    for(let j=1;j<r.pts.length;j++)for(let k=1;k<q.pts.length;k++){
      const a=r.pts[j-1],b=q.pts[k-1],d=sub(r.pts[j],a),e=sub(q.pts[k],b),s=sub(b,a);
      const t=cross(s,e)/cross(d,e),v=cross(s,d)/cross(d,e);
      if(t>0&&t<1&&v>0&&v<1){
        assert.ok(Math.abs(y(r,j,t)-y(q,k,v))>5);
        crossings++;
      }
    }
  }
  assert.ok(crossings>=4);
});

test('traffic travels continuously across multiple mapped sections of each highway',()=>{
  for(const [route,min] of [[130,7500],[71,5500],[183,2200]]){
    const runs=cityRoads.streetTraffic(u,streets.filter(l=>l.base==='regional'+route+'-0'));
    assert.ok(runs.filter(r=>r.L>min&&r.cnt>0&&r.v>0).length>=2);
    for(const r of runs)assert.equal(r.hv.length,r.pts.length);
  }
});

test('the factory has one outer roof and destinations cover the five districts',()=>{
  const factories=plan.buildings.filter(b=>b.kind===3);
  assert.equal(factories.length,1);
  const [factory]=factories;
  assert.ok(factory.z1-factory.z0>1100 && factory.x1-factory.x0>350);
  assert.ok(u.inside(region.places.find(p=>p.id==='gigatexas').view.at.filter((_,i)=>i!==1),factory.p));
  assert.equal(new Set(region.places.map(p=>p.id)).size,5);
  assert.ok(plan.homes.length>10000);
});

test('the river and creek keep their widths at the survey boundary and trees clear watercourses and roads',()=>{
  const widths=field.waterways.filter(w=>w.kind==='river').map(plan.riverWidth);
  assert.ok(widths.includes(69)&&widths.includes(32));
  assert.ok(plan.trees.length>1000);
  for(const {x,z,r} of plan.trees)assert.ok(plan.clear(x,z,r)&&drive.clear(x,z,r));
});
