const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const test = require('node:test');
const { PNG } = require('pngjs');

const layout = require('../static/print-layout');
const { wms } = require('../src/config');
const { validateGenerateRequest } = require('../src/middleware/validate-generate-request');
const { getMapImage, getMapSize } = require('../src/services/map-service');

function validate(fields) {
  const req = { body: { layers: ['test'], bbox: [0, 0, 10, 20], ...fields } };
  validateGenerateRequest(req, null, error => {
    if (error) throw error;
  });
  return req.generateRequest;
}

test('fixed scales preserve LV95 metres per printed millimetre on both axes', () => {
  for (const scale of layout.scales) {
    const printArea = { centerX: 2600000, centerY: 1200000, width: 1, height: 1 };
    const request = validate({ scale, printArea });
    const { width, height } = request.printArea;
    const size = getMapSize([0, 0, width, height]);
    assert.equal(request.printArea.centerX, printArea.centerX);
    assert.equal(request.printArea.centerY, printArea.centerY);
    assert.ok(Math.abs(size.widthMm - 1149) < 1e-8);
    assert.ok(Math.abs(size.heightMm - 801) < 1e-8);
    assert.ok(Math.abs(width / size.widthMm * 1000 - scale) < 1e-8);
    assert.ok(Math.abs(height / size.heightMm * 1000 - scale) < 1e-8);
  }
});

test('free frame steps use the next standard scale in both directions', () => {
  for (const [i, scale] of layout.scales.entries()) {
    const width = layout.widthAtScale(scale);
    assert.equal(layout.closestScale(width), scale);
    assert.equal(layout.adjacentScale(width, -1), layout.scales[i - 1]);
    assert.equal(layout.adjacentScale(width, 1), layout.scales[i + 1]);
    assert.equal(layout.exactScale({ width, height: layout.height * scale / 1000 }), scale);
  }
  assert.equal(layout.closestScale(115), 100);
  assert.equal(layout.adjacentScale(120, 1), 500);
  assert.equal(layout.adjacentScale(120, -1), 100);
  assert.equal(layout.exactScale({ width: 114.9, height: 79 }), undefined);
});

test('free extents keep their aspect ratio and existing requests default to colour', () => {
  const request = validate({});
  const size = getMapSize(request.bbox);
  assert.equal(size.widthMm / size.heightMm, 0.5);
  assert.equal(request.grayscale, false);
  assert.equal(request.brightness, 100);
  assert.equal(request.opacity, 100);
  assert.equal(validate({ opacity: 0 }).opacity, 0);
  for (const opacity of [-1, 101, 0.5]) {
    assert.throws(() => validate({ opacity }), /opacity/);
  }
  assert.throws(() => validate({ brightness: 151 }), /brightness/);
  assert.throws(() => validate({ scale: 1000 }), /LV95/);
});

test('single and stitched WMS tiles have the same grayscale and brightness', async t => {
  const png = new PNG({ width: 1, height: 1 });
  png.data.set([180, 90, 60, 255]);
  const tile = PNG.sync.write(png);
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'image/png' });
    res.end(tile);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const originalUrl = wms.url;
  const originalTileSize = wms.maxTilePx;
  t.after(() => {
    wms.url = originalUrl;
    wms.maxTilePx = originalTileSize;
    server.close();
    server.closeAllConnections();
  });
  wms.url = 'http://127.0.0.1:' + server.address().port;
  wms.maxTilePx = 1;
  for (const width of [1, 2]) {
    const area = { layers: ['test'], bbox: [0, 0, width, 1], crs: 'EPSG:2056', width, height: 1 };
    for (const [brightness, expected] of [[50, 53], [100, 107], [150, 160]]) {
      const image = await getMapImage({ ...area, grayscale: true, brightness });
      const pixels = PNG.sync.read(image).data;
      for (let i = 0; i < pixels.length; i += 4) {
        assert.deepEqual([...pixels.subarray(i, i + 4)], [expected, expected, expected, 255]);
      }
    }
    const colour = PNG.sync.read(await getMapImage(area));
    assert.deepEqual([...colour.data.subarray(0, 4)], [180, 90, 60, 255]);
  }
});
