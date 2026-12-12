const { parentPort, workerData } = require('node:worker_threads');
const { render, wms } = require('../config');
const { HttpError } = require('../errors/http-error');
const { generateDownload } = require('./generate-service');

// These values come from server configuration, never from the HTTP body.
render.dpi = workerData.dpi;
wms.url = workerData.wmsUrl;

async function run() {
  try {
    const { filename, type, data } = await generateDownload(workerData.settings, workerData.bundle);
    const bytes = Uint8Array.from(data);
    parentPort.postMessage({ filename, type, bytes }, [bytes.buffer]);
  } catch (error) {
    console.error('Map export failed:', error);
    parentPort.postMessage({
      error: error instanceof HttpError && error.expose ? error.message : 'Kartenexport fehlgeschlagen.',
      status: error instanceof HttpError ? error.statusCode : 500,
    });
  }
}

run();
