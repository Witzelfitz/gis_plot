// Lengths are millimetres on a sheet printed at 100%.
const PRINT_LAYOUT = {
  pageWidth: 1189,
  pageHeight: 841,
  margin: 20,
  scales: [100, 500, 1000, 2000, 2500, 5000, 10000, 25000, 50000, 100000, 250000, 500000],
  get width() { return this.pageWidth - 2 * this.margin; },
  get height() { return this.pageHeight - 2 * this.margin; },
  widthAtScale(scale) { return this.width * scale / 1000; },
  exactScale(area) {
    return this.scales.find(scale => Math.abs(area.width - this.widthAtScale(scale)) < 1e-7 &&
      Math.abs(area.height - this.height * scale / 1000) < 1e-7);
  },
  adjacentScale(width, direction) {
    if (direction > 0) return this.scales.find(scale => this.widthAtScale(scale) > width + 1e-7);
    return [...this.scales].reverse().find(scale => this.widthAtScale(scale) < width - 1e-7);
  },
  closestScale(width) {
    return this.scales.reduce((best, scale) =>
      Math.abs(this.widthAtScale(scale) - width) < Math.abs(this.widthAtScale(best) - width) ? scale : best);
  },
};

if (typeof module !== 'undefined') module.exports = PRINT_LAYOUT;
