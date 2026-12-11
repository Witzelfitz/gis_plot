// Generate aligned LV95 grid intersections, using the same metre interval on both axes.
function gridInterval(span) {
  const target = span / 8;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  return Math.max(1, ([1, 2, 5, 10].find(n => n * magnitude >= target) || 10) * magnitude);
}

function ticks(min, max, step) {
  const first = Math.ceil(min / step);
  const last = Math.floor(max / step);
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || last - first > 50) return [];
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => (first + i) * step);
}

function drawCoordinateMarks(doc, rect, bbox) {
  const [west, south, east, north] = bbox;
  const step = gridInterval(Math.max(east - west, north - south));
  const left = rect.x;
  const right = left + rect.width;
  const top = rect.y;
  const bottom = top + rect.height;
  const format = new Intl.NumberFormat('de-CH');
  doc.save().font('Helvetica').fontSize(8.5).fillColor('#172d40').strokeColor('#172d40').lineWidth(0.7);
  for (const e of ticks(west, east, step)) {
    const x = left + (e - west) / (east - west) * rect.width;
    const label = 'E ' + format.format(e);
    const start = x - doc.widthOfString(label) / 2;
    doc.moveTo(x, top - 5).lineTo(x, top + 5).moveTo(x, bottom - 5).lineTo(x, bottom + 5).stroke();
    doc.text(label, start, top - 16, { lineBreak: false });
    doc.text(label, start, bottom + 7, { lineBreak: false });
  }
  for (const n of ticks(south, north, step)) {
    const y = bottom - (n - south) / (north - south) * rect.height;
    const label = 'N ' + format.format(n);
    doc.moveTo(left - 5, y).lineTo(left + 5, y).moveTo(right - 5, y).lineTo(right + 5, y).stroke();
    doc.text(label, left - 7 - doc.widthOfString(label), y - 4, { lineBreak: false });
    doc.text(label, right + 7, y - 4, { lineBreak: false });
  }
  doc.restore();
}

module.exports = { drawCoordinateMarks };
