// Written by Irmak Hakman — 2026-12-06 17:20
// Reads files from the public 5etools repositories into memory: the main one (books) and the Unearthed Arcana one
// (playtest documents). Nothing is ever written to disk: no cache, no copies (5etools data never goes into the
// project; CLAUDE.md guardrail).

const TIMEOUT_MS = 60000;
const MAX_BYTES = 40 * 1024 * 1024;

export const DEFAULT_DATA_URL = 'https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/main/data';
export const DEFAULT_UA_URL = 'https://raw.githubusercontent.com/TheGiddyLimit/unearthed-arcana/master';

export class FiveeError extends Error {
  constructor(message, status = 502) { super(message); this.status = status; this.expose = true; this.code = 'FIVEE_FETCH'; }
}

export function createFiveeSource({ dataUrl = DEFAULT_DATA_URL, uaUrl = DEFAULT_UA_URL, fetchImpl = globalThis.fetch } = {}) {
  const base = dataUrl.replace(/\/+$/, '');
  // js/ sits next to data/ in the repository (js/parser.js holds 5etools' own source groups).
  const repoBase = base.replace(/\/data$/, '');
  const uaBase = (uaUrl || DEFAULT_UA_URL).replace(/\/+$/, '');

  async function getText(url, shown) {
    let res;
    try {
      res = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (err) {
      throw new FiveeError(`5etools could not be reached (${err.message})`);
    }
    if (!res.ok) throw new FiveeError(`5etools answered ${res.status} for ${shown}`);
    const text = await res.text();
    if (text.length > MAX_BYTES) throw new FiveeError('5etools file too large');
    return text;
  }
  async function getJson(url, shown) {
    const text = await getText(url, shown);
    try { return JSON.parse(text); } catch { throw new FiveeError(`5etools file ${shown} is not valid JSON`); }
  }

  return {
    json: (path) => getJson(`${base}/${path}`, path),
    repoText: (path) => getText(`${repoBase}/${path}`, path),
    // A file of the Unearthed Arcana repository, by its path there ("collection/Unearthed Arcana 2026 - ….json").
    ua: (path) => getJson(`${uaBase}/${path.split('/').map(encodeURIComponent).join('/')}`, path),
  };
}
