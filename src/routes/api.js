const express = require('express');

const { rateLimit } = require('../config');
const { HttpError } = require('../errors/http-error');
const { createIpRateLimit } = require('../middleware/rate-limit');
const { validateGenerateRequest } = require('../middleware/validate-generate-request');
const { generateDownload } = require('../services/generate-service');
const { listLayers } = require('../services/wms-service');

const { getSavedFragment } = require('../services/map-link-service');

const router = express.Router();
const generateRateLimit = createIpRateLimit({
  windowMs: rateLimit.generateWindowMs,
  keyPrefix: 'generate',
});

router.get('/map-links/:id', async (req, res) => {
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

router.post('/generate', generateRateLimit, validateGenerateRequest, async (req, res, next) => {
  try {
    const download = await generateDownload(req.generateRequest, req.query.format === 'zip');
    res.setHeader('Content-Type', download.type);
    res.setHeader('Content-Disposition', `attachment; filename="${download.filename}"`);
    res.setHeader('Content-Length', String(download.data.length));
    res.status(200).send(download.data);
  } catch (error) {
    next(error instanceof HttpError ? error : new HttpError(500, 'PDF generation failed', { cause: error }));
  }
});

module.exports = { apiRouter: router };
