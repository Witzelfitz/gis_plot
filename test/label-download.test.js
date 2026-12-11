const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { once } = require('node:events');
const { PNG } = require('pngjs');
const { unzipSync } = require('fflate');
const { render, wms } = require('../src/config');
const MapLink = require('../static/map-link');
const { scales } = require('../static/print-layout');

test('ZIP download contains both PDFs with one short link that restores the print settings', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gis-label-test-'));
  process.env.MAP_LINK_DIR = dir;
  process.env.PUBLIC_APP_URL = 'https://maps.example.test/';
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const tile = PNG.sync.write(new PNG({ width: 32, height: 32 }));
  const tiles = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'image/png' });
    res.end(tile);
  }).listen(0, '127.0.0.1');
  await once(tiles, 'listening');
  const app = require('../src/app').listen(0, '127.0.0.1');
  await once(app, 'listening');
  t.after(() => {
    for (const server of [tiles, app]) { server.close(); server.closeAllConnections(); }
  });
  wms.url = 'http://127.0.0.1:' + tiles.address().port;
  render.dpi = 1;
  const base = 'http://127.0.0.1:' + app.address().port;
  const res = await fetch(base + '/api/generate?format=zip', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ layers: ['test'], place: 'Wittenbach', title: 'Test', scale: 5000,
      printArea: { centerX: 2746684, centerY: 1258963, width: 5745, height: 4005 } }),
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/zip');
  const files = unzipSync(new Uint8Array(await res.arrayBuffer()));
  assert.deepEqual(Object.keys(files).sort(), ['Test-A0.pdf', 'Test-QR-Etiketten-A4.pdf']);
  const map = Buffer.from(files['Test-A0.pdf']).toString('latin1');
  const labels = Buffer.from(files['Test-QR-Etiketten-A4.pdf']).toString('latin1');
  const [link] = map.match(/https:\/\/maps\.example\.test\/k\/[\w-]{22}/);
  assert.equal(labels.split(link).length - 1, 16);
  const redirect = await fetch(base + new URL(link).pathname, { redirect: 'manual' });
  const hash = redirect.headers.get('location');
  assert.match(hash, /^\/#karte=[a-f0-9]{32}$/);
  const stored = await (await fetch(base + '/api/map-links/' + hash.slice(8))).json();
  const view = MapLink.decode(stored.fragment, scales);
  assert.equal(view.place, 'Wittenbach');
  assert.equal(view.title, 'Test');
  assert.equal(view.scale, 5000);
});
