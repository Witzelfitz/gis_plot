const { PNG } = require('pngjs');

const { render, wms } = require('../config');
const { fetchMapTile } = require('./wms-service');

const layout = require('../../static/print-layout');

function getMapSize(bbox) {
  const ratio = (bbox[2] - bbox[0]) / (bbox[3] - bbox[1]);
  const widthMm = Math.min(layout.width, layout.height * ratio);
  const heightMm = widthMm / ratio;
  return {
    widthMm,
    heightMm,
    width: Math.max(1, Math.round(widthMm * render.dpi / 25.4)),
    height: Math.max(1, Math.round(heightMm * render.dpi / 25.4)),
  };
}

function adjustGrayscale(png, brightness) {
  const pixels = png.data;
  for (let i = 0; i < pixels.length; i += 4) {
    const luma = pixels[i] * 0.2126 + pixels[i + 1] * 0.7152 + pixels[i + 2] * 0.0722;
    const tone = Math.min(255, Math.round(luma * brightness / 100));
    pixels[i] = pixels[i + 1] = pixels[i + 2] = tone;
  }
}

function createCanvas(width, height) {
  const png = new PNG({ width, height });

  for (let index = 0; index < png.data.length; index += 4) {
    png.data[index] = 255;
    png.data[index + 1] = 255;
    png.data[index + 2] = 255;
    png.data[index + 3] = 255;
  }

  return png;
}

function blitTile(target, tile, left, top) {
  for (let row = 0; row < tile.height; row += 1) {
    const sourceStart = row * tile.width * 4;
    const sourceEnd = sourceStart + (tile.width * 4);
    const targetStart = ((top + row) * target.width + left) * 4;
    tile.data.copy(target.data, targetStart, sourceStart, sourceEnd);
  }
}

async function getMapImage({ layers, bbox, crs, width, height, grayscale, brightness }) {
  if (width <= wms.maxTilePx && height <= wms.maxTilePx) {
    const tile = await fetchMapTile({ layers, bbox, crs, width, height });
    if (!grayscale) return tile;
    const png = PNG.sync.read(tile);
    adjustGrayscale(png, brightness);
    return PNG.sync.write(png);
  }

  const cols = Math.ceil(width / wms.maxTilePx);
  const rows = Math.ceil(height / wms.maxTilePx);
  const [xmin, ymin, xmax, ymax] = bbox;
  const xSpan = xmax - xmin;
  const ySpan = ymax - ymin;
  const tileJobs = [];

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const left = col * wms.maxTilePx;
      const top = row * wms.maxTilePx;
      const tileWidth = Math.min(wms.maxTilePx, width - left);
      const tileHeight = Math.min(wms.maxTilePx, height - top);

      const tileXMin = xmin + (left / width) * xSpan;
      const tileXMax = xmin + ((left + tileWidth) / width) * xSpan;
      const tileYMax = ymax - (top / height) * ySpan;
      const tileYMin = ymax - ((top + tileHeight) / height) * ySpan;

      tileJobs.push(
        fetchMapTile({
          layers,
          bbox: [tileXMin, tileYMin, tileXMax, tileYMax],
          crs,
          width: tileWidth,
          height: tileHeight,
        }).then(tileBuffer => ({
          input: tileBuffer,
          left,
          top,
        })),
      );
    }
  }

  const composites = await Promise.all(tileJobs);
  const canvas = createCanvas(width, height);

  composites.forEach(tile => {
    blitTile(canvas, PNG.sync.read(tile.input), tile.left, tile.top);
  });

  if (grayscale) adjustGrayscale(canvas, brightness);
  return PNG.sync.write(canvas);
}

module.exports = {
  getMapSize,
  getMapImage,
};
