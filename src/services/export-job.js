const path = require('node:path');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { render, wms } = require('../config');
const { HttpError } = require('../errors/http-error');

// A separate process also contains native renderer failures on the hosting platform.
async function runExport(settings, bundle, signal) {
  signal.throwIfAborted();
  const worker = fork(path.join(__dirname, 'export-worker.js'), [], {
    execArgv: ['--max-old-space-size=384'],
    serialization: 'advanced', stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
  });
  const closed = new Promise(resolve => worker.once('close', resolve));
  const controller = new AbortController();
  const stop = () => controller.abort(signal.reason);
  signal.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(() => controller.abort(new HttpError(504, 'Der Kartenexport dauerte zu lange.', { expose: true })), 120_000);
  closed.then(() => controller.abort(new Error('Export process closed')));
  try {
    const response = once(worker, 'message', { signal: controller.signal });
    worker.send({ settings, bundle, dpi: render.dpi, wmsUrl: wms.url }, error => {
      if (error) controller.abort(error);
    });
    const [reply] = await response;
    if (reply.error) throw new HttpError(reply.status, reply.error);
    return { filename: reply.filename, type: reply.type, data: reply.data };
  } catch (error) {
    throw controller.signal.aborted ? controller.signal.reason : error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
    worker.kill('SIGKILL');
    await closed;
  }
}

module.exports = { runExport };
