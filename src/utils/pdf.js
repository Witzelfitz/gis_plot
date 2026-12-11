const PDFDocument = require('pdfkit');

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

module.exports = { createDocumentBuffer, mmToPt };
