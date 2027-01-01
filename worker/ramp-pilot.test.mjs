import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = {};
for (const name of ['data', 'field', 'kit', 'pieces/roads', 'pieces/vehicles', 'traffic'])
  await import('../airport/' + name + '.js');

const {pieces, data, field, util, steer} = window.AUS;
const {layout, baggageTrain} = pieces.vehicles;
const plan = layout([], [], data, util, field);
const [, , , speed, members] = plan.units.find(([route, reverse, , , types]) =>
  route === 'ring' && !reverse && types[0] === 'tractor');
const lane = steer.road(util.offset(plan.routes.ring, -1.9), speed);
const train = () => baggageTrain(lane.line, members.length - 1);
const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);

// Project both body rectangles onto the four edge normals. Couplers and
// drawbars are meant to touch, so leave them out of these body bounds.
function clearance(a,b,tractor) {
  const span = (angle,l,w) => l*Math.abs(Math.cos(angle)) + w*Math.abs(Math.sin(angle));
  const gap = yaw => Math.abs((b.x-a.x)*Math.cos(yaw) - (b.z-a.z)*Math.sin(yaw))
    - span(a.yaw-yaw, tractor ? 1.43 : 1.58, tractor ? 0.68 : 0.81)
    - span(b.yaw-yaw, 1.58, 0.81);
  return Math.max(gap(a.yaw), gap(b.yaw), gap(a.yaw+Math.PI/2), gap(b.yaw+Math.PI/2));
}

test('the four carts stay coupled and clear one another on the terminal route', () => {
  const at = train();
  let turn = 0;
  for (let d=0; d<lane.length+16; d+=0.1) {
    const bodies = at(d);
    assert.equal(bodies.length,5);
    assert.ok(Math.abs(distance(bodies[0].front,bodies[0].rear)-1.5)<1e-8);
    for (let i=1; i<bodies.length; i++) {
      const prev = bodies[i-1], cart = bodies[i], {front,rear} = cart;
      const hitch = i===1 ? 1.5 : 1.56;
      const pin = {x:prev.x-hitch*Math.cos(prev.yaw), z:prev.z+hitch*Math.sin(prev.yaw)};
      const eye = {x:front.x+1.25*Math.cos(front.yaw), z:front.z-1.25*Math.sin(front.yaw)};
      assert.ok(distance(eye,pin)<1e-8);
      assert.ok(Math.abs(distance(front,rear)-2.1)<1e-8);
      assert.ok(clearance(prev,cart,i===1)>0, 'cart '+i+' overlaps at '+d);
      turn = Math.max(turn,Math.abs(steer.wrap(front.yaw-cart.yaw)));
    }
  }
  assert.ok(turn>0.3 && turn<Math.PI/2);
});

test('stops freeze the wheels and hitches, and restarting the route resets the train', () => {
  const at = train(), stopped = structuredClone(at(225));
  assert.deepEqual(at(225),stopped);
  at(225.1).forEach(({front,rear},i) => {
    assert.ok(front.metres>stopped[i].front.metres);
    assert.ok(rear.metres>stopped[i].rear.metres);
  });
  at(lane.length+16);
  assert.deepEqual(at(0),train()(0));
});

test('at 10 and 60 updates per second the last cart tracks within 5 mm', () => {
  const slow = train(), fast = train();
  slow(0);
  fast(0);
  for (let i=1; i<=lane.duration*60; i++) {
    const d = lane.at(i/60), last = fast(d).at(-1);
    if (i%6===0) assert.ok(distance(slow(d).at(-1),last)<0.005);
  }
});
