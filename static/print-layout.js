// Lengths are millimetres on a sheet printed at 100%.
const PRINT_LAYOUT = {
  pageWidth: 1189,
  pageHeight: 841,
  margin: 20,
  scales: [500, 1000, 2000, 2500, 5000, 10000, 25000, 50000, 100000],
  get width() { return this.pageWidth - 2 * this.margin; },
  get height() { return this.pageHeight - 2 * this.margin; },
};

if (typeof module !== 'undefined') module.exports = PRINT_LAYOUT;
