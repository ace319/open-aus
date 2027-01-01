import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three-r160/three.module.min.js';

globalThis.window = { AUS: { LOOK: { lean: true } } };
// Exercise the real mesh and texture lifecycle without rasterizing the paint.
globalThis.document = { createElement: () => ({
  getContext: () => new Proxy({}, { get: (obj, key) => obj[key] ?? (() => ({
    addColorStop() {}, width: 20
  })) })
}) };
await import('../plane/aircraft.js');
await import('../plane/reversers.js');
await import('../plane/types/b737.js');

test('reverse on a cached jet preserves the other jet, gear and shadow ranges', () => {
  const {Aircraft, FLEET} = window;
  const opts = {paintCache:new WeakMap(), detail:0.5, merge:true, retractable:true};
  const build = () => Aircraft.build(THREE,FLEET.b738,'southwest',opts);
  const parked = build(), landing = build();
  const mesh = landing.group.getObjectByProperty('isMesh',true);
  const other = parked.group.getObjectByProperty('isMesh',true);
  assert.equal(mesh.geometry.index,other.geometry.index);
  Aircraft.reversers.update(THREE,landing,1);
  assert.equal(landing.reverseRig.root.children.length,2);
  assert.equal(mesh.geometry.groups.length,2);
  assert.equal(other.geometry.groups.length,0);
  const [intake,body] = mesh.geometry.groups;
  assert.ok(body.start > intake.count);
  mesh.onBeforeShadow();
  assert.equal(mesh.geometry.drawRange.start,intake.count);
  mesh.onAfterShadow();
  assert.equal(mesh.geometry.drawRange.start,0);
  Aircraft.reversers.update(THREE,landing,0);
  assert.equal(mesh.geometry.groups.length,0);
  assert.equal(landing.reverseRig.root.visible,false);
  assert.equal(mesh.geometry.drawRange.count,mesh.geometry.index.count);
  landing.setGear(false);
  assert.ok(mesh.geometry.drawRange.count < mesh.geometry.index.count);
});

test('retiring aircraft releases only unused paint and shared buffers', () => {
  const { Aircraft, FLEET } = window;
  const paintCache = new WeakMap();
  const build = name => Aircraft.build(THREE, FLEET.b738, name, {
    paintCache, detail: 0.5, merge: true, retractable: true
  }).group;
  const first = build('delta'), second = build('delta'), other = build('southwest');
  const cache = paintCache.get(FLEET.b738);
  const paints = [...cache.values()].filter(m => m.has('bodyMap'));
  assert.equal(paints.length, 2);
  const shared = [...cache.values()].find(m => m.has('bodyRough'));
  const disposed = [];
  for (const entry of cache.values()) {
    for (const resource of entry.values()) {
      if (resource.isTexture) resource.addEventListener('dispose', () => disposed.push(resource));
    }
  }
  function retire(group) {
    group.traverse(o => o.geometry?.dispose());
    Aircraft.releasePaint(group);
  }
  const mesh = group => group.getObjectByProperty('isMesh', true);
  assert.equal(mesh(first).geometry.index, mesh(second).geometry.index);
  retire(first);
  Aircraft.releasePaint(first);
  assert.equal(disposed.length, 0);
  assert.ok(mesh(second).geometry.index);
  retire(second);
  assert.ok(disposed.includes(paints[0].get('bodyMap')));
  assert.ok(!disposed.includes(paints[1].get('bodyMap')));
  assert.ok(!disposed.includes(shared.get('bodyRough')));
  retire(other);
  assert.ok(disposed.includes(shared.get('bodyRough')));
  assert.equal(new Set(disposed).size, disposed.length);
  assert.equal(cache.size, 0);
  const rebuilt = build('delta');
  assert.ok(mesh(rebuilt).geometry.index);
  retire(rebuilt);
  assert.equal(cache.size, 0);
});
