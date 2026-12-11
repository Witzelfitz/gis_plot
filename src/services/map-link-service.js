const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const MapLink = require('../../static/map-link');
const { HttpError } = require('../errors/http-error');

const directory = process.env.MAP_LINK_DIR || path.join(os.homedir(), '.local', 'share', 'gis_plot', 'links');
const base = process.env.PUBLIC_APP_URL || 'https://maps.zssg.app/';

async function getPrintLink(settings) {
  const fragment = MapLink.encode(settings);
  if ((base + fragment).length <= 350) return base + fragment;

  // Keep dense QR codes readable on paper, including for unusually long layer lists.
  const id = createHash('sha256').update(fragment).digest('hex').slice(0, 32);
  const target = path.join(directory, id);
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const temp = target + '.' + randomUUID();
  try {
    await fs.writeFile(temp, fragment, { mode: 0o600 });
    await fs.rename(temp, target);
  } finally {
    await fs.rm(temp, { force: true });
  }
  return base + '#karte=' + id;
}

async function getSavedFragment(id) {
  if (!/^[a-f0-9]{32}$/.test(id)) throw new HttpError(404, 'Kartenlink unbekannt.');
  try {
    return await fs.readFile(path.join(directory, id), 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') throw new HttpError(404, 'Kartenlink unbekannt.');
    throw err;
  }
}

module.exports = { getPrintLink, getSavedFragment };
