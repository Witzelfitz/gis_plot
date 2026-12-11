const QRCode = require('qrcode');
const layout = require('../../static/print-layout');
const { zipSync } = require('fflate');
const { sanitizeFilename } = require('../utils/file');
const { HttpError } = require('../errors/http-error');
const { renderLabelSheet } = require('./label-service');
const { getMapSize, getMapImage } = require('./map-service');
const { renderA0Pdf } = require('./pdf-service');
const { getPrintLink } = require('./map-link-service');

async function generateDownload(settings, bundle) {
  const { layers, bbox, printArea, crs, title, scale, grayscale, brightness, opacity } = settings;
  const effectiveBbox = printArea
    ? [
        printArea.centerX - (printArea.width / 2),
        printArea.centerY - (printArea.height / 2),
        printArea.centerX + (printArea.width / 2),
        printArea.centerY + (printArea.height / 2),
      ]
    : bbox;

  const shareable = crs === 'EPSG:2056' && printArea && !printArea.rotationDeg && brightness === 100;
  if (bundle && !shareable) throw new HttpError(400, 'Für QR-Etiketten ist ein teilbarer LV95-Druckrahmen erforderlich.');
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

  const printLink = shareable ? await getPrintLink(settings) : undefined;
  const qr = printLink && await QRCode.toBuffer(printLink, { errorCorrectionLevel: 'M', margin: 4, scale: 8 });
  const printScale = scale ?? (crs === 'EPSG:2056' && printArea ? layout.exactScale(printArea) : undefined);
  const mapPdf = await renderA0Pdf({
    mapImage,
    printLink,
    qr,
    opacity: grayscale ? opacity : 100,
    size,
    scale: printScale,
    title,
    bbox: effectiveBbox,
    crs,
  });
  const filename = sanitizeFilename(title);
  if (!bundle) return { filename, type: 'application/pdf', data: mapPdf };

  const stem = filename.slice(0, -4).slice(0, 120);
  const labels = await renderLabelSheet({ qr, printLink, title, place: settings.place, scale: printScale });
  const archive = zipSync({
    [stem + '-A0.pdf']: mapPdf,
    [stem + '-QR-Etiketten-A4.pdf']: labels,
  }, { level: 0 });
  return { filename: stem + '.zip', type: 'application/zip', data: Buffer.from(archive.buffer, archive.byteOffset, archive.byteLength) };
}

module.exports = { generateDownload };
