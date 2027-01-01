import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = {};
for (const name of ['data','field','kit','pieces/roads','pieces/vehicles','pieces/markings','pieces/airside','pieces/ground'])
  await import('../airport/'+name+'.js');
await import('../plane/aircraft.js');
for (const type of ['b737','a320','a220','e175','crj','b767','widebody','bizjet','c208','aus-airlines'])
  await import('../plane/types/'+type+'.js');

const { AUS, Aircraft, FLEET } = window;
const { field, data, util, pieces } = AUS;
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const { park, gates } = AUS.computePark(FLEET,Aircraft,AUS.plan);
const freight = park.filter(p=>p.type==='b763f' || p.type==='c208');
const ramp = AUS.cargoRamp;

// Read the actual pavement coverage used at startup. Testing the source
// polygon alone missed the old tile boundary cutting through stand 48.
const cells = 321*321;
const bytes = gunzipSync(readFileSync(new URL('../airport/coverage.bin',import.meta.url)));
const tiles = new Map();
let cursor = 0;
for (let j=-1;j<10;j++) for (let i=0;i<7;i++) {
  if (j<0 && i!==2 && i!==3) continue;
  if (bytes[cursor++]) for (let layer=0;layer<3;layer++) {
    if (!bytes[cursor++]) continue;
    tiles.set(i+','+j+','+layer,bytes.subarray(cursor,cursor+cells));
    cursor+=2*cells;
  }
  cursor+=2*41*41;
}
function paved([x,z],layer=2) {
  const angle=1.29*Math.PI/180;
  const u=(x*Math.cos(angle)-z*Math.sin(angle)+71*30.48)/487.68;
  const v=(x*Math.sin(angle)+z*Math.cos(angle)+55*30.48)/487.68;
  const i=Math.floor(u), j=Math.floor(v);
  const tile=tiles.get(i+','+j+','+layer);
  return tile && tile[Math.round((v-j)*320)*321+Math.round((u-i)*320)]===16;
}

test('west runway chevrons have pavement through the full length of both blast pads',()=>{
  const {northPad,southPad}=AUS.westRunway;
  for(const [a,b,,d] of [northPad,southPad]){
    assert.ok(Math.abs(util.dist(a,d)-305)<.01);
    for(const s of [5,65,115,130,210,230,260,280,302])for(const w of [3,23,45,68,88]){
      const q=a.map((v,i)=>v+(d[i]-v)*s/305+(b[i]-v)*w/91);
      assert.ok(paved(q,0)||paved(q,1),'unsupported chevrons at '+q);
    }
  }
});

test('18R concrete connects the taxiways and preserves the grass island and service access',async()=>{
  await import('../airport/glide.js');
  const glide=AUS.glide(field);
  for(const q of [[-1400,-1330],[-1320,-1310],[-1130,-1630]]){
    assert.ok(paved(q,1),'missing taxi pavement at '+q);
    assert.ok(glide.paved(...q));
  }
  for(const q of [[-1450,-1520],[-1310,-1500]]){
    assert.ok(paved(q),'missing hardstand at '+q);
    assert.ok(!glide.paved(...q));
  }
  const island=[-1290,-1430];
  assert.ok(![0,1,2].some(layer=>paved(island,layer)));
  for(const q of [island,[-1630,-1520],[-1410,-981]])assert.ok(!glide.paved(...q));
  assert.ok(paved([-1500,-980],1));
});

test('cargo nose and main gear rest on full concrete slabs with margin',()=>{
  assert.equal(freight.length,5);
  for (const p of freight) for (const g of p.spec.gear) {
    for (const side of g.z ? [-g.z,g.z] : [0]) {
      const [dx,dz]=p.dir;
      const x=p.nose[0]-dx*g.s-dz*side, z=p.nose[1]-dz*g.s+dx*side;
      for (const u of [-2,0,2]) for (const v of [-2,0,2]) {
        const q=[x+u,z+v];
        assert.ok(paved(q),'stand '+p.stand+' at '+q);
        assert.ok(util.inside(q,ramp.apron) || field.aprons.some(a=>util.inside(q,a.p)));
      }
    }
  }
});

test('freight equipment fits on pavement clear of the service lane and light towers',()=>{
  const {items}=pieces.vehicles.layout(park,gates,data,util,field);
  const staged=items.filter(it=>it.group==='cargo staging');
  assert.equal(staged.length,ramp.rows.flatMap(r=>r[1]).filter(Boolean).length);
  const masts=pieces.airside.apronMasts(field);
  const groups=new Set(freight.map(p=>'stand s'+p.stand));
  const supporting=items.filter(it=>groups.has(it.group));
  assert.ok(supporting.some(it=>it.type==='tugL'));
  for(const it of [...staged,...supporting]) for(const q of it.R.c) {
    assert.ok(paved(q),it.type+' at '+q);
    assert.ok(ramp.lane.slice(1).every((v,i)=>util.segDist(q,ramp.lane[i],v)>3.1));
    assert.ok(masts.every(p=>util.dist(q,p)>1.5));
  }
  for (const p of util.resample(ramp.lane,1)) assert.ok(paved(p));
});
