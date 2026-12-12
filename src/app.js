const express = require('express');
const path = require('path');

const { staticDir, templateDir, trustProxy } = require('./config');
const { isIP } = require('node:net');
const { HttpError } = require('./errors/http-error');
const { apiRouter } = require('./routes/api');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', trustProxy);
// Log the effective proxy configuration once, without recording client addresses.
let observedProxy = false;
app.use((req, _res, next) => {
  const forwarded = req.get('X-Forwarded-For');
  if (!observedProxy && forwarded) {
    const last = forwarded.split(',').pop().trim();
    console.info('Forwarding check', {
      trustedProxyPeer: app.get('trust proxy fn')(req.socket.remoteAddress, 0),
      nearestForwardedClient: Boolean(isIP(last) && req.ip === last),
    });
    observedProxy = true;
  }
  next();
});

const policy = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://wms.geo.admin.ch",
  "connect-src 'self'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');

app.use((_req, res, next) => {
  res.set({
    'Content-Security-Policy': policy,
    'Strict-Transport-Security': 'max-age=31536000',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin',
  });
  next();
});

const vendorRoot = path.join(__dirname, '..', 'node_modules');
const browserAssets = [
  'leaflet/dist/leaflet.js', 'leaflet/dist/leaflet.css',
  'leaflet-draw/dist/leaflet.draw.js', 'leaflet-draw/dist/leaflet.draw.css',
  'proj4/dist/proj4.js',
];
for (const asset of browserAssets) {
  app.get('/vendor/' + asset, (_req, res) => res.sendFile(path.join(vendorRoot, asset)));
}
for (const library of ['leaflet', 'leaflet-draw']) {
  app.use('/vendor/' + library + '/dist/images', express.static(path.join(vendorRoot, library, 'dist/images')));
}
app.use('/static', express.static(staticDir));

app.get('/', (_req, res) => {
  res.sendFile(path.join(templateDir, 'index.html'));
});

app.get('/k/:code', (req, res, next) => {
  const { code } = req.params;
  if (!/^[A-Za-z0-9_-]{22}$/.test(code)) return next();
  const digest = Buffer.from(code, 'base64url');
  if (digest.toString('base64url') !== code) return next();
  res.redirect('/#karte=' + digest.toString('hex'));
});

app.use('/api', apiRouter);

app.use((_req, _res, next) => {
  next(new HttpError(404, 'Not found'));
});

app.use((error, _req, res, _next) => {
  if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
    res.status(400).json({ error: 'Request body is not valid JSON' });
    return;
  }

  const statusCode = error.statusCode || 500;
  const message = statusCode >= 500 && !(error instanceof HttpError && error.expose)
    ? 'Interner Serverfehler.' : error.message;

  if (statusCode >= 500) {
    console.error(error);
  }

  res.status(statusCode).json({ error: message });
});

module.exports = app;
