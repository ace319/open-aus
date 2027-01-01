import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three-r160/three.module.min.js';

globalThis.window = {Aircraft:{}};
await import('../plane/exhaust.js');
const {create, thrust} = window.Aircraft.exhaust;

test('thrust follows startup, taxi, takeoff, climb and shutdown', () => {
  const at = (phase, speed = 0, engine = 1) => thrust({pose:{phase,speed,engine}});
  assert.equal(at('Pushback', 2, 0), 0);
  const taxi = at('Taxiing to Gate 8', 8);
  const takeoff = at('Takeoff roll · 18L', 55);
  assert.ok(at('Starting engines', 0, 0.5) > 0 && at('Starting engines', 0, 0.5) < taxi);
  assert.ok(taxi > 0 && taxi < at('Landing roll', 54));
  assert.ok(at('Landing roll', 54) < at('Climbing · 18L') && at('Climbing · 18L') <= takeoff);
  assert.equal(at('Rotating', 68), takeoff);
  assert.equal(at('Connecting jet bridge', 0, 0), 0);
  for (const phase of ['At Gate 28','Stopped on ground','Estimated stop','Awaiting report'])
    assert.equal(at(phase), 0);
  assert.equal(thrust({pose:{phase:'Taxiing'},flight:{row:{inferredGate:true}}}), 0);
  assert.equal(thrust({pose:{phase:'Taxiing'},parked:{}}), 0);
});

test('only visible nearby jets use a bounded set of heat meshes and texture copies', () => {
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(40, 2, 0.1, 2000);
  const copies = [];
  const render = create(T, scene, {
    getDrawingBufferSize: v => v.set(1200, 600),
    copyFramebufferToTexture: (tile, texture) => copies.push([tile, texture])
  }, true);
  const group = new T.Group();
  const jet = {group, spec:{origin:14, engines:[{s:14,y:-1,z:5,d:2,len:3}]}, pose:{phase:'Takeoff roll',speed:55}};
  const visible = () => scene.children.filter(mesh => mesh.visible);
  cam.position.z = 40;
  render([jet,jet],cam,0);
  assert.equal(visible().length,2);
  for (const mesh of visible()) {
    assert.ok(mesh.position.x < 0);
    assert.equal(Math.abs(mesh.position.z),5);
    mesh.onBeforeRender();
  }
  for (const [tile,texture] of copies) {
    assert.ok(tile.x >= 0 && tile.y >= 0 && tile.x+tile.z <= 1200 && tile.y+tile.w <= 600);
    assert.ok(texture.image.width <= 256);
  }
  group.rotation.y = Math.PI/2;
  render([jet],cam,100);
  assert.ok(visible().every(mesh => mesh.position.z > 0 && Math.abs(mesh.position.x) > 4.9));
  assert.equal(scene.children.length,2);
  for (const z of [1500,-40]) {
    cam.position.z = z;
    render([jet],cam,200);
    assert.equal(visible().length,0);
  }
  cam.position.z = 40;
  render([jet],cam,300);
  render([],cam,400);
  assert.equal(visible().length,0);
});
