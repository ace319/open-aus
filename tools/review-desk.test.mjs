import test from 'node:test';
import assert from 'node:assert/strict';
import { desk } from './review-desk.mjs';

async function start(t, run) {
  const server = desk(run);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const page = await (await fetch(origin)).text();
  const key = page.match(/name="desk" content="([^"]+)"/)[1];
  return (body, headers = {}) => fetch(origin + '/recommend', {
    method: 'POST',
    headers: { origin, 'x-desk': key, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

const snapshot = { focus: 7, pulls: [{ number: 7, after: [6] }] };

test('local review serves only allowlisted files and forwards only authenticated library operations', async t => {
  const calls = [];
  const server = desk(undefined, async (url, options) => {
    calls.push({url,options});
    return Response.json({items:[]});
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const html = await (await fetch(origin + '/evidence/review/')).text();
  const session = html.match(/name="desk" content="([^"]+)"/)[1];
  const headers = {'x-desk':session, authorization:'Bearer test'};
  const library = origin + '/api/evidence/library';
  const record = library + '/' + 'a'.repeat(36);
  assert.equal((await fetch(origin + '/package.json')).status,404);
  assert.equal((await fetch(library)).status,403);
  assert.equal((await fetch(library,{headers:{'x-desk':session}})).status,401);
  assert.equal((await fetch(library,{headers:{...headers,origin:'https://example.org'}})).status,403);
  assert.equal((await fetch(library + '/other',{headers})).status,404);
  assert.equal((await fetch(record,{method:'POST',headers})).status,403);
  assert.equal(calls.length,0);
  const response = await fetch(library + '?status=Submitted',{headers});
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal(calls[0].url,'https://openausairport.com/api/evidence/library?status=Submitted');
  assert.equal(calls[0].options.redirect,'error');
  assert.deepEqual(calls[0].options.headers,{authorization:'Bearer test'});
});

test('rejects unrelated pages, stale sessions and invalid input before invoking Codex', async t => {
  let calls = 0;
  const post = await start(t, () => calls++);
  assert.equal((await post(snapshot, { origin: 'https://example.com' })).status, 403);
  assert.equal((await post(snapshot, { 'x-desk': 'expired' })).status, 403);
  assert.equal((await post({})).status, 400);
  assert.equal((await post({ title: 'a'.repeat(65000) })).status, 413);
  assert.equal(calls, 0);
});

test('returns only plain text and recovers after a failed request', async t => {
  let calls = 0;
  const post = await start(t, input => {
    assert.deepEqual(input, snapshot);
    if (!calls++) throw Error('private diagnostics');
    return 'Check #6 before #7';
  });
  const failed = await post(snapshot);
  assert.equal(failed.status, 502);
  assert.doesNotMatch(await failed.text(), /private diagnostics/);
  const result = await post(snapshot);
  assert.match(result.headers.get('content-type'), /text\/plain/);
  assert.equal(await result.text(), 'Check #6 before #7');
});
