import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three-r160/three.module.min.js';

globalThis.window = {};
for (const f of ['data','field','kit','pieces/roads','pieces/city-roads','pieces/perimeter']) await import('../airport/'+f+'.js');
const { field, perimeter, util } = window.AUS;
const plan = perimeter.plan(field);
const sites = field.buildings.map(b=>plan.classify(b,perimeter.obb(b.p)));
const palette = { C: s=>s, mulc: c=>c, hash: ()=>.34 };

test('SH 71 shelters leave the offices and inside of stepped outlines clear',()=>{
  assert.equal(plan.lots.length,3);
  assert.equal(sites.filter(s=>s?.kind==='tent').length,23);
  assert.equal(sites.filter(s=>s?.kind==='metal').length,125);
  for (const id of [0,3865]) assert.equal(sites[id],undefined);
  let columns = 0;
  sites.forEach((s,i)=>{
    if (!s?.runs) return;
    assert.ok(s.runs.length);
    const mesh = {tri(){},quad(){},box(x,y,z){
      columns++;
      assert.ok(util.inside([x,z],field.buildings[i].p),'column outside shelter '+i);
    }};
    perimeter.shelter(mesh,s,i,palette);
  });
  assert.ok(columns>500);
  assert.equal(sites[3864].runs.length,3);
});

test('Cargo Avenue and its service lanes have continuous pavement with clear gate openings',()=>{
  const roads = perimeter.cargoAccess(field);
  const main = roads.find(r=>r.name==='Cargo Avenue');
  assert.ok(main && roads.length>10);
  let cars=0;
  const triangles=[];
  const mesh = {
    box(x,y,z){
      if(y!==.16) return;
      cars++;
      assert.ok(perimeter.clearCargo(roads,x,z,3,false));
    },
    tri(){},quad(a,b,c,d){triangles.push([a,b,c,d].map(([x,y,z])=>[x,z]));}
  };
  perimeter.cargoPavement(mesh,roads,palette,THREE);
  assert.ok(cars>30);
  for(const road of roads) for (let i=1;i<road.p.length;i++) {
    const a=road.p[i-1], b=road.p[i], x=(a[0]+b[0])/2, z=(a[1]+b[1])/2;
    assert.ok(triangles.some(p=>util.inside([x,z],p)));
    assert.equal(perimeter.clearCargo(roads,x,z,.5,false),false);
  }
});

test('Dock placements respect roads even if every trailer bay is occupied',()=>{
  const docks = sites.filter(s=>s?.kind==='dock');
  const fronts = perimeter.cargoFronts(field);
  assert.equal(docks.length,5);
  assert.equal(fronts.length,4);
  const roads=perimeter.cargoAccess(field).map(r=>({pts:r.p,w:r.kind==='service'?4.6:7}));
  let trailers=0;
  for(const site of [...docks,...fronts]){
    const {o,side}=site;
    const mesh={quad(){},box(x,y,z,w,d){
      if (d!==13.5) return;
      trailers++;
      for(let v=-6.75;v<=6.75;v+=.5) {
        const p=[x+v*o.vx,z+v*o.vz];
        for(const r of roads) for(let i=1;i<r.pts.length;i++)
          assert.ok(util.segDist(p,r.pts[i-1],r.pts[i])>r.w/2+w/2);
      }
    }};
    perimeter.loadingBays(mesh,site,1,roads,palette);
    const v=side*(o.B+8);
    const cross=[-o.A,o.A].map(u=>[o.cx+u*o.ux+v*o.vx,o.cz+u*o.uz+v*o.vz]);
    const count=trailers;
    perimeter.loadingBays(mesh,site,1,[{pts:cross,w:5}],palette);
    assert.equal(trailers,count);
  }
  assert.ok(trailers>100);
});

test('Burleson has uninterrupted traffic lanes, an open side entrance and clear fencing',()=>{
  const roads = [200,411].map((i,j)=>{
    const r=field.roads[i];
    return {r,pts:r.p,out:r.p.slice(1).map(()=>true),base:r.kind,lanes:r.lanes,w:j?6.2:7.2};
  });
  const quads=[];
  const tile={acc:{quad(a,b,c,d,color){quads.push({ring:[a,b,c,d].map(([x,y,z])=>[x,z]),color})}}};
  assert.equal(perimeter.paveApproaches(roads,()=>tile,palette).size,2);
  const road=roads[0].pts;
  const asphalt=quads.filter(q=>q.color==='#48494b');
  for(const side of [-1,1]){
    const lane=util.offset(road,side*1.8);
    for(let i=1;i<lane.length;i++){
      const mid=lane[i].map((v,k)=>(v+lane[i-1][k])/2);
      assert.ok(asphalt.some(q=>util.inside(mid,q.ring)));
    }
  }
  const junction=roads[1].pts[0], i=road.findIndex(p=>util.dist(junction,p)<.01);
  const marked=p=>quads.some(q=>q.color==='#e0dfce'&&util.inside(p,q.ring));
  assert.equal(marked(util.offset(road,-3.48)[i]),false);
  assert.equal(marked(util.offset(road,3.48)[i]),true);
  const fence=perimeter.southFence(field);
  assert.ok(util.length(fence)>1000);
  for(const p of fence){
    assert.equal(window.AUS.zoneOf(...p),'airside');
    for(const id of [200,411,2271]){
      const pts=field.roads[id].p;
      for(let j=1;j<pts.length;j++)assert.ok(util.segDist(p,pts[j-1],pts[j])>5);
    }
  }
});

function roadFixture(ids) {
  const roads = ids.map(id=>{
    const r=field.roads[id], base=r.kind.replace('_link','');
    const w=base==='service'?4.6:(r.lanes||2)*(base==='unclassified'?3.1:3.6);
    return {r,pts:r.p,out:r.p.slice(1).map(()=>true),base,lanes:r.lanes,w,oneway:r.oneway};
  });
  const surfaces=[];
  const tile={acc:{quad(a,b,c,d,color){
    const ring=[a,b,c,d];
    assert.ok(ring.flat().every(Number.isFinite));
    surfaces.push({color,ring:ring.map(([x,y,z])=>[x,z])});
  }}};
  const profiles=perimeter.paveApproaches(roads,()=>tile,palette);
  return {roads,profiles,surfaces};
}

test('Burleson carries cars continuously through both sides of the five-lane turn bay',()=>{
  const {roads,profiles,surfaces}=roadFixture([200,454,452,451,1841,126]);
  const through=roads.slice(0,4);
  const lines=through.flatMap(rd=>[false,true].map(rev=>({
    ...profiles.get(rd),base:rd.base,rev,off:1.8,v:16,cnt:1
  })));
  const lanes=window.AUS.cityRoads.streetTraffic(util,lines);
  assert.equal(lanes.length,2);
  for(const lane of lanes){
    assert.equal(lane.cnt,4);
    assert.ok(lane.L>2900);
  }
  const west=profiles.get(roads[1]), east=profiles.get(roads[2]);
  assert.ok(Math.abs(west.widths[0]-3.6)<1e-6);
  assert.equal(west.widths.at(-1),9);
  assert.equal(east.widths[0],9);
  assert.ok(Math.abs(east.widths.at(-1)-3.6)<1e-6);
  assert.ok(west.widths.some(w=>w>4 && w<8));
  assert.ok(west.offsets.every((v,i)=>i===0 || Math.abs(v-west.offsets[i-1])<.5));
  const junction=roads[1].pts.at(-1);
  const stripes=surfaces.filter(s=>['#e0dfce','#e5b341'].includes(s.color));
  assert.ok(stripes.every(s=>s.ring.every(p=>util.dist(p,junction)>5)));
});

test('all approaches at FM 973 and Elroy have finite road and traffic geometry',()=>{
  const {roads,profiles}=roadFixture([431,468,469,470,472,116,1818,1816]);
  for(const r of roads){
    const profile=profiles.get(r);
    assert.deepEqual(profile.pts[0],r.pts[0]);
    assert.deepEqual(profile.pts.at(-1),r.pts.at(-1));
    assert.equal(profile.widths.length,profile.pts.length);
    assert.ok(profile.widths.every(w=>w>0 && Number.isFinite(w)));
  }
});

test('the south approach and its driveways have a single pavement owner',()=>{
  const access=window.AUS.roads.perimeterAccess(field.roads);
  for(const id of [97,1274,1275,1841,554,555,2073,2075]) assert.ok(access.has(field.roads[id]));
  for (const r of access) {
    // Emma Browning includes a short mapped bridge between ways 97 and 1274.
    if (r.bridge || r.layer) assert.equal(r,field.roads[1275]);
    assert.ok(r.p.every(p=>window.AUS.zoneOf(...p)!=='slice'));
  }
});
