const path = require('path');

const host = process.env.HOST || '127.0.0.1';
const port = Number.parseInt(process.env.PORT || '1726', 10);

function parseTrustProxy(value) {
  if (!value || value === 'false') return false;
  if (value === 'true') throw new Error('Configure TRUST_PROXY with explicit trusted addresses.');
  if (/^\d+$/.test(value)) {
    const hops = Number(value);
    if (!Number.isSafeInteger(hops)) throw new Error('Invalid TRUST_PROXY hop count');
    return hops;
  }

  return value;
}

module.exports = {
  parseTrustProxy,
  host,
  port,
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  rootDir: path.resolve(__dirname, '..'),
  templateDir: path.resolve(__dirname, '..', 'templates'),
  staticDir: path.resolve(__dirname, '..', 'static'),
  wms: {
    url: 'https://wms.geo.admin.ch/',
    version: '1.3.0',
    defaultCrs: 'EPSG:2056',
    defaultFormat: 'image/png',
    maxTilePx: 2048,
    capabilitiesTtlMs: 15 * 60 * 1000,
    requestTimeoutMs: 20_000,
  },
  render: {
    dpi: 150,
  },
  rateLimit: {
    generateWindowMs: 20_000,
  },
};
