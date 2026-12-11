// Version 1 links store LV95 coordinates in metres and keep the WMS drawing order.
const MapLink = {
  encode({ printArea, layers, scale, grayscale, opacity, title, place, viewport }) {
    const q = new URLSearchParams({
      x: printArea.centerX, y: printArea.centerY, w: printArea.width, h: printArea.height,
    });
    for (const layer of layers) q.append('l', layer);
    if (scale) q.set('s', scale);
    if (grayscale) q.set('g', '1');
    if (opacity !== 100) q.set('a', opacity);
    if (place) q.set('p', place);
    if (title) q.set('t', title);
    if (viewport) q.set('m', viewport.join(','));
    return '#v1=' + q;
  },

  decode(fragment, scales) {
    if (!fragment.startsWith('#v1=')) throw new Error('Unbekannte Version des Kartenlinks.');
    const q = new URLSearchParams(fragment.slice(4));
    const field = key => q.get(key)?.trim() ? Number(q.get(key)) : NaN;
    const printArea = { centerX: field('x'), centerY: field('y'), width: field('w'), height: field('h'), rotationDeg: 0 };
    const scale = q.has('s') ? field('s') : undefined;
    const opacity = q.has('a') ? field('a') : 100;
    if (!Object.values(printArea).every(Number.isFinite) || printArea.width <= 0 || printArea.height <= 0 ||
        (scale !== undefined && !scales.includes(scale)) || !Number.isInteger(opacity) || opacity < 0 || opacity > 100) {
      throw new Error('Ungültige Einstellungen im Kartenlink.');
    }
    const viewport = q.has('m') ? q.get('m').split(',').map(Number) : undefined;
    if (viewport && (viewport.length !== 3 || !viewport.every(Number.isFinite) ||
        Math.abs(viewport[0]) > 90 || !Number.isInteger(viewport[2]) || viewport[2] < 0 || viewport[2] > 19)) {
      throw new Error('Ungültige Kartenansicht im Link.');
    }
    return { printArea, viewport, layers: q.getAll('l'), scale, grayscale: q.get('g') === '1',
      opacity, title: q.get('t') || '', place: q.get('p') || '' };
  },
};

if (typeof module !== 'undefined') module.exports = MapLink;
