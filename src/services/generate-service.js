const { getMapSize, getMapImage } = require('./map-service');
const { renderA0Pdf } = require('./pdf-service');
const { getPrintLink } = require('./map-link-service');

async function generatePdf(settings) {
  const { layers, bbox, printArea, crs, title, scale, grayscale, brightness, opacity } = settings;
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
    printLink: crs === 'EPSG:2056' && printArea && !printArea.rotationDeg && brightness === 100
      ? await getPrintLink(settings) : undefined,
    opacity: grayscale ? opacity : 100,
    size,
    scale,
    title,
    bbox: effectiveBbox,
    crs,
  });
}

module.exports = { generatePdf };
