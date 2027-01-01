import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/aus-flights.js';

test('Vercel configuration checks make no AeroAPI requests and return no credentials', async t => {
  const original = process.env.FLIGHTAWARE_API_KEY;
  t.after(() => {
    if (original === undefined) delete process.env.FLIGHTAWARE_API_KEY;
    else process.env.FLIGHTAWARE_API_KEY = original;
  });
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw Error('Unexpected network request'); });
  for (const [method, configured, expected] of [['HEAD', false, 503], ['HEAD', true, 204], ['POST', true, 405]]) {
    if (configured) process.env.FLIGHTAWARE_API_KEY = 'test-placeholder';
    else delete process.env.FLIGHTAWARE_API_KEY;
    const headers = {};
    const response = {
      setHeader(name, value) { headers[name] = value; },
      status(code) { this.code = code; return this; },
      end(...args) { this.body = args; },
    };
    await handler({ method }, response);
    assert.equal(response.code, expected);
    assert.deepEqual(response.body, []);
    if (method === 'HEAD') assert.match(headers['Cache-Control'], /no-store/);
    if (method === 'POST') assert.equal(headers.Allow, 'GET, HEAD');
    assert.equal(fetch.mock.callCount(), 0);
  }
});
