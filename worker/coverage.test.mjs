import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {coverageKey, sha256} from './coverage.mjs';

const airport = fileURLToPath(new URL('../airport/', import.meta.url));
const manifest = JSON.parse(await readFile(new URL('./coverage.json', import.meta.url)));

test('coverage matches the current rasterizer and source field', async () => {
  assert.equal(await coverageKey(airport), manifest.key, 'Rebuild and run node tools/bake-coverage.mjs');
});

test('compact pavement data contains 70 field tiles and two northern cargo tiles', async () => {
  const bytes = gunzipSync(await readFile(new URL('../airport/coverage.bin', import.meta.url)));
  assert.equal(sha256(bytes), manifest.hash);
  let cursor = 0;
  function flag() {
    const value = bytes[cursor++];
    assert.ok(value === 0 || value === 1);
    return value;
  }
  for (let tile = 0; tile < 72; tile++) {
    if (flag()) {
      for (let layer = 0; layer < 3; layer++) {
        if (!flag()) continue;
        const cells = 321 * 321;
        assert.ok(bytes.subarray(cursor, cursor + cells).every(v => v <= 16));
        cursor += 2 * cells;
      }
    }
    const vertices = 41 * 41;
    assert.ok(bytes.subarray(cursor, cursor + vertices).every(v => v <= 1));
    cursor += vertices;
    assert.ok(bytes.subarray(cursor, cursor + vertices).every(v => v <= 8));
    cursor += vertices;
  }
  assert.equal(cursor, bytes.length);
});
