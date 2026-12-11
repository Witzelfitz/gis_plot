const assert = require('node:assert/strict');
const test = require('node:test');
const MapLink = require('../static/map-link');
const { scales } = require('../static/print-layout');
const { drawCoordinateMarks } = require('../src/services/coordinate-marks');

test('map fragments retain exact frame, viewport, layer order and Unicode titles', () => {
  const view = {
    printArea: { centerX: 2746684.125, centerY: 1258963.456, width: 5745, height: 4005, rotationDeg: 0 },
    viewport: [47.42, 9.38, 14], layers: ['basemap', 'overlay'], scale: 5000, grayscale: true,
    opacity: 0, title: 'Übung #1 & 2 + 3', place: 'Wittenbach',
  };
  for (const state of [view, { ...view, layers: [], scale: undefined, place: '', opacity: 100 }]) {
    assert.deepEqual(MapLink.decode(MapLink.encode(state), scales), state);
  }
  assert.throws(() => MapLink.decode('#v1=x=4', scales));
});

test('LV95 ticks are anchored to whole coordinates with north increasing upward', () => {
  const labels = [];
  const doc = new Proxy({}, { get: (_, key) => {
    if (key === 'widthOfString') return () => 40;
    if (key === 'text') return (label, x, y) => { labels.push({ label, x, y }); return doc; };
    return () => doc;
  } });
  const rect = { x: 50, y: 60, width: 800, height: 400 };
  drawCoordinateMarks(doc, rect, [2744500, 1256500, 2752500, 1260500]);
  const east = labels.filter(t => t.label.replace(/[^E0-9]/g, '') === 'E2745000');
  const north = labels.filter(t => t.label.replace(/[^N0-9]/g, '') === 'N1257000');
  assert.deepEqual(east.map(t => [t.x, t.y]), [[80, 44], [80, 467]]);
  assert.deepEqual(north.map(t => [t.x, t.y]), [[3, 406], [857, 406]]);
});
