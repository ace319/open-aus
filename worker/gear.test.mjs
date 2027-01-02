import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../vendor/three-r160/three.module.min.js';
globalThis.window={};
for(const path of ['airport/data','airport/field','airport/kit','airport/traffic','plane/aircraft','plane/gear',
  ...['b737','a320','a220','e175','crj','b767','widebody','bizjet','c208','aus-airlines'].map(t=>'plane/types/'+t)])
  await import('../'+path+'.js');
const {AUS,FLEET,Aircraft}=window;
function rig(type,software=false){
  const jet={group:new THREE.Group(),spec:FLEET[type],setGear(down){assert.equal(down,false)}};
  return Aircraft.gearRig(THREE,jet,software);
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);
test('retraction moves the nose forward and both main trucks inward on all retractable types',()=>{
  for(const [type,spec] of Object.entries(FLEET)){
    const gear=rig(type);
    if(type==='c208'){assert.equal(gear,null);continue;}
    assert.equal(gear.legs.length,3);
    gear.update(1);
    const pos=l=>l.truck.getWorldPosition(new THREE.Vector3());
    const start=gear.legs.map(pos);
    for(const [i,leg] of gear.legs.entries()){
      near(start[i].y-leg.r,spec.ground);
      assert.equal(leg.wheels.length,2*(spec.gear[leg.nose?0:1].axles||1));
    }
    gear.update(0.5);
    assert.ok(gear.legs[0].doors.every(d=>Math.abs(d.door.rotation.x)>1.4));
    for(const leg of gear.legs) assert.ok(Math.abs(leg.hinge.rotation.x+leg.hinge.rotation.z)>0.25);
    gear.update(0);
    assert.equal(gear.root.visible,false,type);
    for(const [i,leg] of gear.legs.entries()){
      const end=pos(leg);
      assert.ok(end.y>start[i].y);
      if(leg.nose)assert.ok(end.x>start[i].x);
      else {
        assert.ok(Math.abs(end.z)<Math.abs(start[i].z));
        near(Math.abs(leg.hinge.rotation.x),Math.PI/2);
      }
      for(const d of leg.doors) near(d.door.rotation.x,0);
    }
    gear.update(1);
    assert.equal(gear.root.visible,true,type);
    gear.legs.forEach((l,i)=>near(pos(l).distanceTo(start[i]),0));
    assert.ok(gear.root.children.length<=4);
  }
});
test('all tyre surfaces clear the belly before doors close, in both directions',()=>{
  for(const [type,spec] of Object.entries(FLEET)){
    if(spec.gear[0].fixed) continue;
    const gear=rig(type), f=spec.fairing;
    const bottom=Aircraft.curve(spec.body.bottom), top=Aircraft.curve(spec.body.top), width=Aircraft.curve(spec.body.half);
    const p=new THREE.Vector3(), m=new THREE.Matrix4();
    gear.update(1);
    for(const progress of [0.12,0,0.07]){
      gear.update(progress);
      if(!progress) continue;
      for(const mesh of gear.root.children){
        if(mesh.geometry.type!=='TorusGeometry') continue;
        const points=mesh.geometry.attributes.position;
        for(let j=0;j<mesh.count;j++){
          mesh.getMatrixAt(j,m);
          for(let i=0;i<points.count;i++){
            p.fromBufferAttribute(points,i).applyMatrix4(m);
            const s=spec.origin-p.x, y=(top(s)+bottom(s))/2;
            const inside=((p.y-y)/(top(s)-y))**2+(p.z/width(s))**2<=1;
            const covered=f && ((s-f.s)/f.scale[0])**2+((p.y-f.y)/f.scale[1])**2+(p.z/f.scale[2])**2<=1;
            assert.ok(inside||covered,type+' tyre outside the fuselage');
          }
        }
      }
    }
  }
});
test('only 737s retain flush wheel faces, and hide them on extension',()=>{
  for(const type of ['a320','b738','b38m']){
    const gear=rig(type), group=gear.root.parent;
    gear.update(0);
    const faces=group.getObjectByName('737 wheel faces');
    if(type==='a320'){assert.equal(faces,undefined);continue;}
    assert.ok(faces.visible);
    gear.update(0.6);
    assert.ok(!faces.visible);
    gear.update(0);
    assert.equal(group.getObjectByName('737 wheel faces'),faces);
    assert.ok(faces.visible);
  }
});
test('tyres roll by distance and reverse during pushback, without moving the steering pivot',()=>{
  for(const software of [false,true]){
    const gear=rig('b738',software),[nose,main]=gear.legs;
    gear.update(0);
    gear.update(0,0,0,0,0.15);
    assert.equal(gear.root.visible,false);
    gear.update(1,0.4,0.5);
    assert.equal(gear.root.visible,true);
    near(nose.lower.rotation.y,0.5);
    near(main.lower.rotation.y,0);
    near(main.angle,-0.4/main.r);
    gear.update(1,-0.4,-0.2);
    near(main.angle,0);near(nose.angle,0);
    gear.update(1,0.2,0,0.08,0.07,false);
    near(nose.angle,0);near(main.angle,-0.2/main.r);
    near(main.lower.position.y,0.08-main.length);
  }
});
test('nose steering follows a slow bend consistently at 30, 60 and 120 fps',()=>{
  const jet={spec:FLEET.b738};
  const bend=(fps,sign)=>{
    const ds=sign*0.5/fps;
    jet.steeringAngle=0;
    for(let i=0;i<fps;i++) Aircraft.taxiSteer(jet,ds/32,ds,1/fps);
    return jet.steeringAngle;
  };
  const angle=bend(30,1);
  assert.ok(angle>0.2 && angle<0.93);
  near(bend(60,1),angle);
  near(bend(120,-1),angle);
  near(Aircraft.taxiSteer(jet,0,0,0),angle);
  assert.equal(Aircraft.taxiSteer(jet,0,0,1/60),0);
});
test('live gear loads on contact only once and the wheels spin down after lift',async()=>{
  await import('../airport/live.js');
  const plane={extension:1};
  function at(ms,height,phase){
    const pose={height,phase,speed:70};
    const load=AUS.live.gearLoad(plane,pose,ms);
    plane.pose=pose;
    return load;
  }
  assert.deepEqual(at(0,0,'Landing roll'),{stroke:0,roll:1});
  assert.equal(at(10000,3,'Final approach').roll,0);
  assert.deepEqual(at(10500,0,'Landing roll'),{stroke:0,roll:0});
  const first=at(10750,0,'Landing roll');
  assert.ok(first.stroke>.05 && first.roll===1);
  at(11500,0,'Landing roll');
  near(at(12500,0,'Landing roll').stroke,0);
  assert.equal(at(30000,0,'Rotating').roll,1);
  near(at(30100,.01,'Climbing').roll,1);
  const spin=at(30900,2,'Climbing');
  near(spin.roll,.5);
  assert.ok(spin.stroke<0);
  near(at(31800,6,'Climbing').roll,0);
});
test('both route directions deploy before flare, compress on contact and stow after positive climb',()=>{
  for(const north of [false,true]){
    const {sample,events}=AUS.trafficRoute(AUS.field,north);
    const arriving=seconds=>sample(events.touchdown+seconds);
    const outbound=seconds=>sample(events.liftoff+seconds);
    near(arriving(-63).extension,0);
    near(arriving(-57.5).extension,0.5);
    near(arriving(-53).extension,1);
    near(arriving(0).stroke,0);
    assert.ok(arriving(0.25).stroke>0.05);
    near(arriving(2).stroke,0);
    near(arriving(-1).roll,0);near(arriving(0.25).roll,1);
    near(outbound(1).extension,1);
    near(outbound(4.5).extension,0.5);
    near(outbound(8).extension,0);
    near(outbound(8).roll,0);
  }
});
