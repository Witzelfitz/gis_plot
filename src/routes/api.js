const express = require('express');

const { rateLimit } = require('../config');
const { HttpError } = require('../errors/http-error');
const { createIpRateLimit } = require('../middleware/rate-limit');
const { validateGenerateRequest } = require('../middleware/validate-generate-request');
const { runExport } = require('../services/export-job');
const { createExportCapacity } = require('../services/export-capacity');
const { finished } = require('node:stream/promises');
const capacity = createExportCapacity();
const { listLayers } = require('../services/wms-service');

const { getSavedFragment } = require('../services/map-link-service');

const router = express.Router();
const generateRateLimit = createIpRateLimit({
  windowMs: rateLimit.generateWindowMs,
  keyPrefix: 'generate',
});

router.get('/map-links/:id', async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  res.json({ fragment: await getSavedFragment(req.params.id) });
});

router.get('/layers', async (_req, res, next) => {
  try {
    const layers = await listLayers();
    res.json(layers);
  } catch (error) {
    next(error instanceof HttpError ? error : new HttpError(502, 'Failed to fetch WMS layers', { cause: error }));
  }
});

router.post('/generate', generateRateLimit, express.json({ limit: '1mb', inflate: false }), validateGenerateRequest, async (req, res, next) => {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  res.once('close', cancel);
  let release;
  try {
    release = await capacity.acquire(controller.signal);
    const download = await runExport(req.generateRequest, req.query.format === 'zip', controller.signal);
    controller.signal.throwIfAborted();
    res.setHeader('Content-Type', download.type);
    res.setHeader('Content-Disposition', `attachment; filename="${download.filename}"`);
    res.setHeader('Content-Length', String(download.data.length));
    res.setTimeout(60_000, () => res.destroy());
    res.status(200).send(download.data);
    await finished(res, { cleanup: true });
  } catch (error) {
    if (res.destroyed || res.headersSent) return;
    if (error.statusCode === 503) res.set('Retry-After', '20');
    next(error instanceof HttpError ? error : new HttpError(500, 'PDF generation failed', { cause: error }));
  } finally {
    res.off('close', cancel);
    if (release) release();
  }
});

module.exports = { apiRouter: router };
