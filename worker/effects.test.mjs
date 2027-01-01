import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three-r160/three.module.min.js';

globalThis.window = {};
for (const f of ['airport/data','airport/field','airport/kit','airport/effects','plane/aircraft','plane/types/b737']) {
  await import('../' + f + '.js');
}
const { conditions, switches, presets, lamps, precipitation } = window.AUS.effects;

test('weather reads the observation, ignoring rain in remarks or forecasts', () => {
  assert.equal(conditions(null).density,0);
  assert.equal(conditions({rawOb:'KAUS 10SM RMK RA'}).density,0);
  assert.equal(conditions({rawOb:'KAUS 10SM TEMPO +RA'}).density,0);
  const heavy=conditions({rawOb:'KAUS 1SM +TSRA BR OVC008 RMK AO2',wdir:90,wspd:12});
  assert.equal(heavy.density,1);
  assert.equal(heavy.label,'Thunderstorms');
  assert.equal(conditions(presets.fog).label,'Fog');
  assert.ok(heavy.dx<0 && Math.abs(heavy.dz)<.01);
  assert.ok(conditions({wxString:'-FZDZ'}).density<conditions(presets.rain).density);
  assert.ok(conditions({wxString:'-SHSN BR'}).snow);
  assert.ok(conditions(presets.fog).haze>conditions(presets.rain).haze);
  assert.equal(conditions({visib:'10+'}).haze,1);
});

test('precipitation reuses a buffer and hides both effects on entering the terminal', () => {
  const scene=new THREE.Scene(), draw=precipitation(THREE,scene,true);
  const [rain,snow]=scene.children, eye=new THREE.Vector3(98,16,-410);
  draw(conditions(presets.heavy),eye,37);
  assert.ok(rain.visible && !snow.visible);
  const position=rain.geometry.attributes.position, count=rain.geometry.drawRange.count;
  for(let i=0;i<count;i+=2){
    const a=new THREE.Vector3().fromBufferAttribute(position,i);
    const b=new THREE.Vector3().fromBufferAttribute(position,i+1);
    assert.ok(a.y>b.y && a.distanceTo(b)<1);
  }
  draw(conditions(presets.snow),eye,38);
  assert.ok(!rain.visible && snow.visible);
  assert.equal(snow.geometry.attributes.position,position);
  draw(null,eye,39);
  assert.ok(!rain.visible && !snow.visible);
});

test('aircraft switch lights at the stand, on pushback, taxi and approach', () => {
  const at=(phase,speed,height=0)=>switches({pose:{phase,speed,height}});
  assert.equal(at('At Gate 8',0),null);
  assert.equal(switches({parked:{},pose:{phase:'Landing roll'}}),null);
  assert.deepEqual(at('Pushback',2),{beacon:true,taxi:false,landing:false,strobe:false});
  assert.deepEqual(at('Taxiing to Gate 8',6),{beacon:true,taxi:true,landing:false,strobe:false});
  for(const phase of ['Takeoff roll · 18L','Landing roll','Final approach']){
    assert.deepEqual(at(phase,60),{beacon:true,taxi:false,landing:true,strobe:true});
  }
  assert.equal(at('Climbing',130,4000).landing,false);
});

test('landing lights wait for clearance and use cockpit altitude, including field elevation',()=>{
  const at=(phase,height=0)=>switches({pose:{phase,height,speed:0}});
  assert.deepEqual(at('Lining up · 18L'),{beacon:true,taxi:true,landing:false,strobe:true});
  assert.ok(at('Cleared for takeoff · 18L').landing);
  assert.ok(at('Climbing',(9999-542)*.3048).landing);
  const high=at('Climbing',(10000-542)*.3048);
  assert.ok(!high.landing && high.strobe && high.beacon);
  assert.ok(switches({pose:{phase:'Starting engines',engine:0}}).beacon);
});

test('taxi lights and runway lights change at the strip edge and at a stop',()=>{
  for(const {p,width} of window.AUS.field.runways){
    const x=(p[0][0]+p.at(-1)[0])/2, z=(p[0][1]+p.at(-1)[1])/2;
    const at=(dx,speed,phase='Taxiing')=>switches({pose:{phase,x:x+dx,z,speed,height:0}});
    assert.deepEqual(at(0,7),{beacon:true,taxi:true,landing:true,strobe:true});
    assert.deepEqual(at(0,0,'Lining up'),{beacon:true,taxi:true,landing:false,strobe:true});
    assert.deepEqual(at(width,7,'Exiting runway'),{beacon:true,taxi:true,landing:false,strobe:false});
    assert.deepEqual(at(width,0),{beacon:true,taxi:false,landing:false,strobe:false});
  }
});

test('position lights are directional and remain lit during independent strobe flashes',()=>{
  const scene=new THREE.Scene(), draw=lamps(THREE,scene,{getPixelRatio:()=>1});
  const group=new THREE.Group(),camera=new THREE.PerspectiveCamera(),spec=window.FLEET.b738;
  const jet={group,spec,pose:{phase:'Climbing',height:4000}};
  const geo=scene.children[0].geometry, lamp=geo.attributes.lamp;
  function colors(degrees,flash=false){
    const a=degrees*Math.PI/180;
    camera.position.set(100*Math.cos(a),5,100*Math.sin(a));
    // Start after the beacon pulse and sample either side of a strobe cycle.
    draw([jet],camera,2*1.04+(flash ? .03 : .47)-group.id*.371,false);
    return Array.from({length:geo.drawRange.count},(_,i)=>
      lamp.getX(i)<.5?'green':lamp.getY(i)<.5?'red':'white');
  }
  assert.deepEqual(colors(0),['green','red']);
  assert.deepEqual(colors(90),['green']);
  assert.deepEqual(colors(-90),['red']);
  assert.deepEqual(colors(109),['green']);
  assert.deepEqual(colors(-111),['white']);
  assert.deepEqual(colors(180),['white']);
  assert.deepEqual(colors(0,true).sort(),['green','red','white','white']);
});

test('every aircraft model has working wing, beacon, landing, taxi and tail lamps',async()=>{
  for(const type of ['a320','a220','e175','crj','b767','widebody','bizjet','c208','aus-airlines'])
    await import('../plane/types/'+type+'.js');
  const scene=new THREE.Scene(), draw=lamps(THREE,scene,{getPixelRatio:()=>1});
  const camera=new THREE.PerspectiveCamera(), group=new THREE.Group();
  const geo=scene.children[0].geometry;
  for(const [name,spec] of Object.entries(window.FLEET)){
    const jet={spec,group,pose:{phase:'Taxiing',speed:5,height:0}};
    const beacons=spec.lights.filter(light=>light[3]===0).length;
    assert.ok(beacons>0,name);
    for(const [phase,x,expected] of [['Taxiing',100,3],['Takeoff roll',100,4],['Climbing',-100,1]]){
      camera.position.set(x,3,0);
      jet.pose.phase=phase;
      draw([jet],camera,0,true);
      assert.equal(geo.drawRange.count,beacons+expected,name+' '+phase);
      assert.ok(geo.attributes.position.array.subarray(0,geo.drawRange.count*3).every(Number.isFinite),name);
    }
  }
});

test('737 lamps follow the model and reduced motion keeps the wing colors steady', () => {
  const scene=new THREE.Scene(), draw=lamps(THREE,scene,{getPixelRatio:()=>1});
  const group=new THREE.Group(), spec=window.FLEET.b738, camera=new THREE.PerspectiveCamera();
  const jet={spec,group,pose:{phase:'Takeoff roll',speed:38,height:0}};
  group.position.set(17,4,13);group.rotation.y=Math.PI/2;
  camera.position.set(17,5,-50);
  const points=scene.children[0], {position,lamp}=points.geometry.attributes;
  for(const time of [0,1.1,2.4]){
    draw([jet],camera,time,true);
    assert.equal(points.geometry.drawRange.count,6);
    assert.ok(position.getX(0)>17 && position.getX(1)<17);
    assert.ok(lamp.getY(0)>lamp.getX(0) && lamp.getX(1)>lamp.getY(1));
  }
  group.visible=false;draw([jet],camera,3,false);
  assert.ok(!points.visible);
});
