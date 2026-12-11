const { getMapSize, getMapImage } = require('./map-service');
const { renderA0Pdf } = require('./pdf-service');

async function generatePdf({ layers, bbox, printArea, crs, title, scale, grayscale, brightness, opacity }) {
  const effectiveBbox = printArea
    ? [
        printArea.centerX - (printArea.width / 2),
        printArea.centerY - (printArea.height / 2),
        printArea.centerX + (printArea.width / 2),
        printArea.centerY + (printArea.height / 2),
      ]
    : bbox;

  const size = getMapSize(effectiveBbox);
  const mapImage = await getMapImage({
    layers,
    bbox: effectiveBbox,
    crs,
    width: size.width,
    height: size.height,
    grayscale,
    brightness,
  });

  return renderA0Pdf({
    mapImage,
    opacity: grayscale ? opacity : 100,
    size,
    scale,
    title,
    bbox: effectiveBbox,
    crs,
  });
}

module.exports = { generatePdf };
