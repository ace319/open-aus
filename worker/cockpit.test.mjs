import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

globalThis.window = {};
const html = await readFile(new URL('../airport/index.html', import.meta.url), 'utf8');
for (const [, src] of html.matchAll(/<script src="\.\.\/(plane\/[^"?]+)/g)) await import('../' + src);
await import('../airport/cockpit/deck.js');
const { AUS, Aircraft, FLEET } = window, { layout, FAMILY, STYLE } = AUS.cockpit;
const types = Object.keys(FLEET);

test('every aircraft on the field has a flight deck to sit in', () => {
  assert.ok(types.length > 15);
  for (const id of types) {
    const L = layout(FLEET[id], id);
    assert.ok(L, id);
    assert.ok(STYLE[FAMILY[id]], id + ' has its own style of panel');
    assert.ok(L.style.screens.some(([name]) => name === 'pfd') && L.style.screens.some(([name]) => name === 'nd'), id);
  }
});

test('both pilots sit inside the body, behind the windshield and beside a side window', () => {
  for (const id of types) {
    const spec = FLEET[id], L = layout(spec, id), body = L.section(0);
    // shoulder room between the seat and the skin at eye height
    assert.ok(L.seat > 0.35 && L.side - L.seat > 0.3, id + ' ' + L.seat + ' ' + L.side);
    assert.ok((L.seat / body.w) ** 2 + (body.c / body.h) ** 2 < 0.8, id + ' eyes are under the roof');
    const glass = L.panes.flat().map(([f]) => f);
    assert.ok(glass.every(Number.isFinite), id);
    assert.ok(Math.max(...glass) > 0.8 && Math.min(...glass) < 0, id + ' has glass ahead and beside');
    const nose = Aircraft.curve(spec.body.top)(L.eye);
    assert.ok(nose > L.y0 && nose - L.y0 < 1.6, id + ' has a roof just overhead');
    assert.ok(L.sill < -0.15 && L.lip < -0.15, id + ' sees over the panel');
  }
});

test('an aircraft without flight deck glass has no cockpit view', () => {
  assert.equal(layout({ ...FLEET.b738, cockpit: null }, 'b738'), null);
});
