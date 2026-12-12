const { HttpError } = require('../errors/http-error');

function busy() {
  return new HttpError(503, 'Alle Druckplätze sind belegt. Bitte in 20 Sekunden erneut versuchen.', { expose: true });
}

// One rendering worker at a time; queued clients hold only validated settings.
function createExportCapacity(maxWaiting = 2, waitMs = 20_000) {
  const waiting = new Set();
  let active = false;

  function release() {
    const [first] = waiting;
    if (first) first();
    else active = false;
  }

  async function acquire(signal) {
    signal.throwIfAborted();
    if (!active) {
      active = true;
      return release;
    }
    if (waiting.size >= maxWaiting) throw busy();
    return new Promise((resolve, reject) => {
      function cleanup() {
        waiting.delete(grant);
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
      }
      function grant() { cleanup(); resolve(release); }
      function abort() { cleanup(); reject(signal.reason); }
      const timer = setTimeout(() => { cleanup(); reject(busy()); }, waitMs);
      waiting.add(grant);
      signal.addEventListener('abort', abort, { once: true });
    });
  }

  return { acquire };
}

module.exports = { createExportCapacity };
