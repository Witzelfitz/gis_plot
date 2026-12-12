const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { parseTrustProxy } = require('../src/config');
const { createExportCapacity } = require('../src/services/export-capacity');

test('proxy configuration distinguishes complete hop counts from addresses', () => {
  for (const value of [undefined, 'false']) assert.equal(parseTrustProxy(value), false);
  assert.equal(parseTrustProxy('2'), 2);
  assert.throws(() => parseTrustProxy('true'));
  for (const address of ['127.0.0.1', '192.0.2.0/24', '::1', '2001:db8::/32']) {
    assert.equal(parseTrustProxy(address), address);
  }
});

test('export admission is bounded, cancellable, and grants slots in order', async () => {
  const capacity = createExportCapacity(2, 1000);
  const signal = new AbortController().signal;
  const release = await capacity.acquire(signal);
  const cancellation = new AbortController();
  const cancelled = capacity.acquire(cancellation.signal);
  const waiting = capacity.acquire(signal);
  await assert.rejects(capacity.acquire(signal), { statusCode: 503 });
  cancellation.abort();
  await assert.rejects(cancelled, { name: 'AbortError' });
  const last = capacity.acquire(signal);
  release();
  (await waiting)();
  (await last)();
});

test('expired queue entries free space', async () => {
  const capacity = createExportCapacity(1, 12);
  const signal = new AbortController().signal;
  const release = await capacity.acquire(signal);
  await assert.rejects(capacity.acquire(signal), { statusCode: 503 });
  const waiting = capacity.acquire(signal);
  release();
  (await waiting)();
});

test('browser serves required assets with a restrictive policy and refuses compressed JSON', async t => {
  const server = require('../src/app').listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const page = await fetch(base);
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(page.headers.get('referrer-policy'), 'strict-origin');
  assert.equal((await fetch(base + '/vendor/leaflet/dist/images/marker-icon.png')).status, 200);
  assert.equal((await fetch(base + '/vendor/express/package.json')).status, 404);
  const compressed = await fetch(base + '/api/generate', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' },
    body: require('node:zlib').gzipSync('{}'),
  });
  assert.equal(compressed.status, 415);
});
