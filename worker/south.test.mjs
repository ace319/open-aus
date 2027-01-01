import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window={};
for(const name of ['data','field','kit','pieces/roads','pieces/ground','pieces/south']) {
  await import('../airport/'+name+'.js');
}
const {field,util,south,pieces}=window.AUS;

test('the South Terminal approach joins mapped roads on all three sides of the island',()=>{
  const route=south.routes(field);
  assert.deepEqual(south.routes({...field,roads:field.roads.slice().reverse()}),route);
  const {west,north,avenue,metal}=route;
  assert.deepEqual(west.at(-1),avenue[0]);
  assert.deepEqual(north[0],avenue[0]);
  assert.ok(field.roads[2668].p.includes(west[0]));
  assert.ok(field.roads[1431].p.includes(north.at(-1)));
  assert.ok(avenue.includes(field.roads[97].p[0]));
  assert.ok(avenue.some(p=>util.dist(p,metal.at(-1))<.01));
});

for(const lite of [false,true]) test('south scenery clears roads, buildings and taxiways in '+(lite?'light':'full')+' mode',()=>{
  const buildings=[],trees=[[-118,970,5],[-230,1027,4],[10,830,4]], pads=[];
  south.build(field,lite,{
    trees,building: b=>buildings.push(b.p),
    face(points,color,normal,textured) {
      assert.ok([...points.flat(),...color,...normal].every(Number.isFinite));
      if(textured) pads.push(points.map(([x,,z])=>[x,z]));
    }
  });
  assert.ok(buildings.length && trees.length && pads.length);
  for(const b of buildings) {
    for(const q of util.resample([...b,b[0]],2)) {
      assert.ok(pieces.ground.clearForMast(field,...q,4));
      assert.ok(window.AUS.roads.clear(...q,.5),'road crosses building near '+q);
      assert.ok(!buildings.some(other=>other!==b && util.inside(q,other)));
    }
  }
  for(const [x,z,r] of trees) {
    assert.ok(pieces.ground.clearForMast(field,x,z,r));
    assert.ok(window.AUS.roads.clear(x,z,r));
    for(const poly of [...pads,...buildings]) {
      const at=[x,z];
      assert.ok(!util.inside(at,poly) && poly.every((p,i)=>util.segDist(at,p,poly[(i+1)%poly.length])>r),
        'tree overlaps pavement or structure at '+at);
    }
  }
});
