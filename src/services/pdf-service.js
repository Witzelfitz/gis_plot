const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const { drawCoordinateMarks } = require('./coordinate-marks');

const layout = require('../../static/print-layout');
const { roundScaleLength } = require('../utils/math');

function mmToPt(mm) {
  return (mm / 25.4) * 72;
}

function createDocumentBuffer(build) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      autoFirstPage: false,
      compress: true,
      info: {
        Title: 'gis_plot',
        Producer: 'gis_plot Node.js server',
      },
    });

    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    try {
      build(doc);
      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

function drawNorthArrow(doc, mapRect) {
  // Use millimetres for the printed symbol and fit it inside narrow custom extents.
  const unit = Math.min(mmToPt(1), mapRect.width / 40, mapRect.height / 64);
  const x = mapRect.x + mapRect.width - 35 * unit;
  const y = mapRect.y + 5 * unit;
  doc.save().translate(x, y).scale(unit);
  doc.roundedRect(0, 0, 30, 48, 2)
    .lineWidth(0.35).fillAndStroke('white', '#404040');
  doc.font('Helvetica-Bold').fontSize(14).fillColor('black');
  doc.text('N', (30 - doc.widthOfString('N')) / 2, 2, { lineBreak: false });

  // A split north arrow with an inset tail and its tip directly under the N.
  doc.moveTo(15, 15).lineTo(24, 44).lineTo(15, 37).lineTo(6, 44)
    .closePath().lineWidth(0.7).fillAndStroke('white', 'black');
  doc.moveTo(15, 15).lineTo(15, 37).lineTo(6, 44).closePath().fill('black');
  doc.restore();
}

function drawScaleBar(doc, mapRect, bbox, scale) {
  const xSpanMeters = bbox[2] - bbox[0];
  const targetMeters = xSpanMeters * 0.2;
  const barMeters = roundScaleLength(targetMeters);
  const barWidth = mapRect.width * (barMeters / xSpanMeters);
  const segmentWidth = barWidth / 4;
  const barX = mapRect.x + 22;
  const barY = mapRect.y + mapRect.height - 44;
  const barHeight = 8;
  const panelX = barX - 14;
  const panelY = barY - 18;
  const panelWidth = Math.max(barWidth + 44, 185);
  const panelHeight = 56;

  doc
    .save()
    .roundedRect(panelX, panelY, panelWidth, panelHeight, 6)
    .fillAndStroke('#ffffff', '#cbd2d9')
    .restore();

  for (let index = 0; index < 4; index += 1) {
    doc
      .save()
      .rect(barX + index * segmentWidth, barY, segmentWidth, barHeight)
      .fillAndStroke(index % 2 === 0 ? 'black' : 'white', 'black')
      .restore();
  }

  let labelValue = barMeters;
  let unit = 'm';
  if (labelValue >= 1000) {
    labelValue /= 1000;
    unit = 'km';
  }

  const labelY = barY + barHeight + 4;
  doc
    .font('Helvetica')
    .fontSize(7)
    .fillColor('black')
    .text('0', barX - 4, labelY, { width: 12, align: 'center' })
    .text(`${labelValue / 2} ${unit}`, barX + barWidth / 2 - 20, labelY, { width: 40, align: 'center' })
    .text(`${labelValue} ${unit}`, barX + barWidth - 20, labelY, { width: 40, align: 'center' });

  const printedWidthMeters = (mapRect.width / 72) * 0.0254;
  const scaleDenominator = xSpanMeters / printedWidthMeters;
  const roundedScale = roundScaleDenominator(scaleDenominator);
  const printDate = new Intl.DateTimeFormat('de-CH', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Europe/Zurich',
  }).format(new Date());

  doc
    .font('Helvetica-Bold')
    .fontSize(8.5)
    .fillColor('#102a43')
    .text(`Massstab ${scale ? '' : 'ca. '}1:${formatScale(scale || roundedScale)}`, barX, labelY + 14, {
      width: panelWidth - 20,
      align: 'left',
    });

  doc
    .font('Helvetica')
    .fontSize(7.5)
    .fillColor('#486581')
    .text(`Druckdatum: ${printDate}`, barX, labelY + 27, {
      width: panelWidth - 20,
      align: 'left',
    });
}

async function renderA0Pdf({ mapImage, title, bbox, crs, size, scale, opacity = 100, printLink }) {
  const pageWidth = mmToPt(layout.pageWidth);
  const pageHeight = mmToPt(layout.pageHeight);
  const marginX = mmToPt(layout.margin);
  const marginY = mmToPt(layout.margin);
  const hasTitle = Boolean(title && title.trim());
  const width = mmToPt(size.widthMm);
  const height = mmToPt(size.heightMm);
  const mapRect = {
    x: (pageWidth - width) / 2,
    y: (pageHeight - height) / 2,
    width,
    height,
  };

  const qr = printLink && await QRCode.toBuffer(printLink, { errorCorrectionLevel: 'M', margin: 4, scale: 8 });
  return createDocumentBuffer(doc => {
    doc.addPage({
      size: [pageWidth, pageHeight],
      margin: 0,
    });

    if (hasTitle) {
      doc
        .font('Helvetica-Bold')
        .fontSize(21)
        .fillColor('black')
        .text(title.replace(/\s+/g, ' '), marginX, mmToPt(2), {
          height: mmToPt(11),
          ellipsis: true,
          width: pageWidth - (2 * marginX),
          align: 'center',
        });
    }

    doc.save()
      .fillOpacity(opacity / 100)
      .image(mapImage, mapRect.x, mapRect.y, {
        width: mapRect.width,
        height: mapRect.height,
      })
      .restore();

    doc
      .save()
      .lineWidth(1)
      .strokeColor('black')
      .rect(mapRect.x, mapRect.y, mapRect.width, mapRect.height)
      .stroke()
      .restore();

    if (crs === 'EPSG:2056') drawCoordinateMarks(doc, mapRect, bbox);
    if (qr) {
      const side = mmToPt(32);
      const x = mapRect.x + mapRect.width - side - mmToPt(4);
      const y = mapRect.y + mapRect.height - side - mmToPt(9);
      doc.save().rect(x, y, side, side + mmToPt(5)).fill('white');
      doc.image(qr, x, y, { width: side, height: side });
      doc.font('Helvetica').fontSize(9).fillColor('black')
        .text('Karte öffnen', x, y + side, { width: side, align: 'center' });
      doc.link(x, y, side, side + mmToPt(5), printLink).restore();
    }
    drawNorthArrow(doc, mapRect);
    drawScaleBar(doc, mapRect, bbox, scale);

    doc
      .font('Helvetica')
      .fontSize(7)
      .fillColor('#555555')
      .text(`Quelle: swisstopo - map.geo.admin.ch | ${crs}`, marginX, pageHeight - marginY + mmToPt(9), {
        width: pageWidth - (2 * marginX),
        align: 'right',
      });
  });
}

module.exports = {
  renderA0Pdf,
};

function roundScaleDenominator(value) {
  if (value < 100) {
    return Math.max(1, Math.round(value));
  }
  if (value < 1000) {
    return Math.round(value / 10) * 10;
  }
  if (value < 10000) {
    return Math.round(value / 100) * 100;
  }
  return Math.round(value / 1000) * 1000;
}

function formatScale(value) {
  return new Intl.NumberFormat('de-CH').format(value);
}
