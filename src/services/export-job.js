const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { once } = require('node:events');
const { render, wms } = require('../config');
const { HttpError } = require('../errors/http-error');

async function runExport(settings, bundle, signal) {
  signal.throwIfAborted();
  const worker = new Worker(path.join(__dirname, 'export-worker.js'), {
    workerData: { settings, bundle, dpi: render.dpi, wmsUrl: wms.url },
  });
  // Keep the slot until worker shutdown, also on disconnect, WMS error or timeout.
  const controller = new AbortController();
  const stop = () => controller.abort(signal.reason);
  signal.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(() => controller.abort(new HttpError(504, 'Der Kartenexport dauerte zu lange.', { expose: true })), 120_000);
  worker.once('exit', () => controller.abort(new Error('Export worker exited')));
  try {
    const [reply] = await once(worker, 'message', { signal: controller.signal });
    if (reply.error) throw new HttpError(reply.status, reply.error);
    return { filename: reply.filename, type: reply.type, data: Buffer.from(reply.bytes.buffer) };
  } catch (error) {
    throw controller.signal.aborted ? controller.signal.reason : error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
    await worker.terminate();
  }
}

module.exports = { runExport };
