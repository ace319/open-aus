import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as THREE from '../vendor/three-r160/three.module.min.js';

const context = { window: { AUS: {} }, Map, Math, Array, Number };
vm.runInNewContext(readFileSync(new URL('../airport/shades.js', import.meta.url), 'utf8'), context);
const SUN = new THREE.Vector3(-0.9, 0.25, 0.436).normalize();
const spec = {
  length: 38, origin: 17.5,
  body: { top: [[0, 0], [10, 2], [38, 1.5]], bottom: [[0, 0], [10, -2], [38, 0.5]], half: [[0, 0], [10, 1.9], [38, 0.2]] },
  wing: { stations: [{ s: 13, z: 0, c: 8, y: -1 }, { s: 22, z: 17, c: 2, y: 0.5 }] },
  stabilizer: [{ s: 34, z: 0, c: 4, y: 1 }, { s: 37, z: 7, c: 1.5, y: 1.5 }],
  fin: [{ y: 1.5, s: 31, c: 6 }, { y: 9, s: 36, c: 2 }],
};
function plane(parked) {
  const group = new THREE.Group(), body = new THREE.Mesh(), glass = new THREE.Mesh();
  body.castShadow = true; group.add(body, glass);
  return { group, body, glass, spec, parked };
}

test('a parked aircraft stays in the shared shadow map and is not redrawn for', () => {
  const scene = new THREE.Scene(), shades = context.window.AUS.shades(THREE, scene, SUN), p = plane({ gate: '16' });
  assert.equal(shades.update([p]), true, 'joins the map once');
  assert.equal(shades.update([p]), false, 'then nothing changes');
  assert.equal(p.body.castShadow, true);
  assert.equal(scene.children.length, 0);
});

test('an aircraft that moves leaves the map, drops its own shadow and returns when it parks', () => {
  const scene = new THREE.Scene(), shades = context.window.AUS.shades(THREE, scene, SUN), p = plane({ gate: '16' });
  shades.update([p]);
  p.parked = null;
  assert.equal(shades.update([p]), true, 'its old shadow has to go');
  assert.equal(p.body.castShadow, false);
  assert.equal(scene.children.length, 1);
  p.group.position.x += 5;
  assert.equal(shades.update([p]), false, 'moving costs no new map');
  p.parked = { gate: '16' };
  assert.equal(shades.update([p]), true);
  assert.equal(p.body.castShadow, true);
  assert.equal(p.glass.castShadow, false, 'parts that never cast still do not');
  assert.equal(scene.children.length, 0);
});

test('the shadow lies on the ground, away from the sun and further off as the aircraft climbs', () => {
  const scene = new THREE.Scene(), shades = context.window.AUS.shades(THREE, scene, SUN), p = plane(null);
  const middle = (height) => {
    p.group.position.set(100, height, -50);
    shades.update([p]);
    const mesh = scene.children[0], at = mesh.geometry.attributes.position, v = new THREE.Vector3(), sum = new THREE.Vector3();
    for (let i = 0; i < at.count; i++) {
      v.fromBufferAttribute(at, i).applyMatrix4(mesh.matrix);
      assert.ok(Math.abs(v.y - 0.07) < 1e-4 && Number.isFinite(v.x + v.z));
      sum.add(v);
    }
    return sum.divideScalar(at.count);
  };
  const low = middle(4), high = middle(40);
  assert.ok(high.x - low.x > 100 && high.z < low.z, 'the sun is in the west-southwest');
  p.group.position.y = 400;
  shades.update([p]);
  assert.equal(scene.children[0].visible, false, 'too high to matter');
  shades.update([]);
  assert.equal(scene.children.length, 0, 'nothing left behind');
});
