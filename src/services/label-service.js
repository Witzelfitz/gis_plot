const { createDocumentBuffer, mmToPt } = require('../utils/pdf');

function renderLabelSheet({ qr, printLink, title, place, scale }) {
  const url = new URL(printLink);
  const code = url.pathname.split('/').pop();
  const heading = (title || place || 'Zivilschutzkarte').replace(/\s+/g, ' ');
  const detail = [title && place, scale && '1:' + scale.toLocaleString('de-CH')].filter(Boolean).join(' · ');

  return createDocumentBuffer(doc => {
    doc.addPage({ size: [mmToPt(210), mmToPt(297)], margin: 0 });
    // Centre the 296 mm high grid on A4. Each cell is exactly 70 × 37 mm.
    const image = doc.openImage(qr);
    for (let row = 0; row < 8; row += 1) {
      for (let col = 0; col < 3; col += 1) {
        const left = mmToPt(col * 70);
        const top = mmToPt(0.5 + row * 37);
        const textX = left + mmToPt(32);
        const textWidth = mmToPt(34);
        doc.image(image, left + mmToPt(3), top + mmToPt(5), { width: mmToPt(27) });
        doc.font('Helvetica-Bold').fontSize(11).fillColor('black')
          .text(heading, textX, top + mmToPt(5), { width: textWidth, height: mmToPt(10), ellipsis: true });
        doc.font('Helvetica').fontSize(8)
          .text(detail, textX, top + mmToPt(16), { width: textWidth, height: mmToPt(5), ellipsis: true });
        doc.fontSize(7.5).text(url.host + '/k/', textX, top + mmToPt(24), { lineBreak: false });
        doc.font('Courier').fontSize(7).text(code, textX, top + mmToPt(28), { lineBreak: false });
        doc.link(left + mmToPt(3), top + mmToPt(4), mmToPt(63), mmToPt(29), printLink);
      }
    }
  });
}

module.exports = { renderLabelSheet };
