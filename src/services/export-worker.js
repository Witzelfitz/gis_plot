const { render, wms } = require('../config');
const { HttpError } = require('../errors/http-error');
const { generateDownload } = require('./generate-service');

process.once('message', async job => {
  // These values come from server configuration, never from the HTTP body.
  render.dpi = job.dpi;
  wms.url = job.wmsUrl;
  let result;
  try {
    result = await generateDownload(job.settings, job.bundle);
  } catch (error) {
    console.error('Map export failed:', error);
    result = {
      error: error instanceof HttpError && error.expose ? error.message : 'Kartenexport fehlgeschlagen.',
      status: error instanceof HttpError ? error.statusCode : 500,
    };
  }
  process.send(result, () => process.disconnect());
});

// A supervisor restart may close the parent while a WMS request is in flight.
process.on('disconnect', () => process.exit(0));
